import { bayer, rgb } from '../../px';
import type { CarSpec } from './cars';

/**
 * Pure kart renderer (no DOM). A kart is a small voxel model (8 slices, 1 px apart) baked by sprite stacking:
 * every slice is rotated to the heading by an inverse nearest-neighbour map and drawn one pixel higher than the
 * one below, which gives the three-quarter-overhead look of the rest of the town. The front wheels are separate
 * parts so they can turn. buildModel() turns a CarSpec into slices; renderCarRGBA() produces one frame of pixels.
 */

export const HEADINGS = 32;
export const SW = 26;
export const SH = 34;
export const CX = 13;
export const CY = 21;
export const U0 = -9;
export const NU = 19;
export const V0 = -6;
export const NV = 13;
export const LAYERS = 8;
export const STEER_ANGLE = 0.42;

export type Model = { body: Uint8Array[]; wheel: Uint8Array[]; wu: number; wv: number; lo: number; hi: number };
const code = (c: string) => c.charCodeAt(0);

export function buildModel(s: CarSpec, roll: number): Model {
  const [r1, r2, r3] = s.ramp;
  const ac = s.accent;
  const { rear, half } = s;
  const body: Uint8Array[] = [];
  for (let z = 0; z < LAYERS; z++) body.push(new Uint8Array(NU * NV));
  const put = (z: number, u: number, v: number, ch: string) => {
    if (z < 0 || z >= LAYERS || u < U0 || u >= U0 + NU || v < V0 || v >= V0 + NV) return;
    body[z][(v - V0) * NU + (u - U0)] = code(ch);
  };
  const rect = (z: number, u0: number, u1: number, v0: number, v1: number, ch: string) => {
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) put(z, u, v, ch);
  };
  const sym = (z: number, u0: number, u1: number, v: number, ch: string) => {
    rect(z, u0, u1, -v, -v, ch);
    rect(z, u0, u1, v, v, ch);
  };

  const bodyFront = s.noseU + 1;
  let tip = bodyFront;
  for (const n of s.nose) tip = Math.max(tip, n[1]);
  const tipHalf = s.nose.length ? s.nose[s.nose.length - 1][2] : half;
  const hwAt = (u: number) => {
    for (const n of s.nose) if (u >= n[0] && u <= n[1]) return n[2];
    return half;
  };
  const du = rear + 4; // seat-back
  const cover = s.cover ?? 'n';
  const mark = s.wingMark ?? 'M';

  // chassis footprint
  const foot = (z: number, ch: string) => {
    rect(z, rear, bodyFront, -half, half, ch);
    for (const n of s.nose) rect(z, n[0], n[1], -n[2], n[2], ch);
  };
  foot(0, 'n');
  foot(1, r1);
  foot(2, r2);

  // axles
  rect(0, Math.round((s.rw.u0 + s.rw.u1) / 2), Math.round((s.rw.u0 + s.rw.u1) / 2), -s.rw.v0, s.rw.v0, 'K');
  rect(0, s.fw.u, s.fw.u, -(s.fw.v - 1), s.fw.v - 1, 'K');

  // top deck: lit nose with a shadowed rim, side pods and a dark seat well, engine cover
  for (let u = s.noseU; u <= tip; u++) {
    const hw = hwAt(u);
    const lit = u <= bodyFront ? half - 1 : hw;
    for (let v = -hw; v <= hw; v++) put(3, u, v, Math.abs(v) <= lit ? r3 : r2);
  }
  for (let u = du; u < s.noseU; u++) for (let v = -half; v <= half; v++) put(3, u, v, Math.abs(v) <= 1 ? 'd' : r2);
  rect(3, rear, du - 1, -(half - 1), half - 1, cover);
  if (s.rim) sym(3, s.noseU, s.noseU + 3, half, r2);
  rect(4, rear + 1, rear + 2, -1, 1, 'N');

  // wagons: raised walls and a tailgate
  if (s.tall) {
    sym(4, rear, bodyFront, half, r2);
    rect(4, rear, rear, -half, half, r1);
    rect(3, rear, rear, -half, half, r1);
  }

  // livery stripe on nose and engine cover
  const coverV = half - 1;
  switch (s.stripe) {
    case 'centre':
      for (let u = s.noseU; u <= tip; u++) put(3, u, 0, ac);
      for (let u = rear; u < du; u++) put(3, u, 0, ac);
      break;
    case 'twin':
      for (let u = s.noseU; u <= tip; u++) if (hwAt(u) >= 1) sym(3, u, u, 1, ac);
      for (let u = rear; u < du; u++) if (coverV >= 1) sym(3, u, u, 1, ac);
      break;
    case 'side':
      for (let u = rear; u <= bodyFront; u++) sym(2, u, u, half, ac);
      for (const n of s.nose) sym(2, n[0], n[1], n[2], ac);
      break;
    case 'chevron':
      for (let k = 0; k < 3; k++) {
        const v = Math.max(0, half - 1 - k);
        if (v === 0) put(3, s.noseU + k, 0, ac);
        else sym(3, s.noseU + k, s.noseU + k, v, ac);
      }
      break;
    case 'band': {
      const u = s.noseU + 1;
      const lit = u <= bodyFront ? half - 1 : hwAt(u);
      rect(3, u, u, -lit, lit, ac);
      rect(3, rear + 1, rear + 1, -coverV, coverV, ac);
      break;
    }
    default:
      break;
  }

  // number plate: two rows of three, '.' = background
  const pl = s.plate;
  rect(3, pl.u, pl.u + 1, -1, 1, pl.bg);
  for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) if (pl.rows[k][i] !== '.') put(3, pl.u + k, i - 1, pl.rows[k][i]);

  // headlights
  if (s.lights === 'single' || (s.lights === 'twin' && tipHalf === 0)) put(2, tip, 0, 'y');
  else if (s.lights === 'twin') sym(2, tip, tip, tipHalf, 'y');

  // exhausts poking out of the back
  const pu0 = Math.max(U0, rear - 2);
  const pu1 = rear - 1;
  switch (s.exhaust) {
    case 'twin':
      sym(2, pu0, pu1, half - 1, 'N');
      sym(2, pu0, pu0, half - 1, 'K');
      break;
    case 'single':
      rect(2, pu0, pu1, 0, 0, 'N');
      rect(1, pu0, pu1, 0, 0, 'N');
      put(2, pu0, 0, 'K');
      break;
    case 'quad':
      sym(2, pu0, pu1, half - 1, 'N');
      sym(2, pu0, pu0, half - 1, 'K');
      sym(1, pu0, pu1, 1, 'N');
      sym(1, pu0, pu0, 1, 'K');
      break;
    case 'stack':
      for (let z = 3; z <= 5; z++) sym(z, rear + 1, rear + 1, half, 'N');
      sym(5, rear + 1, rear + 1, half, 'M');
      sym(6, rear + 1, rear + 1, half, 'K');
      break;
    case 'side':
      sym(0, du, s.noseU - 1, half + 1, 'K');
      sym(1, du, s.noseU - 1, half + 1, 'N');
      sym(1, s.noseU - 1, s.noseU - 1, half + 1, 'M');
      break;
    default:
      break;
  }

  // seat back, driver (overalls, arms to the wheel), steering wheel
  const [suit, suit2] = s.suit;
  const arm = Math.min(half, 3);
  rect(4, du, du, -2, 2, r1);
  rect(4, du + 1, du + 3, -2, 2, suit);
  sym(4, du + 4, du + 5, arm, suit);
  rect(4, du + 5, du + 5, -2, 2, 'n');
  rect(5, du + 1, du + 3, -2, 2, suit2);
  // helmet: hair at the back, shell, visor to the front
  rect(5, du, du, -1, 1, 'd');
  rect(6, du + 1, du + 4, -2, 2, s.helmet[0]);
  rect(7, du + 2, du + 3, -1, 1, s.helmet[1]);
  rect(6, du + 5, du + 5, -1, 1, 'S');

  // cockpit furniture
  switch (s.cockpit) {
    case 'hoop':
      sym(3, du - 1, du - 1, 2, 'N');
      sym(4, du - 1, du - 1, 2, 'N');
      sym(5, du - 1, du - 1, 2, 'N');
      sym(6, du - 1, du - 1, 2, 'N');
      rect(7, du - 1, du - 1, -2, 2, 'N');
      put(7, du - 1, 0, 'M');
      break;
    case 'halo':
      sym(7, du + 2, du + 6, 2, 'N');
      rect(7, du + 6, du + 6, -2, 2, 'N');
      for (let z = 4; z <= 6; z++) put(z, du + 6, 0, 'N');
      break;
    case 'screen': {
      const u = du + 6;
      const w = Math.max(1, half - 1);
      rect(4, u, u, -w, w, 'S');
      rect(5, u, u, -w, w, 'S');
      sym(4, u, u, w + 1, 'N');
      sym(5, u, u, w + 1, 'N');
      rect(6, u, u, -(w + 1), w + 1, 'N');
      break;
    }
    default:
      break;
  }

  // rear wing: posts, plates, endplates (the livery shows on the lit top)
  const wh = s.wingHalf ?? 5;
  const wu0 = Math.max(U0, rear - 2);
  const wu1 = rear;
  switch (s.wing) {
    case 'high':
      sym(3, rear - 1, rear - 1, wh - 2, 'n');
      sym(4, rear - 1, rear - 1, wh - 2, 'n');
      rect(5, wu0, wu1, -wh, wh, r1);
      rect(6, wu0, wu1, -wh, wh, r3);
      rect(6, rear - 1, rear - 1, -1, 1, mark);
      sym(7, wu0, wu1, wh, r1);
      break;
    case 'twin':
      sym(3, rear - 1, rear - 1, wh - 2, 'n');
      sym(4, rear - 1, rear - 1, wh - 2, 'n');
      sym(5, rear - 1, rear - 1, wh - 2, 'n');
      rect(4, wu0, wu1, -wh, wh, r1);
      rect(5, wu0, wu0, -wh, wh, r2);
      rect(6, wu0, wu1, -wh, wh, r3);
      rect(6, rear - 1, rear - 1, -1, 1, mark);
      sym(5, wu0, wu1, wh, r1);
      sym(6, wu0, wu1, wh, ac);
      break;
    case 'plate':
      sym(3, rear - 1, rear - 1, wh - 1, 'n');
      rect(4, wu0, rear - 1, -wh, wh, r1);
      rect(5, wu0, rear - 1, -wh, wh, r3);
      rect(5, rear - 1, rear - 1, -1, 1, mark);
      sym(5, wu0, rear - 1, wh, r1);
      break;
    case 'duck':
      rect(4, rear - 1, rear, -half, half, r1);
      rect(5, rear - 1, rear - 1, -half, half, r3);
      rect(5, rear - 1, rear - 1, -1, 1, mark);
      sym(4, rear - 2, rear - 2, half, 'K');
      break;
    default:
      break;
  }

  // front wing and bull bar sit just ahead of the nose
  const fu = Math.min(U0 + NU - 1, tip + 1);
  if (s.fwing > 0) {
    rect(0, fu, fu, -s.fwing, s.fwing, 'n');
    rect(1, fu, fu, -s.fwing, s.fwing, ac);
    sym(2, fu, fu, s.fwing, r1);
    rect(2, fu, fu, 0, 0, r3);
  }

  // extras
  switch (s.extra) {
    case 'lantern': {
      const u = rear + 2;
      for (let z = 3; z <= 5; z++) put(z, u, -half, 'd');
      put(6, u, -half, 'e');
      put(7, u, -half, 'E');
      break;
    }
    case 'pennant': {
      const u = rear + 2;
      for (let z = 4; z <= 7; z++) put(z, u, 0, 'N');
      put(7, u - 1, 0, ac);
      put(7, u - 2, 0, ac);
      put(6, u - 1, 0, ac);
      break;
    }
    case 'fin':
      for (let z = 4; z <= 6; z++) rect(z, rear + 1, rear + 1, 0, 0, z === 6 ? ac : r3);
      put(4, rear + 2, 0, r3);
      put(5, rear + 2, 0, r2);
      break;
    case 'scoop':
      rect(4, s.noseU + 1, s.noseU + 2, -1, 1, r2);
      rect(4, s.noseU + 2, s.noseU + 2, -1, 1, 'K');
      rect(5, s.noseU + 1, s.noseU + 1, -1, 1, 'N');
      break;
    case 'hump':
      rect(4, rear, du - 1, -(half - 1), half - 1, ac);
      rect(5, rear + 1, du - 2, -1, 1, 'N');
      rect(4, rear + 1, rear + 2, -1, 1, 'K');
      break;
    case 'bullbar': {
      const u = fu;
      rect(1, u, u, -(tipHalf + 1), tipHalf + 1, 'N');
      sym(0, u, u, tipHalf + 1, 'K');
      break;
    }
    case 'crate':
      rect(4, rear + 1, du - 2, -2, 2, 'l');
      rect(5, rear + 1, du - 2, -2, 2, 'L');
      rect(5, rear + 1, du - 2, 0, 0, 'i');
      sym(3, rear, rear, half, 'd');
      // chunky bull bar on the nose
      rect(1, fu, fu, -(tipHalf + 1), tipHalf + 1, 'N');
      sym(0, fu, fu, tipHalf + 1, 'K');
      rect(2, fu, fu, -(tipHalf + 1), -(tipHalf + 1), 'N');
      rect(2, fu, fu, tipHalf + 1, tipHalf + 1, 'N');
      break;
    case 'mailbox':
      rect(4, rear + 1, du - 1, -2, 2, '3');
      rect(5, rear + 1, du - 1, -2, 2, '4');
      rect(5, rear + 2, rear + 2, -1, 1, 'K');
      rect(4, rear + 1, du - 1, 0, 0, ac);
      break;
    default:
      break;
  }

  // rear wheels: tread alternates with the roll frame; the top carries a hub in the livery colour
  const rw = s.rw;
  for (const side of [-1, 1]) {
    for (let z = 0; z < rw.h; z++)
      for (let k = 0; k < rw.w; k++)
        for (let u = rw.u0; u <= rw.u1; u++) {
          const tread = (u + roll) % 2 === 0;
          put(z, u, side * (rw.v0 + k), z === 0 ? 'K' : tread ? 'k' : 'K');
        }
    if (s.hub) put(rw.h - 1, Math.round((rw.u0 + rw.u1) / 2), side * (rw.v0 + (rw.w >> 1)), s.hub);
  }

  // front wheel part: centred on its own pivot, 3 wide
  const lo = s.fw.len === 3 ? -1 : -2;
  const hi = s.fw.len === 5 ? 2 : 1;
  const wheel: Uint8Array[] = [];
  for (let z = 0; z < s.fw.h; z++) {
    const g = new Uint8Array(5 * 5);
    for (let v = -1; v <= 1; v++)
      for (let u = lo; u <= hi; u++) {
        const tread = (u + roll) % 2 === 0;
        let ch = z === 0 ? 'K' : tread ? 'k' : 'K';
        if (z === s.fw.h - 1 && s.hub && u === 0 && v === 0) ch = s.hub;
        g[(v + 2) * 5 + (u + 2)] = code(ch);
      }
    wheel.push(g);
  }
  return { body, wheel, wu: s.fw.u, wv: s.fw.v, lo, hi };
}

const models = new Map<string, Model>();
function modelFor(spec: CarSpec, roll: 0 | 1): Model {
  const key = `${spec.id}:${roll}`;
  let m = models.get(key);
  if (!m) {
    m = buildModel(spec, roll);
    models.set(key, m);
  }
  return m;
}

const rgbCache = new Map<number, [number, number, number]>();
const rgbOf = (c: number) => {
  let v = rgbCache.get(c);
  if (!v) {
    v = rgb(String.fromCharCode(c));
    rgbCache.set(c, v);
  }
  return v;
};

/** Pure renderer (no DOM): RGBA pixels (SW x SH) of one frame of a car at a heading index. */
export function renderCarRGBA(spec: CarSpec, idx: number, steerFrame: 0 | 1 | 2, roll: 0 | 1): Uint8ClampedArray {
  const m = modelFor(spec, roll);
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
        // front wheels
        if (!ch && z < m.wheel.length) {
          for (const side of [-1, 1]) {
            const du = dx * ca + dy * sa - m.wu;
            const dv = -dx * sa + dy * ca - side * m.wv;
            const wu = Math.round(du * cd + dv * sd);
            const wv = Math.round(-du * sd + dv * cd);
            if (wu >= m.lo && wu <= m.hi && wv >= -1 && wv <= 1) {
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
  const out = new Uint8ClampedArray(SW * SH * 4);
  const put = (x: number, y: number, c: number, alpha = 255) => {
    const col = rgbOf(c);
    const o = (y * SW + x) * 4;
    out[o] = col[0];
    out[o + 1] = col[1];
    out[o + 2] = col[2];
    out[o + 3] = alpha;
  };
  const K = code('K');
  // dithered offset shadow (down-right, checker pattern at ~60% alpha)
  for (let y = 0; y < SH; y++)
    for (let x = 0; x < SW; x++) {
      const sx = x - 2;
      const sy = y - 3;
      if (sx >= 0 && sy >= 0 && foot[sy * SW + sx] && bayer(x, y) < 0.56) put(x, y, K, 82);
    }
  // body
  for (let y = 0; y < SH; y++)
    for (let x = 0; x < SW; x++) {
      const c = buf[y * SW + x];
      if (c) put(x, y, c);
    }
  // warm outline around the whole silhouette (never pure black)
  for (let y = 0; y < SH; y++)
    for (let x = 0; x < SW; x++) {
      if (buf[y * SW + x]) continue;
      const nb =
        (x > 0 && buf[y * SW + x - 1]) || (x < SW - 1 && buf[y * SW + x + 1]) || (y > 0 && buf[(y - 1) * SW + x]) || (y < SH - 1 && buf[(y + 1) * SW + x]);
      if (nb) put(x, y, K);
    }
  return out;
}
