import { bayer, compile, PAL, rgb, rng, type Sprite } from '../px';
import { castShadow, type Lobe } from './shade';
import type { Anchored, Anim } from './types';

/**
 * Nature kit: trees (round, blossom, fruit, conifer), bushes, hedges, rocks, stepping stones,
 * flower beds, tall grass, reeds, lily pads, flowers, tufts and pebbles.
 * Owner: nature art agent. Rules: docs/art-bible.md (sun top-left, warm dark outlines, cloud-lobed
 * foliage with creases, soft shadows down-right). Original art only.
 */

export type TreeKind = 'round' | 'blossom' | 'fruit' | 'conifer';

type Ramp4 = readonly [string, string, string, string]; // dark -> light

// ---------------------------------------------------------------- helpers

function hash(x: number, y: number, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vn(x: number, y: number, s = 0) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf);
  const sy = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, s);
  const b = hash(xi + 1, yi, s);
  const c = hash(xi, yi + 1, s);
  const d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Rasterise a char function (null = transparent) into a sprite with one ImageData write. */
function raster(w: number, h: number, fn: (x: number, y: number) => string | null): Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const ch = fn(x, y);
      if (!ch) continue;
      const [r, g, b] = rgb(ch);
      const i = (y * w + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return { canvas, w, h };
}

function compose(w: number, h: number, parts: { s: Sprite; x: number; y: number }[]): Sprite {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  for (const p of parts) g.drawImage(p.s.canvas, p.x, p.y);
  return { canvas: c, w, h };
}

/** Bake a soft translucent cast shadow (down-right) under a sprite; the anchor stays at the foot. */
function shadowed(a: Anchored, rx: number, ry = 2, dx = 2, alpha = 0.24): Anchored {
  const padR = Math.max(0, Math.ceil(a.ax + dx + rx - a.sprite.w) + 1);
  const padB = Math.max(0, Math.ceil(a.ay + ry - a.sprite.h) + 2);
  const c = document.createElement('canvas');
  c.width = a.sprite.w + padR;
  c.height = a.sprite.h + padB;
  const g = c.getContext('2d')!;
  castShadow(g, a.ax + dx, a.ay, rx, ry, alpha);
  g.drawImage(a.sprite.canvas, 0, 0);
  return { sprite: { canvas: c, w: c.width, h: c.height }, ax: a.ax, ay: a.ay };
}

// Light from the top-left, slightly towards the viewer.
const LV = (() => {
  const v = [-0.5, -0.62, 0.6];
  const n = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / n, v[1] / n, v[2] / n] as const;
})();

const dome = (dx: number, dy: number) => {
  const dz = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
  return dx * LV[0] + dy * LV[1] + dz * LV[2];
};

// ---------------------------------------------------------------- cloud-lobed foliage

type LobeStyle = {
  ramp: Ramp4;
  outline: string;
  /** shadow line under a lobe's lower/right edge where it overlaps the lobe behind */
  crease: string;
  seed: number;
  /** extra darkening of the lower canopy (underside) */
  under?: number;
  /** lighten (+) / darken (-) overall */
  bias?: number;
  /** override per pixel: x, y, band (0..3) */
  extra?: (x: number, y: number, band: number) => string | null;
};

/**
 * Render a union of lobes in draw order (later lobes sit in front). Each lobe is shaded as a small dome
 * and the whole canopy as a big one; a crease marks where a front lobe overlaps the one behind it.
 */
function lobeSprite(w: number, h: number, list: readonly Lobe[], st: LobeStyle): { sprite: Sprite; band: Int8Array; win: Int16Array } {
  const win = new Int16Array(w * h).fill(-1);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      for (let i = list.length - 1; i >= 0; i--) {
        const l = list[i];
        if ((x + 0.5 - l.x) ** 2 + (y + 0.5 - l.y) ** 2 <= l.r * l.r) {
          win[y * w + x] = i;
          break;
        }
      }
    }
  const W = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : win[y * w + x]);
  // Canopy bounds for the big-dome term.
  let x0 = w,
    x1 = 0,
    y0 = h,
    y1 = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (win[y * w + x] >= 0) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  const gcx = (x0 + x1 + 1) / 2;
  const gcy = (y0 + y1 + 1) / 2;
  const grx = Math.max(1, (x1 - x0 + 1) / 2);
  const gry = Math.max(1, (y1 - y0 + 1) / 2);
  const band = new Int8Array(w * h).fill(-1);
  const [r0, r1, r2, r3] = st.ramp;
  const s = st.seed;
  const sprite = raster(w, h, (x, y) => {
    const i = W(x, y);
    if (i < 0) return null;
    if (W(x - 1, y) < 0 || W(x + 1, y) < 0 || W(x, y - 1) < 0 || W(x, y + 1) < 0) {
      band[y * w + x] = 0;
      return st.outline;
    }
    const l = list[i];
    const local = dome((x + 0.5 - l.x) / l.r, (y + 0.5 - l.y) / l.r);
    const gx = (x + 0.5 - gcx) / grx;
    const gy = (y + 0.5 - gcy) / gry;
    const glob = dome(Math.max(-1, Math.min(1, gx)) * 0.85, Math.max(-1, Math.min(1, gy)) * 0.85);
    let lit = local * 0.5 + glob * 0.5 + (st.bias ?? 0);
    lit -= (st.under ?? 0.35) * Math.max(0, gy - 0.35);
    // Leafy clumping: small-scale value noise breaks band edges into clusters, not single pixels.
    lit += (vn(x / 2.3, y / 2.3, s) - 0.5) * 0.3;
    // Crease: a lobe in front ends just above / left of this pixel.
    const up = W(x, y - 1);
    const lf = W(x - 1, y);
    const up2 = W(x, y - 2);
    if ((up > i && list[up].y < l.y + l.r * 0.2) || (lf > i && list[lf].x < l.x && list[lf].y <= l.y + 1)) {
      band[y * w + x] = 0;
      return st.crease;
    }
    if (up2 > i && list[up2].y < l.y) lit -= 0.35;
    // Just above a clump that sits in front: the back clump's shaded underside separates them.
    const dn = W(x, y + 1);
    if (dn > i && list[dn].y > l.y) lit -= 0.4;
    let b = lit > 0.6 ? 3 : lit > 0.3 ? 2 : lit > -0.02 ? 1 : 0;
    // Soft transitions only at band edges.
    if (b < 3 && lit > [0.25, 0.27, 0.55][b] && bayer(x, y) > 0.8) b++;
    band[y * w + x] = b;
    const ex = st.extra?.(x, y, b);
    if (ex) return ex;
    return [r0, r1, r2, r3][b];
  });
  return { sprite, band, win };
}

/** Rich cloud canopy: one body, an outer ring of clumps, inner clumps in front (more toward the top-left). */
function roundLobes(w: number, h: number, seed: number): Lobe[] {
  const R = rng(seed * 13 + 5);
  const m = Math.min(w, h);
  const cx = w / 2;
  const cy = h / 2;
  const body: Lobe[] = [
    { x: cx, y: cy + 1, r: m * 0.38 },
    { x: cx - w * 0.15, y: cy + 2, r: m * 0.3 },
    { x: cx + w * 0.15, y: cy + 2, r: m * 0.3 },
  ];
  const ring: Lobe[] = [];
  const count = 10 + Math.floor(R() * 3);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + R() * 0.35;
    const r = m * (0.17 + R() * 0.07);
    const ex = w / 2 - r - 0.5;
    const ey = h / 2 - r - 0.5;
    ring.push({ x: cx + Math.cos(a) * ex, y: cy + Math.sin(a) * ey * (Math.sin(a) > 0 ? 0.95 : 1), r });
  }
  const inner: Lobe[] = [];
  const ic = 4 + Math.floor(R() * 3);
  for (let i = 0; i < ic; i++) {
    const a = (i / ic) * Math.PI * 2 + R();
    const d = 0.18 + R() * 0.22;
    inner.push({ x: cx + Math.cos(a) * w * d - w * 0.04, y: cy + Math.sin(a) * h * d * 0.9 - h * 0.08, r: m * (0.15 + R() * 0.06) });
  }
  ring.sort((p, q) => q.y - p.y);
  inner.sort((p, q) => q.y - p.y);
  return [...body, ...ring, ...inner];
}

// ---------------------------------------------------------------- trees

const SIZES: Record<TreeKind, [number, number, number][]> = {
  // crown w, crown h, trunk h  (three size variants per kind)
  round: [
    [34, 30, 12],
    [40, 34, 14],
    [44, 38, 15],
  ],
  blossom: [
    [38, 32, 13],
    [42, 34, 14],
    [44, 36, 14],
  ],
  fruit: [
    [32, 28, 11],
    [34, 30, 12],
    [36, 31, 12],
  ],
  conifer: [
    [24, 40, 9],
    [28, 44, 10],
    [32, 50, 10],
  ],
};

const FOLIAGE: Ramp4 = ['f', 'F', 'j', 'J'];
const FOLIAGE_YELLOW: Ramp4 = ['g', 'G', 'h', 'H'];
const BLOSSOM: Ramp4 = ['p', 'P', 'q', 'Q'];

function trunk(th: number, seed: number): Sprite {
  const w = 11;
  const c = w / 2;
  const tw = 2.6;
  const inside = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= th) return false;
    let half = tw;
    if (y >= th - 4) half += (y - (th - 4) + 1) * 0.55;
    // Two small roots on the last rows.
    const d = x + 0.5 - c;
    if (y >= th - 2 && Math.abs(Math.abs(d) - (half + 0.6)) < 1.1) return true;
    return Math.abs(d) <= half;
  };
  return raster(w, th, (x, y) => {
    if (!inside(x, y)) return null;
    if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y + 1) || y === th - 1) return 'K';
    const d = x + 0.5 - c;
    // Canopy shade on the upper trunk.
    if (y < 5) return d < -1 ? 'D' : 'd';
    if (d < -1.2) return 'l';
    if (d > 1) return 'd';
    if (hash(x, y >> 1, seed) < 0.18) return 'd';
    return 'D';
  });
}

function crownSprite(kind: TreeKind, variant: number, cw: number, ch: number, sway: number): Sprite {
  if (kind === 'conifer') return coniferSprite(cw, ch, variant, sway);
  const base = roundLobes(cw, ch, variant + (kind === 'blossom' ? 40 : kind === 'fruit' ? 80 : 0));
  const list: Lobe[] = base.map((l) => ({ ...l, x: l.x + sway * Math.max(0, 1 - l.y / ch) }));
  const ramp: Ramp4 = kind === 'blossom' ? BLOSSOM : kind === 'round' && variant === 4 ? FOLIAGE_YELLOW : FOLIAGE;
  const blossom = kind === 'blossom';
  const st: LobeStyle = {
    ramp,
    outline: blossom ? 'p' : 'O',
    crease: blossom ? 'p' : ramp === FOLIAGE_YELLOW ? 'g' : 'f',
    seed: variant * 7 + 1,
    under: 0.4,
    bias: blossom ? 0.06 : 0,
    extra: blossom
      ? (x, y, b) => (b === 3 && hash(x, y, 9) < 0.06 ? 'W' : b === 1 && hash(x, y, 5) < 0.05 ? 'q' : null)
      : (x, y, b) => (b === 2 && hash(x, y, 3) < 0.03 ? ramp[1] : null),
  };
  const { sprite, band, win } = lobeSprite(cw, ch, list, st);
  if (kind !== 'fruit') return sprite;
  // Readable fruit: 2x2 blobs with a dark lower-right pixel and a leaf shadow under them.
  const R = rng(variant * 31 + 7);
  const FR: [string, string, string][] = [
    ['4', '3', '6'],
    ['5', 'a', '6'],
    ['r', 'o', '6'],
  ];
  const [fc, fd, fh] = FR[variant % FR.length];
  const g = sprite.canvas.getContext('2d')!;
  const spots: { x: number; y: number }[] = [];
  for (let tries = 0; tries < 400 && spots.length < 11; tries++) {
    const x = 2 + Math.floor(R() * (cw - 5));
    const y = 3 + Math.floor(R() * (ch * 0.82 - 3));
    let ok = true;
    for (let yy = 0; yy < 3 && ok; yy++)
      for (let xx = 0; xx < 2 && ok; xx++) {
        const k = (y + yy) * cw + x + xx;
        if (win[k] < 0 || band[k] < 1) ok = false;
      }
    if (!ok || spots.some((p) => Math.abs(p.x - x) < 5 && Math.abs(p.y - y) < 5)) continue;
    spots.push({ x, y });
  }
  const dot = (ch2: string, x: number, y: number) => {
    g.fillStyle = PAL[ch2];
    g.fillRect(x, y, 1, 1);
  };
  for (const p of spots) {
    dot(fc, p.x, p.y);
    dot(fc, p.x + 1, p.y);
    dot(fc, p.x, p.y + 1);
    dot(fd, p.x + 1, p.y + 1);
    dot('f', p.x + 1, p.y + 2);
    if (hash(p.x, p.y) < 0.6) dot(fh, p.x, p.y);
  }
  return sprite;
}

function coniferSprite(w: number, h: number, variant: number, sway: number): Sprite {
  const tiers = h > 46 ? 5 : 4;
  const cx = w / 2;
  const tier = Array.from({ length: tiers }, (_, i) => {
    const top = Math.round(i === 0 ? 0 : h * (0.07 + i * (0.84 / tiers)) - 2);
    const bot = i === tiers - 1 ? h - 1 : Math.round(h * (0.07 + (i + 1) * (0.84 / tiers)) + 4);
    const hw = (w / 2 - 1) * (0.42 + 0.58 * ((i + 1) / tiers));
    return { top, bot, hw };
  });
  const s = variant * 5 + 2;
  const off = (y: number) => sway * Math.max(0, 1 - y / h) * 1.2;
  const halfAt = (i: number, y: number) => {
    const t = tier[i];
    const v = (y - t.top) / Math.max(1, t.bot - t.top);
    return t.hw * (i === 0 ? 0.08 + 0.92 * v : 0.3 + 0.7 * v);
  };
  const inTier = (i: number, x: number, y: number) => {
    const t = tier[i];
    if (y < t.top || y > t.bot) return false;
    const d = x + 0.5 - cx - off(y);
    const half = halfAt(i, y);
    if (Math.abs(d) > half) return false;
    // Serrated, slightly drooping lower edge.
    const jag = 1.6 * Math.abs(Math.sin(d * 0.75 + i * 1.7)) + 1.2 * (1 - Math.abs(d) / Math.max(1, half));
    return y <= t.bot - jag + 1;
  };
  const winAt = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return -1;
    for (let i = 0; i < tiers; i++) if (inTier(i, x, y)) return i;
    return -1;
  };
  return raster(w, h, (x, y) => {
    const i = winAt(x, y);
    if (i < 0) return null;
    if (winAt(x - 1, y) < 0 || winAt(x + 1, y) < 0 || winAt(x, y - 1) < 0 || winAt(x, y + 1) < 0) return 'O';
    const up = winAt(x, y - 1);
    if (up >= 0 && up < i) return 'f';
    const up2 = winAt(x, y - 2);
    const t = tier[i];
    const u = (x + 0.5 - cx - off(y)) / Math.max(1, halfAt(i, y));
    const v = (y - t.top) / Math.max(1, t.bot - t.top);
    let lit = 0.62 - 0.55 * u - 0.3 * v - 0.06 * i + (vn(x / 2, y / 2, s) - 0.5) * 0.35;
    if (up2 >= 0 && up2 < i) lit -= 0.3;
    // Needle strokes: short diagonal light streaks on the lit side.
    if (u < 0.2 && (x + y * 2) % 5 === 0 && lit > 0.35) lit += 0.25;
    return lit > 0.78 ? 'J' : lit > 0.42 ? 'j' : lit > 0.08 ? 'F' : 'f';
  });
}

const treeCache = new Map<string, Anim>();

/** Tree with 2 sway frames. Anchor = base of the trunk. Six variants per kind (three sizes). */
export function tree(kind: TreeKind, seed: number): Anim {
  const variant = ((seed % 6) + 6) % 6;
  const key = `${kind}:${variant}`;
  const hit = treeCache.get(key);
  if (hit) return hit;
  const [cw, ch, th] = SIZES[kind][variant % 3];
  const t = trunk(th, variant);
  const W = cw + 2;
  const overlap = kind === 'conifer' ? 4 : 8;
  const H = ch - overlap + th;
  const frames: Anchored[] = [0, 1].map((sway) => {
    const c = crownSprite(kind, variant, cw, ch, sway);
    const s = compose(W, H, [
      { s: t, x: Math.floor(W / 2 - t.w / 2), y: H - th },
      { s: c, x: 1, y: 0 },
    ]);
    return { sprite: s, ax: Math.floor(W / 2), ay: H - 1 };
  });
  const anim = { frames, fps: 0.6 + (seed % 3) * 0.15 };
  treeCache.set(key, anim);
  return anim;
}

// ---------------------------------------------------------------- bushes, hedges

const memo = new Map<string, Anchored>();
const cached = (key: string, make: () => Anchored): Anchored => {
  let v = memo.get(key);
  if (!v) {
    v = make();
    memo.set(key, v);
  }
  return v;
};

function bushLobes(w: number, h: number, seed: number): Lobe[] {
  // A few big readable clumps: back row on top, front clumps overlapping them (later = in front).
  const R = rng(seed * 17 + 3);
  const j = () => (R() - 0.5) * 1.2;
  return [
    { x: w * 0.5 + j(), y: h * 0.42, r: h * 0.4 },
    { x: w * 0.27 + j(), y: h * 0.5, r: h * 0.34 },
    { x: w * 0.73 + j(), y: h * 0.48, r: h * 0.34 },
    { x: w * 0.3 + j(), y: h * 0.68, r: h * 0.32 },
    { x: w * 0.7 + j(), y: h * 0.68, r: h * 0.32 },
    { x: w * 0.5 + j(), y: h * 0.72, r: h * 0.3 },
  ];
}

export function bush(seed: number, blossom = false, bloom?: string): Anchored {
  return cached(`bush:${seed}:${blossom}:${bloom ?? ''}`, () => {
    const w = 18 + (seed % 3) * 3;
    const h = 14 + (seed % 2) * 2;
    const ramp = blossom ? BLOSSOM : seed % 5 === 3 ? FOLIAGE_YELLOW : FOLIAGE;
    const { sprite, band } = lobeSprite(w, h, bushLobes(w, h, seed), {
      ramp,
      outline: blossom ? 'p' : 'O',
      crease: blossom ? 'p' : ramp === FOLIAGE_YELLOW ? 'g' : 'f',
      seed: seed + 11,
      under: 0.65,
      bias: blossom ? -0.12 : -0.02,
    });
    if (bloom) {
      // Flowering bush: small 2-tone blooms on the lit side.
      const R = rng(seed + 99);
      const g = sprite.canvas.getContext('2d')!;
      const [pc, hc] = bloom.split('');
      for (let k = 0; k < 7; k++) {
        const x = 2 + Math.floor(R() * (w - 4));
        const y = 2 + Math.floor(R() * (h - 5));
        if (band[y * w + x] < 1 || band[y * w + x + 1] < 1) continue;
        g.fillStyle = PAL[pc];
        g.fillRect(x, y, 2, 1);
        g.fillRect(x, y + 1, 1, 1);
        g.fillStyle = PAL[hc ?? pc];
        g.fillRect(x, y, 1, 1);
      }
    }
    return shadowed({ sprite, ax: Math.floor(w / 2), ay: h - 2 }, Math.round(w * 0.45), 2, 2);
  });
}

/** Trimmed hedge, `w` px wide: a lobed top, a flat darker front face. */
export function hedge(w: number, seed: number): Anchored {
  return cached(`hedge:${w}:${seed}`, () => {
    const h = 15;
    const R = rng(seed * 3 + 1);
    // Clumpy rounded top (lit), a flat leafy front face (shaded), crease where they meet.
    const top: Lobe[] = [];
    for (let x = 4.5; x < w - 3; x += 5 + Math.floor(R() * 2)) top.push({ x: x + R() * 0.8, y: 5 + R() * 0.8, r: 4 + R() * 0.7 });
    top.push({ x: w - 4.5, y: 5.4, r: 4 });
    const faceTop = 8;
    const inTop = (x: number, y: number) => top.findIndex((l) => (x + 0.5 - l.x) ** 2 + (y + 0.5 - l.y) ** 2 <= l.r * l.r);
    const inFace = (x: number, y: number) => x >= 1 && x <= w - 2 && y >= faceTop && y <= h - 1 - (Math.sin(x * 1.3 + seed) > 0.6 ? 1 : 0);
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && (inTop(x, y) >= 0 || inFace(x, y));
    const sprite = raster(w, h, (x, y) => {
      if (!inside(x, y)) return null;
      if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) return 'O';
      const li = inTop(x, y);
      const n = (vn(x / 2, y / 2, seed + 3) - 0.5) * 0.35;
      const isTop = (xx: number, yy: number) => {
        const k = inTop(xx, yy);
        return k >= 0 && (yy < faceTop + 1 || !inFace(xx, yy + 1) || yy < top[k].y + 2.5);
      };
      if (isTop(x, y)) {
        const l = top[li];
        // Neighbouring clump boundary.
        const lr = inTop(x + 1, y);
        if (lr >= 0 && lr !== li && top[lr].x > l.x && y > l.y - 1) return 'F';
        const lit = dome((x + 0.5 - l.x) / l.r, (y + 0.5 - l.y) / l.r) + n;
        return lit > 0.72 ? 'J' : lit > 0.38 ? 'j' : 'F';
      }
      // Front face: crease under the clumps, leafy shaded body, darker foot.
      if (isTop(x, y - 1)) return 'f';
      if (y >= h - 3) return n > 0.08 ? 'F' : 'f';
      const lit = 0.3 - (y - faceTop) * 0.06 - (x / w) * 0.12 + n;
      return lit > 0.3 ? 'j' : lit > 0.02 ? 'F' : 'f';
    });
    return shadowed({ sprite, ax: Math.floor(w / 2), ay: h - 2 }, Math.round(w * 0.48), 3, 2);
  });
}

// ---------------------------------------------------------------- stones

function stoneSprite(w: number, h: number, seed: number, flat: boolean): { sprite: Sprite } {
  const R = rng(seed * 7 + 2);
  const list: Lobe[] = flat
    ? [
        { x: w / 2, y: h / 2, r: h * 0.62 },
        { x: w * 0.3 + R(), y: h / 2 + 0.3, r: h * 0.48 },
        { x: w * 0.7 - R(), y: h / 2 - 0.2, r: h * 0.48 },
      ]
    : [
        { x: w * (0.42 + R() * 0.06), y: h * 0.6, r: h * 0.56 },
        { x: w * (0.62 + R() * 0.08), y: h * 0.62, r: h * 0.48 },
        { x: w * (0.4 + R() * 0.1), y: h * 0.45, r: h * 0.38 },
      ];
  // Stones: squash vertically so they sit flat on the ground.
  const sy = flat ? 1.5 : 1.05;
  const inside = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < w && y < h && list.some((l) => ((x + 0.5 - l.x) / l.r) ** 2 + (((y + 0.5 - l.y) * sy) / l.r) ** 2 <= 1);
  const sprite = raster(w, h, (x, y) => {
    if (!inside(x, y)) return null;
    if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) return flat ? 'n' : 'k';
    const gx = (x + 0.5 - w / 2) / (w / 2);
    const gy = (y + 0.5 - h / 2) / (h / 2);
    let lit = dome(gx * 0.9, gy * 0.9) + (vn(x / 2, y / 2, seed) - 0.5) * 0.25;
    if (!inside(x, y + 2)) lit -= 0.25;
    if (flat) return lit > 0.72 ? 'M' : lit > 0.32 ? 'm' : 'N';
    return lit > 0.75 ? 'M' : lit > 0.42 ? 'm' : lit > 0.08 ? 'N' : 'n';
  });
  return { sprite };
}

/** Rounded light-grey rock. Anchor = bottom centre. */
export function rock(seed: number, big = false): Anchored {
  return cached(`rock:${seed}:${big}`, () => {
    const w = big ? 16 + (seed % 2) * 2 : 10 + (seed % 3);
    const h = big ? 12 : 8;
    const { sprite } = stoneSprite(w, h, seed, false);
    return shadowed({ sprite, ax: Math.floor(w / 2), ay: h - 1 }, Math.round(w * 0.48), big ? 3 : 2, 2, 0.26);
  });
}

/** Rounded grey stepping stone (paths). Flat: no cast shadow, just a darker rim. */
export function stepStone(seed: number): Anchored {
  return cached(`step:${seed}`, () => {
    const w = 11 + (seed % 3);
    const h = 7;
    const { sprite } = stoneSprite(w, h, seed + 50, true);
    return { sprite, ax: Math.floor(w / 2), ay: h - 1 };
  });
}

/** Tiny ground pebble decal (2-4 px). */
export function pebble(seed: number): Anchored {
  const G: string[][] = [
    ['.Mm.', 'Nmmn', '.uu.'],
    ['Mm', 'Nu'],
    ['.M.', 'mNn', '.u.'],
    ['Mm.', 'mNM', '.Nn'],
    ['m', 'u'],
  ];
  const g = G[seed % G.length];
  return { sprite: compile(g, 'pebble'), ax: Math.floor(g[0].length / 2), ay: g.length - 1 };
}

// ---------------------------------------------------------------- small plants

const FLOWER: [string, string][] = [
  ['4', '6'],
  ['P', 'Q'],
  ['5', '6'],
  ['0', 'M'],
  ['I', '5'],
  ['q', 'Q'],
];

/** Flower cluster decal on grass. */
export function flowers(seed: number): Anchored {
  const w = 11;
  const h = 8;
  const R = rng(seed * 5 + 1);
  const [a, b] = FLOWER[seed % FLOWER.length];
  const grid: string[][] = Array.from({ length: h }, () => Array(w).fill('.'));
  const set = (x: number, y: number, ch: string) => {
    if (x >= 0 && y >= 0 && x < w && y < h) grid[y][x] = ch;
  };
  const n = 3 + (seed % 3);
  for (let i = 0; i < n; i++) {
    const x = 1 + Math.floor(R() * (w - 2));
    const y = 1 + Math.floor(R() * 4);
    set(x, y + 2, 'g');
    set(x + (i % 2 ? 1 : -1), y + 2, 'F');
    set(x, y + 1, 'g');
    set(x - 1, y, a);
    set(x + 1, y, a);
    set(x, y - 1, a);
    set(x, y, b);
  }
  return { sprite: compile(grid.map((r) => r.join('')), 'flowers'), ax: Math.floor(w / 2), ay: h - 1 };
}

/** Small grass tuft decal: dark blades with lit tips. */
export function tuft(seed: number): Anchored {
  const w = 7;
  const h = 5;
  const R = rng(seed * 3 + 2);
  const grid: string[][] = Array.from({ length: h }, () => Array(w).fill('.'));
  const blades = 3 + (seed % 2);
  for (let i = 0; i < blades; i++) {
    const x = 1 + Math.floor((i / blades) * 5 + R());
    const top = 1 + Math.floor(R() * 2);
    for (let y = top; y < h; y++) grid[y][x] = 'g';
    grid[top][x] = i % 2 ? 'H' : 'h';
    if (R() < 0.5 && x + 1 < w && top + 1 < h) grid[top][x + 1] = 'g';
  }
  return { sprite: compile(grid.map((r) => r.join('')), 'tuft'), ax: 3, ay: h - 1 };
}

/** A clump of tall grass (non-solid). */
export function tallGrass(seed: number): Anchored {
  return cached(`tall:${seed}`, () => {
    const w = 13;
    const h = 11;
    const R = rng(seed * 11 + 4);
    const grid: string[][] = Array.from({ length: h }, () => Array(w).fill('.'));
    const n = 7;
    for (let i = 0; i < n; i++) {
      const bx = 1 + Math.floor((i / (n - 1)) * (w - 3) + R());
      const top = Math.floor(R() * 4) + (Math.abs(i - n / 2) > 2 ? 2 : 0);
      const lean = i < n / 2 ? -1 : 1;
      for (let y = top; y < h; y++) {
        const x = bx + (y < top + 2 ? lean : 0);
        if (x < 0 || x >= w) continue;
        grid[y][x] = y >= h - 3 ? 'g' : i % 2 ? 'G' : 'h';
      }
      const tx = bx + lean;
      if (tx >= 0 && tx < w) grid[top][tx] = i % 3 === 0 ? 'H' : 'h';
    }
    return { sprite: compile(grid.map((r) => r.join('')), 'tallGrass'), ax: Math.floor(w / 2), ay: h - 1 };
  });
}

/** Reeds / cattails for pond and river banks (non-solid). */
export function reeds(seed: number): Anchored {
  return cached(`reeds:${seed}`, () => {
    const w = 11;
    const h = 15;
    const R = rng(seed * 5 + 9);
    const grid: string[][] = Array.from({ length: h }, () => Array(w).fill('.'));
    for (let i = 0; i < 5; i++) {
      const x = 1 + i * 2 + (R() < 0.5 ? 0 : 1);
      if (x >= w) continue;
      const top = 1 + Math.floor(R() * 5);
      for (let y = top; y < h; y++) grid[y][x] = y > h - 4 ? 'g' : 'G';
      if (i % 2 === 0) {
        grid[top][x] = 'd';
        grid[top + 1][x] = 'D';
        grid[top + 2][x] = 'd';
      } else grid[top][x] = 'h';
    }
    return { sprite: compile(grid.map((r) => r.join('')), 'reeds'), ax: Math.floor(w / 2), ay: h - 1 };
  });
}

/** Lily pad on water, sometimes with a pink flower (non-solid). */
export function lilyPad(seed: number): Anchored {
  const G: string[][] = [
    ['.ggg.', 'gGhGg', 'gG.Gg', '.ggg.'],
    ['.gg..', 'gGhg.', 'gGGGg', '.ggg.'],
    ['..P..', '.PQPg', 'gGqGg', '.ggg.'],
  ];
  const g = G[seed % G.length];
  return { sprite: compile(g, 'lily'), ax: 2, ay: g.length - 1 };
}

/** Flower bed: a timber or stone edged bed of soil with rows of blooms. Non-solid decoration. */
export function flowerBed(w: number, seed: number): Anchored {
  return cached(`bed:${w}:${seed}`, () => {
    const h = 12;
    const stone = seed % 2 === 0;
    const R = rng(seed * 13 + 1);
    const cols = [FLOWER[seed % FLOWER.length], FLOWER[(seed + 2) % FLOWER.length]];
    const grid: string[][] = Array.from({ length: h }, () => Array(w).fill('.'));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
        const rim = x === 1 || y === 1 || x === w - 2 || y === h - 2;
        if ((x === 0 || x === w - 1) && (y === 0 || y === h - 1)) continue;
        if (edge) grid[y][x] = stone ? 'n' : 'K';
        else if (rim) grid[y][x] = stone ? ((x + y) % 3 === 0 ? 'N' : y === 1 ? 'm' : y === h - 2 || x === w - 2 ? 'N' : 'm') : y === 1 ? 'L' : y === h - 2 ? 'd' : 'l';
        else grid[y][x] = y === 2 ? 'd' : hash(x, y, seed) < 0.15 ? 'd' : 'D';
      }
    // Leafy clumps with blooms.
    for (let x = 3; x < w - 3; x += 3) {
      for (const yy of [3, 6]) {
        const y = yy + Math.floor(R() * 2);
        const [a, b] = cols[(x + yy) % 2];
        grid[y + 2][x] = 'F';
        grid[y + 2][x + 1] = 'f';
        grid[y + 1][x] = 'j';
        if (x + 1 < w - 2) grid[y + 1][x + 1] = 'F';
        grid[y][x] = a;
        if (x + 1 < w - 2) grid[y][x + 1] = a;
        grid[y - 1 < 2 ? y : y - 1][x] = b;
      }
    }
    return { sprite: compile(grid.map((r) => r.join('')), 'flowerBed'), ax: Math.floor(w / 2), ay: h - 1 };
  });
}

const num = (s: string | undefined, i: number, d: number) => {
  const v = Number((s ?? '').split(',')[i]);
  return Number.isFinite(v) && (s ?? '').split(',')[i] !== '' ? v : d;
};

/** Registry of placeable flora (town/flora.ts refers to these by kind). Add new kinds here. */
export const FLORA_KINDS: Record<string, (arg?: string) => Anchored> = {
  bush: (a) => bush(num(a, 0, 1)),
  bushBlossom: (a) => bush(num(a, 0, 1), true),
  /** arg "seed,ab": flowering green bush, a/b = bloom palette chars (e.g. "2,4Q") */
  bushFlower: (a) => bush(num(a, 0, 1), false, (a ?? '').split(',')[1] || '46'),
  rock: (a) => rock(num(a, 0, 1)),
  rockBig: (a) => rock(num(a, 0, 1), true),
  stepStone: (a) => stepStone(num(a, 0, 1)),
  /** arg "w,seed" */
  hedge: (a) => hedge(num(a, 0, 32), num(a, 1, 1)),
  /** arg "w,seed" */
  flowerBed: (a) => flowerBed(num(a, 0, 24), num(a, 1, 1)),
  tallGrass: (a) => tallGrass(num(a, 0, 1)),
  reeds: (a) => reeds(num(a, 0, 1)),
  lilyPad: (a) => lilyPad(num(a, 0, 0)),
  flowers: (a) => flowers(num(a, 0, 0)),
};
