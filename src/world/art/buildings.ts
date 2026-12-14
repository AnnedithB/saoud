import { drawText, rgb, textWidth, type Sprite } from '../px';

/**
 * Building kit (three-quarter overhead view). A building is a big textured roof with a deep overhang
 * over a detailed front wall: timber frame, windows with frames, glass highlights, shutters and flower boxes,
 * a framed door on stone or wooden steps, a stone plinth and identity details (awnings, lanterns, signs,
 * towers, balconies, scaffolding...). Light from the top-left, warm dark outlines. Original art only.
 * Owner: buildings & props art agent. Rules: docs/art-bible.md.
 */

export type RoofKind = 'thatch' | 'terracotta' | 'teal' | 'plank' | 'pink' | 'violet' | 'slate' | 'metal' | 'blue';
export type WallKind = 'plaster' | 'timber' | 'cream' | 'stone' | 'pink' | 'glass';
/** Identity: picks windows, door, roof shape and the baked-in details. */
export type Look =
  | 'home'
  | 'library'
  | 'office'
  | 'studio'
  | 'telecom'
  | 'boutique'
  | 'post'
  | 'inn'
  | 'warehouse'
  | 'lab'
  | 'site'
  | 'workshop';

export type BuildingSpec = {
  /** wall width in px (even) */
  w: number;
  roof: RoofKind;
  wall: WallKind;
  /** extra wall height in px (>= 10 adds an upper storey) */
  tall?: number;
  /** door centre offset from the middle, px */
  doorX?: number;
  chimney?: boolean;
  antenna?: boolean;
  /** short label painted on a sign board (3x5 font) */
  sign?: string;
  seed?: number;
  look?: Look;
};

export type Building = {
  sprite: Sprite;
  /** anchor = middle of the front wall's base */
  ax: number;
  ay: number;
  /** relative to anchor */
  door: { x: number; y: number };
  footprint: { x0: number; y0: number; x1: number; y1: number };
  chimney?: { x: number; y: number };
  beacon?: { x: number; y: number };
};

// ---------------------------------------------------------------- pixel buffer

/** One step darker inside the same ramp (shadow bands, shaded sides). */
export const DARK: Record<string, string> = {
  K: 'K', k: 'K', O: 'K',
  u: 'd', v: 'u', w: 'v', x: 'w',
  s: 'a', t: 's', y: 't',
  g: 'f', G: 'g', h: 'G', H: 'h',
  f: 'K', F: 'f', j: 'F', J: 'j',
  p: 'k', P: 'p', q: 'P', Q: 'q',
  b: 'K', B: 'b', c: 'B', C: 'c', W: 'C',
  n: 'k', N: 'n', m: 'N', M: 'm',
  a: 'k', A: 'a', e: 'A', E: 'e',
  d: 'k', D: 'd', l: 'D', L: 'l',
  o: 'z', r: 'o', i: 't', I: 'i',
  z: 'k', Z: 'z',
  T: 'K', U: 'T', V: 'U', S: 'c',
  '3': 'z', '4': '3', '5': 'A', '6': '5',
  '7': '8', '8': 'D', '9': 'b', '0': '9',
  X: 'K', Y: 'X',
};

export class Pix {
  readonly d: Uint8Array;
  readonly texts: { s: string; x: number; y: number; ch: string }[] = [];
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.d = new Uint8Array(w * h);
  }
  set(x: number, y: number, ch: string) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.d[y * this.w + x] = ch.charCodeAt(0);
  }
  get(x: number, y: number): string | null {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    const v = this.d[y * this.w + x];
    return v ? String.fromCharCode(v) : null;
  }
  rect(ch: string, x: number, y: number, w: number, h: number) {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.set(xx, yy, ch);
  }
  /** outlined box: `line` border, `fill` inside */
  box(fill: string, line: string, x: number, y: number, w: number, h: number) {
    this.rect(line, x, y, w, h);
    this.rect(fill, x + 1, y + 1, w - 2, h - 2);
  }
  darken(x: number, y: number, w: number, h: number, dither = false) {
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) {
        if (dither && (xx + yy) % 2) continue;
        const c = this.get(xx, yy);
        if (c) this.set(xx, yy, DARK[c] ?? c);
      }
  }
  text(s: string, x: number, y: number, ch: string) {
    this.texts.push({ s, x, y, ch });
  }
  /** crop to content -> canvas; returns the crop origin */
  toSprite(): { sprite: Sprite; ox: number; oy: number } {
    let x0 = this.w, y0 = this.h, x1 = -1, y1 = -1;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++)
        if (this.d[y * this.w + x]) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const v = this.d[(y + y0) * this.w + x + x0];
        if (!v) continue;
        const [r, g, b] = rgb(String.fromCharCode(v));
        const i = (y * w + x) * 4;
        img.data[i] = r;
        img.data[i + 1] = g;
        img.data[i + 2] = b;
        img.data[i + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    for (const t of this.texts) drawText(ctx, t.s, t.x - x0, t.y - y0, t.ch);
    return { sprite: { canvas, w, h }, ox: x0, oy: y0 };
  }
}

/** Deterministic hash -> [0,1). */
export function hash(a: number, b: number, seed: number): number {
  let v = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + seed * 977, 0xc2b2ae35);
  v ^= v >>> 15;
  v = Math.imul(v, 0x27d4eb2f);
  v ^= v >>> 13;
  return (v >>> 0) / 4294967296;
}

// ---------------------------------------------------------------- roofs

/** Roof materials: outline + five tones dark -> light (dark, mid, base, light, highlight). */
const RMAT: Record<RoofKind, { o: string; t: readonly string[] }> = {
  thatch: { o: 'k', t: ['a', 'a', 'A', 'e', 'E'] },
  terracotta: { o: 'K', t: ['z', 'o', 'Z', 'r', 'x'] },
  teal: { o: 'K', t: ['T', 'T', 'U', 'V', 'S'] },
  plank: { o: 'K', t: ['d', 'D', 'l', 'L', 'L'] },
  pink: { o: 'k', t: ['p', 'p', 'P', 'q', 'Q'] },
  violet: { o: 'K', t: ['X', 'X', 'Y', 'q', 'Q'] },
  slate: { o: 'K', t: ['n', 'n', 'N', 'm', 'M'] },
  metal: { o: 'K', t: ['n', 'n', 'N', 'm', 'M'] },
  blue: { o: 'K', t: ['b', 'b', 'B', 'c', 'C'] },
};

type Tex = (x: number, fy: number, fh: number) => number;

function roofTexture(kind: RoofKind, seed: number): Tex {
  const H = (a: number, b: number) => hash(a, b, seed);
  switch (kind) {
    case 'thatch':
      // Rounded straw tufts in staggered courses: lit top-left, dark gaps below, a few straw strands.
      return (x, fy, fh) => {
        const c = Math.floor(fy / 5);
        const r = fy % 5;
        const xo = x + Math.floor(H(0, c) * 7);
        const u = xo % 6;
        const v = H(Math.floor(xo / 6), c);
        const TUFT = [
          [2, 3, 3, 3, 2, 2],
          [2, 3, 3, 2, 2, 1],
          [2, 2, 2, 2, 2, 1],
          [2, 2, 2, 2, 1, 1],
          [0, 1, 1, 1, 1, 0],
        ];
        let t = TUFT[r][u];
        if (v < 0.22) t = Math.max(0, t - 1);
        else if (v > 0.88 && r < 4) t = Math.min(3, t + 1);
        const s = H(x, 7);
        if (r >= 1 && r <= 3 && s < 0.14) t = Math.max(0, t - 1);
        if (r === 0 && u === 2 && v > 0.6) t = 4;
        if (fy < fh * 0.2 && t === 2 && (x + fy) % 2 === 0) t = 3;
        if (fy > fh * 0.85 && t === 2 && (x + fy) % 2 === 0) t = 1;
        return t;
      };
    case 'terracotta':
      // Barrel tiles: per-tile lit left side, shaded right, course shadow line, mottled tiles.
      return (x, fy) => {
        const c = Math.floor(fy / 4);
        const r = fy % 4;
        const xo = x + (c & 1) * 2;
        const col = xo % 5;
        if (r === 3) return 0;
        if (col === 0) return 1;
        let t = H(Math.floor(xo / 5), c) < 0.22 ? 1 : 2;
        if (col === 1) t = Math.min(3, t + 1);
        if (col === 4) t = 1;
        if (r === 0 && col === 1) t = 4;
        return t;
      };
    case 'slate':
      return (x, fy) => {
        const c = Math.floor(fy / 4);
        const r = fy % 4;
        const xo = x + Math.floor(H(0, c) * 6);
        const col = xo % 6;
        if (r === 3) return 0;
        if (col === 0) return 1;
        const v = H(Math.floor(xo / 6), c);
        let t = v < 0.18 ? 3 : v < 0.3 ? 1 : 2;
        if (r === 0 && col <= 2) t = Math.min(4, t + 1);
        return t;
      };
    case 'plank':
      // Boards running down the slope, staggered ends, lit left edges, grain.
      return (x, fy) => {
        const board = Math.floor(x / 5);
        const col = x % 5;
        if (col === 0) return 1;
        const run = fy + board * 5;
        if (run % 13 === 0) return 0;
        if (run % 13 === 1) return 3;
        const v = H(board, Math.floor(run / 13));
        let t = v < 0.25 ? 1 : 2;
        if (col === 1) t = Math.min(3, t + 1);
        if (col === 4 && t === 2 && fy % 2 === 0) t = 1;
        return t;
      };
    case 'metal':
      // Corrugated sheets: ribs every 3 px, sheet seams.
      return (x, fy) => {
        if (fy % 14 === 13) return 0;
        const col = x % 3;
        let t = col === 0 ? 0 : col === 1 ? 3 : 2;
        if (H(Math.floor(x / 12), Math.floor(fy / 14)) < 0.25 && col === 2) t = 1;
        if (fy % 14 < 2 && col === 1) t = 4;
        return t;
      };
    default:
      // Fish-scale shingles (teal, pink, violet, blue).
      return (x, fy) => {
        const c = Math.floor(fy / 3);
        const r = fy % 3;
        const xo = x + (c & 1) * 2;
        const col = xo % 4;
        if (r === 2) return col === 0 || col === 3 ? 0 : 1;
        let t = H(Math.floor(xo / 4), c) < 0.2 ? 3 : 2;
        if (r === 0 && col === 1) t = Math.min(4, t + 1);
        if (col === 0 && r === 1) t = 1;
        return t;
      };
  }
}

/**
 * Roof seen from above-front: an even, textured front slope (no harsh facet split), a ridge cap, short
 * hip ends (left lit, right one step darker), a lit top-left rim and a darker eave band.
 */
function roof(P: Pix, kind: RoofKind, rx: number, ry: number, w: number, h: number, seed: number, hip: number) {
  const M = RMAT[kind];
  const T = M.t;
  const thatch = kind === 'thatch';
  const ridgeH = thatch ? 5 : 4;
  const eaveH = thatch ? 5 : 3;
  const tex = roofTexture(kind, seed);
  const H = (a: number, b: number) => hash(a, b, seed + 17);
  const inset = (y: number) => {
    let v = hip > 0 ? Math.max(0, Math.round(hip * (1 - y / (h * 0.6)))) : y === 0 ? 1 : 0;
    if (thatch) {
      const rr = 6;
      if (y < rr) v = Math.max(v, Math.round(rr - Math.sqrt(rr * rr - (rr - y) ** 2)));
      if (y >= h - 2) v = Math.max(v, y - (h - 3));
    }
    return v;
  };
  const rag = thatch ? Array.from({ length: w }, (_, x) => (H(x, 1) < 0.35 ? 0 : H(x, 2) < 0.7 ? 1 : 2)) : null;
  const ins = Array.from({ length: h }, (_, y) => inset(y));
  const inside = (x: number, y: number) => {
    if (x < 0 || x >= w || y < 0) return false;
    if (y >= h) return !!rag && y < h + rag[x] && x > ins[h - 1] + 1 && x < w - 2 - ins[h - 1];
    return x >= ins[y] && x < w - ins[y];
  };
  const fh = h - eaveH - ridgeH;
  for (let y = 0; y < h + 2; y++)
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) {
        P.set(rx + x, ry + y, M.o);
        continue;
      }
      const i = y < h ? ins[y] : ins[h - 1];
      const xl = x - i;
      const xr = w - 1 - i - x;
      let c: string;
      if (y < ridgeH) {
        // Ridge cap.
        if (thatch) {
          const bind = (x - i) % 8 < 2;
          c = y === 1 ? (bind ? 'D' : 'e') : y <= 3 ? (bind ? 'd' : H(x, y) < 0.3 ? 'e' : 'A') : 'a';
        } else c = y === 1 ? (x % 4 === 0 ? T[3] : T[4]) : y === 2 ? T[3] : T[0];
      } else if (y >= h - eaveH) {
        // Eave band (thatch: deep, ragged, with strands).
        if (thatch) {
          const v = H(x, 31);
          c = y === h - eaveH ? (v > 0.5 ? T[2] : T[1]) : v > 0.78 ? T[2] : y >= h - 1 ? 'k' : T[0];
        } else c = y === h - eaveH ? T[1] : T[0];
      } else {
        const fy = y - ridgeH;
        let t = tex(rx + x, fy, fh);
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

/** Small gabled dormer window sitting on the roof slope. */
function dormer(P: Pix, kind: RoofKind, cx: number, y: number, wallCh: string) {
  const T = RMAT[kind].t;
  P.box(wallCh, 'K', cx - 5, y + 5, 11, 8);
  glass(P, cx - 2, y + 7, 5, 4);
  P.rect('D', cx, y + 7, 1, 4);
  for (let r = 0; r < 7; r++) {
    const half = 1 + r;
    for (let x = -half; x <= half; x++) {
      const edge = Math.abs(x) === half || r === 6;
      P.set(cx + x, y + r, edge ? RMAT[kind].o : x < 0 ? T[3] : x === 0 ? T[4] : T[1]);
    }
  }
}

function chimney(P: Pix, x: number, top: number, h: number): { x: number; y: number } {
  P.rect('K', x - 1, top, 9, h);
  for (let y = top + 2; y < top + h - 1; y++)
    for (let xx = x; xx < x + 7; xx++) {
      const r = (y - top - 2) % 3;
      const joint = r === 2 || (xx - x + (Math.floor((y - top - 2) / 3) % 2) * 2) % 4 === 0;
      P.set(xx, y, joint ? 'n' : xx === x ? 'm' : xx >= x + 5 ? 'n' : 'N');
    }
  // Cap.
  P.rect('K', x - 2, top - 1, 11, 4);
  P.rect('N', x - 1, top, 9, 2);
  P.rect('M', x - 1, top, 6, 1);
  P.rect('k', x + 1, top + 2, 5, 1);
  // Shadow on the roof, down-right.
  P.darken(x + 8, top + 3, 2, h - 3);
  return { x: x + 3, y: top - 2 };
}

// ---------------------------------------------------------------- walls

const WALL: Record<WallKind, { base: string; light: string; dark: string }> = {
  plaster: { base: 'r', light: 'x', dark: 'o' },
  timber: { base: 'l', light: 'L', dark: 'D' },
  cream: { base: 'i', light: 'I', dark: 't' },
  stone: { base: 'N', light: 'm', dark: 'n' },
  pink: { base: 'q', light: 'Q', dark: 'P' },
  glass: { base: 'n', light: 'N', dark: 'k' },
};

function wallBody(P: Pix, kind: WallKind, x: number, y: number, w: number, h: number, seed: number) {
  const H = (a: number, b: number) => hash(a, b, seed + 101);
  const wl = WALL[kind];
  const bottom = y + h;
  for (let yy = y; yy < bottom; yy++)
    for (let xx = x; xx < x + w; xx++) {
      const v = H(xx, yy);
      let c = wl.base;
      const fromBottom = bottom - yy;
      if (kind === 'plaster' || kind === 'cream' || kind === 'pink') {
        if (v < 0.035) c = wl.dark;
        else if (v > 0.975) c = wl.light;
        if (fromBottom <= 5 && H(xx, yy + 7) < (6 - fromBottom) * 0.12) c = wl.dark; // splash near the ground
      } else if (kind === 'timber') {
        const r = (yy - y) % 4;
        const course = Math.floor((yy - y) / 4);
        const joint = (xx - x + course * 7) % 17 === 0;
        c = r === 3 ? 'D' : joint ? 'D' : r === 0 ? 'L' : v < 0.04 ? 'D' : 'l';
      } else if (kind === 'stone') {
        const r = (yy - y) % 5;
        const course = Math.floor((yy - y) / 5);
        // Block joints: irregular widths per course.
        let bx = 0;
        let start = x - Math.floor(H(course, 3) * 6);
        let idx = 0;
        while (start + bx <= xx) {
          start += bx;
          bx = 5 + Math.floor(H(course, idx++) * 5);
        }
        const col = xx - start;
        const tone = H(course * 31 + idx, 9);
        if (r === 4 || col === 0) c = 'n';
        else if (r === 0 || col === 1) c = tone < 0.3 ? 'M' : 'm';
        else c = tone < 0.3 ? 'm' : tone > 0.85 ? 'n' : 'N';
        if (c === 'N' && v < 0.04) c = 'n';
      } else if (kind === 'glass') {
        c = 'n';
      }
      P.set(xx, yy, c);
    }
  // Exposed brick patches on old plaster.
  if (kind === 'plaster' || kind === 'cream') {
    for (let k = 0; k < 2; k++) {
      const px0 = x + 4 + Math.floor(H(k, 50) * (w - 14));
      const py0 = y + 8 + Math.floor(H(k, 51) * (h - 16));
      for (let yy = 0; yy < 4; yy++)
        for (let xx = 0; xx < 7; xx++) {
          if ((yy === 0 || yy === 3) && (xx === 0 || xx === 6)) continue;
          const brickJoint = (xx + (yy >> 1) * 2) % 4 === 0;
          P.set(px0 + xx, py0 + yy, brickJoint || yy === 2 ? wl.dark : kind === 'cream' ? 'o' : 'z');
        }
    }
  }
}

function plinth(P: Pix, x: number, baseY: number, w: number) {
  for (let r = 0; r < 3; r++)
    for (let xx = x; xx < x + w; xx++) {
      const joint = (xx - x + r * 3) % 6 === 0 && r > 0;
      P.set(xx, baseY - 3 + r, r === 0 ? 'm' : joint ? 'n' : r === 2 ? 'n' : 'N');
    }
}

// ---------------------------------------------------------------- windows + doors

/** Window glass: light sky reflection, recess shadow on top, a diagonal glint. */
function glass(P: Pix, x: number, y: number, w: number, h: number) {
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++) {
      let c = 'S';
      if (yy === 0 || xx === 0) c = 'c';
      else if ((xx + yy) % 7 === 3 || (xx + yy) % 7 === 4) c = (xx + yy) % 7 === 3 ? 'M' : 'S';
      else if (yy >= h - 1 && xx >= w - 2) c = 'V';
      P.set(x + xx, y + yy, c);
    }
  if (w > 2 && h > 2) P.set(x + 1, y + 1, 'W');
}

type WinKind = 'cross' | 'shoji' | 'tall' | 'wide' | 'shop' | 'small' | 'round';
type WinOpt = { frame?: string; shutter?: string; box?: boolean; items?: readonly string[]; seed: number };

function flowerBox(P: Pix, x: number, y: number, w: number, seed: number) {
  P.box('D', 'k', x, y + 1, w, 4);
  P.rect('l', x + 1, y + 2, w - 2, 1);
  const flowers = ['4', '5', 'Q', 'P', 'I', '6'];
  for (let xx = x; xx < x + w; xx++) {
    const v = hash(xx, y, seed);
    P.set(xx, y, v < 0.5 ? 'j' : 'F');
    if (xx > x && xx < x + w - 1) P.set(xx, y - 1, v < 0.45 ? 'J' : v < 0.75 ? 'j' : '.');
    if (v > 0.6 && xx > x && xx < x + w - 1) P.set(xx, y - 1 - (v > 0.85 ? 1 : 0), flowers[Math.floor(v * 97) % flowers.length]);
    if (v < 0.15) P.set(xx, y + 3, 'j'); // trailing leaves
  }
  // remove stray transparent marks
  for (let xx = x; xx < x + w; xx++) if (P.get(xx, y - 1) === '.') P.d[(y - 1) * P.w + xx] = 0;
}

function shutter(P: Pix, x: number, y: number, h: number, ch: string) {
  P.box(ch, 'k', x, y, 4, h);
  for (let yy = y + 2; yy < y + h - 1; yy += 2) P.rect(DARK[ch] ?? ch, x + 1, yy, 2, 1);
}

function win(P: Pix, kind: WinKind, x: number, y: number, w: number, h: number, o: WinOpt) {
  const fr = o.frame ?? 'D';
  if (o.shutter && kind !== 'round') {
    shutter(P, x - 5, y - 1, h + 2, o.shutter);
    shutter(P, x + w + 1, y - 1, h + 2, o.shutter);
  }
  if (kind === 'round') {
    const r = w / 2;
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) {
        const d = Math.hypot(xx + 0.5 - r, yy + 0.5 - r);
        if (d > r) continue;
        P.set(x + xx, y + yy, d > r - 1 ? 'K' : d > r - 2 ? fr : xx + yy < r ? 'M' : 'S');
      }
    P.rect(fr, x + Math.floor(r), y + 1, 1, h - 2);
    return;
  }
  P.rect('K', x - 1, y - 1, w + 2, h + 2);
  P.rect(fr, x, y, w, h);
  if (kind === 'shoji') {
    for (let yy = 1; yy < h - 1; yy++)
      for (let xx = 1; xx < w - 1; xx++) {
        const lat = xx % 3 === 0 || yy % 3 === 0;
        P.set(x + xx, y + yy, lat ? 'D' : yy >= h - 3 ? 'i' : 'I');
      }
  } else if (kind === 'tall') {
    // Arched top in a light stone surround with a keystone.
    glass(P, x + 1, y + 1, w - 2, h - 2);
    P.rect(fr, x + Math.floor(w / 2), y + 1, 1, h - 2);
    P.rect(fr, x + 1, y + Math.floor(h * 0.4), w - 2, 1);
    for (const [xx, yy] of [[0, 0], [1, 0], [0, 1], [w - 1, 0], [w - 2, 0], [w - 1, 1]] as const) P.set(x + xx, y + yy, 'K');
    P.set(x + 1, y + 1, fr);
    P.set(x + w - 2, y + 1, fr);
    P.rect('m', x - 1, y - 2, w + 2, 1);
    P.rect('M', x + Math.floor(w / 2) - 1, y - 3, 3, 2);
    P.set(x + Math.floor(w / 2) - 1, y - 2, 'm');
  } else if (kind === 'small') {
    glass(P, x + 1, y + 1, w - 2, h - 2);
    for (let xx = x + 2; xx < x + w - 1; xx += 2) P.rect(fr, xx, y + 1, 1, h - 2);
  } else if (kind === 'shop') {
    glass(P, x + 1, y + 1, w - 2, h - 2);
    // Goods on a shelf behind the glass.
    const items = o.items ?? ['l', 'L', '4'];
    P.rect('d', x + 1, y + h - 3, w - 2, 1);
    for (let xx = x + 2; xx < x + w - 2; xx += 3) {
      const c = items[Math.floor(hash(xx, y, o.seed) * items.length)];
      P.rect(c, xx, y + h - 5, 2, 2);
    }
    P.rect(fr, x + Math.floor(w / 2), y + 1, 1, h - 2);
  } else {
    glass(P, x + 1, y + 1, w - 2, h - 2);
    if (kind === 'wide') {
      for (let xx = x + 5; xx < x + w - 2; xx += 5) P.rect(fr, xx, y + 1, 1, h - 2);
      P.rect(fr, x + 1, y + Math.floor(h / 2), w - 2, 1);
    } else {
      P.rect(fr, x + Math.floor(w / 2), y + 1, 1, h - 2);
      P.rect(fr, x + 1, y + Math.floor(h / 2), w - 2, 1);
    }
  }
  // Sill.
  P.rect('k', x - 2, y + h, w + 4, 2);
  P.rect('L', x - 1, y + h, w + 2, 1);
  if (o.box) flowerBox(P, x - 1, y + h + 1, w + 2, o.seed + x);
}

type DoorKind = 'plank' | 'double' | 'shoji' | 'arch' | 'glass' | 'barn' | 'bay';
type DoorOpt = { tone?: readonly [string, string, string]; mail?: boolean; pane?: boolean; seed: number };

function door(P: Pix, kind: DoorKind, x: number, y: number, w: number, h: number, o: DoorOpt) {
  const [base, dark, light] = o.tone ?? ['D', 'd', 'l'];
  // Lintel beam + outline.
  P.rect('K', x - 3, y - 3, w + 6, 3);
  P.rect(kind === 'arch' ? 'm' : 'D', x - 2, y - 2, w + 4, 1);
  P.rect('K', x - 1, y - 1, w + 2, h + 1);
  if (kind === 'bay') {
    // Open workshop bay: dark interior, pegboard with tools, a bench inside.
    P.rect('k', x, y, w, h);
    P.rect('K', x, y, w, 2);
    for (let xx = x + 1; xx < x + w - 1; xx += 4) P.rect('d', xx, y + 2, 1, h - 6);
    // saw
    P.rect('m', x + 3, y + 4, 6, 2);
    P.rect('M', x + 3, y + 4, 6, 1);
    P.rect('D', x + 9, y + 4, 2, 3);
    // hammer + wrench
    P.rect('l', x + 14, y + 4, 1, 6);
    P.rect('N', x + 12, y + 3, 5, 2);
    P.rect('N', x + 19, y + 3, 1, 6);
    P.rect('N', x + 18, y + 3, 3, 1);
    // rope coil
    P.rect('A', x + w - 6, y + 4, 3, 3);
    P.set(x + w - 5, y + 5, 'k');
    // bench inside
    P.rect('l', x + 2, y + h - 6, w - 4, 2);
    P.rect('L', x + 2, y + h - 6, w - 4, 1);
    P.rect('d', x + 3, y + h - 4, 1, 4);
    P.rect('d', x + w - 4, y + h - 4, 1, 4);
    P.rect('5', x + 6, y + h - 8, 2, 2);
    P.rect('c', x + 10, y + h - 7, 3, 1);
    // floor
    P.rect('D', x, y + h - 1, w, 1);
    return;
  }
  if (kind === 'glass') {
    P.rect('n', x, y, w, h);
    glass(P, x + 1, y + 1, (w >> 1) - 1, h - 1);
    glass(P, x + (w >> 1) + 1, y + 1, w - (w >> 1) - 2, h - 1);
    P.rect('M', x + (w >> 1) - 2, y + (h >> 1), 1, 3);
    P.rect('M', x + (w >> 1) + 2, y + (h >> 1), 1, 3);
    return;
  }
  if (kind === 'shoji') {
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) {
        const kick = yy >= h - 4;
        const lat = xx === 0 || xx === w - 1 || xx === w >> 1 || yy % 3 === 0;
        P.set(x + xx, y + yy, kick ? (yy === h - 4 ? 'd' : 'l') : lat ? 'd' : yy < 2 ? 'i' : 'I');
      }
    return;
  }
  if (kind === 'barn') {
    const half = w >> 1;
    for (const lx of [x, x + half]) {
      const lw = lx === x ? half : w - half;
      for (let yy = 0; yy < h; yy++)
        for (let xx = 0; xx < lw; xx++) P.set(lx + xx, y + yy, xx % 3 === 0 ? dark : base);
      P.rect(light, lx, y, lw, 1);
      P.rect(light, lx, y + h - 2, lw, 1);
      P.rect(light, lx, y + (h >> 1), lw, 1);
      for (let k = 0; k < lw; k++) {
        const t = k / (lw - 1);
        P.set(lx + k, y + Math.round(t * (h >> 1)), light);
        P.set(lx + k, y + (h >> 1) + Math.round((1 - t) * ((h >> 1) - 2)), light);
      }
    }
    P.rect('K', x + half, y, 1, h);
    P.rect('5', x + half - 2, y + (h >> 1) + 2, 1, 2);
    P.rect('5', x + half + 2, y + (h >> 1) + 2, 1, 2);
    return;
  }
  // Plank / double / arch doors.
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++) P.set(x + xx, y + yy, xx % 3 === 2 ? dark : xx === 0 ? light : base);
  P.rect(dark, x, y, w, 1);
  if (kind === 'arch') {
    P.set(x, y, 'K');
    P.set(x + 1, y, 'K');
    P.set(x, y + 1, 'K');
    P.set(x + w - 1, y, 'K');
    P.set(x + w - 2, y, 'K');
    P.set(x + w - 1, y + 1, 'K');
    // Stone voussoirs around the arch.
    for (let xx = x - 2; xx < x + w + 2; xx++) P.set(xx, y - 2, (xx - x) % 3 === 0 ? 'N' : 'm');
  }
  if (kind === 'double' || kind === 'arch') {
    P.rect('K', x + (w >> 1), y, 1, h);
    P.set(x + (w >> 1) - 2, y + (h >> 1) + 1, '5');
    P.set(x + (w >> 1) + 2, y + (h >> 1) + 1, '5');
  } else {
    P.set(x + w - 3, y + (h >> 1) + 1, '5');
    P.set(x + w - 3, y + (h >> 1) + 2, 'A');
  }
  if (o.pane) {
    P.rect('K', x + 2, y + 2, w - 4, 4);
    glass(P, x + 3, y + 3, w - 6, 2);
  }
  if (o.mail) {
    P.rect('5', x + 2, y + h - 6, w - 5, 2);
    P.rect('K', x + 3, y + h - 6, w - 7, 1);
  }
}

function steps(P: Pix, x: number, w: number, baseY: number, wood: boolean) {
  const [top, front, edge] = wood ? ['L', 'l', 'D'] : ['M', 'm', 'N'];
  // Threshold on the plinth.
  P.rect('K', x - 2, baseY - 3, w + 4, 3);
  P.rect(top, x - 1, baseY - 2, w + 2, 1);
  P.rect(front, x - 1, baseY - 1, w + 2, 1);
  // Lower step, proud of the wall.
  P.rect('K', x - 4, baseY - 1, w + 8, 4);
  P.rect(top, x - 3, baseY, w + 6, 1);
  P.rect(edge, x - 3, baseY + 1, w + 6, 1);
  P.rect(front, x - 3, baseY, 1, 1);
  if (!wood) for (let xx = x - 1; xx < x + w + 3; xx += 5) P.set(xx, baseY + 1, 'n');
  else for (let xx = x - 1; xx < x + w + 3; xx += 4) P.set(xx, baseY, 'l');
  // Restore the threshold row over the lower step outline.
  P.rect(front, x - 1, baseY - 1, w + 2, 1);
}

// ---------------------------------------------------------------- small baked details

function lantern(P: Pix, x: number, y: number, side: -1 | 1) {
  // Wall bracket then a small iron lantern with a warm glow.
  P.rect('K', side < 0 ? x + 2 : x - 2, y, 3, 1);
  P.box('6', 'K', x - 2, y + 1, 5, 6);
  P.rect('5', x - 1, y + 4, 3, 2);
  P.set(x - 1, y + 2, 'I');
  P.rect('K', x - 1, y, 3, 1);
  P.set(x, y + 7, 'K');
}

function paperLantern(P: Pix, x: number, y: number) {
  P.set(x, y, 'K');
  P.rect('K', x - 2, y + 1, 5, 1);
  P.box('4', 'K', x - 3, y + 2, 7, 6);
  P.rect('3', x - 2, y + 4, 5, 1);
  P.rect('6', x - 1, y + 3, 2, 1);
  P.rect('K', x - 2, y + 8, 5, 1);
  P.set(x, y + 9, '5');
}

function bench(P: Pix, x: number, baseY: number, w: number) {
  P.box('l', 'K', x, baseY - 10, w, 4);
  P.rect('L', x + 1, baseY - 9, w - 2, 1);
  P.box('L', 'K', x - 1, baseY - 6, w + 2, 3);
  P.rect('D', x, baseY - 4, w, 1);
  for (const lx of [x + 1, x + w - 3]) P.box('d', 'K', lx, baseY - 4, 2, 4);
}

function barrel(P: Pix, x: number, baseY: number) {
  const top = baseY - 10;
  P.rect('K', x, top + 1, 8, 9);
  P.rect('K', x + 1, top, 6, 11);
  for (let yy = top + 1; yy < baseY; yy++)
    for (let xx = x + 1; xx < x + 7; xx++) P.set(xx, yy, xx === x + 2 ? 'l' : xx >= x + 5 ? 'd' : 'D');
  P.rect('n', x + 1, top + 3, 6, 1);
  P.rect('n', x + 1, top + 7, 6, 1);
  P.rect('l', x + 2, top + 1, 4, 1);
  P.rect('L', x + 2, top + 1, 2, 1);
}

function crate(P: Pix, x: number, baseY: number, s: number) {
  const y = baseY - s;
  P.box('l', 'K', x, y, s, s);
  P.rect('L', x + 1, y + 1, s - 2, 1);
  P.rect('D', x + 1, y + s - 2, s - 2, 1);
  for (let k = 1; k < s - 1; k++) P.set(x + k, y + k, 'D');
}

function pot(P: Pix, x: number, baseY: number, seed: number, bloom = 'P') {
  P.box('Z', 'K', x, baseY - 5, 6, 5);
  P.rect('r', x + 1, baseY - 4, 1, 3);
  P.rect('K', x - 1, baseY - 5, 8, 1);
  for (let yy = 0; yy < 6; yy++)
    for (let xx = -1; xx < 7; xx++) {
      const d = Math.hypot(xx - 2.5, yy - 3.5);
      if (d > 3.8) continue;
      const v = hash(x + xx, yy, seed);
      P.set(x + xx, baseY - 11 + yy, d > 3 ? 'f' : v < 0.2 ? bloom : xx + yy < 4 ? 'J' : v < 0.6 ? 'j' : 'F');
    }
}

function awning(P: Pix, x: number, y: number, w: number, a: string, b: string) {
  P.rect('K', x - 1, y, w + 2, 5);
  for (let xx = x; xx < x + w; xx++) {
    const stripe = Math.floor((xx - x) / 3) % 2 === 0;
    const c = stripe ? a : b;
    P.set(xx, y + 1, DARK[c] ?? c);
    P.rect(c, xx, y + 2, 1, 2);
    if (stripe) P.set(xx, y + 4, c);
    else P.set(xx, y + 4, 'K');
  }
  for (let xx = x; xx < x + w; xx++) if (Math.floor((xx - x) / 3) % 2 === 0) P.set(xx, y + 5, 'K');
  P.darken(x, y + 6, w, 2, true);
}

function signBoard(P: Pix, text: string, cx: number, y: number, minX: number, maxX: number, board = 'l', ink = 'K') {
  const tw = textWidth(text);
  const bw = tw + 4;
  const sx = Math.max(minX, Math.min(maxX - bw, Math.round(cx - bw / 2)));
  P.rect('K', sx - 1, y - 1, bw + 2, 9);
  P.rect(board, sx, y, bw, 7);
  P.rect(board === 'l' ? 'L' : (DARK[board] ?? board), sx, y, bw, 1);
  P.rect(DARK[board] ?? board, sx, y + 6, bw, 1);
  P.text(text, sx + 2, y + 1, ink);
}

function hangingSign(P: Pix, text: string, x: number, y: number) {
  // Bracket out to the left of x, sign hanging below it.
  const tw = textWidth(text);
  const bw = tw + 6;
  P.rect('K', x - bw - 4, y - 1, bw + 6, 3);
  P.rect('d', x - bw - 3, y, bw + 5, 1);
  P.set(x - bw - 4, y, '5');
  for (let k = 0; k < 4; k++) P.set(x - 1 - k, y + 2 + k, 'K');
  P.set(x - bw, y + 2, 'K');
  P.set(x - 4, y + 2, 'K');
  P.rect('K', x - bw - 2, y + 3, bw + 1, 9);
  P.rect('l', x - bw - 1, y + 4, bw - 1, 7);
  P.rect('L', x - bw - 1, y + 4, bw - 1, 1);
  P.rect('D', x - bw - 1, y + 10, bw - 1, 1);
  P.text(text, x - bw + 2, y + 5, 'K');
}

function noticeBoard(P: Pix, x: number, y: number) {
  P.box('D', 'K', x, y, 15, 11);
  P.rect('d', x + 1, y + 9, 13, 1);
  P.rect('I', x + 2, y + 2, 4, 5);
  P.rect('6', x + 7, y + 2, 5, 3);
  P.rect('q', x + 8, y + 6, 5, 3);
  P.rect('M', x + 3, y + 7, 3, 2);
  P.set(x + 3, y + 2, '4');
  P.set(x + 9, y + 2, '4');
  P.set(x + 10, y + 6, '9');
}

function postBox(P: Pix, x: number, baseY: number) {
  const y = baseY - 14;
  P.box('4', 'K', x, y + 2, 8, 12);
  P.rect('K', x + 1, y, 6, 3);
  P.rect('3', x + 2, y + 1, 4, 2);
  P.rect('3', x + 6, y + 3, 1, 10);
  P.rect('Q', x + 1, y + 3, 1, 8);
  P.rect('K', x + 2, y + 5, 4, 1);
  P.rect('6', x + 2, y + 8, 4, 2);
}

function columns(P: Pix, xs: readonly number[], top: number, baseY: number) {
  for (const x of xs) {
    P.rect('K', x - 1, top, 9, 3);
    P.rect('M', x, top + 1, 7, 1);
    P.rect('K', x, top + 3, 7, baseY - top - 6);
    for (let y = top + 3; y < baseY - 4; y++) {
      P.set(x + 1, y, 'M');
      P.set(x + 2, y, 'm');
      P.set(x + 3, y, 'm');
      P.set(x + 4, y, 'N');
      P.set(x + 5, y, 'n');
    }
    P.rect('K', x - 1, baseY - 5, 9, 3);
    P.rect('m', x, baseY - 4, 7, 1);
  }
}

/** Round tower with a conical roof (library: teal; Belle: pink). */
function tower(P: Pix, cx: number, baseY: number, bw: number, bh: number, coneH: number, rk: RoofKind, wk: WallKind) {
  const x0 = cx - (bw >> 1);
  const top = baseY - bh;
  const wl = WALL[wk];
  for (let y = top; y < baseY; y++)
    for (let x = x0; x < x0 + bw; x++) {
      const u = (x - x0 + 0.5) / bw;
      let c = u < 0.22 ? wl.light : u < 0.68 ? wl.base : wl.dark;
      if (wk === 'stone') {
        const r = (y - top) % 5;
        const course = Math.floor((y - top) / 5);
        if (r === 4 || (x - x0 + course * 3) % 7 === 0) c = 'n';
        else if (u > 0.85) c = 'n';
      } else if (u > 0.9) c = DARK[wl.dark] ?? wl.dark;
      P.set(x, y, c);
    }
  P.rect('K', x0 - 1, top, 1, bh + 1);
  P.rect('K', x0 + bw, top, 1, bh + 1);
  P.rect('K', x0 - 1, baseY, bw + 2, 1);
  // Slit windows.
  for (let y = top + 8; y < baseY - 12; y += 13) {
    P.rect('K', cx - 2, y, 4, 8);
    P.rect('b', cx - 1, y + 1, 2, 6);
    P.set(cx - 1, y + 1, 'S');
    P.rect(wk === 'stone' ? 'M' : 'I', cx - 3, y + 8, 6, 1);
  }
  // Cone.
  const T = RMAT[rk].t;
  const half0 = (bw >> 1) + 3;
  const base = top + 4;
  const apex = base - coneH;
  for (let y = apex; y <= base; y++) {
    const k = (y - apex) / coneH;
    const half = Math.max(1, Math.round(half0 * Math.pow(k, 0.85)));
    for (let x = cx - half; x < cx + half; x++) {
      const u = (x - (cx - half) + 0.5) / (2 * half);
      const edge = x === cx - half || x === cx + half - 1 || y === base;
      if (edge) {
        P.set(x, y, RMAT[rk].o);
        continue;
      }
      const r = (y - apex) % 3;
      const sc = (x + ((Math.floor((y - apex) / 3) & 1) * 2)) % 4;
      let t = u < 0.3 ? 3 : u < 0.72 ? 2 : 1;
      if (r === 2 && (sc === 0 || sc === 3)) t = Math.max(0, t - 1);
      if (y >= base - 2) t = Math.max(0, t - 1);
      if (r === 0 && sc === 1 && u < 0.5) t = Math.min(4, t + 1);
      P.set(x, y, T[t]);
    }
  }
  // Finial.
  P.rect('K', cx - 1, apex - 5, 2, 5);
  P.rect('5', cx - 1, apex - 4, 1, 4);
  P.rect('K', cx - 2, apex - 7, 4, 3);
  P.set(cx - 1, apex - 6, '6');
  P.set(cx, apex - 6, '5');
}

function mast(P: Pix, x: number, yBase: number, h: number): { x: number; y: number } {
  for (let k = 0; k <= h; k++) {
    const y = yBase - k;
    const spread = Math.round(3 * (1 - k / h));
    P.set(x - spread, y, 'n');
    P.set(x + spread, y, 'n');
    if (k % 4 === 0) for (let xx = x - spread; xx <= x + spread; xx++) P.set(xx, y, 'n');
    else P.set(x - spread + Math.round(((k % 4) / 4) * 2 * spread), y, 'N');
  }
  for (const f of [0.5, 0.78]) {
    const y = yBase - Math.round(h * f);
    P.rect('n', x - 6, y, 13, 1);
    P.box('m', 'K', x - 7, y - 1, 3, 5);
    P.box('m', 'K', x + 5, y - 1, 3, 5);
  }
  P.rect('K', x - 1, yBase - h - 3, 3, 3);
  P.set(x, yBase - h - 2, '4');
  // Base plate on the roof.
  P.rect('K', x - 5, yBase, 11, 3);
  P.rect('N', x - 4, yBase + 1, 9, 1);
  return { x, y: yBase - h - 2 };
}

function dish(P: Pix, x: number, y: number) {
  P.rect('K', x - 1, y - 6, 4, 7);
  P.rect('n', x, y - 5, 2, 6);
  P.rect('K', x - 3, y, 8, 3);
  P.rect('N', x - 2, y + 1, 6, 1);
  const cx = x - 1;
  const cy = y - 10;
  for (let yy = -5; yy <= 5; yy++)
    for (let xx = -6; xx <= 6; xx++) {
      const d = (xx * xx) / 36 + (yy * yy) / 25;
      if (d > 1) continue;
      P.set(cx + xx, cy + yy, d > 0.72 ? 'K' : xx + yy < -3 ? 'M' : xx + yy > 3 ? 'N' : 'm');
    }
  for (let k = 0; k < 6; k++) P.set(cx + k, cy - k, 'n');
  P.rect('K', cx + 5, cy - 7, 3, 3);
  P.set(cx + 6, cy - 6, '4');
}

function scaffold(P: Pix, x0: number, x1: number, top: number, baseY: number) {
  const poles = [x0, Math.round((x0 + x1) / 2), x1];
  for (const x of poles) {
    P.rect('K', x - 1, top, 4, baseY - top);
    P.rect('L', x, top, 1, baseY - top - 1);
    P.rect('D', x + 1, top, 1, baseY - top - 1);
  }
  for (const y of [top + 4, Math.round((top + baseY) / 2) + 2]) {
    P.rect('K', x0 - 3, y - 1, x1 - x0 + 9, 4);
    P.rect('L', x0 - 2, y, x1 - x0 + 7, 1);
    P.rect('l', x0 - 2, y + 1, x1 - x0 + 7, 1);
    for (let xx = x0; xx < x1 + 4; xx += 6) P.set(xx, y + 1, 'D');
  }
  // Diagonal brace.
  const y0 = top + 7;
  const y1 = Math.round((top + baseY) / 2);
  for (let k = 0; k <= x1 - x0; k++) P.set(x0 + 1 + k, Math.round(y0 + ((y1 - y0) * k) / (x1 - x0)), 'D');
}

function roofHole(P: Pix, x: number, y: number, w: number, h: number) {
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++) {
      const edge = yy === 0 || yy === h - 1 || xx === 0 || xx === w - 1;
      if (edge && hash(xx, yy, 5) < 0.4) continue;
      P.set(x + xx, y + yy, edge ? 'K' : xx % 4 === 1 ? 'l' : xx % 4 === 2 ? 'D' : yy % 4 === 0 ? 'L' : 'k');
    }
}

function devBoard(P: Pix, cx: number, baseY: number) {
  const text = 'IN DEV';
  const bw = textWidth(text) + 6;
  const x = cx - (bw >> 1);
  const y = baseY - 17;
  P.rect('K', x + 2, y + 10, 3, 8);
  P.rect('K', x + bw - 5, y + 10, 3, 8);
  P.rect('D', x + 3, y + 10, 1, 7);
  P.rect('D', x + bw - 4, y + 10, 1, 7);
  P.rect('K', x - 1, y - 1, bw + 2, 12);
  P.rect('5', x, y, bw, 10);
  for (let xx = x; xx < x + bw; xx++) P.set(xx, y, (xx >> 1) % 2 ? 'K' : '5');
  P.rect('6', x, y + 1, bw, 1);
  P.text(text, x + 3, y + 3, 'K');
  P.rect('A', x, y + 9, bw, 1);
}

// ---------------------------------------------------------------- identities

type LookCfg = {
  win: WinKind;
  ww: number;
  wh: number;
  gap?: number;
  winFrame?: string;
  shutter?: string;
  box?: boolean;
  items?: readonly string[];
  door: DoorKind;
  doorW: number;
  doorH: number;
  doorTone?: readonly [string, string, string];
  pane?: boolean;
  wood?: boolean;
  frame?: string;
  hip: number;
  roofExtra?: number;
  lanterns?: boolean;
  dormer?: boolean;
  board?: [string, string];
};

const LOOKS: Record<Look, LookCfg> = {
  home: { win: 'shoji', ww: 14, wh: 9, door: 'shoji', doorW: 12, doorH: 15, wood: true, frame: 'd', hip: 12, roofExtra: 6 },
  library: { win: 'tall', ww: 7, wh: 16, gap: 6, winFrame: 'n', door: 'arch', doorW: 12, doorH: 16, hip: 10, roofExtra: 2, board: ['M', 'k'] },
  office: { win: 'cross', ww: 9, wh: 10, shutter: 'F', box: true, door: 'plank', doorW: 10, doorH: 15, pane: true, frame: 'd', hip: 9, lanterns: true },
  studio: { win: 'wide', ww: 16, wh: 10, box: true, door: 'plank', doorW: 10, doorH: 15, doorTone: ['U', 'T', 'V'], wood: true, hip: 0, lanterns: true },
  telecom: { win: 'cross', ww: 9, wh: 9, gap: 5, winFrame: 'n', door: 'glass', doorW: 12, doorH: 15, frame: 'D', hip: 10, board: ['n', 'M'] },
  boutique: { win: 'shop', ww: 13, wh: 11, items: ['q', 'Q', 'P', '6'], winFrame: 'p', door: 'plank', doorW: 10, doorH: 15, doorTone: ['P', 'p', 'Q'], pane: true, hip: 8, roofExtra: 4, dormer: true, board: ['Q', 'p'] },
  post: { win: 'shop', ww: 16, wh: 11, items: ['l', 'L', 'I', '4'], door: 'plank', doorW: 10, doorH: 15, doorTone: ['3', 'z', '4'], frame: 'D', hip: 9, lanterns: true, board: ['I', '3'] },
  inn: { win: 'cross', ww: 9, wh: 9, shutter: 'U', box: true, door: 'arch', doorW: 12, doorH: 15, wood: true, frame: 'd', hip: 10, roofExtra: 4, lanterns: true },
  warehouse: { win: 'small', ww: 9, wh: 5, gap: 10, winFrame: 'n', door: 'barn', doorW: 24, doorH: 17, hip: 0 },
  lab: { win: 'cross', ww: 9, wh: 10, door: 'glass', doorW: 12, doorH: 15, hip: 6, board: ['M', 'b'] },
  site: { win: 'cross', ww: 9, wh: 9, door: 'plank', doorW: 10, doorH: 15, frame: 'D', hip: 6 },
  workshop: { win: 'cross', ww: 9, wh: 9, shutter: 'D', door: 'bay', doorW: 26, doorH: 17, wood: true, hip: 0, lanterns: true },
};

function defaultLook(spec: BuildingSpec): Look {
  if (spec.antenna) return 'telecom';
  if (spec.wall === 'glass') return 'lab';
  if (spec.wall === 'stone') return 'warehouse';
  if (spec.roof === 'thatch') return 'inn';
  return 'office';
}

/** x positions for n windows of width ww centred in [from, to). */
function slots(from: number, to: number, ww: number, gap: number): number[] {
  const span = to - from;
  const n = Math.max(0, Math.floor((span + gap) / (ww + gap)));
  if (!n) return [];
  const total = n * ww + (n - 1) * gap;
  const start = from + Math.floor((span - total) / 2);
  return Array.from({ length: n }, (_, i) => start + i * (ww + gap));
}

// ---------------------------------------------------------------- building

/** Sprites are pure functions of their spec, so each is painted once (the rift's aerial view and the town share them). */
const built = new Map<string, Building>();
export function building(spec: BuildingSpec): Building {
  const key = JSON.stringify([spec.w, spec.roof, spec.wall, spec.tall, spec.doorX, spec.chimney, spec.antenna, spec.sign, spec.seed, spec.look]);
  let b = built.get(key);
  if (!b) built.set(key, (b = paintBuilding(spec)));
  return b;
}
function paintBuilding(spec: BuildingSpec): Building {
  const look = spec.look ?? defaultLook(spec);
  const L = LOOKS[look];
  const seed = spec.seed ?? 1;
  const W = spec.w;
  const tall = spec.tall ?? 0;
  const wallH = 32 + tall;
  const OH = 6;
  const roofW = W + OH * 2;
  const roofH = 22 + Math.round(W * 0.2) + (L.roofExtra ?? 0);
  const overlap = 4;
  const PADX = 28;
  const PADT = 70;
  const PADB = 6;
  const P = new Pix(roofW + PADX * 2, PADT + roofH + wallH - overlap + PADB);
  const wx = PADX + OH;
  const baseY = P.h - PADB; // ground line (wall occupies wy .. baseY-1)
  const wy = baseY - wallH;
  const ry = wy - roofH + overlap;
  const rx = wx - OH;
  const eaveY = ry + roofH; // first visible wall row
  const cx = wx + W / 2;
  const upper = tall >= 10;

  // Door geometry.
  const doorW = L.doorW;
  const doorH = L.doorH;
  const dcx = Math.round(cx + (spec.doorX ?? 0));
  const dx = dcx - (doorW >> 1);
  const dTop = baseY - 3 - doorH;

  // ---- wall
  P.rect('K', wx - 1, wy, W + 2, wallH + 1);
  wallBody(P, spec.wall, wx, wy, W, wallH, seed);
  if (spec.wall === 'glass') {
    // Curtain wall: glass panes between slim mullions, transom, kick plate.
    for (let x = wx + 1; x < wx + W - 1; x += 9) {
      const pw = Math.min(8, wx + W - 1 - x);
      glass(P, x, eaveY + 2, pw - 1, baseY - 6 - eaveY - 2);
      P.rect('N', x + pw - 1, eaveY + 2, 1, baseY - 6 - eaveY - 2);
    }
    P.rect('N', wx, eaveY + 9, W, 1);
    P.rect('n', wx, eaveY + 10, W, 1);
    P.rect('N', wx, baseY - 6, W, 2);
    P.rect('M', wx, baseY - 6, W, 1);
  }

  // Timber frame: corner posts, storey beam, sill beam.
  const frame = L.frame;
  const posts: number[] = [wx, wx + W - 2];
  const storeyY = baseY - 30;

  // Window slots either side of the door.
  const shut = L.shutter ? 5 : 0;
  const gap = (L.gap ?? 7) + shut * 2;
  const doorMargin = L.lanterns ? 7 : 5;
  const leftXs = slots(wx + 4 + shut, dx - doorMargin - shut, L.ww, gap);
  const rightXs = slots(dx + doorW + doorMargin + shut, wx + W - 4 - shut, L.ww, gap);
  let groundXs = [...leftXs, ...rightXs];
  const winTop = dTop - 1;

  // Per-look wall reservations (space kept free of windows).
  if (look === 'post') groundXs = leftXs.length ? [leftXs[leftXs.length - 1]] : [];
  if (look === 'library') groundXs = groundXs.filter((x) => x > wx + 20);
  if (look === 'boutique') groundXs = groundXs.filter((x) => x + L.ww < wx + W - 14);

  if (frame) {
    const all = [...groundXs.map((x) => [x, x + L.ww] as const), [dx, dx + doorW] as const].sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < all.length - 1; i++) {
      const px = Math.round((all[i][1] + all[i + 1][0]) / 2) - 1;
      if (all[i + 1][0] - all[i][1] >= 10 + shut * 2) posts.push(px);
    }
    for (const px of posts) {
      P.rect(frame, px, wy, 2, wallH - 3);
      P.rect(DARK[frame] ?? frame, px + 1, wy, 1, wallH - 3);
    }
    P.rect(frame, wx, baseY - 5, W, 2);
    P.rect(DARK[frame] ?? frame, wx, baseY - 4, W, 1);
    if (upper) {
      P.rect(frame, wx, storeyY, W, 2);
      P.rect(DARK[frame] ?? frame, wx, storeyY + 1, W, 1);
    }
  } else if (spec.wall === 'pink') {
    // Quoins and a string course.
    for (let y = eaveY; y < baseY - 3; y += 4) {
      const alt = ((y - eaveY) >> 2) % 2 === 0;
      P.rect('Q', wx, y, alt ? 4 : 3, 3);
      P.rect('Q', wx + W - (alt ? 4 : 3), y, alt ? 4 : 3, 3);
      P.rect('P', wx, y + 3, 4, 1);
      P.rect('P', wx + W - 4, y + 3, 4, 1);
    }
    if (upper) {
      P.rect('Q', wx, storeyY, W, 1);
      P.rect('p', wx, storeyY + 1, W, 1);
    }
  } else if (spec.wall === 'stone' && upper) {
    P.rect('m', wx, storeyY, W, 1);
  }
  if (spec.wall !== 'glass') plinth(P, wx, baseY, W);
  else {
    P.rect('n', wx, baseY - 3, W, 3);
    P.rect('N', wx, baseY - 3, W, 1);
  }

  // ---- upper storey windows
  if (upper && look !== 'boutique') {
    const uy = Math.max(eaveY + 4, storeyY - 11);
    const uh = Math.min(L.wh, storeyY - 2 - uy);
    const ux = [...groundXs, ...(look === 'post' ? [] : [dcx - (L.ww >> 1)])].sort((a, b) => a - b);
    for (const x of ux) win(P, L.win === 'shop' ? 'cross' : L.win, x, uy, L.ww, uh, { frame: L.winFrame, shutter: L.shutter, box: L.box, seed });
  }

  // ---- ground windows
  for (const x of groundXs) win(P, L.win, x, look === 'warehouse' ? eaveY + 4 : look === 'library' ? winTop - 4 : winTop, L.ww, look === 'library' ? L.wh + Math.min(4, tall) : L.wh, { frame: L.winFrame, shutter: L.shutter, box: L.box, items: L.items, seed });

  // ---- door + steps
  door(P, L.door, dx, dTop, doorW, doorH, { tone: L.doorTone, pane: L.pane, mail: look === 'post', seed });
  if (L.door !== 'bay' && look !== 'warehouse') steps(P, dx, doorW, baseY, !!L.wood);
  else {
    // Flat stone apron for wide doors.
    P.rect('K', dx - 2, baseY - 1, doorW + 4, 3);
    P.rect(L.door === 'bay' ? 'D' : 'N', dx - 1, baseY - 1, doorW + 2, 1);
    P.rect(L.door === 'bay' ? 'l' : 'm', dx - 1, baseY, doorW + 2, 1);
  }

  // ---- identity details on the wall
  const lx0 = dx - 5;
  const lx1 = dx + doorW + 4;
  if (L.lanterns) {
    lantern(P, lx0, dTop + 1, -1);
    lantern(P, lx1, dTop + 1, 1);
  }
  let sign = spec.sign;
  switch (look) {
    case 'home': {
      // Veranda deck along the front, red paper lantern, bench, potted plants.
      P.rect('K', wx - 3, baseY - 4, W + 6, 5);
      for (let x = wx - 2; x < wx + W + 2; x++) {
        P.set(x, baseY - 3, 'L');
        P.set(x, baseY - 2, (x - wx) % 6 === 0 ? 'D' : 'l');
        P.set(x, baseY - 1, 'D');
      }
      paperLantern(P, dx - 6, eaveY + 1);
      bench(P, wx + W - 20, baseY - 3, 14);
      pot(P, dx + doorW + 3, baseY - 3, seed, 'Q');
      pot(P, wx + 3, baseY - 3, seed + 1, '4');
      break;
    }
    case 'library': {
      const cols = [dx - 11, dx + doorW + 4];
      columns(P, cols, eaveY + 1, baseY);
      P.rect('K', cols[0] - 2, eaveY + 1, cols[1] - cols[0] + 11, 1);
      break;
    }
    case 'office': {
      barrel(P, wx + W - 10, baseY);
      crate(P, wx + 2, baseY, 9);
      break;
    }
    case 'studio': {
      for (const x of groundXs) awning(P, x - 2, winTop - 7, L.ww + 4, 'U', 'I');
      pot(P, dx - 9, baseY, seed, '5');
      pot(P, dx + doorW + 3, baseY, seed + 3, 'P');
      break;
    }
    case 'telecom': {
      // Junction box with status lights and a cable up to the mast.
      const bx = wx + W - 14;
      P.box('N', 'K', bx, baseY - 16, 9, 11);
      P.rect('m', bx + 1, baseY - 15, 7, 1);
      P.set(bx + 2, baseY - 13, 'J');
      P.set(bx + 4, baseY - 13, '5');
      P.set(bx + 6, baseY - 13, '4');
      P.rect('n', bx + 2, baseY - 10, 5, 1);
      P.rect('n', bx + 2, baseY - 8, 5, 1);
      P.rect('K', bx + 4, eaveY, 1, baseY - 16 - eaveY);
      break;
    }
    case 'boutique': {
      // Awnings over the shop windows, balcony with a french door on the upper floor.
      for (const x of groundXs) awning(P, x - 2, winTop - 7, L.ww + 4, 'P', 'I');
      const by = storeyY + 1;
      const bw = 30;
      const bx = Math.round(cx - bw / 2) - 4;
      P.box('n', 'K', bx + 9, by - 15, 12, 15);
      glass(P, bx + 10, by - 14, 4, 14);
      glass(P, bx + 15, by - 14, 5, 14);
      P.rect('p', bx + 14, by - 14, 1, 14);
      win(P, 'cross', bx - 2, by - 13, 7, 8, { frame: 'p', seed });
      // Balcony slab + railing.
      P.rect('K', bx - 3, by - 1, bw + 6, 4);
      P.rect('M', bx - 2, by, bw + 4, 1);
      P.rect('m', bx - 2, by + 1, bw + 4, 1);
      P.rect('K', bx - 3, by - 8, bw + 6, 2);
      P.rect('I', bx - 2, by - 8, bw + 4, 1);
      for (let x = bx - 2; x < bx + bw + 2; x += 2) P.rect('I', x, by - 6, 1, 5);
      for (let x = bx - 1; x < bx + bw + 2; x += 2) P.rect('K', x, by - 6, 1, 5);
      flowerBox(P, bx - 2, by - 10, 6, seed + 5);
      flowerBox(P, bx + bw - 4, by - 10, 6, seed + 6);
      for (let x = bx; x < bx + bw; x += 5) P.set(x, by + 3, 'j');
      break;
    }
    case 'post': {
      awning(P, wx + 2, winTop - 7, dx - wx - 6, '4', 'I');
      noticeBoard(P, dx + doorW + 6, winTop - 1);
      postBox(P, wx + W - 10, baseY);
      break;
    }
    case 'inn': {
      hangingSign(P, sign ?? 'INN', wx + 1, eaveY + 2);
      sign = undefined;
      break;
    }
    case 'warehouse': {
      // Loading beam with a pulley and hook, crates and a barrel stacked at the side.
      P.rect('K', dcx - 2, eaveY - 1, 5, 5);
      P.rect('d', dcx - 1, eaveY, 3, 3);
      P.rect('A', dcx, eaveY + 3, 1, 6);
      P.rect('n', dcx - 1, eaveY + 9, 3, 1);
      P.set(dcx + 1, eaveY + 10, 'n');
      crate(P, wx + 2, baseY, 10);
      crate(P, wx + 12, baseY, 8);
      crate(P, wx + 4, baseY - 10, 8);
      barrel(P, wx + W - 11, baseY);
      crate(P, wx + W - 20, baseY, 9);
      break;
    }
    case 'lab': {
      // Green "tests passed" emblem.
      const ex = wx + 5;
      const ey = eaveY + 12;
      P.box('j', 'K', ex, ey, 9, 9);
      P.rect('J', ex + 1, ey + 1, 7, 1);
      for (const [a, b] of [[2, 4], [3, 5], [4, 6], [5, 5], [6, 4], [7, 3]] as const) P.set(ex + a, ey + b, 'I');
      pot(P, wx + W - 9, baseY - 3, seed, 'J');
      break;
    }
    case 'site': {
      // Unfinished: bare brick patch, leaning planks, paint pot.
      for (let y = eaveY + 3; y < baseY - 6; y++)
        for (let x = wx + 2; x < wx + 18; x++) {
          if (hash(x, y, 9) < 0.25 && (x === wx + 17 || y === eaveY + 3)) continue;
          P.set(x, y, (y - eaveY) % 3 === 2 || (x + ((y - eaveY) / 3 | 0) * 2) % 5 === 0 ? 'o' : 'z');
        }
      for (let k = 0; k < 14; k++) {
        P.set(wx + W - 6 - Math.floor(k / 3), baseY - 1 - k, 'L');
        P.set(wx + W - 5 - Math.floor(k / 3), baseY - 1 - k, 'D');
      }
      P.box('9', 'K', wx + 4, baseY - 6, 5, 6);
      P.rect('0', wx + 5, baseY - 5, 3, 1);
      break;
    }
    case 'workshop': {
      // Log pile against the wall.
      const lx = wx + W - 20;
      for (const [ox, oy] of [[0, 0], [6, 0], [12, 0], [3, -5], [9, -5]] as const) {
        P.box('l', 'K', lx + ox, baseY - 6 + oy, 6, 6);
        P.rect('L', lx + ox + 1, baseY - 5 + oy, 4, 4);
        P.set(lx + ox + 2, baseY - 4 + oy, 'D');
        P.set(lx + ox + 3, baseY - 3 + oy, 'D');
      }
      break;
    }
  }

  // ---- roof shadow band on the wall
  P.darken(wx, eaveY, W, 2);
  P.darken(wx, eaveY + 2, W, 1, true);

  // ---- roof
  roof(P, spec.roof, rx, ry, roofW, roofH, seed, L.hip);
  if (L.dormer) dormer(P, spec.roof, Math.round(cx), ry + 8, WALL[spec.wall].base);

  // ---- things on and above the roof
  let chim: { x: number; y: number } | undefined;
  if (spec.chimney) chim = chimney(P, rx + Math.round(roofW * 0.7), ry - 6, 16);
  let beacon: { x: number; y: number } | undefined;
  if (spec.antenna) beacon = mast(P, rx + Math.round(roofW * 0.26), ry + 6, 34);
  if (look === 'lab') dish(P, rx + Math.round(roofW * 0.72), ry + 10);
  if (look === 'site') {
    roofHole(P, rx + Math.round(roofW * 0.55), ry + 8, 14, 9);
    scaffold(P, wx - 3, wx + Math.round(W * 0.5), ry + 10, baseY);
    devBoard(P, wx + W - 13, baseY + 2);
  }
  if (look === 'library') tower(P, wx + 9, baseY, 22, wallH + Math.round(roofH * 0.55), 28, spec.roof, 'stone');
  if (look === 'boutique') tower(P, wx + W - 7, baseY, 18, wallH + Math.round(roofH * 0.6), 24, spec.roof, 'pink');
  if (look === 'warehouse') {
    // Roof vents.
    for (const vx of [rx + 14, rx + roofW - 22]) {
      P.box('N', 'K', vx, ry + 2, 8, 5);
      P.rect('n', vx + 1, ry + 4, 6, 1);
      P.rect('M', vx + 1, ry + 3, 6, 1);
    }
  }

  // ---- sign above the door (drawn last: stays bright under the eave)
  if (sign) {
    const [board, ink] = L.board ?? ['l', 'K'];
    const sy = look === 'library' ? eaveY + 2 : Math.max(eaveY + 1, dTop - 12);
    signBoard(P, sign, dcx, sy, wx + 1, wx + W - 1, board, ink);
  }

  // ---- crop + anchor
  const { sprite, ox, oy } = P.toSprite();
  const ax = cx - ox;
  const ay = baseY - oy;
  return {
    sprite,
    ax,
    ay,
    door: { x: dcx - cx, y: 4 },
    footprint: { x0: -W / 2 - 2, y0: -(baseY - ry) + 4, x1: W / 2 + 2, y1: 0 },
    chimney: chim ? { x: chim.x - cx, y: chim.y - baseY } : undefined,
    beacon: beacon ? { x: beacon.x - cx, y: beacon.y - baseY } : undefined,
  };
}
