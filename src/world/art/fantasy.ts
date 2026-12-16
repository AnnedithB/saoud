import { bayer, PAL } from '../px';
import { building, DARK, hash, Pix, type Building } from './buildings';
import { canopyLobes, castShadow, type Lobe } from './shade';
import type { Anchored, Anim, Dir } from './types';
import { REALM_KINDS } from './realm';

/**
 * Fantasy kit (iteration 4): castle, ruins, Runner's Stone, enchanted forest, dragons, Wayfinder map
 * table, race and fishing props. Owner: fantasy art agent. Rules: docs/art-bible.md (sun top-left,
 * warm dark outlines, 3-4 tone ramps, soft shadows down-right). Charming and colourful, never grim.
 * Placements refer to FANTASY_KINDS by kind (engine looks here after PROP_KINDS). Original art only.
 * Every Anim's frame 0 is its resting pose (reduced motion shows frame 0 only).
 */

// ---------------------------------------------------------------- shared helpers

/** One step darker, including the iteration-4 keys (violet goes to dark violet, not to black). */
const DK: Record<string, string> = { ...DARK, X: '%', '%': 'K', Y: 'X', '&': 'z', '*': 'v', '+': 'P', R: '1', '1': '2', '2': 'k', '!': 'K', '#': '!', $: '#' };
const dk = (c: string) => DK[c] ?? c;

const memo = new Map<string, unknown>();
function cached<T>(key: string, make: () => T): T {
  if (!memo.has(key)) memo.set(key, make());
  return memo.get(key) as T;
}

const num = (a: string | undefined, d = 0) => {
  const n = Number(a);
  return Number.isFinite(n) ? n : d;
};

/** Crop a buffer and keep the anchor (ground point) in place. */
function done(P: Pix, ax: number, ay: number): Anchored {
  const { sprite, ox, oy } = P.toSprite();
  return { sprite, ax: ax - ox, ay: ay - oy };
}

const inE = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
  ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;

/** Filled ellipse; `paint` gets u (0 left..1 right) and v (0 top..1 bottom). */
function ellipse(P: Pix, cx: number, cy: number, rx: number, ry: number, paint: (u: number, v: number, x: number, y: number) => string | null) {
  for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx); x++) {
      if (!inE(x, y, cx, cy, rx, ry)) continue;
      const c = paint((x + 0.5 - (cx - rx)) / (2 * rx), (y + 0.5 - (cy - ry)) / (2 * ry), x, y);
      if (c) P.set(x, y, c);
    }
}

type Pt = readonly [number, number];
function inPoly(px: number, py: number, pts: readonly Pt[]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** Filled polygon with a 1 px `outline` where it ends; `paint` picks the inner colour. */
function poly(P: Pix, pts: readonly Pt[], paint: (x: number, y: number) => string | null, outline: string | null = 'K') {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const ins = (x: number, y: number) => inPoly(x + 0.5, y + 0.5, pts);
  for (let y = Math.floor(y0) - 1; y <= Math.ceil(y1) + 1; y++)
    for (let x = Math.floor(x0) - 1; x <= Math.ceil(x1) + 1; x++) {
      if (!ins(x, y)) continue;
      if (outline && (!ins(x - 1, y) || !ins(x + 1, y) || !ins(x, y - 1) || !ins(x, y + 1))) {
        P.set(x, y, outline);
        continue;
      }
      const c = paint(x, y);
      if (c) P.set(x, y, c);
    }
}

/** Outline pass: every empty pixel touching a filled one (4-neighbour) becomes `ch`. */
function outlineOut(P: Pix, ch = 'K') {
  const mark: number[] = [];
  for (let y = 0; y < P.h; y++)
    for (let x = 0; x < P.w; x++) {
      if (P.get(x, y)) continue;
      if (P.get(x - 1, y) || P.get(x + 1, y) || P.get(x, y - 1) || P.get(x, y + 1)) mark.push(y * P.w + x);
    }
  for (const i of mark) P.set(i % P.w, Math.floor(i / P.w), ch);
}

/** Stamp a char grid ('.' = skip). */
function stamp(P: Pix, x: number, y: number, rows: readonly string[]) {
  rows.forEach((row, yy) => {
    for (let xx = 0; xx < row.length; xx++) if (row[xx] !== '.') P.set(x + xx, y + yy, row[xx]);
  });
}

/** Translucent pixel-stepped ellipse in a palette colour (glows, halos). */
function blob(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, ch: string, alpha: number) {
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = PAL[ch];
  for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
    if (half > 0) g.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2, 1);
  }
  g.restore();
}

type Layer = (g: CanvasRenderingContext2D, ax: number, ay: number) => void;
type Pad = readonly [number, number, number, number]; // left, top, right, bottom
/**
 * Pad a sprite's canvas and paint translucent layers under (shadow, glow) and over it. The bottom always
 * reaches a few px below the anchor so ground shadows under hovering things are never clipped.
 */
function layered(a: Anchored, pad: number | Pad, under?: Layer, over?: Layer): Anchored {
  const [l, t, r, b0] = typeof pad === 'number' ? [pad, pad, pad, pad] : pad;
  const b = Math.max(b0, Math.ceil(a.ay - a.sprite.h) + 4);
  const c = document.createElement('canvas');
  c.width = a.sprite.w + l + r;
  c.height = a.sprite.h + t + b;
  const g = c.getContext('2d')!;
  const ax = a.ax + l;
  const ay = a.ay + t;
  under?.(g, ax, ay);
  g.drawImage(a.sprite.canvas, l, t);
  over?.(g, ax, ay);
  return { sprite: { canvas: c, w: c.width, h: c.height }, ax, ay };
}
/**
 * Soft cast shadow down-right under the anchor (+ optional extra under-layer such as a glow). Pads only as
 * far as the shadow needs (canvas width stays close to the art: the engine sizes solid collision from it);
 * `pad` > 0 pads uniformly for wide glow halos instead.
 */
function shadowed(a: Anchored, rx: number, ry = 3, dx = 2, alpha = 0.24, extra?: Layer, pad = 0): Anchored {
  const fit: Pad = [
    Math.max(0, Math.ceil(rx - dx - a.ax) + 1),
    0,
    Math.max(0, Math.ceil(a.ax + dx + rx - a.sprite.w) + 1),
    Math.max(0, Math.ceil(a.ay + ry - a.sprite.h) + 1),
  ];
  return layered(a, pad > 0 ? fit.map((v) => Math.max(v, pad)) as unknown as Pad : fit, (g, ax, ay) => {
    extra?.(g, ax, ay);
    castShadow(g, ax + dx, ay, rx, ry, alpha);
  });
}

// Light from the top-left (same model as shade.ts shadeField).
const LV = (() => {
  const v = [-0.55, -0.65, 0.75];
  const n = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / n, v[1] / n, v[2] / n] as const;
})();

type ShadeOpt = {
  ramp: readonly string[];
  outline?: string;
  /** darker seam where lobes meet (cloud look) */
  crease?: string;
  bias?: number;
  noise?: number;
  seed?: number;
  /** per-pixel override (texture, markings); lv = 0..1 light level */
  paint?: (x: number, y: number, lv: number) => string | null;
};

/** Shade a height field (>= 0 inside) straight into a Pix region; outlines where the shape ends. */
function shadeInto(P: Pix, bx: number, by: number, bw: number, bh: number, height: (x: number, y: number) => number, o: ShadeOpt) {
  const Hh = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) Hh[y * bw + x] = height(bx + x, by + y);
  const ins = (x: number, y: number) => x >= 0 && y >= 0 && x < bw && y < bh && Hh[y * bw + x] >= 0;
  const n = o.ramp.length;
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      if (!ins(x, y)) continue;
      const px = bx + x;
      const py = by + y;
      if (o.outline && (!ins(x - 1, y) || !ins(x + 1, y) || !ins(x, y - 1) || !ins(x, y + 1))) {
        P.set(px, py, o.outline);
        continue;
      }
      const hc = Hh[y * bw + x];
      const hx = (ins(x + 1, y) ? Hh[y * bw + x + 1] : 0) - (ins(x - 1, y) ? Hh[y * bw + x - 1] : 0);
      const hy = (ins(x, y + 1) ? Hh[(y + 1) * bw + x] : 0) - (ins(x, y - 1) ? Hh[(y - 1) * bw + x] : 0);
      if (o.crease && (Math.abs(hx) > 3.2 || Math.abs(hy) > 3.2) && hc > 1.2) {
        P.set(px, py, o.crease);
        continue;
      }
      const nx = -hx * 0.5;
      const ny = -hy * 0.5;
      const nl = Math.hypot(nx, ny, 1);
      let lit = (nx * LV[0] + ny * LV[1] + LV[2]) / nl;
      lit = (lit - 0.35) / 0.6 + (o.bias ?? 0) + (hash(px, py, o.seed ?? 1) - 0.5) * (o.noise ?? 0);
      const t = Math.max(0, Math.min(0.999, lit)) * n;
      let idx = Math.floor(t);
      if (t - idx > bayer(px, py) && idx < n - 1 && t - idx > 0.55) idx++;
      const c = o.paint?.(px, py, idx / Math.max(1, n - 1));
      P.set(px, py, c ?? o.ramp[Math.max(0, Math.min(n - 1, idx))]);
    }
}

/** Height field of domed circles; sy > 1 squashes them vertically (things lying on the ground). */
const lobeH = (list: readonly Lobe[], sy = 1) => (x: number, y: number) => {
  let best = -1;
  for (const l of list) {
    const d2 = (x + 0.5 - l.x) ** 2 + ((y + 0.5 - l.y) * sy) ** 2;
    const r2 = l.r * l.r;
    if (d2 > r2) continue;
    const h = Math.sqrt(r2 - d2) * (l.z ?? 1);
    if (h > best) best = h;
  }
  return best;
};

/** Shade a lobe group into P (bounding box from the lobes). */
function lobesInto(P: Pix, list: readonly Lobe[], o: ShadeOpt, sy = 1) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of list) {
    x0 = Math.min(x0, l.x - l.r);
    x1 = Math.max(x1, l.x + l.r);
    y0 = Math.min(y0, l.y - l.r / sy);
    y1 = Math.max(y1, l.y + l.r / sy);
  }
  const bx = Math.floor(x0) - 1;
  const by = Math.floor(y0) - 1;
  shadeInto(P, bx, by, Math.ceil(x1) - bx + 2, Math.ceil(y1) - by + 2, lobeH(list, sy), o);
}

/** Cloud-lobed canopy: each clump shaded back to front (crease-coloured rims), lit top-left, one outer outline. */
function clumpCanopy(P: Pix, list: readonly Lobe[], ramp: readonly string[], outline: string, crease: string, seed: number) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of list) {
    x0 = Math.min(x0, l.x - l.r);
    x1 = Math.max(x1, l.x + l.r);
    y0 = Math.min(y0, l.y - l.r);
    y1 = Math.max(y1, l.y + l.r);
  }
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const rx = (x1 - x0) / 2;
  const ry = (y1 - y0) / 2;
  for (const l of [...list].sort((a, b) => a.y - b.y)) {
    const gx = (l.x - cx) / rx;
    const gy = (l.y - cy) / ry;
    lobesInto(P, [l], {
      ramp,
      outline: crease,
      seed: seed + Math.round(l.x * 7 + l.y),
      noise: 0.3,
      bias: -0.12 - 0.3 * gy - 0.16 * gx,
      paint: (x, y, lv) => (lv > 0.9 && hash(x, y, seed) < 0.06 ? 'W' : null),
    });
  }
  const inU = (x: number, y: number) => list.some((l) => (x + 0.5 - l.x) ** 2 + (y + 0.5 - l.y) ** 2 <= l.r * l.r);
  for (let y = Math.floor(y0) - 1; y <= Math.ceil(y1) + 1; y++)
    for (let x = Math.floor(x0) - 1; x <= Math.ceil(x1) + 1; x++)
      if (inU(x, y) && (!inU(x - 1, y) || !inU(x + 1, y) || !inU(x, y - 1) || !inU(x, y + 1))) P.set(x, y, outline);
}

/** A tapering tube along a path (tails, horns): circles from r0 to r1. */
function tube(path: readonly Pt[], r0: number, r1: number): Lobe[] {
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    seg.push(d);
    total += d;
  }
  const out: Lobe[] = [];
  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1];
    const [bx, by] = path[i];
    const steps = Math.max(1, Math.ceil(seg[i - 1] * 1.5));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const s = (acc + seg[i - 1] * t) / Math.max(0.001, total);
      out.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t, r: r0 + (r1 - r0) * s });
    }
    acc += seg[i - 1];
  }
  const [lx, ly] = path[path.length - 1];
  out.push({ x: lx, y: ly, r: r1 });
  return out;
}

/** Sparkle: a bright core with arms (size 0: dot, 1: plus, 2: long plus). */
function spark(P: Pix, x: number, y: number, size: number, core = 'W', arm = 'C') {
  P.set(x, y, core);
  if (size < 1) return;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    P.set(x + dx, y + dy, arm);
    if (size > 1) P.set(x + dx * 2, y + dy * 2, arm);
  }
}

/** Glow ramps (dark -> bright) for magic colours. */
const GLOW: Record<string, readonly string[]> = {
  V: ['T', 'U', 'V', 'C', 'W'],
  c: ['b', 'B', 'c', 'C', 'W'],
  Y: ['%', 'X', 'Y', 'Q', 'W'],
  q: ['p', 'P', 'q', 'Q', 'W'],
  '6': ['a', 'A', '5', '6', 'I'],
  '4': ['3', '4', 'r', 'x', 'I'],
  J: ['F', 'j', 'J', 'H', 'I'],
};
const glowOf = (k?: string) => GLOW[k ?? 'V'] ?? GLOW.V;

/** Cloth triads (dark, base, light) for banners and flags. */
const CLOTH: Record<string, readonly [string, string, string]> = {
  '&': ['z', '&', 'Z'],
  Z: ['z', 'Z', 'r'],
  U: ['T', 'U', 'V'],
  T: ['K', 'T', 'U'],
  '9': ['b', '9', '0'],
  X: ['%', 'X', 'Y'],
  '4': ['3', '4', 'r'],
  '5': ['A', '5', '6'],
  j: ['F', 'j', 'J'],
  P: ['p', 'P', 'q'],
  '0': ['9', '0', 'S'],
  I: ['t', 'i', 'I'],
};
const clothOf = (k: string): readonly [string, string, string] => CLOTH[k] ?? [dk(k), k, k];

const DRAGON = ['T', 'U', 'V', 'S'] as const;
const GOLD = ['A', '5', '6', '6'] as const;
const STONE = ['n', 'N', 'm', 'M'] as const;

// ---------------------------------------------------------------- stone + building pieces

/** Irregular coursed stone blocks (front faces). */
function stoneWall(P: Pix, x: number, y: number, w: number, h: number, seed: number) {
  const H = (a: number, b: number) => hash(a, b, seed + 101);
  for (let yy = y; yy < y + h; yy++) {
    const r = (yy - y) % 5;
    const course = Math.floor((yy - y) / 5);
    let start = x - Math.floor(H(course, 3) * 6);
    let bw = 0;
    let idx = 0;
    for (let xx = x; xx < x + w; xx++) {
      while (start + bw <= xx) {
        start += bw;
        bw = 5 + Math.floor(H(course, idx++) * 5);
      }
      const col = xx - start;
      const tone = H(course * 31 + idx, 9);
      let c: string;
      if (r === 4 || col === 0) c = 'n';
      else if (r === 0 || col === 1) c = tone < 0.3 ? 'M' : 'm';
      else c = tone < 0.3 ? 'm' : tone > 0.85 ? 'n' : 'N';
      if (c === 'N' && H(xx, yy) < 0.04) c = 'n';
      P.set(xx, yy, c);
    }
  }
}

/** Window glass: sky reflection, recess shadow, diagonal glint. */
function glass(P: Pix, x: number, y: number, w: number, h: number) {
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++) {
      let c = 'S';
      if (yy === 0 || xx === 0) c = 'c';
      else if ((xx + yy) % 7 === 3) c = 'M';
      else if (yy >= h - 1 && xx >= w - 2) c = 'V';
      P.set(x + xx, y + yy, c);
    }
  if (w > 2 && h > 2) P.set(x + 1, y + 1, 'W');
}

/** Tall arched window in a light stone surround. */
function archWin(P: Pix, x: number, y: number, w: number, h: number) {
  P.rect('K', x - 1, y - 1, w + 2, h + 2);
  P.rect('n', x, y, w, h);
  glass(P, x + 1, y + 1, w - 2, h - 2);
  P.rect('n', x + (w >> 1), y + 1, 1, h - 2);
  P.rect('n', x + 1, y + Math.floor(h * 0.45), w - 2, 1);
  for (const [xx, yy] of [[0, 0], [1, 0], [0, 1], [w - 1, 0], [w - 2, 0], [w - 1, 1]] as const) P.set(x + xx, y + yy, 'K');
  P.set(x + 1, y + 1, 'n');
  P.set(x + w - 2, y + 1, 'n');
  P.rect('m', x - 1, y - 2, w + 2, 1);
  P.rect('M', x + (w >> 1) - 1, y - 3, 3, 2);
  P.rect('k', x - 2, y + h + 1, w + 4, 1);
  P.rect('M', x - 1, y + h, w + 2, 1);
}

/** Round rose window. */
function rose(P: Pix, cx: number, cy: number, r: number) {
  for (let y = -r - 1; y <= r + 1; y++)
    for (let x = -r - 1; x <= r + 1; x++) {
      const d = Math.hypot(x, y);
      if (d > r + 0.6) continue;
      const a = Math.atan2(y, x);
      let c: string;
      if (d > r - 0.4) c = 'K';
      else if (d > r - 1.5) c = x + y < 0 ? 'M' : 'm';
      else if (d < 1.6) c = '6';
      else if (d < 2.6) c = 'K';
      else c = Math.floor(((a + Math.PI) / (Math.PI * 2)) * 8) % 2 ? 'Y' : 'S';
      if (c === 'S' && x + y < -3) c = 'W';
      P.set(cx + x, cy + y, c);
    }
}

/** Five-tone roof ramps (dark, mid, base, light, highlight). */
const ROOF = {
  teal: ['T', 'T', 'U', 'V', 'S'],
  blue: ['b', 'b', 'B', 'c', 'C'],
  violet: ['%', 'X', 'X', 'Y', 'Q'],
} as const;

/** Hipped fish-scale roof (front slope), same construction as the building kit. */
function hipRoof(P: Pix, T: readonly string[], rx: number, ry: number, w: number, h: number, hip: number, seed: number) {
  const ridgeH = 4;
  const eaveH = 3;
  const Hs = (a: number, b: number) => hash(a, b, seed);
  const ins = Array.from({ length: h }, (_, y) => (hip > 0 ? Math.max(0, Math.round(hip * (1 - y / (h * 0.6)))) : y === 0 ? 1 : 0));
  const inside = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h && x >= ins[y] && x < w - ins[y];
  const fh = h - eaveH - ridgeH;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) {
        P.set(rx + x, ry + y, 'K');
        continue;
      }
      const i = ins[y];
      const xl = x - i;
      const xr = w - 1 - i - x;
      let c: string;
      if (y < ridgeH) c = y === 1 ? (x % 4 === 0 ? T[3] : T[4]) : y === 2 ? T[3] : T[0];
      else if (y >= h - eaveH) c = y === h - eaveH ? T[1] : T[0];
      else {
        const fy = y - ridgeH;
        const cc = Math.floor(fy / 3);
        const r = fy % 3;
        const xo = rx + x + (cc & 1) * 2;
        const col = xo % 4;
        let t: number;
        if (r === 2) t = col === 0 || col === 3 ? 0 : 1;
        else {
          t = Hs(Math.floor(xo / 4), cc) < 0.2 ? 3 : 2;
          if (r === 0 && col === 1) t = Math.min(4, t + 1);
          if (col === 0 && r === 1) t = 1;
        }
        const hw = hip > 0 ? Math.round((hip + 2) * (1 - fy / fh)) : 0;
        if (xl < hw) {
          if (xl === hw - 1) t = 3;
        } else if (xr < hw) {
          t = Math.max(0, t - 1);
          if (xr === hw - 1) t = 0;
        }
        if (xl === 1) t = Math.max(t, 3);
        if (xr === 1) t = Math.min(t, 1);
        c = T[t];
      }
      P.set(rx + x, ry + y, c);
    }
}

/** Small triangular pennant on a pole (static). */
function pennant(P: Pix, x: number, y: number, cloth: string, len = 10) {
  const [d, b, l] = clothOf(cloth);
  P.rect('K', x - 1, y, 2, 13);
  P.set(x - 1, y - 1, '5');
  P.set(x, y - 1, 'K');
  for (let k = 0; k < len; k++) {
    const half = Math.max(0, Math.round(2.6 * (1 - k / len)));
    const sag = Math.round(Math.sin(k * 0.6) * 0.9);
    for (let yy = -half - 1; yy <= half + 1; yy++) {
      const edge = Math.abs(yy) === half + 1 || k === len - 1;
      P.set(x + 1 + k, y + 3 + yy + sag, edge ? 'K' : yy < 0 ? l : yy > 0 ? d : b);
    }
  }
}

type TowerOpt = { roof: readonly string[]; coneH: number; flag?: string; windows?: 'arch' | 'slit' | 'both'; corbel?: boolean; seed: number };

/** Round stone tower with a conical fish-scale roof, corbel band, windows, finial and pennant. */
function roundTower(P: Pix, cx: number, baseY: number, bw: number, bh: number, o: TowerOpt) {
  const x0 = cx - (bw >> 1);
  const top = baseY - bh;
  for (let y = top; y < baseY; y++)
    for (let x = x0; x < x0 + bw; x++) {
      const u = (x - x0 + 0.5) / bw;
      const r = (y - top) % 5;
      const course = Math.floor((y - top) / 5);
      let c = u < 0.12 ? 'M' : u < 0.3 ? 'm' : u < 0.7 ? 'N' : 'n';
      if (r === 4) c = u < 0.3 ? 'N' : 'n';
      else if ((x - x0 + course * 4) % 8 === 0) c = u < 0.3 ? 'N' : 'n';
      if (u > 0.88) c = r === 4 ? 'k' : 'n';
      if (c === 'N' && hash(x, y, o.seed) < 0.05) c = 'm';
      P.set(x, y, c);
    }
  P.rect('K', x0 - 1, top, 1, bh);
  P.rect('K', x0 + bw, top, 1, bh);
  // Base plinth ring.
  P.rect('K', x0 - 2, baseY - 4, bw + 4, 4);
  P.rect('m', x0 - 1, baseY - 3, bw + 2, 1);
  P.rect('N', x0 - 1, baseY - 2, bw + 2, 1);
  P.rect('n', x0 + Math.round(bw * 0.7), baseY - 2, Math.round(bw * 0.3) + 1, 1);
  // Windows.
  const wmode = o.windows ?? 'both';
  if (wmode !== 'slit' && bh > 34) archWin(P, cx - 4, top + 13, 7, 11);
  if (wmode !== 'arch')
    for (let y = top + (wmode === 'slit' ? 10 : 32); y < baseY - 14; y += 16) {
      P.rect('K', cx - 2, y, 3, 8);
      P.rect('b', cx - 1, y + 1, 1, 6);
      P.set(cx - 1, y + 1, 'S');
    }
  // Corbel band under the cone.
  if (o.corbel) {
    P.rect('K', x0 - 3, top, bw + 6, 6);
    for (let x = x0 - 2; x < x0 + bw + 2; x++) {
      P.set(x, top + 1, x < cx ? 'M' : 'm');
      P.set(x, top + 2, x < cx ? 'm' : 'N');
      P.set(x, top + 3, (x - x0) % 4 === 0 ? 'K' : 'N');
      P.set(x, top + 4, (x - x0) % 4 === 0 ? 'K' : x < cx ? 'n' : 'k');
    }
  }
  // Cone.
  const T = o.roof;
  const half0 = (bw >> 1) + 4;
  const coneBase = top + (o.corbel ? 1 : 4);
  const apex = coneBase - o.coneH;
  for (let y = apex; y <= coneBase; y++) {
    const k = (y - apex) / o.coneH;
    const half = Math.max(1, Math.round(half0 * Math.pow(k, 0.8)));
    for (let x = cx - half; x < cx + half; x++) {
      const u = (x - (cx - half) + 0.5) / (2 * half);
      if (x === cx - half || x === cx + half - 1 || y === coneBase) {
        P.set(x, y, 'K');
        continue;
      }
      const r = (y - apex) % 3;
      const sc = (x + (Math.floor((y - apex) / 3) & 1) * 2) % 4;
      let t = u < 0.28 ? 3 : u < 0.7 ? 2 : 1;
      if (r === 2 && (sc === 0 || sc === 3)) t = Math.max(0, t - 1);
      if (y >= coneBase - 2) t = Math.max(0, t - 1);
      if (r === 0 && sc === 1 && u < 0.55) t = Math.min(4, t + 1);
      P.set(x, y, T[t]);
    }
  }
  // Finial + pennant.
  P.rect('K', cx - 2, apex - 4, 3, 5);
  P.set(cx - 1, apex - 3, '6');
  P.set(cx - 1, apex - 2, '5');
  if (o.flag) pennant(P, cx, apex - 15, o.flag);
}

/** Hanging cloth banner with a swallowtail and a gold star emblem. */
function hangBanner(P: Pix, x: number, y: number, w: number, len: number, cloth: string, trim = '5', sway = 0) {
  const [d, b, l] = clothOf(cloth);
  // Rod.
  P.rect('K', x - 3, y - 1, w + 6, 3);
  P.rect('A', x - 2, y, w + 4, 1);
  P.set(x - 2, y, '6');
  const tail = 5;
  for (let yy = y + 2; yy <= y + len; yy++) {
    const off = Math.round((sway * (yy - y)) / len);
    const notch = yy > y + len - tail ? (yy - (y + len - tail)) * (w / 2 / tail) : 0;
    for (let xx = -1; xx <= w; xx++) {
      const lx = x + xx + off;
      const mid = Math.abs(xx + 0.5 - w / 2);
      if (notch && mid < notch) continue;
      const edge = xx === -1 || xx === w || yy === y + len || (notch > 0 && mid < notch + 1);
      if (edge) {
        P.set(lx, yy, 'K');
        continue;
      }
      let c = xx === 0 ? l : xx >= w - 2 ? d : b;
      if (xx === 1 || xx === w - 2) c = trim;
      if (yy === y + 2) c = d;
      P.set(lx, yy, c);
    }
  }
  // Emblem: gold diamond star.
  const ex = x + Math.floor(w / 2) + Math.round(sway * 0.4);
  const ey = y + Math.round(len * 0.4);
  for (const [dx, dy] of [[0, -2], [-1, -1], [0, -1], [1, -1], [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [0, 2]] as const)
    P.set(ex + dx - (w % 2 ? 0 : 1) * (dx >= 0 ? 0 : 0), ey + dy, dx + dy < 0 ? '6' : dx + dy > 1 ? 'A' : '5');
}

/** Short stone drum (plinth steps, wells): outline, shaded side, lit top. */
function drum(P: Pix, cx: number, cy: number, rx: number, ry: number, depth: number, top?: (u: number, v: number, x: number, y: number) => string | null) {
  for (let d = depth; d >= 0; d--) ellipse(P, cx, cy + d, rx + 1, ry + 1, () => 'K');
  for (let d = depth; d >= 1; d--) ellipse(P, cx, cy + d, rx, ry, (u, _v, x) => (u < 0.2 ? 'm' : u > 0.76 ? 'n' : (x + d) % 7 === 0 ? 'n' : 'N'));
  ellipse(P, cx, cy, rx, ry, top ?? ((u, v) => (v < 0.4 || u < 0.25 ? 'M' : 'm')));
}

// ---------------------------------------------------------------- castle

/** The central keep on its hill: curtain wall, great gate, round towers with conical roofs, a spire. */
export function castle(): Building {
  return cached('castle', () => {
    const P = new Pix(236, 226);
    const cx = 118;
    const base = 208; // ground line: walls occupy the rows above it
    const seed = 11;
    // ---- keep (behind the curtain wall)
    const kw = 96;
    const kx = cx - kw / 2;
    const kTop = base - 74;
    const kBot = base - 40;
    P.rect('K', kx - 1, kTop, kw + 2, kBot - kTop + 1);
    stoneWall(P, kx, kTop, kw, kBot - kTop, seed + 3);
    for (const wx of [kx + 9, kx + 23, kx + kw - 30, kx + kw - 16]) archWin(P, wx, kTop + 9, 7, 14);
    rose(P, cx, kTop + 15, 7);
    P.darken(kx, kTop, kw, 2);
    P.darken(kx, kTop + 2, kw, 1, true);
    const rh = 40;
    const roofTop = kTop - rh + 4;
    hipRoof(P, ROOF.teal, kx - 6, roofTop, kw + 12, rh, 14, seed);
    // ---- spire rising from the keep roof + turrets at the keep corners
    roundTower(P, cx, kTop - 14, 26, 38, { roof: ROOF.teal, coneH: 36, flag: '&', windows: 'arch', corbel: true, seed: seed + 1 });
    for (const s of [-1, 1]) roundTower(P, cx + s * 50, kBot, 16, 54, { roof: ROOF.blue, coneH: 24, windows: 'slit', seed: seed + 2 });
    // ---- wall-walk paving behind the merlons
    const cw = 128;
    const cwx = cx - cw / 2;
    const wTop = base - 37; // first row of the curtain wall's front face
    P.rect('K', cwx - 1, wTop - 11, cw + 2, 1);
    for (let y = wTop - 10; y < wTop; y++)
      for (let x = cwx; x < cwx + cw; x++) P.set(x, y, (y - wTop) % 4 === 0 || (x + (y >> 2) * 3) % 7 === 0 ? 'N' : y < wTop - 7 ? 'M' : 'm');
    // ---- curtain wall front face
    P.rect('K', cwx - 1, wTop - 1, cw + 2, base - wTop + 1);
    stoneWall(P, cwx, wTop, cw, base - wTop, seed);
    // Merlons with lit tops.
    for (let x = cwx + 1; x < cwx + cw - 4; x += 10) {
      P.rect('K', x - 1, wTop - 8, 8, 8);
      P.rect('M', x, wTop - 7, 6, 2);
      P.rect('m', x, wTop - 5, 6, 4);
      P.rect('N', x + 4, wTop - 5, 2, 4);
      P.rect('n', x, wTop - 2, 6, 1);
    }
    P.rect('m', cwx, wTop, cw, 1);
    P.darken(cwx, wTop + 1, cw, 1, true);
    // Plinth.
    for (let r = 0; r < 3; r++)
      for (let x = cwx; x < cwx + cw; x++) P.set(x, base - 3 + r, r === 0 ? 'm' : (x + r * 3) % 6 === 0 || r === 2 ? 'n' : 'N');
    // ---- great gate: voussoir arch, double door, portcullis teeth
    const gy = base - 17; // arch centre row
    const ri = 12;
    const ro = 17;
    for (let y = base - 36; y < base; y++)
      for (let x = cx - ro - 1; x <= cx + ro; x++) {
        const dx = x + 0.5 - cx;
        const d = y >= gy ? Math.abs(dx) : Math.hypot(dx, y + 0.5 - gy);
        if (d >= ro + 0.5) continue;
        if (d >= ro - 0.5 || (d >= ri - 0.5 && d < ri + 0.5)) {
          P.set(x, y, 'K');
          continue;
        }
        if (d > ri) {
          // Voussoirs (radial joints on the arch, coursed on the jambs).
          const joint = y >= gy ? (y - gy) % 5 === 4 : (() => {
            const a = (Math.atan2(y + 0.5 - gy, dx) + Math.PI) * (9 / Math.PI);
            return Math.abs(a - Math.round(a)) < 0.14;
          })();
          const lit = dx < 0 ? (d < ri + 2 ? 'm' : 'M') : d < ri + 2 ? 'N' : 'm';
          P.set(x, y, joint ? 'n' : lit);
          continue;
        }
        if (y >= base - 3) continue;
        // Door: vertical planks, iron bands, studs.
        const lx = x - (cx - ri);
        let c = lx % 4 === 0 ? 'd' : lx % 4 === 1 ? 'l' : 'D';
        if (y === base - 9 || y === base - 20) c = (lx % 4 === 2 ? 'N' : 'n');
        if (x === cx || x === cx - 1) c = 'K';
        if (y < gy && d > ri - 2.5) c = (x & 1) === 0 ? 'n' : 'k'; // portcullis teeth
        if (y < gy - 7 && d > ri - 4) c = 'k';
        P.set(x, y, c);
      }
    // Keystone gem + ring handles.
    P.rect('K', cx - 3, gy - ro - 1, 6, 6);
    P.rect('M', cx - 2, gy - ro, 4, 4);
    P.rect('V', cx - 1, gy - ro + 1, 2, 2);
    P.set(cx - 1, gy - ro + 1, 'W');
    for (const s of [-1, 1]) {
      const hx = cx + (s < 0 ? -4 : 3);
      P.set(hx, base - 15, '5');
      P.set(hx, base - 13, 'A');
      P.set(hx - 1, base - 14, '5');
      P.set(hx + 1, base - 14, 'A');
    }
    // Wall lanterns either side of the gate.
    for (const s of [-1, 1]) {
      const lx = cx + s * 24;
      P.rect('K', lx - 2, base - 28, 5, 8);
      P.rect('6', lx - 1, base - 27, 3, 4);
      P.rect('5', lx - 1, base - 24, 3, 2);
      P.set(lx - 1, base - 27, 'I');
      P.rect('K', lx - 1, base - 30, 3, 2);
      P.set(lx, base - 20, 'K');
    }
    // Banners (terracotta + teal), arrow slits, ivy.
    hangBanner(P, cx - 47, wTop + 3, 11, 22, '&');
    hangBanner(P, cx + 36, wTop + 3, 11, 22, 'U');
    for (const s of [-1, 1]) {
      const sx = cx + s * 55;
      P.rect('K', sx - 1, wTop + 8, 3, 9);
      P.rect('k', sx, wTop + 9, 1, 7);
    }
    for (let y = wTop; y < base - 4; y++)
      for (let x = cwx + 3; x < cwx + 20; x++) {
        const reach = 9 + Math.sin(x * 1.7) * 5 + (x - cwx) * 0.7;
        if (y - wTop > reach) continue;
        const v = hash(x, y, 77);
        if (v < 0.42) P.set(x, y, v < 0.08 ? 'J' : v < 0.22 ? 'j' : v < 0.34 ? 'F' : 'f');
        else if (v > 0.985) P.set(x, y, 'Q');
      }
    // ---- front towers
    roundTower(P, cx - 80, base, 36, 74, { roof: ROOF.teal, coneH: 46, flag: '&', corbel: true, seed: seed + 4 });
    roundTower(P, cx + 80, base, 36, 74, { roof: ROOF.teal, coneH: 46, flag: 'U', corbel: true, seed: seed + 5 });
    // ---- hill: grassy bank along the foot, stone steps down from the gate
    const bank: Lobe[] = [];
    for (let x = cx - 104; x <= cx + 104; x += 6) {
      if (Math.abs(x - cx) < 24) continue;
      bank.push({ x, y: base + 2 - hash(x, 2, 5) * 2, r: 5 + hash(x, 1, 5) * 2.5 });
    }
    lobesInto(P, bank, {
      ramp: ['g', 'G', 'h', 'H'],
      outline: 'O',
      seed: 4,
      noise: 0.25,
      paint: (x, y, lv) => {
        const v = hash(x, y, 31);
        if (lv > 0.5 && v < 0.06) return ['4', 'Q', '5', 'I'][Math.floor(v * 80) % 4];
        return null;
      },
    }, 1.6);
    const stepsDef: [number, number][] = [[base - 1, 30], [base + 2, 36], [base + 5, 42]];
    for (const [sy, sw] of stepsDef) {
      P.rect('K', cx - sw / 2 - 1, sy - 1, sw + 2, 5);
      P.rect('M', cx - sw / 2, sy, sw, 1);
      P.rect('m', cx - sw / 2, sy + 1, sw, 1);
      P.rect('N', cx - sw / 2, sy + 2, sw, 1);
      for (let x = cx - sw / 2 + 3; x < cx + sw / 2; x += 6) P.set(x, sy + 1, 'n');
      P.rect('n', cx + sw / 2 - 6, sy + 1, 6, 2);
    }
    const { sprite, ox, oy } = P.toSprite();
    return {
      sprite,
      ax: cx - ox,
      ay: base - oy,
      door: { x: 0, y: 4 },
      footprint: { x0: -98, y0: -(base - roofTop) + 4, x1: 98, y1: 0 },
    };
  });
}

// ---------------------------------------------------------------- stable

/** Timber stable with thatch: the building kit's workshop bay, refitted as a horse stall. */
export function stable(): Building {
  return cached('stable', () => {
    const b = building({ w: 76, roof: 'thatch', wall: 'timber', look: 'workshop', sign: 'STABLE', seed: 21 });
    const { w, h } = b.sprite;
    const P = new Pix(w, h);
    const x0 = Math.round(b.ax + b.door.x - 13);
    const y0 = b.ay - 20;
    // Stall interior: dark boards, a hay rack.
    P.rect('d', x0, y0, 26, 17);
    for (let x = x0 + 1; x < x0 + 26; x += 4) P.rect('k', x, y0 + 1, 1, 15);
    P.rect('K', x0, y0, 26, 2);
    P.rect('D', x0 + 1, y0 + 3, 9, 1);
    for (let x = x0 + 1; x < x0 + 10; x += 2) P.rect('D', x, y0 + 3, 1, 5);
    for (let x = x0 + 2; x < x0 + 9; x++) {
      P.set(x, y0 + 4 + (x % 2), hash(x, 3, 2) < 0.5 ? 'E' : 'e');
      P.set(x, y0 + 6, hash(x, 4, 2) < 0.5 ? 'e' : 'A');
    }
    // Horse looking out over the half-door: chestnut head, white blaze, dark mane.
    stamp(P, x0 + 13, y0, [
      '.K....K...',
      'KlK..KlK..',
      'KlDKKdlK..',
      '.KLldddlK.',
      'KLLlIllDDK',
      'KLKlIlKlDK',
      'KLllIllDDK',
      '.KLlIIlDK.',
      '.KlIIIIDK.',
      '..KiiiitK.',
      '..KkiiktK.',
      '...KKKKK..',
    ]);
    // Half-door with an X brace.
    const dy = y0 + 9;
    P.rect('K', x0 - 1, dy - 1, 28, 9);
    P.rect('l', x0, dy, 26, 7);
    P.rect('L', x0, dy, 26, 1);
    for (let x = x0 + 3; x < x0 + 26; x += 5) P.rect('D', x, dy + 1, 1, 6);
    for (let k = 0; k < 24; k++) {
      P.set(x0 + 1 + k, dy + 1 + Math.round((k * 5) / 23), 'D');
      P.set(x0 + 24 - k, dy + 1 + Math.round((k * 5) / 23), 'D');
    }
    P.rect('5', x0 + 22, dy + 3, 2, 1);
    // Straw spilling under the door.
    for (let x = x0 - 3; x < x0 + 29; x++) {
      const v = hash(x, 9, 4);
      if (v < 0.55) P.set(x, b.ay - 3, v < 0.25 ? 'E' : 'e');
      if (v < 0.2) P.set(x, b.ay - 2, 'A');
    }
    const ov = P.toSprite();
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    g.drawImage(b.sprite.canvas, 0, 0);
    g.drawImage(ov.sprite.canvas, ov.ox, ov.oy);
    return { ...b, sprite: { canvas: c, w, h } };
  });
}

// ---------------------------------------------------------------- ruins gate

/** A broken stone archway, mossy, with a faint glowing rune on its keystone. Footprint = left pillar. */
export function ruinsGate(): Building {
  return cached('ruinsGate', () => {
    const P = new Pix(88, 82);
    const cx = 44;
    const base = 76;
    const pw = 12;
    const lx = cx - 13 - pw;
    const rxp = cx + 13;
    const ac = base - 44; // arch springing row
    const ri = 13;
    const ro = 19;
    const pillar = (x: number, top: number, seed: number) => {
      P.rect('K', x - 1, top - 1, pw + 2, base - top + 1);
      stoneWall(P, x, top, pw, base - top, seed);
      P.rect('n', x + pw - 2, top, 2, base - top);
      P.rect('m', x, top, 1, base - top);
      // Base block.
      P.rect('K', x - 3, base - 7, pw + 6, 7);
      P.rect('M', x - 2, base - 6, pw + 4, 1);
      P.rect('m', x - 2, base - 5, pw + 4, 2);
      P.rect('N', x - 2, base - 3, pw + 4, 2);
      P.rect('n', x + pw - 1, base - 5, 3, 4);
    };
    // Arch ring first (pillars and impost sit over its feet): intact from the left past the keystone, then broken.
    for (let y = ac - ro - 1; y <= ac; y++)
      for (let x = cx - ro - 1; x <= cx + ro; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - ac;
        const d = Math.hypot(dx, dy);
        if (d > ro + 0.5 || d < ri - 0.5) continue;
        const ang = Math.atan2(-dy, dx); // pi at the left, pi/2 at the top
        const brk = 0.72 + Math.sin(d * 2.3) * 0.14; // ragged break
        if (ang < brk) continue;
        const edge = d > ro - 0.5 || d < ri + 0.5 || ang < brk + 0.08;
        const a = ang * (11 / Math.PI);
        const joint = Math.abs(a - Math.round(a)) < 0.12;
        let c = edge ? 'K' : joint ? 'n' : d > ro - 2.2 ? 'M' : dx < 0 ? 'm' : 'N';
        if (!edge && !joint && d < ri + 2) c = 'n';
        P.set(x, y, c);
      }
    pillar(lx, ac, 3);
    const rTop = base - 37;
    pillar(rxp, rTop, 4);
    // Broken jagged top on the right pillar.
    for (let x = rxp - 1; x < rxp + pw + 1; x++) {
      const cut = Math.round(1 + Math.abs(Math.sin(x * 1.9)) * 4);
      for (let y = rTop - 1; y < rTop + cut - 1; y++) P.d[y * P.w + x] = 0;
      P.set(x, rTop + cut - 1, 'K');
      if (x >= rxp && x < rxp + pw) {
        P.set(x, rTop + cut, x < rxp + 8 ? 'M' : 'm');
        P.set(x, rTop + cut + 1, 'm');
      }
    }
    // Impost on the left pillar.
    P.rect('K', lx - 2, ac - 2, pw + 4, 4);
    P.rect('M', lx - 1, ac - 1, pw + 2, 1);
    P.rect('m', lx - 1, ac, pw + 2, 1);
    // Keystone with a glowing rune.
    P.rect('K', cx - 3, ac - ro - 2, 7, 9);
    P.rect('m', cx - 2, ac - ro - 1, 5, 7);
    P.rect('M', cx - 2, ac - ro - 1, 5, 1);
    P.rect('N', cx + 2, ac - ro, 1, 6);
    for (const [dx, dy] of [[0, 1], [0, 2], [0, 3], [0, 4], [-1, 2], [1, 2], [-1, 5], [1, 5]] as const) P.set(cx + dx, ac - ro - 1 + dy, 'V');
    P.set(cx, ac - ro + 1, 'C');
    // Moss on the tops and creeping ivy.
    const moss = (x: number, y: number, w: number) => {
      for (let xx = x; xx < x + w; xx++) {
        const v = hash(xx, y, 9);
        P.set(xx, y, v < 0.4 ? 'J' : 'j');
        if (v < 0.55) P.set(xx, y - 1, v < 0.2 ? 'J' : 'j');
        if (v > 0.75) P.set(xx, y + 1, 'F');
      }
    };
    moss(cx - 15, ac - 13, 8);
    moss(cx - 9, ac - 17, 6);
    moss(cx - 2, ac - ro - 2, 5);
    moss(rxp + 1, rTop + 3, 7);
    for (let y = ac - 6; y < base - 8; y++) {
      const v = hash(3, y, 21);
      const ix = lx + 2 + Math.round(Math.sin(y * 0.45) * 1.5);
      P.set(ix, y, v < 0.5 ? 'j' : 'F');
      if (v < 0.3) P.set(ix + 1, y, 'J');
    }
    for (let k = 0; k < 10; k++) P.set(cx - 11 + Math.round(Math.sin(k * 0.8)), ac - 11 + k, k % 3 ? 'j' : 'F');
    // Fallen blocks + grass tufts at the foot.
    for (const [bx, by, bw, bh] of [[rxp + 17, base - 5, 8, 6], [rxp + 11, base - 2, 6, 5], [lx - 13, base - 3, 7, 5]] as const) {
      P.rect('K', bx - 1, by - 1, bw + 2, bh + 1);
      P.rect('m', bx, by, bw, bh - 1);
      P.rect('M', bx, by, bw - 2, 1);
      P.rect('N', bx + bw - 2, by + 1, 2, bh - 2);
      P.rect('j', bx + 1, by - 1, Math.max(2, bw - 4), 1);
    }
    for (const tx of [lx - 5, lx + pw + 2, rxp - 4, rxp + pw + 3, cx - 6, cx + 4]) {
      P.set(tx, base - 1, 'G');
      P.set(tx + 1, base - 2, 'h');
      P.set(tx + 1, base - 3, 'H');
      P.set(tx + 2, base - 1, 'G');
      P.set(tx + 1, base - 1, 'g');
    }
    const { sprite, ox, oy } = P.toSprite();
    return {
      sprite,
      ax: cx - ox,
      ay: base - oy,
      door: { x: 0, y: 4 },
      footprint: { x0: lx - 3 - cx, y0: -8, x1: lx + pw + 3 - cx, y1: 0 },
    };
  });
}

// ---------------------------------------------------------------- Runner's Stone

const RUNES = [
  '...#####...',
  '..#.....#..',
  '.#..###..#.',
  '.#..#.#..#.',
  '.#..###..#.',
  '..#.....#..',
  '...#####...',
  '.....#.....',
  '..#..#..#..',
  '...#.#.#...',
  '....###....',
  '.....#.....',
  '.#...#...#.',
  '..#..#..#..',
  '...#.#.#...',
  '.....#.....',
  '....#.#....',
  '...#...#...',
  '..#.....#..',
  '...#...#...',
  '....#.#....',
  '.....#.....',
  '.....#.....',
  '..##.#.##..',
  '....###....',
];

/** Ancient monolith with carved runes that pulse teal (6 frames, slow). Hosts the Urdu quote panel. */
export function runnerStone(): Anim {
  return cached('runnerStone', () => {
    const levels = [2, 3, 4, 3, 2, 1];
    return { frames: levels.map((lv, f) => runnerStoneFrame(lv, f)), fps: 2 };
  });
}

function runnerStoneFrame(level: number, f: number): Anchored {
  const P = new Pix(40, 58);
  const cx = 20;
  const base = 54;
  const top = 10;
  const G = GLOW.V;
  const half = (y: number) => 8 + ((y - top) / (base - top)) * 1.5;
  const inside = (x: number, y: number) => {
    if (y < top || y >= base) return false;
    let hw = half(y);
    const ry = y - top;
    if (ry < 5) hw -= 5 - Math.sqrt(25 - (5 - ry - 0.5) ** 2);
    const dx = x + 0.5 - cx;
    if (dx > hw || dx < -hw) return false;
    if (dx > 3 && ry < (dx - 3) * 0.9 + 1) return false; // chipped top-right corner
    return true;
  };
  for (let y = top; y < base; y++)
    for (let x = cx - 11; x < cx + 11; x++) {
      if (!inside(x, y)) continue;
      if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || y === base - 1) {
        P.set(x, y, 'K');
        continue;
      }
      if (!inside(x + 1, y + 1)) {
        P.set(x, y, 'K');
        continue;
      }
      const hw = half(y);
      const u = (x + 0.5 - cx + hw) / (2 * hw);
      const v = hash(x, y, 5);
      let c: string;
      if (!inside(x, y - 3)) c = u < 0.55 ? 'M' : 'm'; // weathered top face
      else c = u < 0.14 ? 'M' : u < 0.36 ? 'm' : u < 0.74 ? 'N' : 'n';
      if (c === 'N' && v < 0.07) c = 'n';
      if (c === 'm' && v < 0.06) c = 'N';
      if (v > 0.985 && y < base - 14) c = 'H'; // lichen
      // Moss creeping up from the foot.
      const my = y - (base - 9);
      if (my > 0 && hash(x >> 1, y >> 1, 8) < my * 0.12) c = u < 0.4 ? 'j' : my > 5 ? 'f' : 'F';
      P.set(x, y, c);
    }
  // Carved runes: glowing channel with a cut shadow below-right.
  const gx0 = cx - 5;
  const gy0 = top + 6;
  RUNES.forEach((row, gy) => {
    for (let gx = 0; gx < row.length; gx++) {
      if (row[gx] !== '#') continue;
      const below = RUNES[gy + 1]?.[gx + 1];
      if (below !== '#') P.set(gx0 + gx + 1, gy0 + gy + 1, 'n');
    }
  });
  RUNES.forEach((row, gy) => {
    for (let gx = 0; gx < row.length; gx++) if (row[gx] === '#') P.set(gx0 + gx, gy0 + gy, (gx + gy + f) % 9 === 0 && level >= 3 ? 'W' : G[level]);
  });
  // Flat stones and tufts at the foot.
  for (const [sx, sy, rx] of [[cx - 13, base - 1, 3.5], [cx + 12, base, 4], [cx - 7, base + 1, 2.5]] as const)
    ellipse(P, sx, sy, rx, 1.8, (u, v) => (v > 0.75 || u > 0.85 ? 'n' : u + v < 0.6 ? 'M' : 'm'));
  for (const tx of [cx - 10, cx + 8, cx + 15]) {
    P.set(tx, base - 1, 'G');
    P.set(tx + 1, base - 2, 'h');
    P.set(tx + 1, base - 3, 'H');
    P.set(tx + 2, base - 1, 'G');
  }
  // Rising motes.
  for (let k = 0; k < 2; k++) {
    const t = (f + k * 3) % 6;
    const mx = cx + (k ? 12 : -13) + (t % 2);
    const my = base - 16 - t * 5;
    spark(P, mx, my, t === 2 || t === 3 ? 1 : 0, 'W', G[3]);
  }
  const a = done(P, cx, base);
  return shadowed(a, 13, 3, 3, 0.22, (g, ax, ay) => {
    blob(g, ax, ay - 1, 17, 5, 'V', 0.08 + level * 0.035);
    blob(g, ax, ay - 22, 14, 25, 'V', 0.03 + level * 0.022);
  }, 4);
}

// ---------------------------------------------------------------- Wayfinder map table

/** The enchanted map table for the square: stone pedestal, scroll map, rune rim, floating gem. */
export function wayfinder(): Anim {
  return cached('wayfinder', () => ({ frames: Array.from({ length: 8 }, (_, f) => wayfinderFrame(f)), fps: 5 }));
}

function wayfinderFrame(f: number): Anchored {
  const P = new Pix(58, 70);
  const cx = 29;
  const base = 66;
  const G = GLOW.V;
  const pulse = [2, 2, 3, 3, 3, 2, 2, 1][f];
  // Plinth steps.
  drum(P, cx, base - 6, 21, 4.5, 3);
  drum(P, cx, base - 11, 15, 3.5, 3);
  // Column with a corbel collar and a glowing rune band.
  const c0 = cx - 6;
  const ct = base - 34;
  const cb = base - 12;
  P.rect('K', c0 - 1, ct, 14, cb - ct);
  for (let y = ct; y < cb; y++)
    for (let x = c0; x < c0 + 12; x++) {
      const u = (x - c0 + 0.5) / 12;
      let c = u < 0.17 ? 'M' : u < 0.42 ? 'm' : u < 0.75 ? 'N' : 'n';
      if ((x - c0) % 3 === 2 && u > 0.2) c = dk(c);
      P.set(x, y, c);
    }
  for (let x = c0; x < c0 + 12; x++) {
    P.set(x, base - 25, 'K');
    P.set(x, base - 21, 'K');
    for (let y = base - 24; y < base - 21; y++) P.set(x, y, 'n');
  }
  for (let i = 0; i < 4; i++) {
    const rx = c0 + 1 + i * 3;
    const on = (i + f) % 4 === 0;
    P.set(rx, base - 23, on ? 'W' : G[pulse]);
    P.set(rx + 1, base - 24 + (i % 2) * 2, on ? 'C' : G[pulse - 1]);
  }
  P.rect('K', c0 - 4, ct - 1, 20, 5);
  P.rect('M', c0 - 3, ct, 18, 1);
  P.rect('m', c0 - 3, ct + 1, 18, 1);
  P.rect('N', c0 - 3, ct + 2, 18, 1);
  P.rect('n', c0 + 9, ct + 1, 6, 2);
  // Table slab: front face.
  const tx0 = cx - 24;
  const tw = 48;
  const tTop = 16;
  const tBot = 32; // first row of the front face
  P.rect('K', tx0 - 1, tBot, tw + 2, 6);
  for (let x = tx0; x < tx0 + tw; x++) {
    const u = (x - tx0) / tw;
    P.set(x, tBot, 'm');
    for (let y = tBot + 1; y < tBot + 4; y++) P.set(x, y, u < 0.12 ? 'm' : u > 0.8 ? 'n' : 'N');
    P.set(x, tBot + 4, 'n');
  }
  for (let i = 0; i < 6; i++) {
    const gx = tx0 + 4 + i * 8;
    const on = (i + f) % 6 === 0 || (i + f) % 6 === 3;
    const col = on ? 'C' : G[pulse];
    P.set(gx, tBot + 2, col);
    P.set(gx + 1, tBot + 1, col);
    P.set(gx + 2, tBot + 2, col);
    P.set(gx + 1, tBot + 3, on ? 'W' : col);
  }
  // Table top: stone rim, rounded corners.
  const rr = 3;
  const inTop = (x: number, y: number) => {
    if (x < tx0 || x >= tx0 + tw || y < tTop || y >= tBot) return false;
    const ex = x < tx0 + rr ? tx0 + rr - x - 0.5 : x >= tx0 + tw - rr ? x - (tx0 + tw - rr) + 0.5 : 0;
    const ey = y < tTop + rr ? tTop + rr - y - 0.5 : 0;
    return ex * ex + ey * ey <= rr * rr + 0.5;
  };
  for (let y = tTop - 1; y < tBot; y++)
    for (let x = tx0 - 1; x <= tx0 + tw; x++) {
      if (!inTop(x, y)) continue;
      if (!inTop(x - 1, y) || !inTop(x + 1, y) || !inTop(x, y - 1)) {
        P.set(x, y, 'K');
        continue;
      }
      P.set(x, y, y < tTop + 2 || x < tx0 + 3 ? 'M' : 'm');
    }
  // Rune studs on the rim (a chasing light).
  const studs: Pt[] = [[tx0 + 6, tTop + 1], [cx - 6, tTop + 1], [cx + 6, tTop + 1], [tx0 + tw - 7, tTop + 1], [tx0 + tw - 7, tBot - 2], [cx + 6, tBot - 2], [cx - 6, tBot - 2], [tx0 + 6, tBot - 2]];
  studs.forEach(([sx, sy], i) => {
    const on = i === f;
    P.set(sx, sy, on ? 'W' : G[pulse]);
    P.set(sx + 1, sy, on ? 'C' : G[Math.max(0, pulse - 1)]);
  });
  // Scroll rollers.
  const mx = tx0 + 7;
  const my = tTop + 3;
  const mw = 34;
  const mh = 11;
  for (const rx of [mx - 3, mx + mw]) {
    P.rect('K', rx - 1, my - 2, 5, mh + 4);
    P.rect('l', rx, my - 1, 3, mh + 2);
    P.rect('L', rx, my - 1, 1, mh + 2);
    P.rect('D', rx + 2, my - 1, 1, mh + 2);
    P.rect('5', rx, my - 2, 3, 1);
    P.rect('A', rx, my + mh + 1, 3, 1);
  }
  // The map itself.
  const xMark: Pt = [27, 7];
  const castleAt: Pt = [12, 3];
  for (let y = 0; y < mh; y++)
    for (let x = 0; x < mw; x++) {
      let c = hash(x, y, 5) < 0.12 ? 'i' : 'I';
      if (y === mh - 1 || y === 0) c = 'i';
      const land = inE(x, y, 12, 4, 8, 3.6) || inE(x, y, 21, 7.5, 8, 3) || inE(x, y, 5, 6, 4, 4);
      if (land) c = inE(x, y + 1, 12, 4, 8, 3.6) || inE(x, y + 1, 21, 7.5, 8, 3) || inE(x, y + 1, 5, 6, 4, 4) ? (hash(x, y, 9) < 0.2 ? 'H' : 'h') : 'G';
      if (inE(x, y, 31, 0, 8, 5.5)) c = (x * 3 + y * 5) % 9 === 0 ? 'C' : inE(x, y, 33, -1, 5, 3.4) ? 'B' : 'c';
      if (inE(x, y, 3, 9, 3.6, 2)) c = 'c';
      P.set(mx + x, my + y, c);
    }
  // River.
  for (let k = 0; k < 9; k++) P.set(mx + 5 + k + (k > 5 ? 1 : 0), my + 8 - Math.round(k * 0.6), 'c');
  // Mountains, forest, castle, path, X.
  for (const [ax, ay] of [[3, 2], [7, 1]] as const) {
    P.set(mx + ax, my + ay, 'M');
    P.set(mx + ax - 1, my + ay + 1, 'm');
    P.set(mx + ax, my + ay + 1, 'N');
    P.set(mx + ax + 1, my + ay + 1, 'n');
  }
  for (const [fx, fy] of [[17, 7], [19, 6], [21, 8], [16, 5]] as const) {
    P.set(mx + fx, my + fy, 'j');
    P.set(mx + fx, my + fy + 1, 'f');
  }
  P.rect('m', mx + castleAt[0], my + castleAt[1], 3, 2);
  P.set(mx + castleAt[0] + 1, my + castleAt[1] - 1, 'T');
  P.set(mx + castleAt[0] + 1, my + castleAt[1] - 2, '4');
  P.set(mx + castleAt[0] + 1, my + castleAt[1] + 1, 'K');
  for (let k = 0; k < 14; k += 2) {
    const t = k / 14;
    P.set(mx + 15 + Math.round(t * 11), my + 4 + Math.round(Math.sin(t * 3) * 2 + t * 2), 'z');
  }
  const xc = f % 4 < 2 ? '3' : '4';
  for (const [dx, dy] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]] as const) P.set(mx + xMark[0] + dx, my + xMark[1] + dy, xc);
  // Compass.
  P.set(mx + 30, my + 8, 'A');
  P.set(mx + 30, my + 7, 'z');
  P.set(mx + 29, my + 8, 'a');
  P.set(mx + 31, my + 8, 'a');
  P.set(mx + 30, my + 9, 'a');
  // Floating gem above the map, bobbing, with orbiting motes.
  const bob = [0, 0, -1, -1, -1, 0, 0, 1][f];
  const gyc = 7 + bob;
  for (let dy = -5; dy <= 5; dy++)
    for (let dx = -4; dx <= 4; dx++) {
      const m = Math.abs(dx) / 4 + Math.abs(dy) / 5;
      if (m > 1.05) continue;
      let c: string;
      if (m > 0.8) c = 'K';
      else if (dx <= 0 && dy <= 0) c = dx === -1 && dy === -2 ? 'W' : 'C';
      else if (dx > 0 && dy <= 0) c = 'V';
      else if (dx <= 0) c = 'U';
      else c = 'T';
      P.set(cx + dx, gyc + dy, c);
    }
  P.set(cx, gyc - 3, 'W');
  for (let k = 0; k < 3; k++) {
    const a = (f / 8) * Math.PI * 2 + (k * Math.PI * 2) / 3;
    const ox = Math.round(Math.cos(a) * 9);
    const oy = Math.round(Math.sin(a) * 3);
    spark(P, cx + ox, gyc + 2 + oy, oy < 0 ? 0 : 1, 'W', oy < 0 ? 'V' : 'C');
  }
  // Light falling from the gem onto the map.
  for (const [lx, ly] of [[cx, my + 2], [cx - 1, my + 3], [cx + 1, my + 3]] as const) if (f % 2 === 0) P.set(lx, ly, 'S');
  const a = done(P, cx, base);
  return shadowed(a, 20, 4, 3, 0.22, (g, ax, ay) => {
    blob(g, ax, ay - 40, 30, 22, 'V', 0.06 + pulse * 0.025);
    blob(g, ax, ay - 58, 9, 9, 'C', 0.12 + pulse * 0.04);
    blob(g, ax, ay - 3, 24, 6, 'V', 0.08 + pulse * 0.02);
  }, 6);
}

// ---------------------------------------------------------------- dragons

/** Friendly teal dragon resting on a mossy rock: breathing, a blink, tail swish, a puff of smoke. */
export function dragonPerched(): Anim {
  return cached('dragonPerched', () => ({ frames: Array.from({ length: 12 }, (_, f) => dragonFrame(f)), fps: 4 }));
}

/** Copy of a cached base buffer (static parts rendered once, animated parts drawn per frame). */
function fromBase(key: string, w: number, h: number, paint: (P: Pix) => void): Pix {
  const src = cached(`base:${key}`, () => {
    const B = new Pix(w, h);
    paint(B);
    return B;
  });
  const P = new Pix(w, h);
  P.d.set(src.d);
  return P;
}

function dragonFrame(f: number): Anchored {
  const base = 60;
  const breathe = [0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0][f];
  const blink = f === 10;
  const swish = Math.round(Math.sin((f / 12) * Math.PI * 2) * 2);
  const puff = f >= 8 ? f - 8 : -1;
  // Rock (static).
  const P = fromBase('dragonRock', 74, 64, (R) => lobesInto(R, [
    { x: 37, y: 50, r: 15 },
    { x: 23, y: 53, r: 9 },
    { x: 51, y: 53, r: 9 },
    { x: 31, y: 46, r: 9 },
    { x: 44, y: 47, r: 9 },
  ], {
    ramp: STONE,
    outline: 'k',
    seed: 3,
    noise: 0.2,
    paint: (x, y, lv) => {
      const v = hash(x >> 1, y >> 1, 7);
      if (y < 47 && lv >= 0.6 && v < 0.4) return v < 0.15 ? 'J' : 'j';
      if (y < 50 && lv >= 0.3 && v < 0.1) return 'F';
      return null;
    },
  }, 1.4));
  // Wing (behind the body).
  const wy = -breathe;
  const shoulder: Pt = [42, 26 + wy];
  const wrist: Pt = [50, 12 + wy];
  const tip: Pt = [63, 5 + wy];
  const trail: Pt[] = [[64, 14 + wy], [60, 16 + wy], [59, 22 + wy], [55, 24 + wy], [53, 30 + wy], [47, 32 + wy]];
  const wingPts: Pt[] = [shoulder, wrist, tip, ...trail];
  const nearArm = (x: number, y: number) => {
    const dl = (p: Pt, q: Pt) => {
      const vx = q[0] - p[0];
      const vy = q[1] - p[1];
      const t = Math.max(0, Math.min(1, ((x - p[0]) * vx + (y - p[1]) * vy) / (vx * vx + vy * vy)));
      return Math.hypot(x - (p[0] + vx * t), y - (p[1] + vy * t));
    };
    return Math.min(dl(shoulder, wrist), dl(wrist, tip));
  };
  poly(P, wingPts, (x, y) => {
    const d = nearArm(x + 0.5, y + 0.5);
    if (d < 1.3) return 'U';
    if (d < 3.2) return 'Y';
    return inPoly(x + 0.5, y + 2.5, wingPts) ? 'X' : '%';
  });
  for (const q of [[63, 14], [58, 23], [52, 31]] as const)
    for (let k = 1; k < 10; k++) {
      const t = k / 10;
      const x = Math.round(wrist[0] + (q[0] - wrist[0]) * t);
      const y = Math.round(wrist[1] + (q[1] + wy - wrist[1]) * t);
      if (P.get(x, y) && P.get(x, y) !== 'K') P.set(x, y, '%');
    }
  // Spines along the back (bases hidden by the body).
  for (const [sx, sy] of [[33, 21], [39, 20], [45, 23], [49, 28], [52, 34]] as const)
    stamp(P, sx - 2, sy - 4 - (sx < 40 ? breathe : 0), ['..K..', '.K6K.', 'K65AK', 'K5AAK']);
  // Tail curling round the front of the rock, ending in a spade.
  const tipX = 15 + swish;
  const tipY = 47 - Math.abs(swish);
  lobesInto(P, tube([[50, 40], [54, 46], [51, 52], [42, 55], [32, 56], [23, 54], [tipX + 3, 51], [tipX, tipY]], 4.2, 1.4), {
    ramp: DRAGON,
    outline: 'K',
    seed: 2,
  });
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++) {
      const m = Math.abs(dx) + Math.abs(dy);
      if (m > 3) continue;
      P.set(tipX - 1 + dx, tipY - 2 + dy, m === 3 ? 'K' : dx + dy < 0 ? 'V' : dx + dy === 0 ? 'U' : 'T');
    }
  // Body + haunch.
  lobesInto(P, [{ x: 38, y: 33, r: 10.5 + breathe * 0.7 }, { x: 34, y: 38, r: 8 }], {
    ramp: DRAGON,
    outline: 'K',
    seed: 5,
    paint: (x, y, lv) => {
      if (inE(x, y, 33, 36, 5.8, 8.5 + breathe * 0.4)) return y % 3 === 0 ? 't' : lv > 0.6 ? 'I' : 'i';
      return null;
    },
  });
  lobesInto(P, [{ x: 47, y: 41, r: 6.5 }], { ramp: DRAGON, outline: 'K', seed: 6 });
  lobesInto(P, [{ x: 51, y: 46, r: 3 }], { ramp: DRAGON, outline: 'K', seed: 7 });
  P.set(49, 48, 'I');
  P.set(51, 48, 'I');
  // Front paws on the rock.
  for (const [px, py] of [[29, 41], [35, 42]] as const) {
    lobesInto(P, [{ x: px, y: py, r: 3.2 }], { ramp: DRAGON, outline: 'K', seed: px });
    P.set(px - 1, py + 2, 'I');
    P.set(px + 1, py + 2, 'I');
  }
  // Neck.
  lobesInto(P, [{ x: 29, y: 27, r: 6 }], {
    ramp: DRAGON,
    outline: 'K',
    seed: 8,
    paint: (x, y, lv) => (inE(x, y, 27, 30, 3.2, 5) ? (y % 3 === 0 ? 't' : lv > 0.6 ? 'I' : 'i') : null),
  });
  // Horns (behind the head), then the head with its muzzle.
  for (const path of [[[27, 12], [29, 8], [32, 5], [35, 4]], [[20, 11], [20, 7], [22, 4], [24, 3]]] as const)
    lobesInto(P, tube(path, 2.2, 0.8), { ramp: GOLD, outline: 'K', seed: 9 });
  // Ear fin.
  poly(P, [[28, 15], [35, 12], [33, 19]], (x, y) => (x + y < 47 ? 'V' : 'U'));
  lobesInto(P, [{ x: 23, y: 18, r: 9 }, { x: 15, y: 22, r: 5.5 }, { x: 19, y: 23, r: 6 }], { ramp: DRAGON, outline: 'K', seed: 10 });
  // Face: big shiny eye (or a blink), nostril, smile, blush.
  if (blink) {
    P.set(16, 18, 'K');
    P.set(17, 19, 'K');
    P.set(18, 19, 'K');
    P.set(19, 18, 'K');
  } else {
    P.rect('K', 16, 16, 3, 4);
    P.set(16, 16, 'W');
    P.set(17, 16, 'W');
    P.set(16, 17, 'S');
    P.set(18, 19, 'b');
  }
  P.set(15, 15, 'T');
  P.set(16, 14, 'T');
  P.set(10, 20, 'K');
  P.set(11, 21, 'T');
  for (const [mx, my] of [[12, 25], [13, 26], [14, 26], [15, 26], [16, 25]] as const) P.set(mx, my, 'K');
  P.set(20, 23, '+');
  P.set(21, 23, '+');
  P.set(21, 22, 'q');
  // Belly-teal cheek highlight.
  P.set(25, 13, 'S');
  P.set(26, 13, 'S');
  // A happy puff of smoke while exhaling.
  if (puff >= 0) {
    for (let k = 0; k <= Math.min(puff, 2); k++) {
      const px = 7 - k * 2 - (puff - k);
      const py = 17 - k * 3 - (puff - k);
      const r = 1.4 + k * 0.5;
      ellipse(P, px, py, r + 0.8, r + 0.8, () => 'N');
      ellipse(P, px, py, r, r, (u, v) => (u + v < 0.9 ? 'M' : 'm'));
    }
  }
  return shadowed(done(P, 37, base), 26, 4, 3, 0.24);
}

/** Small hovering companion dragon: 4 frames per direction (bob + wing flap). Anchor = ground point. */
export function babyDragon(): Record<Dir, Anchored[]> {
  return cached('babyDragon', () => ({
    down: [0, 1, 2, 3].map((f) => babyFrame('down', f)),
    up: [0, 1, 2, 3].map((f) => babyFrame('up', f)),
    left: [0, 1, 2, 3].map((f) => babyFrame('left', f)),
    right: [0, 1, 2, 3].map((f) => babyFrame('right', f)),
  }));
}

function babyFrame(dir: Dir, f: number): Anchored {
  const P = new Pix(28, 30);
  const cx = 14;
  const ground = 28;
  const bob = [0, -1, -1, 0][f];
  const flap = [0, 1, 2, 1][f];
  const y0 = 5 + bob;
  const B = DRAGON;
  const wing = (rx: number, ry: number, s: number, scale = 1) => {
    const tipY = ry - Math.round((8 - flap * 3) * scale);
    const tipX = rx + Math.round(s * (7 + (flap === 2 ? 1 : 0)) * scale);
    const pts: Pt[] = [[rx, ry - 1], [tipX, tipY], [tipX + s * 1, tipY + 3], [rx + s * Math.round(5 * scale), ry + 2], [rx + s * 2, ry + 3], [rx, ry + 2]];
    poly(P, pts, (x, y) => (y < tipY + 2 + Math.abs(x - tipX) * 0.2 ? 'Y' : 'X'));
  };
  const head = (hx: number, hy: number, extra: Lobe[] = []) => lobesInto(P, [{ x: hx, y: hy, r: 5 }, ...extra], { ramp: B, outline: 'K', seed: 3 });
  const horns = (pairs: readonly (readonly Pt[])[]) => {
    for (const p of pairs) lobesInto(P, tube(p, 1.5, 0.7), { ramp: GOLD, outline: 'K', seed: 4 });
  };
  const belly = (bx: number, by: number, rx: number, ry: number) => (x: number, y: number, lv: number) =>
    inE(x, y, bx, by, rx, ry) ? (y % 2 === 0 ? 'i' : lv > 0.5 ? 'I' : 'i') : null;
  if (dir === 'down') {
    wing(cx - 3, y0 + 10, -1);
    wing(cx + 3, y0 + 10, 1);
    lobesInto(P, tube([[cx + 3, y0 + 15], [cx + 7, y0 + 16], [cx + 8, y0 + 13]], 1.6, 0.9), { ramp: B, outline: 'K' });
    lobesInto(P, [{ x: cx, y: y0 + 13, r: 4.3 }], { ramp: B, outline: 'K', seed: 2, paint: belly(cx, y0 + 14, 2.6, 3.2) });
    for (const fx of [cx - 3, cx + 2]) {
      P.rect('K', fx, y0 + 17, 2, 2);
      P.set(fx, y0 + 17, 'U');
    }
    horns([[[cx - 3, y0 + 3], [cx - 4, y0 - 1]], [[cx + 3, y0 + 3], [cx + 4, y0 - 1]]]);
    head(cx, y0 + 6);
    ellipse(P, cx, y0 + 8.8, 2.6, 1.6, (u, v) => (v < 0.5 ? 'V' : 'U'));
    for (const ex of [cx - 3, cx + 2]) {
      P.rect('K', ex, y0 + 5, 2, 2);
      P.set(ex, y0 + 5, 'W');
    }
    P.set(cx - 1, y0 + 9, 'T');
    P.set(cx + 1, y0 + 9, 'T');
    P.set(cx - 4, y0 + 8, '+');
    P.set(cx + 4, y0 + 8, '+');
  } else if (dir === 'up') {
    lobesInto(P, [{ x: cx, y: y0 + 13, r: 4.3 }], { ramp: B, outline: 'K', seed: 2 });
    lobesInto(P, tube([[cx, y0 + 15], [cx + 1, y0 + 19], [cx + 4, y0 + 20], [cx + 6, y0 + 18]], 1.8, 0.9), { ramp: B, outline: 'K' });
    head(cx, y0 + 6);
    horns([[[cx - 3, y0 + 4], [cx - 4, y0]], [[cx + 3, y0 + 4], [cx + 4, y0]]]);
    for (const sy of [y0 + 11, y0 + 13]) {
      P.set(cx, sy, '5');
      P.set(cx, sy - 1, '6');
    }
    wing(cx - 1, y0 + 11, -1);
    wing(cx + 1, y0 + 11, 1);
  } else {
    const s = dir === 'right' ? 1 : -1;
    lobesInto(P, tube([[cx - s * 3, y0 + 14], [cx - s * 7, y0 + 15], [cx - s * 9, y0 + 12]], 1.9, 0.9), { ramp: B, outline: 'K' });
    wing(cx - s * 2, y0 + 10, -s, 0.7);
    lobesInto(P, [{ x: cx - s, y: y0 + 13, r: 4.1 }], { ramp: B, outline: 'K', seed: 2, paint: belly(cx + s * 1.8, y0 + 14, 2, 3) });
    for (const fx of [cx + s * 1, cx - s * 3]) {
      P.rect('K', fx, y0 + 17, 2, 2);
      P.set(fx, y0 + 17, 'U');
    }
    horns([[[cx - s * 1, y0 + 3], [cx - s * 3, y0 + 1], [cx - s * 4, y0 + 1]], [[cx + s * 1, y0 + 3], [cx, y0], [cx - s * 1, y0 - 1]]]);
    head(cx + s * 2, y0 + 7, [{ x: cx + s * 6, y: y0 + 9, r: 2.8 }]);
    P.rect('K', cx + s * 3 - (s < 0 ? 1 : 0), y0 + 5, 2, 2);
    P.set(cx + s * 3 - (s < 0 ? 0 : -1) - (s < 0 ? 1 : 0), y0 + 5, 'W');
    P.set(cx + s * 8, y0 + 8, 'T');
    P.set(cx + s * 2, y0 + 9, '+');
    wing(cx - s * 1, y0 + 10, -s);
  }
  return layered(done(P, cx, ground), 2, (g, ax, ay) => blob(g, ax + 1, ay, 5, 1.6, 'K', 0.22));
}

/** Top-down gliding dragon (faces right; mirror for left) with 4 wing frames, plus its ground shadow. */
export function flyingDragon(): { body: Anchored[]; shadow: Anchored } {
  return cached('flyingDragon', () => {
    const spans = [1, 0.72, 0.45, 0.72];
    const body = spans.map((s, f) => flyFrame(s, f));
    const sil = flyFrame(0.72, 1, true);
    const c = document.createElement('canvas');
    c.width = sil.sprite.w;
    c.height = sil.sprite.h;
    const g = c.getContext('2d')!;
    g.globalAlpha = 0.24;
    g.drawImage(sil.sprite.canvas, 0, 0);
    return { body, shadow: { sprite: { canvas: c, w: c.width, h: c.height }, ax: sil.ax, ay: sil.ay } };
  });
}

function flyFrame(s: number, f: number, silhouette = false): Anchored {
  const P = new Pix(74, 70);
  const cx = 34;
  const cy = 35;
  const tailWave = [0, 1, 0, -1][f];
  // Wings: north (lit) and south (shaded), membrane with arm bones.
  for (const side of [-1, 1]) {
    const Y = (dy: number) => cy + side * dy;
    const wrist: Pt = [cx + 6, Y(4 + 12 * s)];
    const tip: Pt = [cx - 1, Y(4 + 28 * s)];
    // Leading edge (arm), then a scalloped trailing edge between three finger tips.
    const f1: Pt = [cx - 7, Y(4 + 21 * s)];
    const f2: Pt = [cx - 13, Y(4 + 13 * s)];
    const f3: Pt = [cx - 14, Y(4 + 5 * s)];
    const pts: Pt[] = [[cx + 4, Y(3)], wrist, tip, [cx - 3, Y(4 + 20 * s)], f1, [cx - 8, Y(4 + 15 * s)], f2, [cx - 11, Y(4 + 8 * s)], f3, [cx - 7, Y(3)]];
    const lit = side < 0;
    poly(P, pts, (x, y) => {
      const t = (Math.abs(y + 0.5 - cy) - 3) / Math.max(1, 28 * s);
      const nearLead = x + 0.5 > cx + 3.5 - t * 7;
      if (nearLead) return lit ? 'U' : 'T';
      return lit ? (t > 0.45 ? 'Y' : 'X') : t > 0.45 ? 'X' : '%';
    });
    for (const q of [f1, f2, f3]) {
      for (let k = 1; k < 10; k++) {
        const t = k / 10;
        const x = Math.round(wrist[0] + (q[0] - wrist[0]) * t);
        const y = Math.round(wrist[1] + (q[1] - wrist[1]) * t);
        if (P.get(x, y) && P.get(x, y) !== 'K') P.set(x, y, lit ? 'X' : '%');
      }
    }
  }
  // Tail.
  lobesInto(P, tube([[cx - 8, cy], [cx - 16, cy + tailWave], [cx - 23, cy - tailWave * 2 + 1], [cx - 29, cy + tailWave]], 3.6, 1.1), { ramp: DRAGON, outline: 'K', seed: 2 });
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++) {
      const m = Math.abs(dx) + Math.abs(dy);
      if (m <= 3) P.set(cx - 31 + dx, cy + tailWave + dy, m === 3 ? 'K' : dy < 0 ? 'V' : 'U');
    }
  // Body, neck and head.
  lobesInto(P, [{ x: cx - 4, y: cy, r: 5.5 }, { x: cx + 1, y: cy, r: 6.5 }, { x: cx + 7, y: cy, r: 4.5 }], { ramp: DRAGON, outline: 'K', seed: 3 }, 1.15);
  for (const path of [[[cx + 12, cy - 3], [cx + 9, cy - 6], [cx + 6, cy - 7]], [[cx + 12, cy + 3], [cx + 9, cy + 6], [cx + 6, cy + 7]]] as const)
    lobesInto(P, tube(path, 1.6, 0.7), { ramp: GOLD, outline: 'K', seed: 4 });
  lobesInto(P, [{ x: cx + 13, y: cy, r: 4.6 }, { x: cx + 18, y: cy, r: 3 }], { ramp: DRAGON, outline: 'K', seed: 5 });
  // Spines down the back, eyes.
  for (let x = cx - 9; x <= cx + 8; x += 3) {
    P.set(x, cy, '5');
    P.set(x, cy - 1, '6');
  }
  P.set(cx + 14, cy - 3, 'K');
  P.set(cx + 14, cy + 2, 'K');
  P.set(cx + 13, cy - 3, 'W');
  if (silhouette) for (let i = 0; i < P.d.length; i++) if (P.d[i]) P.d[i] = 75; // 'K'
  return done(P, cx, cy);
}

// ---------------------------------------------------------------- ruins + nature magic

/** Broken column with fluting, moss and (some seeds) a fallen drum. arg = seed. */
export function ruinPillar(seed: number): Anchored {
  return cached(`ruinPillar:${seed}`, () => {
    const hgt = [34, 24, 16][((seed % 3) + 3) % 3];
    const P = new Pix(30, hgt + 14);
    const cx = 12;
    const base = hgt + 11;
    const x0 = cx - 5;
    const cw = 10;
    const top = base - 5 - hgt;
    const topAt = (x: number) => top + Math.round(Math.abs(Math.sin(x * 1.7 + seed)) * 3 + hash(x, 1, seed) * 2);
    for (let x = x0 - 1; x <= x0 + cw; x++) {
      const t = topAt(x);
      for (let y = t - 1; y < base - 4; y++) {
        const edge = x === x0 - 1 || x === x0 + cw || y === t - 1;
        if (edge) {
          P.set(x, y, 'K');
          continue;
        }
        const u = (x - x0 + 0.5) / cw;
        let c = u < 0.2 ? 'M' : u < 0.45 ? 'm' : u < 0.78 ? 'N' : 'n';
        if ((x - x0) % 3 === 2) c = dk(c);
        if ((base - 5 - y) % 9 === 8) c = 'n';
        if (y <= t + 1) c = u < 0.6 ? 'M' : 'm'; // broken top face
        if (hash(x, y, seed + 2) < 0.04) c = 'n';
        P.set(x, y, c);
      }
    }
    // Plinth.
    P.rect('K', x0 - 3, base - 5, cw + 6, 6);
    P.rect('M', x0 - 2, base - 4, cw + 4, 1);
    P.rect('m', x0 - 2, base - 3, cw + 4, 1);
    P.rect('N', x0 - 2, base - 2, cw + 4, 1);
    P.rect('n', x0 + cw - 1, base - 3, 3, 2);
    // Moss on the broken top and creeping up from the base.
    for (let x = x0; x < x0 + cw; x++) {
      const t = topAt(x);
      const v = hash(x, 4, seed);
      if (v < 0.65) P.set(x, t, v < 0.3 ? 'J' : 'j');
      if (v < 0.25) P.set(x, t - 1, 'j');
      const up = Math.round(hash(x, 5, seed) * 7);
      for (let y = base - 6; y > base - 6 - up; y--) if (hash(x, y, seed) < 0.6) P.set(x, y, x < cx ? 'j' : 'F');
    }
    // Fallen drum beside it.
    if (seed % 2 === 0) {
      const fx = x0 + cw + 3;
      P.rect('K', fx, base - 7, 11, 8);
      P.rect('m', fx + 1, base - 6, 9, 2);
      P.rect('N', fx + 1, base - 4, 9, 2);
      P.rect('n', fx + 1, base - 2, 9, 1);
      for (let x = fx + 2; x < fx + 10; x += 3) P.rect('n', x, base - 6, 1, 4);
      ellipse(P, fx + 10, base - 3.5, 2.5, 4, (u) => (u < 0.5 ? 'M' : 'm'));
      P.set(fx + 3, base - 7, 'j');
      P.set(fx + 4, base - 7, 'J');
    }
    for (const tx of [x0 - 4, x0 + cw + 1]) {
      P.set(tx, base, 'G');
      P.set(tx + 1, base - 1, 'h');
      P.set(tx + 2, base, 'G');
    }
    return shadowed(done(P, cx, base), 9, 3, 3);
  });
}

/** Low broken wall segment with stepped tops, moss and rubble. arg = seed. */
export function ruinWall(seed: number): Anchored {
  return cached(`ruinWall:${seed}`, () => {
    const W = 52;
    const P = new Pix(W + 6, 30);
    const base = 27;
    const tmp = new Pix(W + 6, 30);
    stoneWall(tmp, 3, base - 22, W - 2, 22, seed + 7);
    const col = (x: number) => Math.floor((x - 3) / 7);
    const hOf = (c: number) => 8 + Math.round(hash(c, 2, seed) * 13);
    const topAt = (x: number) => base - hOf(col(x)) + (hash(x, 3, seed) < 0.3 ? 1 : 0);
    const inside = (x: number, y: number) => x >= 3 && x < W + 1 && y >= topAt(x) && y < base;
    for (let y = base - 24; y < base; y++)
      for (let x = 2; x <= W + 1; x++) {
        if (!inside(x, y)) {
          if (inside(x - 1, y) || inside(x + 1, y) || inside(x, y + 1)) P.set(x, y, 'K');
          continue;
        }
        if (y === base - 1) {
          P.set(x, y, 'K');
          continue;
        }
        let c = tmp.get(x, y) ?? 'N';
        if (y < topAt(x) + 2) c = y === topAt(x) ? 'M' : 'm';
        P.set(x, y, c);
      }
    // Moss on the tops, ivy trailing down.
    for (let x = 3; x < W + 1; x++) {
      const t = topAt(x);
      const v = hash(x, 6, seed);
      if (v < 0.55) P.set(x, t, v < 0.25 ? 'J' : 'j');
      if (v < 0.18) P.set(x, t - 1, 'j');
      if (v > 0.9) for (let k = 1; k < 6; k++) if (inside(x, t + k)) P.set(x, t + k, k % 2 ? 'F' : 'j');
    }
    // Rubble + tufts.
    for (const [rx, rw] of [[0, 4], [W + 1, 5], [W - 18, 3]] as const) {
      P.rect('K', rx, base - 3, rw + 2, 4);
      P.rect('m', rx + 1, base - 2, rw, 2);
      P.rect('M', rx + 1, base - 2, rw - 1, 1);
    }
    for (const tx of [6, 19, 33, 45]) {
      P.set(tx, base, 'G');
      P.set(tx + 1, base - 1, 'h');
      P.set(tx + 2, base, 'G');
    }
    return shadowed(done(P, (W + 6) >> 1, base), 24, 3, 3);
  });
}

/** Rounded rock with a soft moss cap. arg = seed. */
export function mossRock(seed: number): Anchored {
  return cached(`mossRock:${seed}`, () => {
    const w = 18 + (((seed % 3) + 3) % 3) * 3;
    const h = 14;
    const P = new Pix(w + 4, h + 4);
    const cx = (w + 4) / 2;
    lobesInto(P, [
      { x: cx, y: h * 0.62, r: h * 0.6 },
      { x: cx - w * 0.22, y: h * 0.7, r: h * 0.45 },
      { x: cx + w * 0.24, y: h * 0.72, r: h * 0.42 },
    ], {
      ramp: STONE,
      outline: 'k',
      seed,
      noise: 0.2,
      paint: (x, y, lv) => {
        const v = hash(x >> 1, y >> 1, seed + 3);
        const cap = y < h * 0.55 + Math.sin(x * 0.9 + seed) * 1.5;
        if (cap && lv > 0.3) return v < 0.3 ? 'J' : lv > 0.6 ? 'j' : 'F';
        return null;
      },
    }, 1.15);
    P.set(Math.round(cx - 5), h + 1, 'G');
    P.set(Math.round(cx - 4), h, 'h');
    P.set(Math.round(cx + 6), h + 1, 'G');
    P.set(Math.round(cx + 7), h, 'H');
    return shadowed(done(P, Math.round(cx), h + 1), Math.round(w * 0.5), 3, 2);
  });
}

/** Glowing crystal cluster (arg = colour key: V teal, Y violet, q pink, 6 gold, c blue, 4 red). */
export function crystal(key: string): Anim {
  return cached(`crystal:${key}`, () => {
    const levels = [2, 3, 3, 2, 1, 1];
    return { frames: levels.map((lv, f) => crystalFrame(key, lv, f)), fps: 3 };
  });
}

function crystalFrame(key: string, level: number, f: number): Anchored {
  const R = glowOf(key);
  const P = new Pix(32, 32);
  const base = 28;
  const shards = [
    { x: 15, h: 22, w: 7, tilt: 1 },
    { x: 9, h: 14, w: 5, tilt: -3 },
    { x: 21, h: 15, w: 5, tilt: 3 },
    { x: 5, h: 8, w: 4, tilt: -3 },
    { x: 25, h: 8, w: 4, tilt: 2 },
    { x: 13, h: 7, w: 4, tilt: -1 },
  ];
  for (const s of shards) {
    const l = s.x - s.w / 2;
    const r = s.x + s.w / 2;
    const tipY = base - s.h;
    const sh = base - s.h + s.w * 0.7;
    const pts: Pt[] = [[l, base], [l + s.tilt * 0.85, sh], [s.x + s.tilt, tipY], [r + s.tilt * 0.85, sh], [r, base]];
    poly(P, pts, (x, y) => {
      const k = (base - y) / s.h;
      const mid = s.x + s.tilt * k;
      const d = x + 0.5 - mid;
      const tipZone = y < sh + 1;
      if (Math.abs(d) < 0.6) return tipZone ? R[4] : R[3];
      if (d < 0) return tipZone ? R[3] : y > base - 3 ? R[1] : R[2];
      return tipZone ? R[2] : y > base - 4 ? R[0] : R[1];
    }, R[0] === 'T' || R[0] === '%' ? 'K' : dk(R[0]));
  }
  // Base stones.
  for (const [sx, rx] of [[7, 3.5], [16, 4.5], [24, 3.5]] as const) ellipse(P, sx, base, rx, 2, (u, v) => (v > 0.7 || u > 0.8 ? 'k' : u + v < 0.6 ? 'N' : 'n'));
  // Glints.
  const glints: Pt[] = [[16, 9], [7, 17], [23, 15], [15, 9], [24, 16], [7, 16]];
  const [gx, gy] = glints[f];
  spark(P, gx, gy, f % 3 === 0 ? 2 : 1, 'W', R[3]);
  return shadowed(done(P, 16, base), 12, 3, 2, 0.2, (g, ax, ay) => {
    blob(g, ax, ay - 11, 15, 13, R[2], 0.08 + level * 0.05);
    blob(g, ax, ay, 14, 4, R[3], 0.1 + level * 0.04);
  }, 6);
}

/** Cluster of glowing mushrooms (arg = colour key, default teal). */
export function glowShroom(key: string): Anim {
  return cached(`glowShroom:${key}`, () => {
    const levels = [2, 3, 3, 2, 1, 1];
    return { frames: levels.map((lv, f) => shroomFrame(key, lv, f)), fps: 2 };
  });
}

function shroomFrame(key: string, level: number, f: number): Anchored {
  const R = glowOf(key);
  const P = new Pix(24, 22);
  const base = 19;
  const shrooms = [
    { x: 6, h: 7, r: 3.5 },
    { x: 17, h: 5, r: 2.6 },
    { x: 12, h: 10, r: 4.6 },
  ];
  for (const s of shrooms) {
    const capY = base - s.h;
    P.rect('K', s.x - 2, capY, 4, s.h + 1);
    P.rect('I', s.x - 1, capY, 1, s.h);
    P.rect('i', s.x, capY, 1, s.h);
    for (let y = Math.floor(capY - s.r); y <= capY + 1; y++)
      for (let x = Math.floor(s.x - s.r - 1); x <= Math.ceil(s.x + s.r); x++) {
        if (!inE(x, y, s.x, capY + 1, s.r + 0.6, s.r * 0.85 + 0.6) || y > capY + 1) continue;
        const inner = inE(x, y, s.x, capY + 1, s.r - 0.4, s.r * 0.85 - 0.4) && y < capY + 1;
        if (!inner) {
          P.set(x, y, R[0] === 'T' ? 'K' : dk(R[0]));
          continue;
        }
        const u = (x + 0.5 - (s.x - s.r)) / (2 * s.r);
        let t = u < 0.35 ? level + 1 : u < 0.7 ? level : level - 1;
        if (y === capY) t = level - 1;
        P.set(x, y, R[Math.max(0, Math.min(4, t))]);
      }
    P.set(Math.round(s.x - s.r * 0.4), capY - Math.round(s.r * 0.5), 'W');
    P.set(Math.round(s.x + s.r * 0.35), capY - 1, R[4]);
  }
  for (const tx of [2, 20]) {
    P.set(tx, base, 'G');
    P.set(tx + 1, base - 1, 'h');
  }
  // Spores drifting up.
  for (let k = 0; k < 2; k++) {
    const t = (f + k * 3) % 6;
    P.set(9 + k * 6 + (t % 2), base - 12 - t * 2, t < 4 ? R[4] : R[3]);
  }
  return layered(done(P, 12, base), 6, (g, ax, ay) => {
    blob(g, ax, ay - 7, 13, 9, R[2], 0.08 + level * 0.05);
    castShadow(g, ax + 2, ay, 9, 2, 0.18);
  });
}

/** Floating will-o'-wisp light (arg = colour key). Anchor = ground point under it. */
export function wisp(key: string): Anim {
  return cached(`wisp:${key}`, () => ({ frames: Array.from({ length: 8 }, (_, f) => wispFrame(key, f)), fps: 6 }));
}

function wispFrame(key: string, f: number): Anchored {
  const R = glowOf(key);
  const P = new Pix(18, 28);
  const cx = 9;
  const ground = 25;
  const bob = Math.round(Math.sin((f / 8) * Math.PI * 2) * 2);
  const oy = 9 + bob;
  for (const [dx, dy] of [[-1, -2], [0, -2], [-2, -1], [1, -1], [-2, 0], [1, 0], [-1, 1], [0, 1]] as const) P.set(cx + dx, oy + dy, R[3]);
  for (const [dx, dy] of [[-1, -3], [-3, -1], [2, 0], [0, 2]] as const) if ((dx + dy + f) % 2 === 0) P.set(cx + dx, oy + dy, R[2]);
  P.rect('W', cx - 1, oy - 1, 2, 2);
  // Flickering tail.
  const tl = [[0, 3], [-1, 4], [1, 5], [0, 6]] as const;
  tl.forEach(([dx, dy], i) => {
    if ((i + f) % 3 !== 2) P.set(cx + dx + (f % 2 ? 0 : -1) * (i > 1 ? 1 : 0), oy + dy, i < 2 ? R[3] : R[2]);
  });
  return layered(done(P, cx, ground), 8, (g, ax, ay) => {
    const by = ay - (ground - oy);
    blob(g, ax, by, 9, 9, R[2], 0.12);
    blob(g, ax, by, 5, 5, R[3], 0.22);
    blob(g, ax, ay, 5, 1.6, R[2], 0.18);
  });
}

/** A ring of toadstools with two glowing caps and sparkles inside. Anchor = ring centre. */
export function fairyRing(): Anim {
  return cached('fairyRing', () => ({ frames: Array.from({ length: 4 }, (_, f) => fairyFrame(f)), fps: 3 }));
}

function fairyFrame(f: number): Anchored {
  const P = new Pix(56, 30);
  const cx = 28;
  const cy = 15;
  const rx = 21;
  const ry = 8;
  const list = Array.from({ length: 11 }, (_, i) => {
    const a = (i / 11) * Math.PI * 2 + 0.3;
    return { x: Math.round(cx + Math.cos(a) * rx), y: Math.round(cy + Math.sin(a) * ry), s: Math.sin(a) > 0 ? 3 : 2, glow: i % 4 === 1 };
  }).sort((p, q) => p.y - q.y);
  for (const m of list) {
    const R = m.glow ? ['T', 'U', 'V', 'C'] : ['3', '4', 'r', 'x'];
    P.rect('K', m.x - 1, m.y - 2, 3, 4);
    P.set(m.x, m.y - 1, 'I');
    P.set(m.x, m.y, 'i');
    const cr = m.s;
    for (let y = m.y - 2 - cr; y <= m.y - 2; y++)
      for (let x = m.x - cr - 1; x <= m.x + cr + 1; x++) {
        if (!inE(x, y, m.x + 0.5, m.y - 1.5, cr + 1.2, cr + 0.6)) continue;
        const inner = inE(x, y, m.x + 0.5, m.y - 1.5, cr + 0.3, cr - 0.3) && y < m.y - 2;
        if (!inner) {
          P.set(x, y, 'K');
          continue;
        }
        const u = (x - (m.x - cr)) / (2 * cr + 1);
        P.set(x, y, u < 0.3 ? R[2] : u > 0.75 ? R[0] : R[1]);
      }
    P.set(m.x - 1, m.y - 3 - Math.floor(cr / 2), m.glow ? 'W' : 'I');
    if (cr > 2) P.set(m.x + 1, m.y - 3, m.glow ? 'C' : 'I');
  }
  const sp: Pt[][] = [[[cx - 6, cy - 2], [cx + 8, cy + 1]], [[cx - 1, cy - 4], [cx + 4, cy + 3]], [[cx + 7, cy - 3], [cx - 8, cy + 2]], [[cx + 1, cy], [cx - 4, cy - 3]]];
  sp[f].forEach(([x, y], i) => spark(P, x, y, i === 0 ? 1 : 0, 'W', 'Q'));
  return layered(done(P, cx, cy), 4, (g, ax, ay) => {
    blob(g, ax, ay - 1, rx + 2, ry + 2, 'J', 0.14);
    blob(g, ax, ay - 1, rx - 4, ry - 3, 'H', 0.12);
  });
}

/** Violet- (default) or teal-leaved magical tree: sway + twinkling sparkles + glowing hanging orbs. */
export function enchantedTree(variant: string): Anim {
  return cached(`enchantedTree:${variant}`, () => {
    const sway = [0, 0, 0, 1, 1, 1];
    return { frames: sway.map((s, f) => enchantedFrame(variant, s, f)), fps: 2 };
  });
}

function enchantedFrame(variant: string, sway: number, f: number): Anchored {
  const teal = variant === 'teal';
  const ramp = teal ? ['T', 'U', 'V', 'S'] : ['%', 'X', 'Y', 'Q'];
  const W = 54;
  const base = 55;
  const cw = 48;
  const ch = 42;
  const ox = 3;
  const P = fromBase(`tree:${variant}:${sway}`, W, 60, (Q) => enchantedBase(Q, teal, ramp, sway, base, cw, ch, ox));
  // Twinkles over the canopy.
  for (let k = 0; k < 3; k++) {
    const x = ox + 6 + Math.floor(hash(f, k, 9) * (cw - 12));
    const y = 5 + Math.floor(hash(k, f, 11) * (ch - 14));
    if (P.get(x, y) && P.get(x, y) !== ramp[0]) spark(P, x, y, k === 0 ? 1 : 0, 'W', teal ? 'C' : 'Q');
  }
  const glow = teal ? 'C' : 'Y';
  return shadowed(done(P, 27, base), 19, 4, 4, 0.24, (g, ax, ay) => blob(g, ax, ay - 34, 26, 22, glow, 0.07));
}

function enchantedBase(P: Pix, teal: boolean, ramp: readonly string[], sway: number, base: number, cw: number, ch: number, ox: number) {
  // Twisting trunk with small roots and a glowing rune.
  const bark = ['d', 'D', 'l', 'L'];
  lobesInto(P, tube([[27, base - 1], [25, base - 6], [28, base - 11], [27, 30]], 4.6, 3.2), { ramp: bark, outline: 'K', seed: 4 });
  for (const s of [-1, 1]) lobesInto(P, tube([[27 + s * 3, base - 2], [27 + s * 7, base]], 2, 1.2), { ramp: bark, outline: 'K', seed: 5 });
  for (const [rx, ry] of [[26, base - 7], [27, base - 8], [27, base - 9], [26, base - 10], [28, base - 10]] as const) P.set(rx, ry, teal ? 'Y' : 'V');
  // Canopy: clumps shaded back to front with creases, then one outer outline.
  const lobes = canopyLobes(cw, ch, teal ? 23 : 17, 11).map((l) => ({ ...l, x: l.x + ox + sway * Math.max(0, 1 - l.y / ch), y: l.y + 1 }));
  clumpCanopy(P, lobes, ramp, teal ? 'K' : '%', teal ? 'T' : '%', 7);
  // Glowing orbs hanging under the canopy.
  const orb = teal ? ['C', 'W', 'V', 'U'] : ['6', 'I', '5', 'A'];
  for (const [bx, by] of [[11, 32], [35, 31], [23, 36], [41, 22], [6, 20]] as const) {
    const x = bx + ox + sway;
    P.set(x, by - 1, 'K');
    P.rect('K', x - 2, by, 4, 4);
    P.rect(orb[0], x - 1, by + 1, 2, 2);
    P.set(x - 1, by + 1, orb[1]);
    P.set(x, by + 2, orb[3]);
  }
}

// ---------------------------------------------------------------- banners, race

/** Fantasy banner on a pole (arg "main,trim" palette chars), 2-frame gentle flutter. */
export function fantasyBanner(arg: string): Anim {
  return cached(`fbanner:${arg}`, () => {
    const [a, b] = arg.split(',');
    const frames = [0, 1].map((s) => {
      const P = new Pix(22, 44);
      P.rect('K', 1, 3, 4, 41);
      P.rect('D', 2, 4, 2, 39);
      P.rect('l', 2, 4, 1, 39);
      P.rect('K', 0, 0, 6, 4);
      P.rect('5', 1, 1, 4, 2);
      P.set(1, 1, '6');
      hangBanner(P, 8, 6, 10, 26, a || '&', b || '5', s);
      P.rect('K', 4, 5, 4, 2);
      P.rect('A', 4, 5, 3, 1);
      P.rect('K', 0, 42, 7, 2);
      return done(P, 3, 43);
    });
    return { frames, fps: 1.2 };
  });
}

/** Start/finish arch with chequered bands and bunting (arg = label, default START). */
export function raceArch(label: string): Anchored {
  return cached(`raceArch:${label}`, () => {
    const P = new Pix(80, 54);
    const base = 52;
    const bx0 = 4;
    const bx1 = 75;
    // Posts with candy stripes.
    for (const px of [5, 70]) {
      P.rect('K', px - 1, 14, 7, base - 14);
      for (let y = 15; y < base; y++)
        for (let x = px; x < px + 5; x++) {
          const st = Math.floor((x + y) / 3) % 2 === 0;
          P.set(x, y, st ? (x === px ? 'r' : '4') : x === px ? 'I' : x === px + 4 ? 'i' : 'I');
        }
      P.rect('K', px - 2, base - 3, 9, 3);
      P.rect('N', px - 1, base - 2, 7, 1);
      // Small chequered flag on top.
      P.rect('K', px + 2, 2, 1, 12);
      for (let y = 2; y < 8; y++) for (let x = 0; x < 7; x++) P.set(px + 3 + x, y + (x > 4 ? 0 : 0), ((x >> 1) + (y >> 1)) % 2 ? '#' : 'I');
      P.rect('K', px + 3, 1, 7, 1);
      P.rect('K', px + 3, 8, 7, 1);
      P.rect('K', px + 10, 2, 1, 6);
      P.set(px + 2, 1, '5');
    }
    // Banner.
    P.rect('K', bx0 - 1, 13, bx1 - bx0 + 2, 17);
    for (let y = 14; y < 29; y++)
      for (let x = bx0; x < bx1; x++) {
        let c: string;
        if (y < 17 || y > 25) c = ((x >> 1) + (y >> 1)) % 2 ? '#' : 'I';
        else c = y === 17 ? 'r' : y === 25 ? '3' : '4';
        P.set(x, y, c);
      }
    P.rect('K', bx0, 17, bx1 - bx0, 0);
    const text = (label || 'START').toUpperCase();
    P.text(text, Math.round((bx0 + bx1) / 2 - (text.length * 4 - 1) / 2), 19, 'I');
    // Bunting between the post tops.
    const cols = ['5', 'U', '4', '0', 'P'];
    for (let x = 9; x < 71; x++) {
      const t = (x - 9) / 62;
      const y = 10 + Math.round(Math.sin(t * Math.PI) * 2);
      P.set(x, y, 'k');
      if ((x - 11) % 6 === 0) {
        const c = cols[((x - 11) / 6) % cols.length];
        for (let k = 0; k < 3; k++) for (let w = -2 + k; w <= 2 - k; w++) P.set(x + w, y + 1 + k, k === 0 && w === -2 ? dk(c) : c);
      }
    }
    return done(P, 40, base);
  });
}

const DIGITS: Record<number, readonly string[]> = {
  1: ['.#.', '##.', '.#.', '.#.', '###'],
  2: ['##.', '..#', '.#.', '#..', '###'],
  3: ['##.', '..#', '.#.', '..#', '##.'],
  4: ['#.#', '#.#', '###', '..#', '..#'],
};

/** Numbered checkpoint flag (arg 1-4), 4-frame flutter. */
export function raceFlag(n: number): Anim {
  const k = Math.max(1, Math.min(4, Math.round(n) || 1));
  return cached(`raceFlag:${k}`, () => {
    const cloth = ['4', '0', '5', 'j'][k - 1];
    const [d, b, l] = clothOf(cloth);
    const ink = cloth === '5' ? 'K' : 'I';
    const frames = [0, 1, 2, 3].map((f) => {
      const P = new Pix(20, 32);
      const base = 30;
      P.rect('K', 1, 2, 3, base - 1);
      P.rect('L', 2, 3, 1, base - 3);
      P.rect('K', 0, 0, 5, 3);
      P.set(1, 1, '6');
      P.set(2, 1, '5');
      P.set(3, 1, '5');
      const fw = 12;
      const fh = 9;
      const wave = (x: number) => Math.round(Math.sin(x * 0.7 - f * (Math.PI / 2)) * (x / fw) * 1.6);
      for (let x = 0; x < fw; x++) {
        // The digit's columns move together so the number stays readable.
        const off = x >= 4 && x <= 6 ? wave(5) : wave(x);
        for (let y = -1; y <= fh; y++) {
          const yy = 4 + y + off;
          const edge = y === -1 || y === fh || x === fw - 1;
          let c = edge ? 'K' : y < 2 ? l : y > fh - 3 ? d : b;
          if (!edge && x === 0) c = l;
          const gx = x - 4;
          const gy = y - 2;
          if (!edge && gx >= 0 && gx < 3 && gy >= 0 && gy < 5 && DIGITS[k][gy][gx] === '#') c = ink;
          P.set(4 + x, yy, c);
        }
      }
      ellipse(P, 2.5, base, 3.5, 1.5, (u) => (u < 0.5 ? 'm' : 'N'));
      P.rect('K', 1, base - 1, 3, 1);
      return done(P, 2, base);
    });
    return { frames, fps: 6 };
  });
}

// ---------------------------------------------------------------- fishing

/** Wooden dock end with a lantern post, rope and a bucket. Floor-like: anchor at the back (north) edge. */
export function dock(): Anchored {
  return cached('dock', () => {
    const P = new Pix(50, 46);
    const x0 = 5;
    const dw = 40;
    const d0 = 14; // deck top face rows d0 .. d1-1
    const d1 = 32;
    P.rect('K', x0 - 1, d0 - 1, dw + 2, d1 - d0 + 5);
    for (let y = d0; y < d1; y++)
      for (let x = x0; x < x0 + dw; x++) {
        const col = (x - x0) % 5;
        const plank = Math.floor((x - x0) / 5);
        let c = col === 0 ? 'D' : col === 1 ? 'L' : col === 4 && hash(plank, y, 3) < 0.4 ? 'D' : 'l';
        if ((y - d0 + plank * 7) % 19 === 0 && col !== 0) c = 'D';
        if ((y === d0 + 2 || y === d1 - 3) && col === 2) c = 'd';
        P.set(x, y, c);
      }
    // Front beam.
    for (let x = x0; x < x0 + dw; x++) {
      P.set(x, d1, 'l');
      P.set(x, d1 + 1, 'D');
      P.set(x, d1 + 2, 'd');
    }
    // Posts into the water with foam.
    for (const px of [x0, x0 + 17, x0 + dw - 4]) {
      P.rect('K', px - 1, d1 + 3, 6, 8);
      P.rect('D', px, d1 + 3, 4, 6);
      P.rect('l', px, d1 + 3, 1, 6);
      P.rect('d', px + 3, d1 + 3, 1, 6);
      P.rect('k', px, d1 + 8, 4, 2);
      for (const [fx, fc] of [[-3, 'C'], [-2, 'W'], [5, 'W'], [6, 'C'], [7, 'C']] as const) P.set(px + fx, d1 + 10, fc);
      P.rect('C', px, d1 + 11, 4, 1);
    }
    // Corner bollards.
    for (const bx of [x0 + 1, x0 + dw - 5]) {
      P.rect('K', bx - 1, d1 - 6, 6, 7);
      P.rect('D', bx, d1 - 5, 4, 5);
      P.rect('L', bx, d1 - 5, 4, 1);
      P.rect('A', bx, d1 - 3, 4, 1);
    }
    // Rope coil.
    ellipse(P, x0 + 30, d0 + 7, 4, 2.5, (u, v) => (u + v < 0.5 ? 'e' : 'A'));
    ellipse(P, x0 + 30, d0 + 7, 2.6, 1.4, () => 'a');
    ellipse(P, x0 + 30, d0 + 7, 1.4, 0.8, () => 'k');
    // Bucket with a fish tail.
    P.rect('K', x0 + 9, d0 + 8, 8, 8);
    P.rect('D', x0 + 10, d0 + 9, 6, 6);
    P.rect('l', x0 + 10, d0 + 9, 1, 6);
    P.rect('n', x0 + 10, d0 + 11, 6, 1);
    P.rect('c', x0 + 10, d0 + 9, 6, 1);
    P.set(x0 + 13, d0 + 7, 'm');
    P.set(x0 + 12, d0 + 6, 'M');
    P.set(x0 + 14, d0 + 6, 'm');
    // Lantern post at the back-left corner.
    const lx = x0 + 3;
    P.rect('K', lx - 1, 4, 4, d0 + 2);
    P.rect('D', lx, 5, 2, d0);
    P.rect('l', lx, 5, 1, d0);
    P.rect('K', lx - 1, 3, 9, 2);
    P.rect('K', lx + 4, 5, 5, 8);
    P.rect('6', lx + 5, 6, 3, 4);
    P.rect('5', lx + 5, 9, 3, 2);
    P.set(lx + 5, 6, 'I');
    P.rect('K', lx + 5, 0, 3, 3);
    P.set(lx + 6, 1, 'n');
    const a = done(P, x0 + dw / 2, d0);
    return layered(a, 6, (g, ax, ay) => blob(g, ax - dw / 2 + 10, ay - 7, 9, 7, '6', 0.18));
  });
}

/** Fishing bobber on the water: 4-frame bob with a widening ripple. Anchor = water level. */
export function bobber(): Anim {
  return cached('bobber', () => {
    const frames = ([[0, 3], [1, 4], [1, 5], [0, 4]] as const).map(([dy, r]) => {
      const P = new Pix(16, 12);
      const cx = 8;
      const wy = 8;
      ellipse(P, cx, wy, r + 0.5, r * 0.4 + 0.5, (u, v) => (v < 0.5 ? null : 'C'));
      stamp(P, cx - 2, wy - 6 + dy, ['..K..', '.K4K.', 'KQ43K', 'KIIiK', '.KiK.']);
      ellipse(P, cx, wy, r + 0.5, r * 0.4 + 0.5, (u, v) => (v >= 0.5 && (u < 0.18 || u > 0.82 || v > 0.85) ? 'C' : null));
      P.set(cx - r, wy, 'W');
      return done(P, cx, wy);
    });
    return { frames, fps: 3 };
  });
}

type FishSpec = {
  len: number;
  h: number;
  ramp: readonly [string, string, string, string];
  fin: string;
  finD: string;
  tail: 'fork' | 'fan' | 'moon';
  mark?: (x: number, y: number, u: number, v: number) => string | null;
  whisker?: string;
};

function fish(o: FishSpec): Anchored {
  const W = o.len + 4;
  const H = o.h + 6;
  const P = new Pix(W, H);
  const cy = H / 2;
  const bx0 = 2 + Math.round(o.len * 0.2);
  const bx1 = W - 2;
  const bcx = (bx0 + bx1) / 2;
  const brx = (bx1 - bx0) / 2;
  const bry = o.h / 2;
  // Tail.
  const tl: Pt[] =
    o.tail === 'fork'
      ? [[bx0 + 2, cy - 1], [1, cy - bry - 0.5], [4, cy], [1, cy + bry + 0.5], [bx0 + 2, cy + 1]]
      : o.tail === 'moon'
        ? [[bx0 + 2, cy - 1], [0, cy - bry - 1.5], [3, cy - 1], [3, cy + 1], [0, cy + bry + 1.5], [bx0 + 2, cy + 1]]
        : [[bx0 + 2, cy - 1], [1, cy - bry], [0, cy], [1, cy + bry], [bx0 + 2, cy + 1]];
  poly(P, tl, (x, y) => (y < cy ? o.fin : o.finD), null);
  // Dorsal + belly fins.
  poly(P, [[bcx - 3, cy - bry + 1], [bcx - 1, cy - bry - 2], [bcx + 3, cy - bry + 1]], () => o.fin, null);
  poly(P, [[bcx - 1, cy + bry - 1], [bcx, cy + bry + 1.5], [bcx + 2.5, cy + bry - 1]], () => o.finD, null);
  // Body.
  ellipse(P, bcx, cy, brx, bry, (u, v, x, y) => {
    const m = o.mark?.(x, y, u, v);
    if (m) return m;
    return v < 0.28 ? o.ramp[0] : v < 0.55 ? o.ramp[1] : v < 0.8 ? o.ramp[2] : o.ramp[3];
  });
  // Gill arc + eye.
  const gx = Math.round(bx1 - o.h * 0.75);
  for (let y = Math.round(cy - bry * 0.5); y <= Math.round(cy + bry * 0.4); y++) P.set(gx, y, dk(o.ramp[1]));
  P.set(bx1 - 3, Math.floor(cy) - 1, 'W');
  P.set(bx1 - 2, Math.floor(cy) - 1, 'K');
  if (o.whisker) {
    P.set(bx1, Math.floor(cy) + 1, o.whisker);
    P.set(bx1 + 1, Math.floor(cy) + 2, o.whisker);
  }
  outlineOut(P, 'K');
  return done(P, W >> 1, H - 1);
}

/** Journal icons for the six catchable species (~12-18 px). */
export function fishIcons(): Record<string, Anchored> {
  return cached('fishIcons', () => ({
    minnow: fish({ len: 12, h: 5, ramp: ['N', 'm', 'M', 'M'], fin: 'm', finD: 'N', tail: 'fork', mark: (_x, _y, _u, v) => (v > 0.45 && v < 0.6 ? 'c' : null) }),
    perch: fish({ len: 14, h: 8, ramp: ['g', 'G', 'h', 'H'], fin: 'r', finD: 'o', tail: 'fork', mark: (x, _y, u, v) => (x % 3 === 0 && v < 0.7 && u > 0.2 && u < 0.8 ? 'g' : null) }),
    trout: fish({ len: 16, h: 7, ramp: ['F', 'j', 'q', 'I'], fin: 'A', finD: 'a', tail: 'fan', mark: (x, y, _u, v) => (v > 0.45 && v < 0.62 ? 'P' : v < 0.45 && hash(x, y, 4) < 0.18 ? 'f' : null) }),
    koi: fish({ len: 15, h: 8, ramp: ['i', 'I', 'I', 'W'], fin: 'Q', finD: 'q', tail: 'fan', mark: (x, y) => (inE(x, y, 9, 4, 3, 2.5) || inE(x, y, 14, 6, 2, 2) ? (y < 5 ? 'Z' : '4') : null) }),
    moonfin: fish({ len: 15, h: 9, ramp: ['X', 'Y', 'S', 'W'], fin: 'C', finD: 'V', tail: 'moon', mark: (x, y, _u, v) => (v < 0.6 && hash(x, y, 8) < 0.1 ? 'W' : null) }),
    'dragonscale carp': fish({ len: 16, h: 9, ramp: ['T', 'U', 'V', 'S'], fin: '6', finD: '5', tail: 'fan', whisker: '5', mark: (x, y, _u, v) => (v > 0.2 && v < 0.8 && (x + (y % 2) * 2) % 4 === 0 ? (v < 0.5 ? 'T' : 'U') : null) }),
  }));
}

// ---------------------------------------------------------------- treasure + quest items

/** Speckled dragon egg in a straw nest; glints and an occasional wobble. */
export function dragonEgg(): Anim {
  return cached('dragonEgg', () => {
    const wob = [0, 0, 0, 1, 0, -1];
    const frames = wob.map((w, f) => {
      const P = new Pix(24, 24);
      const base = 21;
      const cx = 12;
      lobesInto(P, [{ x: cx - 5, y: base - 3, r: 4 }, { x: cx + 5, y: base - 3, r: 4 }, { x: cx, y: base - 5, r: 5 }], { ramp: ['a', 'A', 'e', 'E'], outline: 'k', seed: 2, noise: 0.4 }, 1.4);
      const ex = cx + w * 0.6;
      const ey = base - 10;
      const rx = 5.5;
      const ry = 7.5;
      shadeInto(P, 2, 0, 20, 20, (x, y) => {
        const dy = (y + 0.5 - ey) / ry;
        const k = 1 - 0.16 * Math.max(-1, Math.min(1, -dy));
        const dx = (x + 0.5 - ex) / (rx * k);
        const e = dx * dx + dy * dy;
        return e <= 1 ? Math.sqrt(1 - e) * 6 : -1;
      }, {
        ramp: ['t', 'i', 'I', 'I'],
        outline: 'k',
        paint: (x, y) => {
          const v = hash(x >> 1, y, 3);
          return v < 0.1 ? (y < ey ? 'U' : 'T') : v > 0.94 ? '5' : null;
        },
      });
      // Front rim of the nest over the egg's foot.
      for (let x = cx - 7; x <= cx + 7; x++) {
        const v = hash(x, 2, 6);
        P.set(x, base - 3 + (v < 0.3 ? -1 : 0), v < 0.5 ? 'e' : 'A');
        P.set(x, base - 2, v < 0.4 ? 'A' : 'a');
      }
      const gl: (Pt | null)[] = [[cx - 2, ey - 4], [cx - 3, ey - 3], null, [cx - 2, ey - 4], null, [cx + 2, ey - 5]];
      const g0 = gl[f];
      if (g0) spark(P, Math.round(g0[0] + w * 0.6), g0[1], f === 0 ? 1 : 0, 'W', 'S');
      return shadowed(done(P, cx, base), 9, 2, 2, 0.22, (g, ax, ay) => blob(g, ax, ay - 9, 10, 10, '6', 0.1), 2);
    });
    return { frames, fps: 2 };
  });
}

/** Wooden chest with gold bands (arg 'open' shows the gold inside). */
export function treasureChest(open: boolean): Anchored {
  return cached(`chest:${open}`, () => {
    const P = new Pix(26, 26);
    const base = 23;
    const x0 = 3;
    const w = 20;
    const bTop = base - 10;
    // Body.
    P.rect('K', x0 - 1, bTop - 1, w + 2, 11);
    for (let y = bTop; y < base - 1; y++)
      for (let x = x0; x < x0 + w; x++) P.set(x, y, x === x0 ? 'l' : x >= x0 + w - 2 ? 'd' : (y - bTop) % 3 === 2 ? 'd' : 'D');
    P.rect('A', x0, base - 2, w, 1);
    for (const bx of [x0 + 3, x0 + w - 5]) {
      P.rect('5', bx, bTop, 2, 9);
      P.rect('A', bx + 1, bTop, 1, 9);
      P.set(bx, bTop + 1, '6');
    }
    if (!open) {
      // Domed lid.
      const lTop = bTop - 8;
      for (let y = lTop; y < bTop; y++) {
        const ins = y === lTop ? 3 : y === lTop + 1 ? 1 : 0;
        for (let x = x0 - 1 + ins; x <= x0 + w - ins; x++) {
          const edge = x === x0 - 1 + ins || x === x0 + w - ins || y === lTop;
          P.set(x, y, edge ? 'K' : y < lTop + 3 ? (x < x0 + 8 ? 'L' : 'l') : x >= x0 + w - 2 ? 'D' : 'l');
        }
      }
      for (const bx of [x0 + 3, x0 + w - 5]) {
        P.rect('5', bx, lTop + 1, 2, bTop - lTop - 1);
        P.set(bx, lTop + 1, '6');
        P.rect('A', bx + 1, lTop + 3, 1, bTop - lTop - 3);
      }
      P.rect('K', x0 - 1, bTop - 1, w + 2, 1);
      // Lock plate.
      P.rect('K', x0 + 7, bTop - 3, 6, 7);
      P.rect('6', x0 + 8, bTop - 2, 4, 5);
      P.rect('5', x0 + 10, bTop - 2, 2, 5);
      P.rect('K', x0 + 9, bTop, 2, 2);
      P.set(x0 + 8, bTop - 2, 'I');
      return shadowed(done(P, x0 + w / 2, base), 12, 3, 2);
    }
    // Open: lid tipped back, gold heaped inside.
    P.rect('K', x0 - 1, bTop - 9, w + 2, 9);
    P.rect('d', x0, bTop - 8, w, 7);
    P.rect('5', x0, bTop - 8, w, 1);
    P.rect('A', x0, bTop - 2, w, 1);
    for (let y = bTop - 5; y < bTop + 2; y++)
      for (let x = x0; x < x0 + w; x++) {
        if (!inE(x, y, x0 + w / 2, bTop + 1, w / 2, 6)) continue;
        const v = hash(x, y, 12);
        P.set(x, y, v < 0.1 ? 'W' : v < 0.35 ? '6' : v < 0.85 ? '5' : 'A');
      }
    P.set(x0 + 6, bTop - 2, 'q');
    P.set(x0 + 13, bTop - 3, 'V');
    P.set(x0 + 9, bTop - 4, '4');
    spark(P, x0 + 11, bTop - 6, 1, 'W', '6');
    return shadowed(done(P, x0 + w / 2, base), 12, 3, 2, 0.24, (g, ax, ay) => blob(g, ax, ay - 14, 11, 9, '6', 0.18));
  });
}

/** Quest collectible: a rolled blueprint tied with a blue ribbon; gentle hover + glint. */
export function blueprint(): Anim {
  return cached('blueprint', () => {
    const bobs = [0, -1, -1, 0];
    const frames = bobs.map((bob, f) => {
      const P = new Pix(22, 18);
      const ground = 16;
      const cy = 9 + bob;
      // Roll body.
      P.rect('K', 4, cy - 3, 14, 7);
      for (let x = 5; x < 17; x++) {
        P.set(x, cy - 2, 'I');
        P.set(x, cy - 1, 'I');
        P.set(x, cy, 'i');
        P.set(x, cy + 1, 'i');
        P.set(x, cy + 2, 't');
      }
      for (let x = 6; x < 16; x += 3) P.set(x, cy, 'S');
      // Rolled ends showing blue paper.
      for (const ex of [4, 17]) {
        ellipse(P, ex + 0.5, cy + 0.5, 2, 3.5, () => 'K');
        ellipse(P, ex + 0.5, cy + 0.5, 1.2, 2.6, (u, v) => (u + v < 0.8 ? 'S' : '0'));
        P.set(ex, cy, '9');
      }
      // Ribbon + bow.
      P.rect('9', 10, cy - 3, 2, 7);
      P.set(10, cy - 2, '0');
      stamp(P, 6, cy - 7, ['.KK....KK.', 'K00K..K09K', 'K090KK090K', '.KK9009KK.', '...K99K...']);
      P.set(9, cy + 4, '9');
      P.set(12, cy + 4, '9');
      P.set(8, cy + 5, 'K');
      P.set(13, cy + 5, 'K');
      if (f === 1 || f === 2) spark(P, 16, cy - 5, f === 1 ? 1 : 0, 'W', 'S');
      return layered(done(P, 11, ground), 4, (g, ax, ay) => {
        blob(g, ax + 1, ay, 7, 1.6, 'K', 0.2);
        blob(g, ax, ay - 7, 10, 7, 'S', 0.12);
      });
    });
    return { frames, fps: 2 };
  });
}

/** Signpost with a parchment scroll pinned to it and a wax seal. */
export function signScroll(): Anchored {
  return cached('signScroll', () => {
    const P = new Pix(24, 34);
    const base = 32;
    P.rect('K', 10, 4, 4, base - 3);
    P.rect('D', 11, 5, 2, base - 5);
    P.rect('l', 11, 5, 1, base - 5);
    P.rect('K', 9, 2, 6, 3);
    P.rect('5', 10, 3, 4, 1);
    // Top rod, parchment, bottom roll.
    P.rect('K', 2, 7, 20, 4);
    P.rect('l', 3, 8, 18, 2);
    P.rect('L', 3, 8, 18, 1);
    P.rect('D', 2, 8, 1, 2);
    P.rect('D', 21, 8, 1, 2);
    P.rect('K', 3, 11, 18, 12);
    for (let y = 11; y < 22; y++)
      for (let x = 4; x < 20; x++) P.set(x, y, x > 17 ? 'i' : y > 19 ? 'i' : hash(x, y, 2) < 0.08 ? 'i' : 'I');
    for (const [y, w] of [[13, 11], [15, 13], [17, 9], [19, 7]] as const)
      for (let x = 6; x < 6 + w; x++) if (hash(x, y, 7) > 0.18) P.set(x, y, 'k');
    P.rect('K', 2, 22, 20, 4);
    P.rect('i', 3, 23, 18, 2);
    P.rect('I', 3, 23, 18, 1);
    P.rect('t', 3, 24, 18, 1);
    // Wax seal + ribbon tail.
    P.rect('K', 15, 18, 5, 5);
    P.rect('4', 16, 19, 3, 3);
    P.set(16, 19, 'r');
    P.set(18, 21, '3');
    P.set(16, 23, '0');
    P.set(16, 24, '9');
    P.set(18, 23, '0');
    // Tufts at the foot.
    P.rect('K', 9, base - 1, 6, 2);
    for (const tx of [7, 15]) {
      P.set(tx, base, 'G');
      P.set(tx + 1, base - 1, 'h');
      P.set(tx + 2, base, 'G');
    }
    return shadowed(done(P, 12, base), 8, 2, 3);
  });
}

// ---------------------------------------------------------------- registries

/**
 * Placement kinds. Note: PROP_KINDS already has `banner`, and the engine checks PROP_KINDS first, so map
 * placements must use `pennant` (same art) to get the fantasy banner. Args: ruinPillar/ruinWall/mossRock =
 * seed; crystal/glowShroom/wisp = glow colour key (V, Y, q, 6, c, 4, J); enchantedTree = 'violet' | 'teal';
 * banner/pennant = "main,trim"; raceArch = label; raceFlag = 1-4; treasureChest = 'open' for the open chest.
 */
export const FANTASY_KINDS: Record<string, (arg?: string) => Anchored | Anim> = {
  runnerStone: () => runnerStone(),
  ruinPillar: (a) => ruinPillar(num(a)),
  ruinWall: (a) => ruinWall(num(a)),
  mossRock: (a) => mossRock(num(a)),
  crystal: (a) => crystal(a || 'V'),
  glowShroom: (a) => glowShroom(a || 'V'),
  wisp: (a) => wisp(a || 'V'),
  fairyRing: () => fairyRing(),
  enchantedTree: (a) => enchantedTree(a || 'violet'),
  wayfinder: () => wayfinder(),
  banner: (a) => fantasyBanner(a || '&,5'),
  pennant: (a) => fantasyBanner(a || '&,5'),
  raceArch: (a) => raceArch(a || 'START'),
  raceFlag: (a) => raceFlag(num(a, 1)),
  dock: () => dock(),
  bobber: () => bobber(),
  dragonPerched: () => dragonPerched(),
  babyDragon: () => ({ frames: babyDragon().down, fps: 6 }),
  dragonEgg: () => dragonEgg(),
  treasureChest: (a) => treasureChest(a === 'open'),
  blueprint: () => blueprint(),
  signScroll: () => signScroll(),
  ...REALM_KINDS,
};

/** Large structures with collision + doors. Anchor = middle of the front wall's base; door = interaction point. */
export const FANTASY_BUILDINGS: Record<string, () => Building> = {
  castle: () => castle(),
  stable: () => stable(),
  ruinsGate: () => ruinsGate(),
};
