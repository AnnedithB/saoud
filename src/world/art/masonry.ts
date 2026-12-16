import { textWidth } from '../px';
import { DARK, hash, Pix } from './buildings';
import type { Anchored } from './types';

/**
 * Masonry kit: the viaduct (piers, decks, parapets, stairs), the enchanted railway (station, engine, carriage)
 * and the landmarks around it (towers, walls, gate, waterfall, rune stone, floating rock, lantern, shrine).
 * Three-quarter view, light from the top-left, warm dark outlines, palette chars only. Original art.
 * Every export is memoised by its (rounded) arguments, so repeated calls are free.
 *
 * Conventions for placement:
 *  - deckSpan arches repeat every PIER_SPACING px from the deck's left end; stand a pier under x = 0, 48, 96...
 *  - the rails run along the middle of a viaduct deck, RAIL_GAUGE apart, matching the wheels of the engine.
 *  - the engine and carriage are true 3D boxes and cylinders ray-cast per heading (no rotated bitmaps);
 *    one world px = one screen px on the ground and in height, as for the karts.
 */

export const PIER_SPACING = 48;
export const RAIL_GAUGE = 12;

// ---------------------------------------------------------------- plumbing

const built = new Map<string, Anchored>();

export function memo(key: string, paint: () => Anchored): Anchored {
  let a = built.get(key);
  if (!a) built.set(key, (a = paint()));
  return a;
}

/** Crop a buffer to its content and keep the anchor where it was painted. */
export function done(P: Pix, ax: number, ay: number): Anchored {
  const { sprite, ox, oy } = P.toSprite();
  return { sprite, ax: ax - ox, ay: ay - oy };
}

const size = (v: number, min: number) => Math.max(min, Math.round(v));
const frameOf = (f: number) => ((Math.floor(f) % 4) + 4) % 4;

/** Filled ellipse centred on (cx, cy); `paint` gets the normalised position (u left→right, v top→bottom). */
export function ellipse(P: Pix, cx: number, cy: number, rx: number, ry: number, paint: (u: number, v: number, x: number, y: number) => string | null) {
  for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx); x++) {
      if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 > 1) continue;
      const c = paint((x + 0.5 - (cx - rx)) / (2 * rx), (y + 0.5 - (cy - ry)) / (2 * ry), x, y);
      if (c) P.set(x, y, c);
    }
}

/** 1px outline around everything painted so far (outside the silhouette). */
export function outline(P: Pix, ch = 'K') {
  const marks: number[] = [];
  for (let y = 0; y < P.h; y++)
    for (let x = 0; x < P.w; x++)
      if (!P.get(x, y) && (P.get(x - 1, y) || P.get(x + 1, y) || P.get(x, y - 1) || P.get(x, y + 1))) marks.push(x, y);
  for (let i = 0; i < marks.length; i += 2) P.set(marks[i], marks[i + 1], ch);
}

// ---------------------------------------------------------------- materials

/** Block tones [face, lit top edge]: warm greys with the odd sandstone block. */
function stoneTone(v: number): readonly [string, string] {
  return v < 0.42 ? ['N', 'm'] : v < 0.66 ? ['m', 'M'] : v < 0.86 ? ['s', 't'] : ['N', 't'];
}

/** One pixel of ashlar masonry at (x, y): 5px courses of 9px blocks. */
export function stoneAt(x: number, y: number, seed: number): string {
  const course = Math.floor(y / 5);
  const r = y - course * 5;
  const bx = x + Math.floor(hash(course, 1, seed) * 9) + (course & 1) * 4;
  const idx = Math.floor(bx / 9);
  const col = bx - idx * 9;
  const [face, hi] = stoneTone(hash(idx, course, seed + 3));
  if (r === 4 || col === 0) return 'n';
  if (r === 0) return hi;
  if (hash(x, y, seed + 5) < 0.04) return DARK[face] ?? face;
  return face;
}

/** Ashlar fill; `shade` 1 darkens one ramp step (shaded faces). */
export function ashlar(P: Pix, x: number, y: number, w: number, h: number, seed: number, shade = 0) {
  for (let yy = y; yy < y + h; yy++)
    for (let xx = x; xx < x + w; xx++) {
      const c = stoneAt(xx - x, yy - y, seed);
      P.set(xx, yy, shade ? (DARK[c] ?? c) : c);
    }
}

/** A dressed stone slab: outline, lit top, shaded underside. */
export function slab(P: Pix, x: number, y: number, w: number, h: number) {
  P.box('N', 'k', x, y, w, h);
  P.rect('M', x + 1, y + 1, w - 2, 1);
  if (h > 3) P.rect('m', x + 1, y + 2, w - 2, h - 4);
  P.rect('n', x + w - 3, y + 2, 2, Math.max(0, h - 3));
}

export function mossTuft(P: Pix, x: number, y: number, w: number, seed: number) {
  for (let i = 0; i < w; i++) {
    const v = hash(x + i, y, seed);
    P.set(x + i, y, v < 0.5 ? 'F' : 'j');
    if (v > 0.45) P.set(x + i, y - 1, v > 0.8 ? 'J' : 'j');
    if (v < 0.2) P.set(x + i, y + 1, 'F');
  }
}

export type RoofRamp = { o: string; t: readonly [string, string, string, string] };
export const VERDIGRIS: RoofRamp = { o: '%', t: ['T', 'X', 'U', 'V'] };
export const TERRACOTTA: RoofRamp = { o: 'k', t: ['z', '&', 'Z', 'r'] };

/** Scalloped shingle courses; `lit` shifts the tone for a face turned to or from the sun. */
function shingle(R: RoofRamp, x: number, y: number, lit: number, seed: number): string {
  const course = Math.floor(y / 4);
  const r = y - course * 4;
  const xo = x + (course & 1) * 3;
  const col = ((xo % 6) + 6) % 6;
  let t = 2;
  if (r === 3) t = col === 0 || col === 5 ? 0 : 1;
  else if (col === 0) t = 1;
  else if (r === 0 && col < 3) t = 3;
  else if (hash(Math.floor(xo / 6), course, seed) < 0.2) t = 1;
  return R.t[Math.max(0, Math.min(3, t + lit))];
}

/** Pointed conical roof from apexY down to baseY (inclusive), lit from the left. */
export function cone(P: Pix, R: RoofRamp, cx: number, apexY: number, baseY: number, half0: number, seed: number) {
  for (let y = apexY; y <= baseY; y++) {
    const k = (y - apexY) / Math.max(1, baseY - apexY);
    const half = Math.max(1, Math.round(half0 * Math.pow(k, 0.9)));
    for (let x = cx - half; x < cx + half; x++) {
      const u = (x - (cx - half) + 0.5) / (2 * half);
      const edge = x === cx - half || x === cx + half - 1 || y === baseY;
      P.set(x, y, edge ? R.o : y === baseY - 1 ? R.t[0] : shingle(R, x - cx, y - apexY, u < 0.3 ? 1 : u > 0.7 ? -1 : 0, seed));
    }
  }
}

/** Arched window or doorway; `fill` paints the inside. */
export function arched(P: Pix, cx: number, top: number, w: number, h: number, frame: string, fill: (x: number, y: number) => string) {
  const half = w / 2;
  const x0 = Math.round(cx - half);
  const inside = (x: number, y: number, grow: number) => {
    const dx = x + 0.5 - (x0 + half);
    const dy = y + 0.5 - (top + half);
    if (y >= top + h + grow) return false;
    return dy < 0 ? Math.hypot(dx, dy) <= half + grow : Math.abs(dx) <= half + grow;
  };
  for (let y = top - 2; y < top + h; y++)
    for (let x = x0 - 2; x < x0 + w + 2; x++) {
      if (inside(x, y, 0)) P.set(x, y, fill(x - x0, y - top));
      else if (inside(x, y, 1)) P.set(x, y, frame);
      else if (inside(x, y, 2)) P.set(x, y, 'k');
    }
}

// ---------------------------------------------------------------- viaduct

/** Tall stone pier with an arch springer; anchor = centre of its foot. */
export function viaductPier(height: number, seed: number): Anchored {
  const h = size(height, 24);
  return memo(`pier:${h}:${seed}`, () => {
    const P = new Pix(44, h + 8);
    const cx = 22;
    const base = h + 4;
    const top = base - h;
    const spring = top + 11; // where the arches start to curve out
    const column = (y: number, half: number) => {
      for (let x = cx - half; x < cx + half; x++) {
        let c = stoneAt(x + 40, y - top, seed);
        if (x < cx - half + 3) c = c === 'n' ? 'N' : c === 'N' || c === 's' ? 'm' : c;
        else if (x >= cx + half - 5) c = DARK[c] ?? c;
        P.set(x, y, c);
      }
    };
    for (let y = spring; y < base - 5; y++) column(y, 9);
    // Springer: the pier flares out into the two arches either side.
    for (let y = top + 2; y < spring; y++) {
      const k = (spring - y) / (spring - top - 2);
      const half = 9 + Math.round(k * k * 7);
      column(y, half);
      // Voussoirs following the curve.
      for (const side of [-1, 1]) {
        const x = side < 0 ? cx - half : cx + half - 3;
        const c = (spring - y) % 3 === 0 ? 'n' : side < 0 ? 'm' : 'N';
        P.rect(c, x, y, 3, 1);
      }
    }
    slab(P, cx - 16, top, 32, 4);
    slab(P, cx - 11, spring, 22, 4);
    P.darken(cx - 9, spring + 4, 18, 2);
    // Battered plinth in two steps.
    slab(P, cx - 11, base - 7, 22, 4);
    slab(P, cx - 12, base - 4, 24, 4);
    // Arrow-slit drain and weathering.
    if (h >= 36) {
      const sy = spring + 9 + Math.floor(hash(1, 2, seed) * 5);
      P.rect('n', cx - 3, sy - 1, 4, 8);
      P.rect('K', cx - 2, sy, 2, 6);
      P.rect('M', cx - 3, sy + 6, 4, 1);
    }
    outline(P, 'k');
    mossTuft(P, cx - 13, base - 1, 7, seed);
    mossTuft(P, cx + 5, base - 1, 6, seed + 1);
    // A trail of ivy up one side.
    const side = hash(7, 7, seed) < 0.5 ? -1 : 1;
    for (let k = 0; k < h * 0.45; k++) {
      const x = cx + side * 7 + Math.round(Math.sin(k / 3 + seed) * 2);
      const y = base - 6 - k;
      P.set(x, y, 'F');
      if (k % 3 === 0) P.rect(k % 2 ? 'J' : 'j', x + (k % 2 ? 1 : -2), y, 2, 1);
    }
    return done(P, cx, base - 1);
  });
}

export type DeckStyle = 'viaduct' | 'stone' | 'timber';
const FACE_H: Record<DeckStyle, number> = { viaduct: 18, stone: 14, timber: 14 };

/** Ballast, sleepers and two iron rails along a viaduct deck. `u` runs along the line, `v` across it. */
function trackAt(u: number, v: number, width: number): string {
  const d = v - width / 2;
  const half = RAIL_GAUGE / 2;
  const rail = Math.abs(d + 0.5) - half; // two rails, symmetric about the middle
  if (rail >= -0.5 && rail < 0.5) return u % 12 === 0 ? 'm' : 'M';
  if (rail >= 0.5 && rail < 1.5) return 'n';
  const s = u % 6;
  if (s < 3 && Math.abs(d) <= half + 3) {
    if (Math.abs(d) > half + 2) return 'd';
    return s === 0 ? 'l' : s === 1 ? 'D' : 'd';
  }
  const g = hash(u, v, 11);
  return g < 0.1 ? 'a' : g < 0.2 ? 't' : g < 0.34 ? 'N' : 's';
}

/** Stone flags for the road bridge. */
function flagAt(x: number, y: number): string {
  const row = Math.floor(y / 6);
  const xo = x + (row & 1) * 5 + Math.floor(hash(row, 2, 21) * 4);
  const col = Math.floor(xo / 10);
  const r = y - row * 6;
  const c = xo - col * 10;
  if (r === 5 || c === 0) return 's';
  const v = hash(col, row, 23);
  if (r === 0) return v < 0.5 ? 'y' : 'M';
  if (hash(x, y, 25) < 0.04) return 'N';
  return v < 0.45 ? 't' : v < 0.75 ? 'm' : 'y';
}

/** Planks laid across the line of travel. */
function plankAt(u: number, v: number): string {
  const board = Math.floor(u / 5);
  const c = u - board * 5;
  if (c === 4) return 'd';
  const b = hash(board, 1, 31);
  if ((v === 2 || v % 17 === 14) && c === 2) return 'k';
  if (c === 0) return 'L';
  return b < 0.3 ? 'D' : hash(u, v, 33) < 0.07 ? 'D' : 'l';
}

/** The south face of a deck running east-west: coping, ashlar and segmental arches (transparent below). */
function deckFace(P: Pix, style: 'viaduct' | 'stone', y0: number, length: number) {
  const faceH = FACE_H[style];
  const haunch = style === 'viaduct' ? 9 : 7;
  const span = PIER_SPACING - haunch * 2;
  const crown = style === 'viaduct' ? 6 : 5;
  const archTop = (x: number) => {
    const bay = Math.floor(x / PIER_SPACING);
    if (bay * PIER_SPACING + haunch + span > length) return faceH; // only whole arches
    const u = (x - bay * PIER_SPACING - haunch + 0.5 - span / 2) / (span / 2);
    return Math.abs(u) >= 1 ? faceH : faceH - Math.round((faceH - crown) * Math.sqrt(1 - u * u));
  };
  for (let x = 0; x < length; x++) {
    const top = archTop(x);
    for (let y = 0; y < top; y++) {
      let c = stoneAt(x, y + 2, 41);
      if (y === 0) c = x % 12 === 0 ? 'm' : 'M';
      else if (y === 1) c = x % 12 === 0 ? 'N' : 'm';
      else if (y === 2) c = 'n';
      else if (y === 3) c = DARK[c] ?? c;
      P.set(x, y0 + y, c);
    }
    if (top < faceH) {
      // Voussoir ring and the shadowed soffit under it.
      const mid = (Math.floor(x / PIER_SPACING) + 0.5) * PIER_SPACING;
      const key = Math.abs(x + 0.5 - mid) < 2;
      const joint = x % 4 === 0;
      for (let k = 1; k <= 3; k++) P.set(x, y0 + top - k, k === 3 ? 'n' : joint && !key ? 'n' : key ? 'M' : k === 2 ? 'm' : 't');
      P.set(x, y0 + top, 'K');
      if (top + 1 < faceH) P.set(x, y0 + top + 1, 'k');
    } else {
      P.set(x, y0 + faceH - 1, 'k');
      // Jambs of the arch openings.
      if (archTop(x + 1) < faceH || (x > 0 && archTop(x - 1) < faceH)) P.rect('n', x, y0 + faceH - 4, 1, 3);
    }
  }
}

/**
 * The deck surface seen from above with its visible front face. anchor = top-left of the walkable surface.
 * 'h': surface is length x width; 'v': surface is width x length, with the face at its south end.
 */
/**
 * A bend of the railway inside a viaduct run. The train turns on a quarter circle of radius `r` that starts `r` px
 * before the corner point and ends `r` px after it; the deck is painted to match (see cornerChar).
 * px, py: the corner point in sprite px; d0, d1: unit headings in and out; ox, oy: world px of the sprite's origin.
 */
export type Bend = { px: number; py: number; d0: readonly [number, number]; d1: readonly [number, number]; ox: number; oy: number; r: number };

/**
 * One pixel of the deck inside a bend, or null to leave the run's own straight paint. Both runs that meet at a corner
 * call this for the pixels they share, so the corner comes out the same whichever is drawn on top: ballast and rails on
 * the arc, the kerb carried round the outside of the turn.
 */
function cornerChar(bends: readonly Bend[], X: number, Y: number, edge: number, wid: number): string | null {
  for (const b of bends) {
    const qx = X + 0.5 - b.px;
    const qy = Y + 0.5 - b.py;
    const al = -(qx * b.d0[0] + qy * b.d0[1]); // along the way in, backwards from the corner
    const be = qx * b.d1[0] + qy * b.d1[1]; // along the way out
    if (al < -12 || al > b.r || be < -12 || be > b.r) continue;
    const wx = X + b.ox;
    const wy = Y + b.oy;
    const kerb = (k: number, w: number) => (k === 0 ? 'k' : w % 12 === 0 ? 'n' : k === 1 ? 'M' : 'm');
    if (Math.abs(al) < 12 && Math.abs(be) < 12) {
      if (be < -9) return kerb(Math.floor(be + 12), b.d0[0] !== 0 ? wx : wy);
      if (al < -9) return kerb(Math.floor(al + 12), b.d1[0] !== 0 ? wx : wy);
    } else if (edge < 3) return null; // the run's own kerb, beyond the corner square
    const ax = al - b.r;
    const ay = be - b.r;
    const rho = Math.hypot(ax, ay);
    const s = Math.floor(Math.atan2(-ax, -ay) * b.r);
    return trackAt(s < 0 ? 0 : s, Math.round(rho - b.r + wid / 2 - 0.5), wid);
  }
  return null;
}

export function deckSpan(dir: 'h' | 'v', length: number, width: number, style: 'viaduct' | 'stone' | 'timber', bends: readonly Bend[] = []): Anchored {
  const len = size(length, 8);
  const wid = size(width, style === 'viaduct' ? 24 : 12);
  const bkey = bends.map((b) => `${b.px},${b.py},${b.d0},${b.d1},${b.ox},${b.oy},${b.r}`).join(';');
  return memo(`deck:${dir}:${len}:${wid}:${style}:${bkey}`, () => {
    const horiz = dir === 'h';
    const sw = horiz ? len : wid;
    const sh = horiz ? wid : len;
    const faceH = FACE_H[style];
    const P = new Pix(sw, sh + faceH);
    // Surface: `u` along the span, `v` across it.
    for (let u = 0; u < len; u++)
      for (let v = 0; v < wid; v++) {
        let c = style === 'viaduct' ? trackAt(u, v, wid) : style === 'stone' ? flagAt(u, v) : plankAt(u, v);
        const edge = Math.min(v, wid - 1 - v);
        if (edge < 3) {
          if (style === 'timber') c = edge === 0 ? 'k' : edge === 1 ? (u % 14 === 3 ? 'n' : 'L') : 'D';
          else c = edge === 0 ? 'k' : u % 12 === 0 ? 'n' : edge === 1 ? 'M' : 'm';
        } else if (edge === 3 && v < wid / 2) c = DARK[c] ?? c; // the kerb's shadow
        if (bends.length) c = cornerChar(bends, horiz ? u : v, horiz ? v : u, edge, wid) ?? c;
        P.set(horiz ? u : v, horiz ? v : u, c);
      }
    if (horiz) {
      if (style === 'timber') {
        // Beam, posts and cross braces.
        P.rect('l', 0, sh, len, 2);
        P.rect('L', 0, sh, len, 1);
        P.rect('d', 0, sh + 2, len, 2);
        P.rect('K', 0, sh + 4, len, 1);
        for (let x = 2; x + 4 <= len; x += 24) {
          const next = x + 24;
          if (next + 4 <= len)
            for (let k = 0; k < 20; k++) {
              const y = sh + 5 + Math.round((k / 19) * (faceH - 8));
              P.rect('d', x + 4 + k, y, 1, 2);
              P.set(x + 4 + k, y, 'D');
            }
          P.box('D', 'K', x, sh + 4, 4, faceH - 4);
          P.rect('l', x + 1, sh + 4, 1, faceH - 5);
          P.set(x + 1, sh + 1, 'n');
        }
      } else deckFace(P, style, sh, len);
    } else if (style === 'timber') {
      P.rect('L', 0, sh, wid, 1);
      P.rect('l', 0, sh + 1, wid, 1);
      P.rect('d', 0, sh + 2, wid, 2);
      P.rect('K', 0, sh + 4, wid, 1);
      for (const x of [1, wid - 5]) {
        P.box('D', 'K', x, sh + 4, 4, faceH - 4);
        P.rect('l', x + 1, sh + 4, 1, faceH - 5);
      }
    } else {
      ashlar(P, 0, sh, wid, faceH, 43);
      P.rect('M', 0, sh, wid, 1);
      P.rect('m', 0, sh + 1, wid, 1);
      P.rect('n', 0, sh + 2, wid, 1);
      P.rect('k', 0, sh + faceH - 1, wid, 1);
      P.rect('k', 0, sh, 1, faceH);
      P.rect('k', wid - 1, sh, 1, faceH);
    }
    return done(P, 0, 0);
  });
}

/** Lit side stonework of a wall face: the same ashlar as the bridges, with a batter and moss at the foot. */
function wallFace(P: Pix, x: number, y: number, w: number, h: number, seed: number) {
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++) {
      let c = stoneAt(xx, yy + 2, seed);
      if (yy === 0) c = xx % 12 === 0 ? 'm' : 'M';
      else if (yy === 1) c = xx % 12 === 0 ? 'N' : 'm';
      else if (yy === 2) c = 'n';
      else if (yy === 3) c = DARK[c] ?? c;
      else if (yy >= h - 4) c = yy === h - 4 ? 'N' : yy === h - 1 ? 'k' : DARK[c] ?? c;
      P.set(x + xx, y + yy, c);
    }
}

/** A hanging cloth banner: pole, cloth with a stripe and a swallow-tail. */
function clothBanner(P: Pix, x: number, y: number, len: number, a: string, b: string) {
  P.rect('K', x - 1, y, 10, 2);
  P.rect('L', x, y, 8, 1);
  for (let k = 0; k < len; k++) {
    const tail = k > len - 4 ? (k - (len - 4)) : 0;
    for (let i = 0; i < 8; i++) {
      if (tail && (i === 3 || i === 4 ? tail < 3 : false)) continue;
      const edge = i === 0 || i === 7;
      P.set(x + i, y + 2 + k, edge ? 'K' : k % 9 === 4 || k % 9 === 5 ? b : i < 3 ? a : DARK[a] ?? a);
    }
  }
}

/**
 * A solid wall or tower seen from the south (the engine draws the north parapet): a flagged walk-way on top and a plain
 * ashlar face right down to the ground. `gaps` cut gate arches through the face (transparent: the hero walks under the
 * deck there). `deco`: 'tower' adds two turrets and a pennant above the north edge, 'nook' a painted chest.
 * anchor = top-left of the walkable surface.
 */
export function rampartSpan(length: number, width: number, rise: number, gaps: readonly (readonly [number, number])[] = [], deco = ''): Anchored {
  const len = size(length, 16);
  const wid = size(width, 16);
  const R = size(rise, 16);
  const key = gaps.map((g) => `${g[0]}-${g[1]}`).join(',');
  return memo(`rampart:${len}:${wid}:${R}:${key}:${deco}`, () => {
    const TOP = deco === 'tower' ? 32 : 0;
    const P = new Pix(len, TOP + wid + R + 2);
    const y0 = TOP;
    for (let u = 0; u < len; u++)
      for (let v = 0; v < wid; v++) {
        let c = flagAt(u, v);
        const edge = Math.min(v, wid - 1 - v);
        if (edge < 3) c = edge === 0 ? 'k' : u % 12 === 0 ? 'n' : edge === 1 ? 'M' : 'm';
        else if (edge === 3 && v < wid / 2) c = DARK[c] ?? c;
        P.set(u, y0 + v, c);
      }
    const ft = y0 + wid; // top of the face
    const hOpen = R - 10;
    const gapAt = (x: number) => gaps.find((g) => x >= g[0] && x < g[1]);
    const archTop = (x: number) => {
      const g = gapAt(x);
      if (!g) return R;
      const w = g[1] - g[0];
      const u = (x + 0.5 - (g[0] + w / 2)) / (w / 2);
      return R - Math.round(hOpen * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 3)), 0.5));
    };
    wallFace(P, 0, ft, len, R, 91);
    // Shade the right-hand end (the sun is top-left) and darken under the coping.
    P.darken(len - 3, ft + 3, 3, R - 4);
    // Arrow slits between the gates.
    for (let x = 30; x < len - 20; x += 56) {
      if (gaps.some((g) => x > g[0] - 24 && x < g[1] + 24)) continue;
      P.rect('n', x - 1, ft + 10, 4, 1);
      P.rect('K', x, ft + 11, 2, 9);
      P.rect('M', x - 1, ft + 20, 4, 1);
    }
    // Gate arches.
    for (const g of gaps) {
      for (let x = g[0]; x < g[1]; x++) {
        const top = archTop(x);
        for (let y = top; y < R; y++) P.d[(ft + y) * P.w + x] = 0;
        if (top < R) {
          const joint = x % 4 === 0;
          const mid = (g[0] + g[1]) / 2;
          const key = Math.abs(x + 0.5 - mid) < 2;
          for (let k = 1; k <= 3; k++) P.set(x, ft + top - k, k === 3 ? 'n' : joint && !key ? 'n' : key ? 'M' : k === 2 ? 'm' : 't');
          P.set(x, ft + top, 'K');
          P.set(x, ft + top + 1, 'k');
        }
      }
      // Dressed jambs and teeth of a raised portcullis.
      for (const jx of [g[0], g[1] - 2]) P.rect('n', jx, ft + R - 14, 2, 14);
      for (let x = g[0] + 4; x < g[1] - 4; x += 4) {
        const top = archTop(x);
        P.rect('k', x, ft + top + 2, 1, 3);
      }
      // Banners either side.
      clothBanner(P, g[0] - 16, ft + 3, 18, '3', '5');
      clothBanner(P, g[1] + 8, ft + 3, 18, '3', '5');
    }
    // Moss on the plinth.
    for (let x = 5; x < len - 8; x += 41) if (!gapAt(x) && !gapAt(x + 6)) mossTuft(P, x, ft + R - 1, 6, x);
    if (deco === 'tower') {
      // Two round turrets with verdigris caps stand on the north corners; a pennant on the right-hand one.
      for (const tx of [3, len - 15]) {
        ashlar(P, tx, y0 - 14, 12, 19, 95 + tx);
        P.rect('M', tx, y0 - 14, 2, 19);
        P.darken(tx + 8, y0 - 14, 4, 19);
        P.rect('k', tx - 1, y0 - 14, 1, 19);
        P.rect('k', tx + 12, y0 - 14, 1, 19);
        slab(P, tx - 2, y0 - 16, 16, 3);
        cone(P, VERDIGRIS, tx + 6, y0 - 31, y0 - 16, 9, tx);
        P.rect('K', tx + 5, y0 - 34, 2, 4);
        P.rect('5', tx + 5, y0 - 34, 1, 2);
        P.rect('n', tx + 3, y0 - 8, 1, 5);
      }
      const px = len - 9;
      P.rect('K', px, y0 - 40, 1, 10);
      for (let k = 0; k < 9; k++) P.rect(k % 5 < 3 ? '4' : '5', px + 1 + k, y0 - 40 + Math.round(Math.sin(k / 2) * 1), 1, 4 - (k > 6 ? 1 : 0));
    }
    if (deco === 'nook') {
      // A small iron-bound chest and a lantern, painted on the flags.
      const cx = len - 18;
      const cy = y0 + 4;
      ellipse(P, cx + 7, cy + 10, 11, 2, () => 'n');
      P.box('D', 'K', cx, cy, 14, 9);
      P.rect('L', cx + 1, cy + 1, 12, 2);
      P.rect('K', cx + 1, cy + 3, 12, 1);
      P.rect('5', cx + 6, cy + 3, 2, 3);
      P.rect('n', cx + 2, cy, 1, 9);
      P.rect('n', cx + 11, cy, 1, 9);
      P.set(cx + 4, cy + 4, '6');
    }
    return done(P, 0, TOP);
  });
}

/** Low crenellated edge; anchor = left (h) or top (v) end at deck level. */
export function parapet(dir: 'h' | 'v', length: number): Anchored {
  const len = size(length, 5);
  return memo(`parapet:${dir}:${len}`, () => {
    if (dir === 'h') {
      const P = new Pix(len, 10);
      // Low wall with a lit coping.
      ashlar(P, 0, 6, len, 4, 51);
      P.rect('M', 0, 5, len, 1);
      P.rect('n', 0, 9, len, 1);
      P.rect('k', 0, 4, len, 1);
      for (let x = 0; x < len; x += 8) {
        const w = Math.min(5, len - x);
        P.rect('k', x, 0, w, 6);
        P.rect('M', x + 1, 1, Math.max(0, w - 2), 1);
        P.rect('m', x + 1, 2, Math.max(0, w - 2), 4);
        P.rect('N', x + w - 2, 2, 1, 4);
      }
      return done(P, 0, 9);
    }
    const P = new Pix(5, len + 4);
    P.rect('k', 0, 4, 5, len);
    P.rect('m', 1, 4, 2, len);
    P.rect('N', 3, 4, 1, len);
    for (let y = 0; y < len; y += 8) {
      const d = Math.min(5, len - y);
      // Merlon: top face raised 4px, south face below it.
      P.rect('k', 0, y, 5, d + 4);
      P.rect('M', 1, y + 1, 2, Math.max(1, d - 1));
      P.rect('m', 3, y + 1, 1, Math.max(1, d - 1));
      P.rect('N', 1, y + d, 2, 3);
      P.rect('n', 3, y + d, 1, 3);
    }
    return done(P, 0, 4);
  });
}

// ---------------------------------------------------------------- stairs

/**
 * Stone flight climbing `rise` px in a screen direction; anchor = centre of the foot of the flight.
 * 'up' has its foot at the bottom of the sprite, 'down' at the top (it climbs towards the viewer),
 * 'left' and 'right' are seen side-on with their foot at the right and left end.
 */
export function stairs(dir: 'up' | 'down' | 'left' | 'right', rise: number, width: number): Anchored {
  const R = size(rise, 4);
  const W = size(width, 8);
  return memo(`stairs:${dir}:${R}:${W}`, () => {
    const n = Math.max(2, Math.round(R / 4));
    const at = (i: number) => Math.round((i * R) / n); // height after i steps
    const TREAD = 5;
    if (dir === 'up') {
      const H = n * TREAD + R;
      const P = new Pix(W + 10, H + 8);
      const base = H + 5;
      for (let i = 0; i < n; i++) {
        const yb = base - i * TREAD - at(i); // bottom of this riser (exclusive)
        const riser = at(i + 1) - at(i);
        ashlar(P, 5, yb - riser, W, riser, 61 + i, 0);
        P.darken(5, yb - riser, W, 1);
        P.rect('n', 5, yb - 1, W, 1);
        P.rect('m', 5, yb - riser - TREAD, W, TREAD);
        P.rect('M', 5, yb - riser - 1, W, 1);
        P.rect('N', 5, yb - riser - TREAD, W, 1);
        for (let x = 6; x < W + 4; x += 2) if (hash(x, i, 63) < 0.12) P.set(x, yb - riser - 3, 'N');
        // Cheek walls, stepping up with the flight.
        for (const x of [1, W + 5]) {
          const t = yb - riser - TREAD - 2;
          ashlar(P, x, t + 3, 4, yb - t - 3, 65, x > 4 ? 1 : 0);
          P.rect('M', x, t, 4, 2);
          P.rect('m', x, t + 2, 4, 1);
          P.rect('k', x, t - 1, 4, 1);
        }
      }
      outline(P, 'k');
      return done(P, 5 + (W >> 1), base - 1);
    }
    if (dir === 'down') {
      const run = n * 4;
      const P = new Pix(W + 10, run + R + 8);
      for (let y = 0; y < run; y++) {
        const r = y % 4;
        P.rect(r === 0 ? 'N' : r === 3 ? 'M' : 'm', 5, 3 + y, W, 1);
      }
      for (let x = 6; x < W + 4; x += 3) if (hash(x, 1, 67) < 0.3) P.set(x, 4 + 4 * Math.floor(hash(x, 2, 67) * n), 'N');
      // The end of the landing, facing the viewer.
      ashlar(P, 5, 3 + run, W, R, 69);
      P.rect('M', 5, 3 + run, W, 1);
      P.rect('n', 5, 4 + run, W, 1);
      for (const x of [1, W + 5]) {
        for (let i = 0; i < n; i++) {
          P.rect('k', x, 1 + i * 4, 4, 1);
          P.rect('M', x, 2 + i * 4, 4, 1);
          P.rect(x > 4 ? 'N' : 'm', x, 3 + i * 4, 4, 2);
        }
        ashlar(P, x, 3 + run, 4, R, 70, x > 4 ? 1 : 0);
        P.rect('M', x, 3 + run, 4, 1);
      }
      outline(P, 'k');
      return done(P, 5 + (W >> 1), 3);
    }
    const run = n * TREAD;
    const P = new Pix(run + 4, W + R + 8);
    const g0 = R + 4; // ground line of the north edge
    for (let k = 0; k < run; k++) {
      const x = dir === 'right' ? 2 + k : run + 1 - k;
      const i = Math.floor(k / TREAD);
      const c = k % TREAD;
      const h = at(i + 1);
      const top = g0 - h;
      // Tread (top face): lit nosing on the side nearest the foot.
      P.rect(c === 0 ? 'M' : c === TREAD - 1 ? 'N' : 'm', x, top, 1, W);
      P.rect('k', x, top - 1, 1, 1);
      P.rect('M', x, top, 1, 1);
      // South face down to the ground.
      for (let y = top + W; y < g0 + W; y++) {
        let ch = stoneAt(x, y - g0, 71);
        if (y === top + W) ch = 'M';
        else if (y === top + W + 1) ch = 'n';
        else if (c === 0 && y < top + W + 5) ch = 'n';
        P.set(x, y, ch);
      }
    }
    outline(P, 'k');
    return done(P, dir === 'right' ? 2 : run + 1, g0 + (W >> 1));
  });
}

// ---------------------------------------------------------------- station

function paneWindow(P: Pix, x: number, y: number, shutter: string, seed: number) {
  P.box('D', 'K', x - 1, y - 1, 12, 13);
  for (let yy = 0; yy < 9; yy++)
    for (let xx = 0; xx < 8; xx++) P.set(x + 1 + xx, y + 1 + yy, yy === 0 || xx === 0 ? 'c' : (xx + yy) % 8 === 4 ? 'M' : yy > 5 ? '6' : 'S');
  P.rect('D', x + 5, y + 1, 1, 9);
  P.rect('D', x + 1, y + 5, 8, 1);
  for (const sx of [x - 5, x + 11]) {
    P.box(shutter, 'K', sx, y - 1, 4, 13);
    for (let yy = y + 1; yy < y + 10; yy += 3) P.rect(DARK[shutter] ?? shutter, sx + 1, yy, 2, 1);
  }
  P.rect('k', x - 2, y + 12, 14, 2);
  P.rect('L', x - 1, y + 12, 12, 1);
  for (let xx = x - 1; xx < x + 11; xx++) {
    const v = hash(xx, y, seed);
    P.set(xx, y + 14, v < 0.5 ? 'F' : 'j');
    if (v > 0.55) P.set(xx, y + 13, v > 0.8 ? '4' : v > 0.68 ? '5' : 'J');
    P.set(xx, y + 15, 'D');
  }
  P.rect('k', x - 1, y + 16, 12, 1);
}

function wallLamp(P: Pix, x: number, y: number) {
  P.rect('K', x - 1, y, 3, 1);
  P.box('6', 'K', x - 2, y + 1, 5, 7);
  P.rect('5', x - 1, y + 5, 3, 2);
  P.set(x - 1, y + 3, 'W');
  P.set(x, y + 8, 'K');
}

/** Small timber-and-stone station with a verdigris tiled roof, a clock and a name board; anchor = foot. */
export function stationHouse(name: string, seed: number): Anchored {
  return memo(`station:${name}:${seed}`, () => {
    const label = name.toUpperCase();
    const tw = textWidth(label);
    const W = Math.max(80, tw + 20);
    const P = new Pix(W + 40, 116);
    const wx = 20;
    const cx = wx + (W >> 1);
    const base = 110;
    const wallH = 36;
    const wy = base - wallH;
    const shutter = hash(1, 1, seed) < 0.5 ? 'U' : '&';
    // ---- wall: cream plaster in a timber frame over a stone base
    P.rect('K', wx - 1, wy, W + 2, wallH);
    for (let y = wy; y < base - 12; y++)
      for (let x = wx; x < wx + W; x++) {
        const v = hash(x, y, seed);
        P.set(x, y, v < 0.04 ? 't' : v > 0.97 ? 'I' : 'i');
      }
    ashlar(P, wx, base - 12, W, 12, seed + 9);
    P.rect('d', wx, base - 14, W, 2);
    P.rect('D', wx, base - 14, W, 1);
    for (const x of [wx, wx + 20, cx - 13, cx + 11, wx + W - 22, wx + W - 2]) {
      P.rect('D', x, wy, 2, wallH - 12);
      P.rect('d', x + 1, wy, 1, wallH - 12);
    }
    for (let k = 0; k < 16; k++) {
      P.set(wx + 2 + k, wy + 8 + k, 'D');
      P.set(wx + W - 3 - k, wy + 8 + k, 'D');
    }
    // ---- windows
    const inset = Math.max(9, Math.round((W / 2 - 11 - 10) / 2));
    paneWindow(P, wx + inset, wy + 11, shutter, seed);
    paneWindow(P, wx + W - inset - 10, wy + 11, shutter, seed + 1);
    // ---- door
    arched(P, cx, base - 24, 16, 22, 'm', (x, y) => (x === 7 || x === 8 ? (x === 7 ? 'K' : 'l') : x % 4 === 3 ? 'd' : y % 11 === 6 ? 'n' : 'D'));
    P.rect('5', cx - 3, base - 12, 2, 2);
    P.rect('5', cx + 1, base - 12, 2, 2);
    slab(P, cx - 12, base - 3, 24, 4);
    wallLamp(P, cx - 14, base - 23);
    wallLamp(P, cx + 14, base - 23);
    // ---- roof: hipped, verdigris shingles, copper ridge
    const roofH = 30;
    const ry = wy - roofH + 4;
    const rx = wx - 7;
    const rw = W + 14;
    P.darken(wx, wy + 4, W, 2);
    P.darken(wx, wy + 6, W, 1, true);
    for (let y = 0; y < roofH; y++) {
      const ins = Math.max(0, Math.round(14 * (1 - y / (roofH - 6))));
      const hipW = Math.round(16 - (10 * y) / roofH);
      for (let x = ins; x < rw - ins; x++) {
        const l = x - ins;
        const r = rw - ins - 1 - x;
        let c: string;
        if (l === 0 || r === 0 || y === 0 || y === roofH - 1) c = 'K';
        else if (y < 4) c = y === 1 ? (x % 5 === 0 ? 'Z' : 'r') : y === 2 ? '&' : 'z';
        else if (y >= roofH - 4) c = y === roofH - 4 ? 'V' : y === roofH - 3 ? 'X' : 'T';
        else if (l === hipW) c = 'V';
        else if (r === hipW) c = 'T';
        else c = shingle(VERDIGRIS, x, y - 4, l < hipW ? 1 : r < hipW ? -1 : 0, seed);
        P.set(rx + x, ry + y, c);
      }
    }
    // Eave brackets.
    for (const x of [wx + 1, wx + W - 4]) {
      P.rect('d', x, wy + 4, 3, 2);
      P.rect('d', x + 1, wy + 6, 1, 3);
    }
    // ---- chimney
    const chx = hash(2, 2, seed) < 0.5 ? rx + 17 : rx + rw - 24;
    ashlar(P, chx, ry - 8, 7, 18, seed + 4);
    P.rect('K', chx - 1, ry - 8, 1, 18);
    P.rect('K', chx + 7, ry - 8, 1, 18);
    P.rect('K', chx - 1, ry + 10, 9, 1);
    slab(P, chx - 2, ry - 11, 11, 4);
    // ---- clock gable
    const gTop = ry - 16;
    const gBase = ry + 16;
    for (let y = gTop; y <= gBase; y++) {
      const half = Math.min(15, Math.round((y - gTop) * 1.15) + 1);
      for (let x = cx - half; x <= cx + half; x++) {
        const d = half - Math.abs(x - cx);
        const onSlope = y - gTop < 13 ? d < 4 : d < 1;
        let c = 'i';
        if (onSlope) c = d === 0 ? 'K' : x < cx ? (d === 1 ? 'V' : 'U') : d === 1 ? 'U' : 'X';
        else if (y >= gBase - 1) c = y === gBase ? 'K' : 'D';
        else if (d < 3) c = 'D';
        P.set(x, y, c);
      }
    }
    P.rect('K', cx - 1, gTop - 5, 2, 5);
    P.rect('K', cx - 2, gTop - 7, 4, 3);
    P.rect('Z', cx - 1, gTop - 6, 2, 1);
    ellipse(P, cx, gTop + 20, 9, 9, () => 'K');
    ellipse(P, cx, gTop + 20, 8, 8, (u, v) => (u + v < 0.9 ? 'x' : u + v > 1.25 ? 'z' : 'Z'));
    ellipse(P, cx, gTop + 20, 6, 6, (u, v) => (u + v < 0.7 ? 'W' : 'I'));
    for (const [dx, dy] of [[0, -5], [4, 0], [-1, 4], [-5, -1]] as const) P.set(cx + dx, gTop + 20 + dy, 'n');
    P.rect('K', cx - 1, gTop + 16, 1, 5);
    P.rect('K', cx - 1, gTop + 20, 4, 1);
    // ---- name board hanging under the eave
    const bw = tw + 8;
    const bx = cx - (bw >> 1);
    const by = wy + 2;
    P.rect('K', bx - 2, by - 1, bw + 4, 11);
    P.rect('Z', bx - 1, by, bw + 2, 9);
    P.rect('x', bx - 1, by, bw + 2, 1);
    P.rect('d', bx + 1, by + 1, bw - 2, 7);
    P.text(label, bx + 4, by + 2, '6');
    // ---- platform clutter
    const luggageLeft = hash(3, 3, seed) < 0.5;
    const lx = luggageLeft ? wx - 8 : wx + W - 6;
    P.box('D', 'K', lx, base - 10, 14, 11);
    P.rect('l', lx + 1, base - 9, 12, 1);
    P.rect('5', lx + 3, base - 9, 1, 9);
    P.rect('5', lx + 10, base - 9, 1, 9);
    P.box('&', 'K', lx + 2, base - 17, 10, 8);
    P.rect('r', lx + 3, base - 16, 8, 1);
    P.rect('K', lx + 5, base - 19, 4, 2);
    // A bench on the other side.
    const sx = luggageLeft ? wx + W - 14 : wx - 6;
    P.box('l', 'K', sx, base - 9, 20, 4);
    P.rect('L', sx + 1, base - 8, 18, 1);
    P.box('L', 'K', sx - 1, base - 5, 22, 3);
    P.box('d', 'K', sx + 1, base - 3, 3, 4);
    P.box('d', 'K', sx + 16, base - 3, 3, 4);
    return done(P, cx, base);
  });
}

// ---------------------------------------------------------------- rolling stock (ray-cast solids)

type V3 = readonly [number, number, number];
/** A material: five tones dark -> light, picked by how the face turns to the sun. */
type Ramp = readonly [string, string, string, string, string];
/** Paint hook in model space: a ramp (lit normally) or a single char (self-lit). */
type Paint = (x: number, y: number, z: number, n: V3) => Ramp | string;
type Solid = {
  /** model bounds: x0, x1, y0, y1, z0, z1 (x forward, y to the right-hand side, z up) */
  b: readonly [number, number, number, number, number, number];
  /** surface normal if the point is inside, else null */
  at: (x: number, y: number, z: number) => V3 | null;
  paint: Paint;
};

const IRON: Ramp = ['K', 'k', 'n', 'N', 'm'];
const DARKIRON: Ramp = ['K', 'K', 'k', 'n', 'N'];
const COPPER: Ramp = ['d', 'z', '&', 'Z', 'x'];
const BRASS: Ramp = ['a', 'A', '5', '6', 'I'];
const WOOD: Ramp = ['d', 'd', 'D', 'l', 'L'];
const PATINA: Ramp = ['%', 'T', 'X', 'U', 'V'];

const unit = (x: number, y: number, z: number): V3 => {
  const n = Math.hypot(x, y, z) || 1;
  return [x / n, y / n, z / n];
};

/** The face of an axis-aligned span the point is closest to. */
function nearest(faces: readonly (readonly [number, V3])[]): V3 {
  let best = faces[0];
  for (const f of faces) if (f[0] < best[0]) best = f;
  return best[1];
}

function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, paint: Paint): Solid {
  return {
    b: [x0, x1, y0, y1, z0, z1],
    at: (x, y, z) =>
      nearest([
        [z1 - z, [0, 0, 1]],
        [x1 - x, [1, 0, 0]],
        [x - x0, [-1, 0, 0]],
        [y1 - y, [0, 1, 0]],
        [y - y0, [0, -1, 0]],
      ]),
    paint,
  };
}

/** Elliptical cylinder lying along x (boiler; with `dome` only the upper half: arched roofs). */
function barrelX(x0: number, x1: number, cz: number, ry: number, rz: number, paint: Paint, dome = false): Solid {
  return {
    b: [x0, x1, -ry, ry, dome ? cz : cz - rz, cz + rz],
    at: (x, y, z) => {
      const d = (y / ry) ** 2 + ((z - cz) / rz) ** 2;
      if (d > 1) return null;
      if (d < 0.6) {
        if (x1 - x < 0.8) return [1, 0, 0];
        if (x - x0 < 0.8) return [-1, 0, 0];
      }
      return unit(0, y / (ry * ry), (z - cz) / (rz * rz));
    },
    paint,
  };
}

/** Upright (possibly flaring) round column. */
function post(cx: number, z0: number, z1: number, r0: number, r1: number, paint: Paint): Solid {
  const R = Math.max(r0, r1);
  return {
    b: [cx - R, cx + R, -R, R, z0, z1],
    at: (x, y, z) => {
      const r = r0 + ((r1 - r0) * (z - z0)) / (z1 - z0);
      const d = Math.hypot(x - cx, y);
      if (d > r) return null;
      return z1 - z < 0.8 ? [0, 0, 1] : unit(x - cx, y, 0);
    },
    paint,
  };
}

function ball(cx: number, cz: number, r: number, paint: Paint, cy = 0): Solid {
  return {
    b: [cx - r, cx + r, cy - r, cy + r, cz - r, cz + r],
    at: (x, y, z) => (Math.hypot(x - cx, y - cy, z - cz) > r ? null : unit(x - cx, y - cy, z - cz)),
    paint,
  };
}

/** A spoked wheel on the side `side` (-1 or 1), standing on the rail. */
function wheel(cx: number, r: number, side: -1 | 1): Solid {
  const inner = RAIL_GAUGE / 2 - 1.5;
  const outer = RAIL_GAUGE / 2 + 1.5;
  const y0 = side < 0 ? -outer : inner;
  const y1 = side < 0 ? -inner : outer;
  return {
    b: [cx - r, cx + r, y0, y1, 0, 2 * r],
    at: (x, y, z) => {
      const d = Math.hypot(x - cx, z - r);
      if (d > r) return null;
      return (side > 0 ? y1 - y : y - y0) < 0.9 ? [0, side, 0] : unit(x - cx, 0, z - r);
    },
    paint: (x, _y, z) => {
      const d = Math.hypot(x - cx, z - r);
      if (d < 1.3) return '5';
      if (d > r - 1.1) return z > r + 1 ? 'n' : 'K';
      return Math.abs(x - cx) < 0.6 || Math.abs(z - r) < 0.6 ? 'N' : 'K';
    },
  };
}

const SUN = unit(-0.5, 0.28, 0.82);
const RW = 56;
const RH = 72;
const OX = 28;
const OY = 46;

/** Ray-cast the model at a heading (0 = facing +x, 16 steps clockwise) into a sprite anchored on the rail. */
function render(solids: readonly Solid[], heading: number): Anchored {
  const a = (heading / 16) * Math.PI * 2;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  let zTop = 0;
  for (const s of solids) zTop = Math.max(zTop, s.b[5]);
  const P = new Pix(RW, RH);
  const depth = new Float32Array(RW * RH).fill(-1e9);
  for (let py = 0; py < RH; py++)
    for (let px = 0; px < RW; px++) {
      const X = px - OX + 0.5;
      // Walk down the line of sight (south and up is nearer the eye) to the first solid.
      march: for (let z = zTop; z >= 0; z -= 0.25) {
        const Y = py - OY + 0.5 + z;
        const x = X * ca + Y * sa;
        const y = -X * sa + Y * ca;
        for (const s of solids) {
          const b = s.b;
          if (x < b[0] || x > b[1] || y < b[2] || y > b[3] || z < b[4] || z > b[5]) continue;
          const n = s.at(x, y, z);
          if (!n) continue;
          const m = s.paint(x, y, z, n);
          if (typeof m === 'string') P.set(px, py, m);
          else {
            const d = (n[0] * ca - n[1] * sa) * SUN[0] + (n[0] * sa + n[1] * ca) * SUN[1] + n[2] * SUN[2];
            P.set(px, py, m[d < 0.02 ? 0 : d < 0.4 ? 1 : d < 0.68 ? 2 : d < 0.94 ? 3 : 4]);
          }
          depth[py * RW + px] = Y + z;
          break march;
        }
      }
    }
  // Creases: where one part stands well in front of another, shade the one behind.
  const crease: number[] = [];
  for (let y = 1; y < RH - 1; y++)
    for (let x = 1; x < RW - 1; x++) {
      const d = depth[y * RW + x];
      if (d < -1e8) continue;
      if (depth[y * RW + x - 1] - d > 5 || depth[(y - 1) * RW + x] - d > 5 || depth[y * RW + x + 1] - d > 5) crease.push(x, y);
    }
  for (let i = 0; i < crease.length; i += 2) P.darken(crease[i], crease[i + 1], 1, 1);
  outline(P);
  return done(P, OX, OY);
}

const between = (v: number, a: number, b: number) => v >= a && v < b;

function engineSolids(): Solid[] {
  const out: Solid[] = [];
  for (const side of [-1, 1] as const) out.push(wheel(-10.5, 4.5, side), wheel(-1.5, 4.5, side), wheel(8, 3.2, side));
  out.push(
    // Frame and running board with a copper edge.
    box(-16, 13, -4.5, 4.5, 3, 6.5, () => IRON),
    box(-4, 13.5, -7, 7, 7.5, 9, (_x, y, _z, n) => (n[2] === 0 || Math.abs(y) > 5.5 ? COPPER : DARKIRON)),
    // Boiler with copper bands, then the smokebox door.
    barrelX(-4, 11, 12, 5, 5, (x) => (between(x, -0.5, 1.5) || between(x, 5.5, 7.5) ? COPPER : IRON)),
    barrelX(11, 13.5, 12, 4.6, 4.6, (_x, y, z, n) => {
      if (n[0] < 0.9) return DARKIRON;
      const d = Math.hypot(y, z - 12);
      return d > 3.2 ? COPPER : d < 1.2 ? BRASS : DARKIRON;
    }),
    // Chimney with a flared copper crown, and the brass dome.
    post(8, 15, 20, 1.8, 2.2, () => IRON),
    post(8, 20, 22.5, 2.6, 3.4, (x, y, z) => (z > 21.8 && Math.hypot(x - 8, y) < 1.8 ? 'K' : COPPER)),
    ball(2.5, 16, 3, () => BRASS),
    // Cab with warm lit windows.
    box(-16, -4, -6.5, 6.5, 6, 18, (x, y, z, n) => {
      if (Math.abs(n[1]) > 0.5) {
        if (between(x, -13.5, -6.5) && between(z, 11, 16)) return between(x, -10.5, -9.5) ? 'd' : z < 13 ? '5' : '6';
        if (x < -14.8 || x > -5.2 || between(z, 9, 10)) return COPPER;
        return PATINA;
      }
      if (Math.abs(n[0]) > 0.5) {
        const lit = between(z, 11, 16) && between(Math.abs(y), 1.2, 4.8);
        if (n[0] < 0 && Math.abs(y) < 2 && z < 15) return 'K';
        if (lit) return z < 13 ? '5' : '6';
        return Math.abs(y) > 5.2 || between(z, 9, 10) ? COPPER : PATINA;
      }
      return WOOD;
    }),
    barrelX(-17.5, -2.5, 18, 7.5, 3.5, (x, y) => (x < -16.3 || x > -3.7 || Math.abs(y) > 6.6 ? COPPER : PATINA), true),
    // Crystal lamp on a copper collar.
    post(12, 15.5, 17, 1.8, 1.8, () => COPPER),
    ball(12, 19, 2.6, (x, y, z) => (z > 20 && y < 0 ? 'W' : z > 19 ? 'C' : x > 12 ? 'c' : 'C')),
    // Carved prow: a timber wedge with a copper keel, curling up into a brass scroll.
    {
      b: [13, 19, -6, 6, 2, 10],
      at: (x, y, z) => {
        const t = (x - 13) / 6;
        const half = 6 - 5 * t;
        const hi = 7.5 + 2.5 * t * t;
        const lo = 2 + 4 * t * t;
        if (Math.abs(y) > half || z > hi || z < lo) return null;
        if (hi - z < 0.8) return [0, 0, 1];
        return unit(0.6, y < 0 ? -0.8 : 0.8, 0);
      },
      paint: (x, y, z) => (z > 6.4 + ((x - 13) / 6) * 2.5 || Math.abs(y) < 0.9 ? COPPER : between(z, 4, 5) ? BRASS : WOOD),
    },
    ball(18, 10, 1.6, () => BRASS),
  );
  return out;
}

function carriageSolids(): Solid[] {
  const out: Solid[] = [];
  for (const side of [-1, 1] as const) out.push(wheel(-9, 3.5, side), wheel(9, 3.5, side));
  out.push(
    box(-14, 14, -4.5, 4.5, 3, 6, () => IRON),
    // Couplings.
    box(-16, -14, -1.2, 1.2, 4, 6, () => DARKIRON),
    box(14, 16, -1.2, 1.2, 4, 6, () => DARKIRON),
    // Body: verdigris wainscot, open windows onto red seats, timber posts and copper rails.
    box(-14, 14, -6.5, 6.5, 6, 17, (x, y, z, n) => {
      if (n[2] > 0.5) return WOOD;
      const side = Math.abs(n[1]) > 0.5;
      const u = side ? x + 14 : y + 6.5;
      const open = side ? between(u, 2, 8) || between(u, 11, 17) || between(u, 20, 26) : between(u, 3, 10);
      if (open && between(z, 10.5, 15.5)) {
        if (z > 14.3) return 'K';
        if (z < 12.2) return u % 3 < 2 ? '3' : 'z';
        return side && between(u % 9, 4.5, 6) ? '8' : 'k';
      }
      if (between(z, 9.5, 10.5)) return COPPER;
      if (z >= 15.5 || z >= 10.5) return WOOD;
      if (side ? u < 1.2 || u > 26.8 || u % 9 < 1 : u < 1.2 || u > 11.8) return COPPER;
      return PATINA;
    }),
    // Arched roof with copper ribs and a little brass lantern.
    barrelX(-15, 15, 17, 7.5, 4, (x, y) => (Math.abs(y) > 6.7 || x < -13.8 || x > 13.8 || between((x + 15) % 10, 9, 10) ? COPPER : PATINA), true),
    box(-2, 2, -1.5, 1.5, 20, 22.5, (_x, _y, z, n) => (n[2] === 0 && between(z, 20.8, 22) ? '6' : BRASS)),
  );
  return out;
}

const headingOf = (h: number) => ((Math.round(h) % 16) + 16) % 16;

/** The enchanted engine; heading 0..15 (0 = facing right, clockwise); anchor = its centre on the rail. */
export function locomotive(heading: number): Anchored {
  const h = headingOf(heading);
  return memo(`loco:${h}`, () => render(engineSolids(), h));
}

/** The matching open-windowed carriage; same headings and anchor. */
export function carriage(heading: number): Anchored {
  const h = headingOf(heading);
  return memo(`carriage:${h}`, () => render(carriageSolids(), h));
}

// ---------------------------------------------------------------- towers, walls, gate

/** A square stone watch tower with a timber lookout under a terracotta roof; anchor = foot. */
export function watchTower(seed: number): Anchored {
  return memo(`watch:${seed}`, () => {
    const P = new Pix(52, 112);
    const cx = 26;
    const base = 106;
    const top = base - 52;
    ashlar(P, cx - 14, top, 28, 52, seed);
    ashlar(P, cx + 6, top, 8, 52, seed, 1);
    P.rect('m', cx - 14, top, 2, 52);
    slab(P, cx - 16, base - 5, 32, 5);
    slab(P, cx - 15, top + 18, 30, 3);
    arched(P, cx - 2, base - 22, 12, 17, 'm', (x, y) => (x % 4 === 3 ? 'd' : y % 8 === 5 ? 'n' : 'D'));
    P.rect('5', cx + 1, base - 12, 1, 2);
    for (const [x, y] of [[cx - 6, top + 25], [cx + 6, top + 29], [cx - 1, top + 6]] as const) {
      P.rect('M', x - 2, y - 1, 5, 1);
      P.rect('n', x - 2, y, 5, 9);
      P.rect('K', x, y, 1, 8);
      P.rect('M', x - 2, y + 9, 5, 1);
    }
    // Corbels, gallery floor and the open timber lookout.
    for (let x = cx - 16; x < cx + 16; x += 6) {
      P.rect('n', x + 1, top - 2, 3, 4);
      P.rect('N', x + 1, top - 2, 2, 2);
    }
    slab(P, cx - 19, top - 6, 38, 5);
    P.rect('k', cx - 14, top - 22, 28, 16);
    for (const x of [cx - 15, cx - 5, cx + 4, cx + 12]) {
      P.box('D', 'K', x, top - 22, 4, 16);
      P.rect('l', x + 1, top - 21, 1, 14);
    }
    P.box('6', 'K', cx - 2, top - 19, 5, 6);
    P.rect('5', cx - 1, top - 16, 3, 2);
    P.rect('K', cx - 18, top - 13, 36, 3);
    P.rect('L', cx - 17, top - 12, 34, 1);
    for (let x = cx - 16; x < cx + 17; x += 4) P.rect('D', x, top - 10, 2, 4);
    cone(P, TERRACOTTA, cx, top - 46, top - 21, 22, seed);
    P.rect('K', cx - 1, top - 52, 2, 7);
    P.rect('K', cx + 1, top - 52, 10, 7);
    P.rect('U', cx + 1, top - 51, 8, 5);
    P.rect('V', cx + 1, top - 51, 8, 1);
    P.set(cx + 8, top - 49, 'K');
    P.rect('6', cx + 3, top - 50, 2, 2);
    outline(P, 'k');
    mossTuft(P, cx - 17, base - 1, 8, seed);
    mossTuft(P, cx + 10, base - 1, 6, seed + 2);
    return done(P, cx, base);
  });
}

/** The wizard's tower: tall, round and tapered, with a glowing verdigris orb and a pennant; anchor = foot. */
export function wizardTower(seed: number): Anchored {
  return memo(`wizard:${seed}`, () => {
    const P = new Pix(60, 156);
    const cx = 30;
    const base = 150;
    const top = base - 82;
    for (let y = top; y < base; y++) {
      const half = Math.round(11 + ((y - top) / (base - top)) * 4);
      for (let x = cx - half; x < cx + half; x++) {
        const u = (x - (cx - half) + 0.5) / (2 * half);
        // Wrap the courses round the shaft, then light it from the left.
        let c = stoneAt(Math.round(Math.asin(u * 2 - 1) * 15) + 40, y - top, seed);
        if (u < 0.2) c = c === 'n' ? 'N' : c === 'N' || c === 's' ? 'm' : c === 'm' ? 'M' : c;
        else if (u > 0.66) c = DARK[c] ?? c;
        if (u > 0.9) c = DARK[c] ?? c;
        P.set(x, y, c);
      }
    }
    // Copper bands and glowing windows spiralling up.
    for (const y of [top + 26, top + 54]) {
      const half = Math.round(11 + ((y - top) / (base - top)) * 4) + 1;
      P.rect('K', cx - half, y - 1, half * 2, 5);
      P.rect('Z', cx - half + 1, y, half * 2 - 2, 2);
      P.rect('x', cx - half + 1, y, half, 1);
      P.rect('z', cx - half + 1, y + 2, half * 2 - 2, 1);
    }
    for (const [x, y] of [[cx + 4, top + 10], [cx - 5, top + 36], [cx + 3, top + 62]] as const)
      arched(P, x, y, 6, 11, 'M', (u, v) => (u === 3 || v === 6 ? '%' : v < 4 ? 'C' : 'c'));
    arched(P, cx - 2, base - 21, 12, 17, 'm', (x, y) => (x % 4 === 3 ? 'T' : y % 8 === 5 ? '5' : 'X'));
    P.set(cx + 1, base - 11, '6');
    slab(P, cx - 17, base - 4, 34, 4);
    // Overhanging study under the roof.
    ashlar(P, cx - 15, top - 16, 30, 16, seed + 7);
    ashlar(P, cx + 7, top - 16, 8, 16, seed + 7, 1);
    for (const x of [cx - 9, cx + 1]) arched(P, x + 3, top - 12, 6, 9, 'M', (u, v) => (u === 3 ? '%' : v < 3 ? '6' : '5'));
    slab(P, cx - 17, top - 2, 34, 4);
    slab(P, cx - 16, top - 19, 32, 4);
    for (let x = cx - 13; x < cx + 12; x += 6) P.rect('n', x, top + 2, 3, 3);
    // Verdigris spire, orb in a copper claw, pennant.
    const eave = top - 17;
    const apex = eave - 36;
    cone(P, VERDIGRIS, cx, apex, eave, 19, seed);
    P.rect('K', cx - 2, apex - 2, 4, 8);
    P.rect('Z', cx - 1, apex - 1, 2, 6);
    P.rect('K', cx - 5, apex - 6, 2, 5);
    P.rect('K', cx + 3, apex - 6, 2, 5);
    P.rect('K', cx - 4, apex - 2, 8, 2);
    ellipse(P, cx, apex - 8, 6.5, 6.5, () => '%');
    ellipse(P, cx, apex - 8, 5.5, 5.5, (u, v) => (u + v < 0.55 ? 'W' : u + v < 0.85 ? 'C' : u + v < 1.3 ? 'V' : 'U'));
    for (const [dx, dy] of [[-10, -10], [9, -13], [10, -2], [-9, 0], [0, -17]] as const) P.set(cx + dx, apex - 8 + dy, 'C');
    const fy = eave - 14;
    P.rect('K', cx + 8, fy - 12, 2, 16);
    for (let k = 0; k < 17; k++) {
      const wave = Math.round(Math.sin(k / 3) * 1.5);
      const tall = Math.max(1, 8 - Math.floor(k / 2.4));
      P.rect('K', cx + 10 + k, fy - 12 + wave + Math.floor((8 - tall) / 2), 1, tall + 2);
      P.rect(k % 7 < 3 ? '6' : '5', cx + 10 + k, fy - 11 + wave + Math.floor((8 - tall) / 2), 1, tall);
    }
    outline(P, 'k');
    mossTuft(P, cx - 18, base - 1, 9, seed);
    mossTuft(P, cx + 11, base - 1, 6, seed + 3);
    return done(P, cx, base);
  });
}

/** One merlon standing on row `y`: top face, then the face towards the viewer. */
function merlon(P: Pix, x: number, y: number, w: number) {
  P.rect('k', x, y - 7, w, 7);
  P.rect('M', x + 1, y - 6, w - 2, 2);
  P.rect('m', x + 1, y - 4, w - 2, 4);
  P.rect('N', x + w - 2, y - 4, 1, 4);
}

/**
 * Crenellated town wall. anchor = left end of the front foot ('h'), or the north end of the left edge
 * at ground level ('v'). `height` is the height of the walkway.
 */
export function wallSpan(dir: 'h' | 'v', length: number, height: number): Anchored {
  const len = size(length, 8);
  const h = size(height, 10);
  return memo(`wall:${dir}:${len}:${h}`, () => {
    if (dir === 'h') {
      const P = new Pix(len, h + 18);
      const base = h + 17;
      const walk = base - h + 1; // south edge of the walkway
      for (let x = 2; x < len; x += 10) merlon(P, x, walk - 7, Math.min(6, len - x));
      for (let y = walk - 7; y < walk; y++)
        for (let x = 0; x < len; x++) P.set(x, y, y === walk - 7 ? 'n' : x % 9 === (y < walk - 3 ? 0 : 4) ? 's' : y === walk - 4 ? 's' : 't');
      ashlar(P, 0, walk, len, h, 81);
      P.rect('M', 0, walk, len, 1);
      P.rect('n', 0, walk + 1, len, 1);
      P.darken(0, walk + 2, len, 1);
      for (let x = 2; x < len; x += 10) merlon(P, x, walk + 1, Math.min(6, len - x));
      P.rect('N', 0, base - 3, len, 1);
      P.darken(0, base - 2, len, 2);
      P.rect('k', 0, base, len, 1);
      for (let x = 3; x < len - 6; x += 23) mossTuft(P, x, base - 1, 5, x);
      return done(P, 0, base);
    }
    const T = 14;
    const P = new Pix(T, len + h + 8);
    const y0 = 7; // north end of the walkway
    for (let y = 0; y < len; y++)
      for (let x = 0; x < T; x++) P.set(x, y0 + y, x === 0 || x === T - 1 ? 'k' : (y + (x < T / 2 ? 0 : 4)) % 9 === 0 || x === T / 2 ? 's' : 't');
    // Parapets along both sides.
    for (const x of [0, T - 4]) {
      P.rect('m', x + 1, y0, 2, len);
      for (let y = 0; y < len; y += 9) {
        const d = Math.min(5, len - y);
        P.rect('k', x, y0 + y - 4, 4, d + 4);
        P.rect('M', x + 1, y0 + y - 3, 2, Math.max(1, d - 1));
        P.rect('N', x + 1, y0 + y + d - 4, 2, 3);
      }
    }
    ashlar(P, 0, y0 + len, T, h, 83);
    P.rect('M', 0, y0 + len, T, 1);
    P.rect('n', 0, y0 + len + 1, T, 1);
    P.rect('k', 0, y0 + len, 1, h);
    P.rect('k', T - 1, y0 + len, 1, h);
    P.rect('k', 0, y0 + len + h - 1, T, 1);
    return done(P, 0, y0 + h);
  });
}

/**
 * Walk-through town gate. `width` is the clear opening; a 14px gate tower stands on either side of it
 * (width + 28 overall). anchor = centre of the threshold.
 */
export function gateArch(width: number): Anchored {
  const w = size(width, 16) & ~1;
  return memo(`gate:${w}`, () => {
    const TW = 14;
    const total = w + TW * 2;
    const P = new Pix(total + 4, 96);
    const x0 = 2;
    const cx = x0 + total / 2;
    const base = 92;
    const spring = base - 28;
    const rise = Math.min(10, Math.round(w / 3));
    const head = base - 46; // top of the bridging wall
    // Bridge over the opening.
    ashlar(P, x0 + TW, head, w, base - head, 85);
    for (let x = x0 + TW; x < x0 + TW + w; x++) {
      const u = (x + 0.5 - cx) / (w / 2);
      const top = spring - Math.round(rise * Math.sqrt(Math.max(0, 1 - u * u)));
      for (let y = top; y < base; y++) P.d[y * P.w + x] = 0;
      for (let k = 1; k <= 4; k++) P.set(x, top - k, k === 4 ? 'n' : x % 4 === 0 ? 'n' : k === 3 ? 'M' : 'm');
      P.set(x, top, 'K');
      // Raised portcullis teeth.
      if ((x - x0) % 4 === 2) P.rect('k', x, top + 1, 1, 4);
      else P.set(x, top + 1, 'k');
    }
    P.rect('M', cx - 2, spring - rise - 5, 4, 5);
    P.rect('N', cx - 2, spring - rise - 1, 4, 1);
    slab(P, x0 + TW, head - 3, w, 4);
    for (let x = x0 + TW + 1; x + 5 <= x0 + TW + w; x += 8) merlon(P, x, head - 2, 5);
    // Banner over the arch.
    if (spring - rise - 8 - head >= 3) {
      P.rect('K', cx - 5, head + 2, 10, 1);
      P.rect('3', cx - 4, head + 3, 8, spring - rise - 9 - head);
      P.rect('5', cx - 1, head + 4, 2, Math.max(1, spring - rise - 11 - head));
    }
    // Towers.
    for (const x of [x0, x0 + TW + w]) {
      const right = x > x0;
      ashlar(P, x, base - 54, TW, 54, right ? 87 : 86);
      ashlar(P, x + TW - 4, base - 54, 4, 54, right ? 87 : 86, 1);
      P.rect('k', x, base - 54, 1, 54);
      P.rect('k', x + TW - 1, base - 54, 1, 54);
      slab(P, x - 1, base - 5, TW + 2, 5);
      slab(P, x - 2, base - 58, TW + 4, 5);
      cone(P, TERRACOTTA, x + TW / 2, base - 78, base - 57, TW / 2 + 3, 5);
      P.rect('K', x + TW / 2 - 1, base - 83, 2, 6);
      P.rect('5', x + TW / 2 - 1, base - 82, 1, 2);
      P.rect('K', x + TW / 2 - 1, base - 46, 2, 8);
      wallLamp(P, x + TW / 2 + (right ? -1 : 0), base - 28);
    }
    return done(P, cx, base);
  });
}

// ---------------------------------------------------------------- water, magic, wayside

/** A waterfall pouring over a rock lip into foam; frames 0..3 loop; anchor = bottom centre. */
export function waterfall(height: number, frame: number): Anchored {
  const h = size(height, 20);
  const f = frameOf(frame);
  return memo(`fall:${h}:${f}`, () => {
    const P = new Pix(40, h + 10);
    const cx = 20;
    const base = h + 6;
    const top = base - h;
    for (let y = top + 3; y < base - 2; y++) {
      const flare = Math.round(((y - top) / h) * 2);
      const half = 10 + flare;
      for (let x = cx - half; x < cx + half; x++) {
        const u = (x - (cx - half) + 0.5) / (2 * half);
        const col = x - cx + 20;
        const phase = Math.floor(hash(Math.floor(col / 2), 3, 9) * 12);
        const k = (((y - f * 3 + phase) % 12) + 12) % 12;
        let c = u < 0.12 || u > 0.82 ? 'B' : 'c';
        if (k < 4) c = u > 0.82 ? 'c' : 'C';
        if (k === 1 && hash(col, 4, 9) < 0.5) c = 'W';
        if (k >= 8 && hash(col, 5, 9) < 0.4) c = 'B';
        if (y < top + 6) c = y === top + 3 ? 'W' : k < 6 ? 'C' : 'c';
        P.set(x, y, c);
      }
    }
    // Rock lip.
    for (const [dx, rx, ry] of [[-13, 6, 5], [13, 6, 5], [-7, 4, 3], [8, 4, 3]] as const)
      ellipse(P, cx + dx, top + 3 + (Math.abs(dx) < 10 ? -1 : 1), rx, ry, (u, v) => (u + v < 0.65 ? 'M' : u + v < 1 ? 'm' : u + v < 1.4 ? 'N' : 'n'));
    mossTuft(P, cx - 17, top, 7, 1);
    mossTuft(P, cx + 11, top, 7, 2);
    // Churning foam: puffs that swell and shrink out of step.
    const puffs = [-13, -8, -3, 3, 8, 13];
    puffs.forEach((dx, i) => {
      const r = 3 + [0, 1, 2, 1][(f + i) % 4] * 0.6;
      ellipse(P, cx + dx, base - 1 - (i % 2), r + 0.8, r, (_u, v) => (v < 0.45 ? 'W' : v < 0.75 ? 'C' : 'c'));
    });
    for (let i = 0; i < 6; i++) {
      const x = cx - 14 + Math.floor(hash(i, 6, 9) * 28);
      const y = base - 6 - ((Math.floor(hash(i, 7, 9) * 8) + f * 2) % 8);
      P.set(x, y, i % 2 ? 'W' : 'C');
    }
    return done(P, cx, base + 2);
  });
}

const RUNES: readonly (readonly string[])[] = [
  ['#.#..', '.#...', '.##..', '.#.#.', '.#...'],
  ['.###.', '.#...', '.##..', '.#...', '##...'],
  ['#...#', '.#.#.', '..#..', '..#..', '.###.'],
  ['..#..', '.#.#.', '#...#', '.###.', '..#..'],
  ['#.#.#', '.###.', '..#..', '..#..', '..#..'],
];

/** Standing stone with softly pulsing runes, frames 0..3; anchor = foot. */
export function runeStone(seed: number, frame: number): Anchored {
  const f = frameOf(frame);
  return memo(`rune:${seed}:${f}`, () => {
    const P = new Pix(30, 44);
    const cx = 15;
    const base = 39;
    const H = 30 + Math.floor(hash(1, 1, seed) * 5);
    const lean = hash(2, 2, seed) < 0.5 ? -1 : 1;
    for (let k = 0; k < H; k++) {
      const y = base - 1 - k;
      const t = k / H;
      const half = t > 0.72 ? Math.max(2, Math.round(8 * Math.sqrt(1 - ((t - 0.72) / 0.29) ** 2))) : t < 0.1 ? 9 : 8;
      const shift = Math.round(t * t * 2) * lean;
      for (let x = cx - half + shift; x < cx + half + shift; x++) {
        const u = (x - (cx - half + shift) + 0.5) / (2 * half);
        const v = hash(x >> 1, y >> 1, seed);
        let c = u < 0.2 ? 'm' : u < 0.74 ? 'N' : 'n';
        if (v < 0.09) c = DARK[c] ?? c;
        else if (v > 0.91) c = u < 0.74 ? 's' : 'a';
        if (t > 0.9 && u < 0.6) c = 'm';
        P.set(x, y, c);
      }
    }
    outline(P, 'k');
    // Runes: carved dark, then lit by the pulse.
    const lv = [0, 1, 2, 1][f];
    const ink = ['X', 'U', 'C'][lv];
    for (let i = 0; i < 3; i++) {
      const g = RUNES[Math.floor(hash(i, 3, seed) * RUNES.length)];
      const gy = base - H + 7 + i * 7;
      for (let r = 0; r < 5; r++)
        for (let k = 0; k < 5; k++)
          if (g[r][k] === '#') {
            const x = cx - 3 + k + (i === 0 ? lean : 0);
            P.set(x + 1, gy + r + 1, '%');
            P.set(x, gy + r, lv === 2 && r === 2 ? 'W' : ink);
          }
    }
    if (lv > 0)
      for (const [dx, dy] of [[-11, -20], [11, -26], [-9, -30], [10, -12]] as const) if (lv === 2 || dx < 0) P.set(cx + dx, base + dy - f, lv === 2 ? 'C' : 'V');
    for (const [dx, rx] of [[-8, 3.5], [8, 3], [3, 2.5]] as const) ellipse(P, cx + dx, base - 1, rx, 2.5, (u, v) => (u + v < 0.7 ? 'm' : v > 0.7 ? 'n' : 'N'));
    mossTuft(P, cx - 12, base, 8, seed);
    mossTuft(P, cx + 4, base, 8, seed + 1);
    return done(P, cx, base);
  });
}

/** A crystal shard: lit left facet, shaded right, pointed tip. */
export function shard(P: Pix, x: number, baseY: number, h: number, w: number) {
  const half = w >> 1;
  for (let k = 0; k <= h; k++) {
    const y = baseY - k;
    const n = k > h - half - 1 ? Math.max(0, h - k) : half;
    for (let dx = -n; dx <= n; dx++) P.set(x + dx, y, dx === -n || dx === n ? 'T' : dx < 0 ? 'C' : dx === 0 ? 'c' : 'U');
  }
  P.set(x, baseY - h, 'T');
  P.set(x - (half > 1 ? 1 : 0), baseY - h + half + 1, 'W');
}

/** Hovering rock with moss and crystals; anchor = the ground point below it (the hover gap is in the sprite). */
export function floatingRock(seed: number, frame = 0): Anchored {
  const f = frameOf(frame);
  return memo(`rock:${seed}:${f}`, () => {
    const P = new Pix(46, 66);
    const cx = 23;
    const ground = 63;
    const top = 22 - [0, 1, 2, 1][f]; // the rock bobs; the glints on the ground do not
    const half = 15 + Math.floor(hash(1, 1, seed) * 3);
    // Underside: a jagged inverted cone.
    const skew = Math.round((hash(2, 2, seed) - 0.5) * 8);
    for (let x = cx - half; x < cx + half; x++) {
      const u = (x - cx - skew + 0.5) / (half + Math.abs(skew));
      const depth = Math.round(4 + 19 * Math.max(0, 1 - Math.abs(u)) ** 1.2 + hash(x >> 2, 3, seed) * 5);
      for (let k = 0; k < depth; k++) {
        const v = hash(x >> 2, (k + (x >> 2) * 2) >> 2, seed);
        const side = (x - (cx - half)) / (2 * half);
        let c = side < 0.28 ? 'm' : side < 0.66 ? 'N' : 'n';
        if (v < 0.22) c = DARK[c] ?? c;
        else if (v > 0.8) c = side < 0.66 ? 's' : 'a';
        if (k > depth - 5) c = DARK[c] ?? c;
        P.set(x, top + k, c);
      }
    }
    // Mossy top.
    ellipse(P, cx, top, half + 0.5, 6, (u, v, x, y) => {
      const s = hash(x, y, seed + 5);
      if (v > 0.8) return 'g';
      return u + v < 0.7 ? (s < 0.3 ? 'J' : 'H') : u + v > 1.25 ? (s < 0.2 ? 'F' : 'G') : s < 0.15 ? 'G' : 'h';
    });
    for (let x = cx - half + 1; x < cx + half - 1; x++) {
      const d = Math.floor(hash(x, 8, seed) * 4);
      for (let k = 0; k < d; k++) P.set(x, top + 4 + k + Math.round(Math.sqrt(Math.max(0, 1 - ((x - cx) / half) ** 2)) * 2), k === d - 1 ? 'F' : 'G');
    }
    shard(P, cx - 4, top + 1, 14, 5);
    shard(P, cx + 2, top + 2, 9, 4);
    shard(P, cx - 9, top + 2, 7, 3);
    for (let i = 0; i < 7; i++) {
      const x = cx + 5 + Math.floor(hash(i, 9, seed) * (half - 8));
      const y = top - 1 + Math.floor(hash(i, 10, seed) * 3);
      P.set(x, y, i % 3 === 0 ? '5' : i % 3 === 1 ? 'Q' : 'I');
    }
    outline(P, 'k');
    // Loose crumbs drifting under it, and two glints on the ground that fix the anchor.
    for (const [dx, dy] of [[-10, 24], [11, 19], [3 + skew, 31]] as const) {
      P.box('N', 'k', cx + dx, top + dy, 4, 4);
      P.set(cx + dx + 1, top + dy + 1, 'm');
    }
    P.rect('U', cx - 5, ground, 2, 1);
    P.rect('c', cx + 4, ground, 1, 1);
    return done(P, cx, ground);
  });
}

/** Magic lantern post with a hanging crystal lamp, frames 0..3; anchor = foot. */
export function lantern(frame: number): Anchored {
  const f = frameOf(frame);
  return memo(`lantern:${f}`, () => {
    const P = new Pix(28, 44);
    const px = 9;
    const base = 40;
    slab(P, px - 3, base - 4, 9, 5);
    P.box('n', 'K', px, base - 34, 4, 31);
    P.rect('N', px + 1, base - 33, 1, 29);
    P.rect('Z', px, base - 20, 4, 2);
    P.rect('Z', px, base - 7, 4, 1);
    // Curled iron arm with a copper finial.
    P.rect('K', px + 3, base - 34, 9, 2);
    P.rect('K', px + 11, base - 33, 2, 5);
    for (let k = 0; k < 6; k++) P.set(px + 4 + k, base - 27 - k, 'K');
    P.box('5', 'K', px, base - 38, 4, 5);
    const lx = px + 12;
    const ly = base - 28;
    const lv = [0, 1, 2, 1][f];
    P.rect('K', lx - 3, ly, 7, 2);
    P.rect('Z', lx - 2, ly, 5, 1);
    P.box('c', 'K', lx - 4, ly + 2, 9, 11);
    P.rect(lv === 0 ? 'c' : 'C', lx - 2, ly + 4, 5, 7);
    P.rect(lv === 2 ? 'W' : 'C', lx - 1, ly + 5 + (2 - lv), 3, 3 + lv);
    P.rect('K', lx - 4, ly + 7, 1, 1);
    P.rect('%', lx - 3, ly + 3, 1, 9);
    P.rect('K', lx - 3, ly + 13, 7, 1);
    P.rect('Z', lx - 1, ly + 14, 3, 1);
    P.set(lx, ly + 15, '5');
    // Halo sparks and a mote circling the lamp.
    const rays = [[-7, 7], [7, 7], [-6, 1], [6, 13], [-6, 13], [6, 1]] as const;
    rays.forEach(([dx, dy], i) => {
      if (i < lv * 3) P.set(lx + dx, ly + dy, i < 2 ? 'C' : 'V');
    });
    const [mx, my] = ([[-7, 4], [0, 19], [7, 10], [4, -3]] as const)[f];
    P.set(lx + mx, ly + my, '6');
    return done(P, px + 2, base);
  });
}

/** Small wayside shrine with a candle and a water bowl; anchor = foot. */
export function shrine(seed: number): Anchored {
  return memo(`shrine:${seed}`, () => {
    const P = new Pix(40, 44);
    const cx = 17;
    const base = 40;
    const roof = hash(1, 1, seed) < 0.5 ? VERDIGRIS : TERRACOTTA;
    // Plinth and niche.
    slab(P, cx - 12, base - 5, 24, 5);
    slab(P, cx - 10, base - 9, 20, 5);
    ashlar(P, cx - 8, base - 24, 16, 15, seed + 2);
    P.rect('k', cx - 9, base - 24, 1, 15);
    P.rect('k', cx + 8, base - 24, 1, 15);
    arched(P, cx, base - 22, 10, 13, 'M', (_x, y) => (y < 3 ? 'K' : 'k'));
    // Candle and a little carved guardian stone.
    P.rect('I', cx - 3, base - 14, 2, 5);
    P.rect('6', cx - 3, base - 17, 2, 3);
    P.set(cx - 3, base - 18, '5');
    P.box('m', 'n', cx, base - 16, 4, 7);
    P.set(cx + 1, base - 14, 'U');
    // Gabled roof with a finial.
    cone(P, roof, cx, base - 36, base - 23, 14, seed);
    P.rect('K', cx - 1, base - 40, 2, 5);
    P.rect('5', cx - 1, base - 39, 1, 2);
    // Water bowl on its stem.
    const bx = cx + 14;
    P.box('N', 'k', bx - 2, base - 7, 5, 7);
    P.rect('m', bx - 1, base - 6, 1, 5);
    ellipse(P, bx, base - 8, 7, 4, (_u, v) => (v < 0.5 ? 'M' : v < 0.75 ? 'm' : 'n'));
    ellipse(P, bx, base - 8.5, 5, 2.4, (u, v) => (v < 0.3 ? 'B' : u < 0.4 ? 'C' : 'c'));
    P.set(bx - 2, base - 9, 'W');
    outline(P, 'k');
    // Offerings: flowers and moss.
    for (let i = 0; i < 8; i++) {
      const x = cx - 13 + i * 2 + Math.floor(hash(i, 4, seed) * 2);
      P.set(x, base - 1, 'j');
      P.set(x, base - 2, (['4', '5', 'Q', 'I'] as const)[Math.floor(hash(i, 5, seed) * 4)]);
    }
    mossTuft(P, cx + 5, base, 6, seed);
    return done(P, cx, base);
  });
}
