import { bayer, PAL, rgb } from '../px';
import type { Anchored } from '../art/types';
import { buildTrack, GRASS_BAND, headingIndex, posAt, project, newProj, type Track } from './kart-physics';
import { KART_HALF, kartCentreline, TILE } from './map';

/**
 * Kart art and effects: baked vehicle sprites (lazily, when kart mode starts), the particle pool
 * (dust, drift sparks, boost flame, coin glints, confetti), the skid-mark decal layer and speed lines.
 * Nothing here allocates per frame: particles live in typed arrays and the skid layer is one small canvas.
 */

// ---------------------------------------------------------------- particles

export const enum P {
  Dust = 0,
  SparkTeal = 1,
  SparkEmber = 2,
  Flame = 3,
  Glint = 4,
  Confetti = 5,
  Smoke = 6,
}

const N = 200;
export type Fx = {
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  life: Float32Array;
  max: Float32Array;
  kind: Uint8Array;
  tint: Uint8Array;
  next: number;
  seed: number;
};

export function newFx(): Fx {
  return { x: new Float32Array(N), y: new Float32Array(N), vx: new Float32Array(N), vy: new Float32Array(N), life: new Float32Array(N), max: new Float32Array(N), kind: new Uint8Array(N), tint: new Uint8Array(N), next: 0, seed: 12345 };
}

/** tiny LCG for visual jitter only (never feeds physics) */
export function fxRand(fx: Fx) {
  fx.seed = (Math.imul(fx.seed, 1664525) + 1013904223) >>> 0;
  return fx.seed / 4294967296;
}

export function emit(fx: Fx, kind: P, x: number, y: number, vx: number, vy: number, life: number, tint = 0) {
  const i = fx.next;
  fx.next = (i + 1) % N;
  fx.x[i] = x;
  fx.y[i] = y;
  fx.vx[i] = vx;
  fx.vy[i] = vy;
  fx.life[i] = life;
  fx.max[i] = life;
  fx.kind[i] = kind;
  fx.tint[i] = tint;
}

export function stepFx(fx: Fx, dt: number) {
  for (let i = 0; i < N; i++) {
    if (fx.life[i] <= 0) continue;
    fx.life[i] -= dt;
    const k = fx.kind[i];
    const drag = k === P.Confetti ? 0.4 : k === P.Dust || k === P.Smoke ? 3 : 2;
    const f = Math.exp(-drag * dt);
    fx.vx[i] *= f;
    fx.vy[i] *= f;
    if (k === P.Confetti) fx.vy[i] += 60 * dt;
    else if (k === P.SparkTeal || k === P.SparkEmber) fx.vy[i] += 90 * dt;
    else if (k === P.Dust || k === P.Smoke) fx.vy[i] -= 8 * dt;
    fx.x[i] += fx.vx[i] * dt;
    fx.y[i] += fx.vy[i] * dt;
  }
}

const CONFETTI = ['4', '5', 'c', 'P', '6', 'U'];
const FLAME = ['I', '6', '5', 'r', '4'];

/** World-space particles (call after the y-sorted world). */
export function drawFx(ctx: CanvasRenderingContext2D, fx: Fx, cx: number, cy: number) {
  for (let i = 0; i < N; i++) {
    const life = fx.life[i];
    if (life <= 0) continue;
    const u = 1 - life / fx.max[i];
    const x = Math.round(fx.x[i] - cx);
    const y = Math.round(fx.y[i] - cy);
    switch (fx.kind[i]) {
      case P.Dust: {
        ctx.globalAlpha = 0.65 * (1 - u);
        ctx.fillStyle = PAL.L;
        const s = 2 + Math.floor(u * 3);
        ctx.fillRect(x - (s >> 1), y - (s >> 1), s, s);
        ctx.globalAlpha = 1;
        break;
      }
      case P.Smoke: {
        ctx.globalAlpha = 0.5 * (1 - u);
        ctx.fillStyle = PAL.m;
        const s = 2 + Math.floor(u * 3);
        ctx.fillRect(x - (s >> 1), y - (s >> 1), s, s);
        ctx.globalAlpha = 1;
        break;
      }
      case P.SparkTeal:
        ctx.fillStyle = u < 0.5 ? PAL.C : PAL.c;
        ctx.fillRect(x, y, 1, 1);
        if (u < 0.3) ctx.fillRect(x + 1, y, 1, 1);
        break;
      case P.SparkEmber:
        ctx.fillStyle = u < 0.5 ? PAL['6'] : PAL.r;
        ctx.fillRect(x, y, 1, 1);
        if (u < 0.3) ctx.fillRect(x, y + 1, 1, 1);
        break;
      case P.Flame:
        ctx.fillStyle = PAL[FLAME[Math.min(4, Math.floor(u * 5))]];
        ctx.fillRect(x, y, u < 0.5 ? 2 : 1, u < 0.5 ? 2 : 1);
        break;
      case P.Glint:
        ctx.fillStyle = PAL['6'];
        ctx.fillRect(x, y - Math.floor(u * 6), 1, 1);
        if (u < 0.4) {
          ctx.fillRect(x - 1, y - Math.floor(u * 6), 3, 1);
          ctx.fillRect(x, y - Math.floor(u * 6) - 1, 1, 3);
        }
        break;
      default:
        break;
    }
  }
}

/** Confetti lives in screen space (logical px): drawn over the world during the finish. */
export function drawConfetti(ctx: CanvasRenderingContext2D, fx: Fx) {
  for (let i = 0; i < N; i++) {
    if (fx.life[i] <= 0 || fx.kind[i] !== P.Confetti) continue;
    const flip = Math.floor(fx.life[i] * 7 + i) & 1;
    ctx.fillStyle = PAL[CONFETTI[fx.tint[i] % CONFETTI.length]];
    ctx.fillRect(Math.round(fx.x[i]), Math.round(fx.y[i]), flip ? 2 : 1, flip ? 1 : 2);
  }
}

// ---------------------------------------------------------------- skid marks

export type Skid = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; x0: number; y0: number; w: number; h: number } | null;

export function newSkid(track: Track): Skid {
  if (typeof document === 'undefined') return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < track.n; i++) {
    x0 = Math.min(x0, track.xs[i]);
    x1 = Math.max(x1, track.xs[i]);
    y0 = Math.min(y0, track.ys[i]);
    y1 = Math.max(y1, track.ys[i]);
  }
  const m = track.half + 4;
  x0 = Math.floor(x0 - m);
  y0 = Math.floor(y0 - m);
  const w = Math.ceil(x1 + m) - x0;
  const h = Math.ceil(y1 + m) - y0;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d')!, x0, y0, w, h };
}

export function skidMark(s: Skid, x: number, y: number, alpha: number) {
  if (!s) return;
  s.ctx.globalAlpha = alpha;
  s.ctx.fillStyle = PAL.K;
  s.ctx.fillRect(Math.round(x - s.x0), Math.round(y - s.y0), 1, 1);
}

export function drawSkid(ctx: CanvasRenderingContext2D, s: Skid, cx: number, cy: number, vw: number, vh: number) {
  if (!s) return;
  const sx = Math.max(0, cx - s.x0);
  const sy = Math.max(0, cy - s.y0);
  const sw = Math.min(s.w - sx, vw - Math.max(0, s.x0 - cx));
  const sh = Math.min(s.h - sy, vh - Math.max(0, s.y0 - cy));
  if (sw <= 0 || sh <= 0) return;
  ctx.drawImage(s.canvas, sx, sy, sw, sh, s.x0 + sx - cx, s.y0 + sy - cy, sw, sh);
}

export function clearSkid(s: Skid) {
  if (s) s.ctx.clearRect(0, 0, s.w, s.h);
}

// ---------------------------------------------------------------- speed lines

/** A few streaks behind the kart in screen space; only above 0.9 of top speed (the caller checks). */
export function drawSpeedLines(ctx: CanvasRenderingContext2D, sx: number, sy: number, heading: number, t: number, amount: number) {
  const dx = -Math.cos(heading);
  const dy = -Math.sin(heading);
  ctx.globalAlpha = 0.28 * amount;
  ctx.fillStyle = PAL.I;
  for (let i = 0; i < 7; i++) {
    const ph = (t * 3.1 + i * 0.37) % 1;
    const side = (i % 2 ? 1 : -1) * (14 + ((i * 11) % 23));
    const px = sx + dx * (10 + ph * 70) + -dy * side;
    const py = sy + dy * (10 + ph * 70) + dx * side;
    const l = 5 + (i % 3) * 3;
    const steps = l;
    for (let k = 0; k < steps; k++) ctx.fillRect(Math.round(px + dx * k), Math.round(py + dy * k), 1, 1);
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- sprites
//
// The kart is a small voxel model (8 slices, 1 px apart) baked by sprite stacking: every slice is rotated to the
// heading by an inverse nearest-neighbour map and drawn one pixel higher than the one below, which gives the
// three-quarter-overhead look of the rest of the town. The front wheels are separate parts so they can turn.
// Per livery: 32 headings x 3 steering frames x 2 wheel-roll frames. Baked lazily when kart mode starts.

export const HEADINGS = 32;
export const SW = 26;
export const SH = 34;
const CX = 13;
const CY = 21;
const U0 = -9;
const NU = 19;
const V0 = -6;
const NV = 13;
const LAYERS = 8;
export const STEER_ANGLE = 0.42;

type Livery = { body: [string, string, string]; helmet: [string, string]; name: string };
export const LIVERIES: readonly Livery[] = [
  { name: 'red', body: ['z', '3', '4'], helmet: ['M', 'I'] },
  { name: 'teal', body: ['T', 'U', 'V'], helmet: ['5', '6'] },
  { name: 'gold', body: ['A', '5', '6'], helmet: ['3', '4'] },
  { name: 'violet', body: ['%', 'X', 'Y'], helmet: ['M', 'I'] },
];

type Model = { body: Uint8Array[]; wheel: Uint8Array[]; wu: number; wv: number };
const code = (c: string) => c.charCodeAt(0);

function makeModel(roll: number): Model {
  const body: Uint8Array[] = [];
  for (let z = 0; z < LAYERS; z++) body.push(new Uint8Array(NU * NV));
  const put = (z: number, u: number, v: number, ch: string) => {
    if (u < U0 || u >= U0 + NU || v < V0 || v >= V0 + NV) return;
    body[z][(v - V0) * NU + (u - U0)] = code(ch);
  };
  const rect = (z: number, u0: number, u1: number, v0: number, v1: number, ch: string) => {
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) put(z, u, v, ch);
  };
  // chassis footprint: 7 wide, a narrowing nose
  const foot = (z: number, ch: string) => {
    rect(z, -7, 4, -3, 3, ch);
    rect(z, 5, 6, -2, 2, ch);
    rect(z, 7, 8, -1, 1, ch);
  };
  foot(0, 'n');
  foot(1, '1');
  foot(2, '2');
  // axles
  rect(0, -6, -6, -4, 4, 'K');
  rect(0, 5, 5, -4, 4, 'K');
  // top deck: lit nose, side pods, dark cockpit hole, engine cover
  rect(3, 3, 6, -2, 2, '3');
  rect(3, 7, 8, -1, 1, '3');
  rect(3, 5, 6, -1, 1, 'M'); // number plate
  put(3, 6, 0, 'K');
  put(2, 8, 0, 'y'); // headlight
  rect(3, -3, 2, 2, 3, '2'); // right pod
  rect(3, -3, 2, -3, -2, '2'); // left pod
  rect(3, -7, -4, -2, 2, 'n'); // engine cover
  rect(4, -6, -5, -1, 1, 'N');
  rect(3, -3, 2, -1, 1, 'd'); // seat well
  rect(3, 3, 6, -3, -3, '2');
  rect(3, 3, 6, 3, 3, '2');
  // exhaust pipes poking out of the back
  rect(2, -9, -8, -2, -2, 'N');
  rect(2, -9, -8, 2, 2, 'N');
  put(2, -9, -2, 'K');
  put(2, -9, 2, 'K');
  // seat back, driver (blue overalls, arms to the wheel), steering wheel
  rect(4, -3, -3, -2, 2, '1');
  rect(4, -2, 0, -2, 2, '9');
  rect(4, 1, 2, -3, -3, '9');
  rect(4, 1, 2, 3, 3, '9');
  rect(4, 2, 2, -2, 2, 'n');
  rect(5, -2, 0, -2, 2, '0');
  // helmet: hair at the back, shell, visor to the front
  rect(5, -3, -3, -1, 1, 'd');
  rect(6, -2, 1, -2, 2, 'H');
  rect(6, -1, 0, -2, -2, 'H');
  rect(7, -1, 0, -1, 1, 'h');
  rect(6, 2, 2, -1, 1, 'S');
  // rear wing: posts, plate, endplates (the livery shows on its lit top)
  rect(3, -8, -8, -3, -3, 'n');
  rect(3, -8, -8, 3, 3, 'n');
  rect(4, -8, -8, -3, -3, 'n');
  rect(4, -8, -8, 3, 3, 'n');
  rect(5, -9, -7, -5, 5, '1');
  rect(6, -9, -7, -5, 5, '3');
  rect(6, -8, -8, -1, 1, 'M');
  rect(7, -9, -7, -5, -5, '1');
  rect(7, -9, -7, 5, 5, '1');
  // rear wheels (big): 5 long, 3 wide, 4 high; tread alternates with the roll frame
  for (const side of [-1, 1]) {
    const v0 = side < 0 ? -6 : 4;
    for (let z = 0; z < 4; z++)
      for (let v = v0; v < v0 + 3; v++)
        for (let u = -8; u <= -4; u++) {
          const tread = (u + roll) % 2 === 0;
          put(z, u, v, z === 3 ? (tread ? 'k' : 'K') : z === 1 || z === 2 ? (tread ? 'k' : 'K') : 'K');
        }
  }
  // front wheel part: 4 long, 3 wide, 3 high, centred on its own pivot
  const wheel: Uint8Array[] = [];
  for (let z = 0; z < 3; z++) {
    const g = new Uint8Array(5 * 5);
    for (let v = -1; v <= 1; v++)
      for (let u = -2; u <= 1; u++) {
        const tread = (u + roll) % 2 === 0;
        g[(v + 2) * 5 + (u + 2)] = code(z === 0 ? 'K' : tread ? 'k' : 'K');
      }
    wheel.push(g);
  }
  return { body, wheel, wu: 5, wv: 5 };
}

let models: Model[] | null = null;

function colourOf(l: Livery, c: number): string | null {
  switch (String.fromCharCode(c)) {
    case '1': return l.body[0];
    case '2': return l.body[1];
    case '3': return l.body[2];
    case 'H': return l.helmet[0];
    case 'h': return l.helmet[1];
    default: return String.fromCharCode(c);
  }
}

const rgbCache = new Map<string, [number, number, number]>();
const rgbOf = (ch: string) => {
  let v = rgbCache.get(ch);
  if (!v) {
    v = rgb(ch);
    rgbCache.set(ch, v);
  }
  return v;
};

/** Pure renderer (no DOM): RGBA pixels of one frame. Used by the baker and by the offline preview. */
export function renderKartRGBA(livery: number, idx: number, steerFrame: 0 | 1 | 2, roll: 0 | 1): Uint8ClampedArray {
  if (!models) models = [makeModel(0), makeModel(1)];
  const m = models[roll];
  const l = LIVERIES[livery % LIVERIES.length];
  const a = (idx / HEADINGS) * Math.PI * 2;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const delta = steerFrame === 1 ? -STEER_ANGLE : steerFrame === 2 ? STEER_ANGLE : 0;
  const cd = Math.cos(delta);
  const sd = Math.sin(delta);
  const buf = new Uint8Array(SW * SH); // char codes
  const foot = new Uint8Array(SW * SH); // z0 footprint for the shadow
  for (let z = 0; z < LAYERS; z++) {
    const layer = m.body[z];
    for (let py = 0; py < SH; py++) {
      const dy = py - CY + z; // the slice is drawn z pixels higher
      for (let px = 0; px < SW; px++) {
        const dx = px - CX;
        const u = Math.round(dx * ca + dy * sa);
        const v = Math.round(-dx * sa + dy * ca);
        let ch = 0;
        if (u >= U0 && u < U0 + NU && v >= V0 && v < V0 + NV) ch = layer[(v - V0) * NU + (u - U0)];
        // front wheels (3 high)
        if (!ch && z < 3) {
          for (const side of [-1, 1]) {
            const du = dx * ca + dy * sa - m.wu;
            const dv = -dx * sa + dy * ca - side * m.wv;
            const wu = Math.round(du * cd + dv * sd);
            const wv = Math.round(-du * sd + dv * cd);
            if (wu >= -2 && wu <= 1 && wv >= -1 && wv <= 1) {
              ch = m.wheel[z][(wv + 2) * 5 + (wu + 2)];
              if (ch) break;
            }
          }
        }
        if (ch) {
          buf[py * SW + px] = ch;
          if (z === 0) foot[py * SW + px] = 1;
        }
      }
    }
  }
  // the footprint (z0) also casts the shadow; wheels and wing count as part of it
  const out = new Uint8ClampedArray(SW * SH * 4);
  const put = (x: number, y: number, ch: string, alpha = 255) => {
    const c = rgbOf(ch);
    const o = (y * SW + x) * 4;
    out[o] = c[0];
    out[o + 1] = c[1];
    out[o + 2] = c[2];
    out[o + 3] = alpha;
  };
  // dithered offset shadow (down-right, checker pattern at ~60% alpha)
  for (let y = 0; y < SH; y++)
    for (let x = 0; x < SW; x++) {
      const sx = x - 2;
      const sy = y - 3;
      if (sx >= 0 && sy >= 0 && foot[sy * SW + sx] && bayer(x, y) < 0.56) put(x, y, 'K', 82);
    }
  // body
  for (let y = 0; y < SH; y++)
    for (let x = 0; x < SW; x++) {
      const c = buf[y * SW + x];
      if (!c) continue;
      const ch = colourOf(l, c);
      if (ch) put(x, y, ch);
    }
  // warm outline around the whole silhouette (never pure black)
  for (let y = 0; y < SH; y++)
    for (let x = 0; x < SW; x++) {
      if (buf[y * SW + x]) continue;
      const nb =
        (x > 0 && buf[y * SW + x - 1]) || (x < SW - 1 && buf[y * SW + x + 1]) || (y > 0 && buf[(y - 1) * SW + x]) || (y < SH - 1 && buf[(y + 1) * SW + x]);
      if (nb) put(x, y, 'K');
    }
  return out;
}

const ANCHOR = { ax: CX, ay: CY };
const baked: (Anchored | undefined)[] = [];

function bakeOne(li: number, hi: number, st: number, ro: number): Anchored {
  const c = document.createElement('canvas');
  c.width = SW;
  c.height = SH;
  const px = renderKartRGBA(li, hi, st as 0 | 1 | 2, ro as 0 | 1);
  c.getContext('2d')!.putImageData(new ImageData(px as unknown as Uint8ClampedArray<ArrayBuffer>, SW, SH), 0, 0);
  return { sprite: { canvas: c, w: SW, h: SH }, ...ANCHOR };
}

/** Warm the frames every race starts with (the rest bake on first use: ~0.2 ms each, so no start-up hitch). */
export function bakeKarts() {
  for (let li = 0; li < LIVERIES.length; li++) kartSprite(li, 0, 0, 0);
}

/** The frame for a heading (rad, 0 = facing +x, clockwise), steering axis (-1..1) and wheel roll; baked lazily. */
export function kartSprite(livery: number, h: number, steer: number, roll: number): Anchored {
  const hi = headingIndex(h, HEADINGS);
  const st = steer < -0.3 ? 1 : steer > 0.3 ? 2 : 0;
  const key = ((livery * HEADINGS + hi) * 3 + st) * 2 + (roll & 1);
  return (baked[key] ??= bakeOne(livery, hi, st, roll & 1));
}

// ---------------------------------------------------------------- pickups

const LANTERN = ['n', 'D', 'e', 'E'];
/** Lantern coin (spinning, bobbing) with a soft glow; screen position already offset by the camera. */
export function drawCoin(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, reduced: boolean) {
  const bob = reduced ? 0 : Math.round(Math.sin(t * 4 + x * 0.3) * 1);
  const spin = reduced ? 0 : Math.floor(t * 6 + x) % 4;
  const w = spin === 1 || spin === 3 ? 3 : 5;
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = PAL['6'];
  ctx.fillRect(x - 5, y - 6 + bob, 10, 9);
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = PAL.K;
  ctx.fillRect(x - 2, y + 1, 5, 2); // ground shadow
  ctx.globalAlpha = 1;
  ctx.fillStyle = PAL.K;
  ctx.fillRect(x - (w >> 1) - 1, y - 6 + bob, w + 2, 7);
  ctx.fillStyle = PAL['5'];
  ctx.fillRect(x - (w >> 1), y - 5 + bob, w, 5);
  ctx.fillStyle = PAL['6'];
  ctx.fillRect(x - (w >> 1), y - 5 + bob, Math.max(1, w >> 1), 2);
  ctx.fillStyle = PAL.A;
  ctx.fillRect(x - (w >> 1), y - 2 + bob, w, 1);
  void LANTERN;
}

/** Boost pad: dark plate with chevrons (a flowing highlight) lying on the asphalt, rotated to the track. */
export function drawPad(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, t: number, reduced: boolean) {
  const c = Math.cos(h);
  const s = Math.sin(h);
  const px = (u: number, v: number, w: number, hh: number, ch: string) => {
    ctx.fillStyle = PAL[ch];
    // draw as small squares along the rotated rectangle
    for (let j = 0; j < hh; j++)
      for (let i = 0; i < w; i++) {
        const uu = u + i;
        const vv = v + j;
        ctx.fillRect(Math.round(x + uu * c - vv * s), Math.round(y + uu * s + vv * c), 1, 1);
      }
  };
  px(-9, -10, 18, 20, 'K');
  px(-8, -9, 16, 18, 'k');
  const phase = reduced ? 1 : Math.floor(t * 5) % 3;
  for (let k = 0; k < 3; k++) {
    const ch = (k + phase) % 3 === 0 ? '6' : '5';
    // a ">" pointing along the travel direction
    for (let j = -3; j <= 3; j++) px(-6 + k * 5 + 3 - Math.abs(j), j * 2 - 1, 2, 2, ch);
  }
}

// ---------------------------------------------------------------- circuit scenery (painted into the ground chunks)

const TYRE = ['.KKK.', 'KnbbK', 'Kb.bK', 'KbbbK', '.KKK.'];
/** Painted once when the ground is baked: run-off band, tyre walls on the outside of the bends, sand trap, signs, crowd. */
export function paintCircuit(chunks: HTMLCanvasElement[], cols: number, CS: number) {
  const track = circuitTrack();
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < track.n; i++) {
    x0 = Math.min(x0, track.xs[i]);
    x1 = Math.max(x1, track.xs[i]);
    y0 = Math.min(y0, track.ys[i]);
    y1 = Math.max(y1, track.ys[i]);
  }
  const M = track.wall + 22;
  const ox = Math.floor(x0 - M);
  const oy = Math.floor(y0 - M);
  const W = Math.ceil(x1 + M) - ox;
  const H = Math.ceil(y1 + M) - oy;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const px = (x: number, y: number, ch: string, a = 1) => {
    g.globalAlpha = a;
    g.fillStyle = PAL[ch];
    g.fillRect(Math.round(x - ox), Math.round(y - oy), 1, 1);
  };
  const rect = (x: number, y: number, w: number, h: number, ch: string, a = 1) => {
    g.globalAlpha = a;
    g.fillStyle = PAL[ch];
    g.fillRect(Math.round(x - ox), Math.round(y - oy), w, h);
  };
  const tmp = { x: 0, y: 0, h: 0, tx: 0, ty: 0 };

  // ---- run-off band: trampled, darker grass between the kerb and the wall, with sparse ochre.
  // Walked along the centreline (cheap), not tested per pixel.
  for (let s = 0; s < track.L; s += 0.5)
    for (const side of [-1, 1])
      for (let d = KART_HALF + 0.5; d < KART_HALF + GRASS_BAND; d += 1) {
        posAt(track, s, side * d, tmp);
        const wx = Math.round(tmp.x);
        const wy = Math.round(tmp.y);
        const q = bayer(wx, wy);
        if (d < KART_HALF + 4) {
          if (q < 0.34) px(wx, wy, 'g', 0.9);
          else if (q > 0.93) px(wx, wy, 'L', 0.7);
        } else if (q < 0.22) px(wx, wy, 'g', 0.7);
      }

  // ---- turn direction per sample (+ = right / clockwise on screen)
  const L = track.L;
  const turn = (s: number) => {
    posAt(track, s - 16, 0, tmp);
    const ax = tmp.tx;
    const ay = tmp.ty;
    posAt(track, s + 16, 0, tmp);
    return Math.asin(Math.max(-1, Math.min(1, ax * tmp.ty - ay * tmp.tx)));
  };
  const hard = (s: number) => Math.abs(turn(s)) > 0.3;

  // ---- sand trap on the outside of the hairpin exit (matches track.sand)
  for (const z of track.sand)
    for (let s = z.s0; s <= z.s1; s += 1) {
      for (let dd = track.half + 1; dd < track.wall - 3; dd += 1) {
        posAt(track, s, z.side * dd, tmp);
        const wx = Math.round(tmp.x);
        const wy = Math.round(tmp.y);
        const q = bayer(wx, wy);
        px(wx, wy, q < 0.5 ? 't' : 'y');
        if ((wx + wy * 2) % 7 === 0) px(wx, wy, 's');
      }
    }

  // ---- tyre walls: two staggered rows on the outside of every tight bend
  const dropTyre = (cx: number, cy: number, ch: 'b' | 'r' | 'w') => {
    const body = ch === 'b' ? '#' : ch === 'r' ? '3' : 'M';
    const hi = ch === 'b' ? '$' : ch === 'r' ? '4' : 'I';
    rect(cx - 1, cy - 1, 6, 6, 'K', 0.28); // shadow, down-right
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 5; i++) {
        const c = TYRE[j][i];
        if (c === '.') continue;
        px(cx - 2 + i, cy - 2 + j, c === 'K' ? 'K' : c === 'n' ? hi : body);
      }
    px(cx, cy, 'K');
  };
  let k = 0;
  for (let s = 0; s < L; s += 4.6) {
    if (!hard(s)) continue;
    const tn = turn(s);
    const side = tn > 0 ? -1 : 1; // outside of the bend
    for (const [dist, off] of [[track.wall - 3, 0], [track.wall + 1.5, 2.3]] as const) {
      posAt(track, s + off, side * dist, tmp);
      const c = Math.floor((k + (off ? 1 : 0)) / 2) % 3;
      dropTyre(tmp.x, tmp.y, c === 0 ? 'b' : c === 1 ? 'r' : 'w');
    }
    k++;
  }

  // ---- signs: chevrons around the hairpin apex (outside), 3 / 2 / 1 braking boards on the approach
  const apexS = apexOfHairpin(track);
  const board = (cx: number, cy: number, body: string, draw: (x: number, y: number) => void) => {
    rect(cx - 4, cy - 1, 9, 2, 'K', 0.25);
    rect(cx - 5, cy - 11, 10, 9, 'K');
    rect(cx - 4, cy - 10, 8, 7, body);
    draw(cx - 4, cy - 10);
    rect(cx - 4, cy - 2, 1, 3, 'd');
    rect(cx + 3, cy - 2, 1, 3, 'd');
  };
  for (const ds of [-34, 0, 34]) {
    posAt(track, apexS + ds, -(track.wall + 9), tmp);
    board(Math.round(tmp.x), Math.round(tmp.y), 'I', (bx, by) => {
      for (let j = 0; j < 3; j++) {
        rect(bx + 1 + j, by + 1 + j, 3, 1, '3');
        rect(bx + 1 + j, by + 5 - j, 3, 1, '3');
      }
    });
  }
  for (let n = 3; n >= 1; n--) {
    posAt(track, apexS - 70 - (n - 1) * 34 - 12, -(track.half + 14), tmp);
    board(Math.round(tmp.x), Math.round(tmp.y), 'I', (bx, by) => {
      for (let j = 0; j < n; j++) rect(bx + 2 + j * 2, by + 1, 1, 7, '3');
      rect(bx + 1, by, 6, 1, 'K');
    });
  }

  // ---- start grid boxes (behind the line) and a crowd on the grandstand benches
  for (const [ds, v] of [[-22, -9], [-22, 9], [-46, -9], [-46, 9]] as const) {
    posAt(track, L + ds, v, tmp);
    rect(tmp.x - 7, tmp.y - 4, 14, 1, 'I', 0.55);
    rect(tmp.x - 7, tmp.y + 4, 14, 1, 'I', 0.55);
    rect(tmp.x - 7, tmp.y - 4, 1, 9, 'I', 0.55);
  }
  const shirts = ['4', '9', '5', 'U', 'P', 'X', 'I', 'r'];
  const hairs = ['K', 'd', 'D', 'A', 'k'];
  let h = 7;
  const hr = () => ((h = (Math.imul(h, 1103515245) + 12345) >>> 0) / 4294967296);
  for (const [bx, by] of [[18.8, 51.2], [21.2, 51.2], [23.6, 51.2], [20, 50.2], [22.4, 50.2]]) {
    for (let p = 0; p < 4; p++) {
      if (hr() < 0.15) continue;
      const x = bx * TILE - 9 + p * 6 + Math.round(hr() * 2);
      const y = by * TILE - 19;
      rect(x, y + 4, 4, 5, shirts[Math.floor(hr() * shirts.length)]);
      rect(x, y + 4, 4, 1, 'K', 0.35);
      rect(x, y, 4, 4, '7');
      rect(x, y, 4, 1, hairs[Math.floor(hr() * hairs.length)]);
      if (hr() < 0.3) rect(x - 1, y + 3, 1, 3, '7'); // a raised arm
    }
  }

  // ---- composite into the ground chunks
  for (let i = 0; i < chunks.length; i++) {
    const cx = (i % cols) * CS;
    const cy = Math.floor(i / cols) * CS;
    if (cx + CS <= ox || cy + CS <= oy || cx >= ox + W || cy >= oy + H) continue;
    chunks[i].getContext('2d')!.drawImage(cv, ox - cx, oy - cy);
  }
}

let circuit: Track | null = null;
/** The circuit's physics track (also used by the ground painter), with the sand zone set. */
export function circuitTrack(): Track {
  if (!circuit) {
    circuit = buildTrack(kartCentreline(), KART_HALF);
    const a = apexOfHairpin(circuit);
    circuit.sand = [{ s0: a + 70, s1: a + 150, side: -1 }];
  }
  return circuit;
}

/** Arc length of the sharpest right-hand bend (the east hairpin). */
function apexOfHairpin(track: Track) {
  const pr = newProj();
  const c = kartCentreline();
  let best = 0;
  let bi = 0;
  // the hairpin's apex is where the heading is south: the east-most point of the loop
  for (let i = 0; i < c.length; i++) if (c[i].x > best) {
    best = c[i].x;
    bi = i;
  }
  project(track, c[bi].x, c[bi].y, -1, pr);
  return pr.s;
}
