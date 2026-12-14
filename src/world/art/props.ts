import { PAL, textWidth } from '../px';
import { DARK, hash, Pix } from './buildings';
import { lobes, shadeField } from './shade';
import type { Anchored } from './types';

/**
 * Props kit (three-quarter view, light from the top-left, warm dark outlines): fountain, market stalls,
 * lamps, benches, planters, wells, barrels, crates, carts, signposts, boats, the lighthouse, arcade cabinets,
 * the patch-panel workbench and small village clutter. Owner: buildings & props art agent.
 * Rules: docs/art-bible.md. Original art only.
 */

/** Finish a buffer: crop it and keep the anchor (ground point) in place. */
function done(P: Pix, ax: number, ay: number): Anchored {
  const { sprite, ox, oy } = P.toSprite();
  return { sprite, ax: ax - ox, ay: ay - oy };
}

const inE = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
  ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;

/** Filled ellipse; `paint` picks the colour from the normalised position (u: 0 left .. 1 right, v: 0 top .. 1 bottom). */
function ellipse(P: Pix, cx: number, cy: number, rx: number, ry: number, paint: (u: number, v: number, x: number, y: number) => string | null) {
  for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx); x++) {
      if (!inE(x, y, cx, cy, rx, ry)) continue;
      const c = paint((x + 0.5 - (cx - rx)) / (2 * rx), (y + 0.5 - (cy - ry)) / (2 * ry), x, y);
      if (c) P.set(x, y, c);
    }
}

/** A short stone cylinder (basin, well ring): outline, shaded front face, lit top rim, inner area. */
function cylinder(P: Pix, cx: number, cy: number, rx: number, ry: number, depth: number, inner: (u: number, v: number, x: number, y: number) => string, rim = 2) {
  for (let d = depth; d >= 0; d--) ellipse(P, cx, cy + d, rx + 1, ry + 1, () => 'k');
  for (let d = depth; d >= 1; d--)
    ellipse(P, cx, cy + d, rx, ry, (u, _v, x) => {
      const joint = d === Math.ceil(depth / 2) || ((x + (d > depth / 2 ? 2 : 0)) % 6 === 0 && d < depth);
      if (u < 0.18) return joint ? 'N' : 'm';
      if (u > 0.8) return joint ? 'k' : 'n';
      return joint ? 'n' : 'N';
    });
  ellipse(P, cx, cy, rx, ry, (u, v) => (v < 0.4 || u < 0.25 ? 'M' : 'm'));
  ellipse(P, cx, cy, rx - rim, ry - rim * 0.6, () => 'n');
  ellipse(P, cx, cy + 0.6, rx - rim - 0.5, ry - rim * 0.6 - 0.4, inner);
}

const water = (u: number, v: number, x: number, y: number) => {
  if (v < 0.22) return 'B';
  if ((x * 3 + y * 5) % 11 === 0) return 'C';
  return u < 0.5 && v < 0.55 ? 'c' : u > 0.75 ? 'B' : 'c';
};

// ---------------------------------------------------------------- square

export function fountain(): Anchored {
  const P = new Pix(60, 50);
  const cx = 30;
  // Lower basin.
  cylinder(P, cx, 33, 27, 10, 6, water, 3);
  // Ripples on the basin.
  for (const [x, y, w] of [[12, 33, 4], [40, 35, 5], [20, 38, 6], [36, 30, 3]] as const) P.rect('C', x, y, w, 1);
  // Pedestal.
  P.rect('k', cx - 4, 17, 8, 18);
  P.rect('m', cx - 3, 17, 2, 17);
  P.rect('N', cx - 1, 17, 3, 17);
  P.rect('n', cx + 2, 17, 1, 17);
  P.rect('k', cx - 5, 31, 10, 2);
  P.rect('m', cx - 4, 31, 8, 1);
  // Upper bowl.
  cylinder(P, cx, 15, 12, 4, 3, water, 2);
  // Finial + spout.
  P.rect('k', cx - 2, 4, 4, 10);
  P.rect('m', cx - 1, 5, 1, 8);
  P.rect('N', cx, 5, 1, 8);
  ellipse(P, cx, 4, 2.5, 2.5, (u, v) => (u + v < 0.8 ? 'M' : u + v > 1.3 ? 'N' : 'm'));
  // Water jets: an arc from the top, falling curtains from the upper bowl.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 7; k++) P.set(cx + s * (1 + k), 2 + Math.round((k * k) / 5), k % 3 === 0 ? 'W' : 'C');
    for (let y = 18; y < 33; y++) {
      P.set(cx + s * 11, y + (s > 0 ? 1 : 0), y % 4 === 0 ? 'W' : 'C');
      if (y > 20) P.set(cx + s * 12, y, y % 3 === 0 ? 'C' : 'c');
    }
    P.rect('W', cx + s * 11 - 1, 33, 3, 1);
  }
  P.set(cx, 0, 'W');
  P.set(cx, 1, 'C');
  return done(P, cx, 49);
}

export function signpost(label: string): Anchored {
  const tw = textWidth(label);
  const w = Math.max(20, tw + 8);
  const P = new Pix(w + 4, 26);
  const m = (w + 4) >> 1;
  P.box('D', 'K', m - 2, 9, 4, 16);
  P.rect('l', m - 1, 10, 1, 14);
  P.rect('K', m - 3, 23, 6, 2);
  // Board with a pointed right end.
  P.box('l', 'K', 1, 1, w, 10);
  P.rect('L', 2, 2, w - 2, 1);
  P.rect('D', 2, 9, w - 2, 1);
  P.set(w + 1, 4, 'K');
  P.set(w + 1, 5, 'K');
  P.set(w + 1, 6, 'K');
  P.set(w + 2, 5, 'K');
  P.set(w, 5, 'l');
  P.set(3, 3, 'd');
  P.set(w - 2, 3, 'd');
  P.text(label, 1 + Math.floor((w - tw) / 2), 4, 'K');
  return done(P, m, 25);
}

export function lamp(): Anchored {
  const P = new Pix(11, 32);
  // Base.
  P.box('n', 'K', 2, 27, 7, 5);
  P.rect('N', 3, 28, 4, 1);
  // Post.
  P.rect('K', 3, 10, 4, 18);
  P.rect('N', 4, 10, 1, 17);
  P.rect('n', 5, 10, 1, 17);
  P.rect('K', 2, 17, 6, 2);
  P.rect('N', 3, 17, 4, 1);
  // Lantern head.
  P.rect('K', 1, 3, 9, 8);
  P.rect('6', 2, 4, 7, 5);
  P.rect('5', 2, 7, 7, 2);
  P.rect('I', 3, 4, 1, 3);
  P.rect('K', 5, 4, 1, 5);
  P.rect('K', 0, 2, 11, 2);
  P.rect('n', 1, 2, 9, 1);
  P.rect('K', 3, 0, 5, 2);
  P.set(5, 0, 'N');
  P.rect('K', 2, 10, 7, 1);
  return done(P, 5, 31);
}

export function noticeboard(): Anchored {
  const P = new Pix(28, 28);
  P.box('D', 'K', 3, 10, 4, 18);
  P.box('D', 'K', 21, 10, 4, 18);
  // Little roof.
  P.rect('K', 0, 0, 28, 5);
  for (let x = 1; x < 27; x++) {
    P.set(x, 1, x % 3 === 0 ? 'Z' : 'r');
    P.set(x, 2, x % 3 === 0 ? 'z' : 'Z');
    P.set(x, 3, 'z');
  }
  P.box('D', 'K', 1, 4, 26, 15);
  P.rect('d', 2, 17, 24, 1);
  P.rect('I', 3, 6, 7, 7);
  P.rect('t', 3, 12, 7, 1);
  P.rect('K', 4, 8, 5, 1);
  P.rect('K', 4, 10, 4, 1);
  P.rect('6', 12, 6, 6, 5);
  P.rect('q', 19, 7, 6, 6);
  P.rect('M', 12, 12, 6, 4);
  P.set(6, 6, '4');
  P.set(15, 6, '9');
  P.set(22, 7, '4');
  return done(P, 14, 27);
}

/** Market stall: striped canopy (arg "a,b" palette chars), goods on the counter, crates below. */
export function stall(canopy: [string, string]): Anchored {
  const w = 38;
  const P = new Pix(w, 34);
  const [a, b] = canopy;
  // Posts.
  P.box('D', 'K', 2, 6, 3, 27);
  P.box('D', 'K', w - 5, 6, 3, 27);
  // Counter.
  P.box('l', 'K', 0, 18, w, 15);
  P.rect('L', 1, 19, w - 2, 1);
  for (let x = 1; x < w - 1; x++) if (x % 5 === 0) P.rect('D', x, 21, 1, 11);
  P.rect('D', 1, 31, w - 2, 1);
  // Goods.
  const goods = [
    ['4', '3'],
    ['5', 'A'],
    ['J', 'j'],
    ['L', 'l'],
    ['P', 'p'],
    ['6', '5'],
  ];
  for (let i = 0; i < 6; i++) {
    const [g1, g2] = goods[(i + (a.charCodeAt(0) % 3)) % goods.length];
    const gx = 3 + i * 6;
    P.box('D', 'K', gx - 1, 15, 6, 4);
    P.rect(g1, gx, 14, 4, 2);
    P.set(gx + 3, 15, g2);
    P.set(gx + 1, 13, g1);
    P.set(gx + 1, 14, 'I');
  }
  // Canopy with scalloped front.
  P.rect('K', 0, 0, w, 9);
  for (let x = 1; x < w - 1; x++) {
    const c = Math.floor((x - 1) / 4) % 2 === 0 ? a : b;
    P.set(x, 1, DARK[c] ?? c);
    P.rect(c, x, 2, 1, 5);
    P.set(x, 7, Math.floor((x - 1) / 2) % 2 === 0 ? c : 'K');
  }
  P.rect('W', 2, 2, 1, 1);
  P.darken(1, 9, w - 2, 2, true);
  // Crates on the ground.
  P.box('l', 'K', 4, 28, 9, 6);
  P.rect('4', 5, 28, 7, 1);
  P.box('l', 'K', w - 13, 28, 9, 6);
  P.rect('J', w - 12, 28, 7, 1);
  return done(P, w >> 1, 33);
}

export function bench(): Anchored {
  const P = new Pix(24, 13);
  P.box('l', 'K', 1, 0, 22, 5);
  P.rect('L', 2, 1, 20, 1);
  P.rect('D', 2, 3, 20, 1);
  P.box('L', 'K', 0, 5, 24, 4);
  P.rect('l', 1, 7, 22, 1);
  P.box('n', 'K', 2, 8, 3, 5);
  P.box('n', 'K', 19, 8, 3, 5);
  return done(P, 12, 12);
}

/** Stone planter box with flowers (arg = flower colour). */
export function planter(bloom = '4'): Anchored {
  const P = new Pix(22, 15);
  P.box('N', 'K', 0, 6, 22, 9);
  P.rect('M', 1, 7, 20, 1);
  P.rect('m', 1, 8, 20, 1);
  for (let x = 1; x < 21; x += 5) P.rect('n', x, 9, 1, 5);
  P.rect('n', 1, 13, 20, 1);
  const flowers = [bloom, 'I', bloom, '5', DARK[bloom] ?? bloom];
  for (let x = 1; x < 21; x++) {
    const v = hash(x, 4, bloom.charCodeAt(0));
    P.set(x, 6, v < 0.5 ? 'F' : 'j');
    P.set(x, 5, v < 0.4 ? 'j' : 'J');
    if (v > 0.3) P.set(x, 4, v > 0.6 ? flowers[Math.floor(v * 31) % 5] : 'j');
    if (v > 0.75) P.set(x, 3, flowers[Math.floor(v * 17) % 5]);
    if (v < 0.12) P.set(x, 8, 'j');
  }
  return done(P, 11, 14);
}

/** Clay pot with a leafy plant. */
export function pot(bloom = 'P'): Anchored {
  const P = new Pix(11, 15);
  P.box('Z', 'K', 2, 9, 7, 6);
  P.rect('r', 3, 10, 1, 4);
  P.rect('z', 7, 10, 1, 4);
  P.rect('K', 1, 8, 9, 2);
  P.rect('Z', 2, 8, 7, 1);
  ellipse(P, 5.5, 5, 5, 4.6, (u, v, x, y) => {
    if (!inE(x, y, 5.5, 5, 4.2, 3.8)) return 'f';
    const h = hash(x, y, 3);
    if (h < 0.16) return bloom;
    return u + v < 0.8 ? 'J' : u + v > 1.3 ? 'F' : 'j';
  });
  return done(P, 5, 14);
}

/** Japanese-style stone lantern. */
export function stoneLantern(): Anchored {
  const P = new Pix(14, 24);
  P.box('N', 'k', 2, 19, 10, 5);
  P.rect('m', 3, 20, 8, 1);
  P.box('N', 'k', 5, 13, 4, 7);
  P.rect('m', 6, 13, 1, 6);
  P.box('m', 'k', 3, 11, 8, 3);
  P.box('N', 'k', 3, 6, 8, 6);
  P.rect('6', 5, 7, 4, 3);
  P.rect('5', 5, 9, 4, 1);
  P.rect('k', 0, 4, 14, 3);
  P.rect('m', 1, 4, 12, 1);
  P.rect('N', 1, 5, 12, 1);
  P.rect('k', 3, 2, 8, 3);
  P.rect('m', 4, 3, 6, 1);
  P.rect('k', 6, 0, 2, 3);
  P.set(6, 1, 'M');
  return done(P, 7, 23);
}

export function haystack(): Anchored {
  const s = shadeField(
    lobes(26, 20, [
      { x: 13, y: 10, r: 9, z: 1.2 },
      { x: 7, y: 13, r: 6.5 },
      { x: 19, y: 13, r: 6.5 },
      { x: 13, y: 15, r: 6 },
    ]),
    {
      ramp: ['a', 'A', 'e', 'E'],
      outline: 'k',
      noise: 0.25,
      seed: 6,
      paint: (x, y, lv) => (hash(x, Math.floor(y / 2), 8) < 0.18 && lv > 0.3 ? 'A' : null),
    },
  );
  // Pitchfork leaning on it.
  const g = s.canvas.getContext('2d')!;
  g.fillStyle = PAL.D;
  for (let k = 0; k < 14; k++) g.fillRect(22 - Math.floor(k / 4), 19 - k, 1, 1);
  g.fillStyle = PAL.n;
  g.fillRect(17, 5, 4, 1);
  g.fillRect(17, 4, 1, 1);
  g.fillRect(19, 4, 1, 1);
  return { sprite: s, ax: 13, ay: 19 };
}

export function woodpile(): Anchored {
  const P = new Pix(30, 22);
  // Lean-to cover.
  P.rect('K', 0, 0, 30, 5);
  for (let x = 1; x < 29; x++) {
    P.set(x, 1, x % 5 === 1 ? 'l' : 'L');
    P.set(x, 2, x % 5 === 1 ? 'D' : 'l');
    P.set(x, 3, 'D');
  }
  P.box('D', 'K', 1, 4, 3, 18);
  P.box('D', 'K', 26, 4, 3, 18);
  P.rect('k', 4, 5, 22, 16);
  // Log ends.
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 4; i++) {
      const x = 4 + i * 6 - (row % 2) * 2 + (row % 2 ? 2 : 0);
      const y = 15 - row * 5;
      ellipse(P, x + 2.5, y + 2.5, 3, 3, (u, v) => (u < 0.2 || v < 0.2 || u > 0.85 || v > 0.85 ? 'D' : (u - 0.5) ** 2 + (v - 0.5) ** 2 < 0.03 ? 'l' : 'L'));
    }
  P.rect('K', 0, 21, 30, 1);
  return done(P, 15, 21);
}

/** Cloth banner on a pole (arg = cloth colour). */
export function banner(cloth = '4'): Anchored {
  const P = new Pix(14, 34);
  P.box('D', 'K', 1, 2, 3, 32);
  P.rect('l', 2, 3, 1, 30);
  P.rect('K', 0, 0, 5, 3);
  P.set(2, 1, '5');
  P.rect('K', 3, 4, 10, 1);
  const dk = DARK[cloth] ?? cloth;
  for (let y = 5; y < 22; y++) {
    const w = y < 19 ? 9 : y === 19 ? 8 : y === 20 ? 6 : 4;
    P.set(4, y, 'K');
    for (let x = 5; x < 4 + w; x++) P.set(x, y, x === 5 ? (DARK[dk] ? dk : cloth) : x >= 4 + w - 2 ? dk : cloth);
    P.set(4 + w, y, 'K');
  }
  for (let x = 5; x < 13; x++) if (P.get(x, 22) === null && P.get(x, 21) && P.get(x, 21) !== 'K') P.set(x, 22, 'K');
  // Emblem.
  P.rect('6', 7, 9, 4, 4);
  P.rect('5', 8, 10, 2, 2);
  P.rect('I', 6, 6, 1, 8);
  return done(P, 2, 33);
}

export function scaffold(): Anchored {
  const P = new Pix(30, 44);
  for (const x of [2, 25]) {
    P.rect('K', x - 1, 0, 4, 44);
    P.rect('L', x, 0, 1, 43);
    P.rect('D', x + 1, 0, 1, 43);
  }
  for (const y of [6, 22, 37]) {
    P.rect('K', 0, y - 1, 30, 4);
    P.rect('L', 1, y, 28, 1);
    P.rect('l', 1, y + 1, 28, 1);
    for (let x = 4; x < 28; x += 7) P.set(x, y + 1, 'D');
  }
  for (let k = 0; k < 22; k++) P.set(4 + k, 9 + Math.round(k * 0.6), 'D');
  // Bucket + plank on top.
  P.box('N', 'K', 8, 1, 6, 5);
  P.rect('m', 9, 2, 4, 1);
  P.box('L', 'K', 16, 3, 10, 3);
  return done(P, 15, 43);
}

export function dish(): Anchored {
  const P = new Pix(20, 24);
  P.box('n', 'K', 8, 13, 4, 8);
  P.box('N', 'K', 4, 19, 12, 5);
  P.rect('m', 5, 20, 10, 1);
  ellipse(P, 9, 8, 8, 7, (u, v) => (u < 0.1 || v < 0.1 || u > 0.9 || v > 0.9 ? 'K' : u + v < 0.75 ? 'M' : u + v > 1.25 ? 'N' : 'm'));
  for (let k = 0; k < 7; k++) P.set(9 + k, 8 - k, 'n');
  P.box('4', 'K', 15, 0, 3, 3);
  return done(P, 10, 23);
}

// ---------------------------------------------------------------- clutter

export function barrel(): Anchored {
  const P = new Pix(11, 14);
  P.rect('K', 1, 0, 9, 14);
  P.rect('K', 0, 2, 11, 10);
  for (let y = 2; y < 13; y++)
    for (let x = 1; x < 10; x++) {
      const u = (x - 1) / 8;
      P.set(x, y, u < 0.25 ? 'l' : u > 0.7 ? 'd' : 'D');
    }
  for (const y of [4, 9]) {
    P.rect('n', 1, y, 9, 1);
    P.set(2, y, 'N');
  }
  ellipse(P, 5.5, 2.2, 4, 1.8, (u) => (u < 0.4 ? 'L' : 'l'));
  P.set(5, 2, 'D');
  return done(P, 5, 13);
}

export function crate(): Anchored {
  const P = new Pix(13, 13);
  P.box('l', 'K', 0, 0, 13, 13);
  P.rect('L', 1, 1, 11, 1);
  P.rect('D', 1, 11, 11, 1);
  P.rect('D', 1, 6, 11, 1);
  for (let k = 0; k < 11; k++) P.set(1 + k, 1 + Math.round(k * 0.45), 'D');
  P.rect('D', 11, 1, 1, 11);
  P.set(2, 2, 'L');
  return done(P, 6, 12);
}

export function crateStack(): Anchored {
  const P = new Pix(26, 23);
  const c = (x: number, y: number, s: number, label?: string) => {
    P.box('l', 'K', x, y, s, s);
    P.rect('L', x + 1, y + 1, s - 2, 1);
    P.rect('D', x + 1, y + s - 2, s - 2, 1);
    P.rect('D', x + s - 2, y + 1, 1, s - 2);
    if (label) P.rect(label, x + 3, y + 3, s - 6, 2);
  };
  c(0, 10, 13, '3');
  c(13, 12, 11);
  c(5, 0, 11, '9');
  return done(P, 12, 22);
}

export function sacks(): Anchored {
  const P = new Pix(22, 13);
  const sack = (x: number, y: number) => {
    ellipse(P, x + 4.5, y + 6, 5, 5.5, (u, v) => (u < 0.08 || u > 0.92 || v > 0.94 || v < 0.06 ? 'k' : u + v < 0.7 ? 'I' : u > 0.7 ? 't' : 'i'));
    P.rect('k', x + 3, y, 3, 2);
    P.rect('A', x + 3, y + 2, 3, 1);
  };
  sack(0, 1);
  sack(11, 1);
  sack(6, 2);
  P.rect('5', 9, 8, 3, 2);
  return done(P, 11, 12);
}

export function stump(): Anchored {
  const P = new Pix(14, 11);
  P.rect('K', 1, 3, 12, 8);
  P.rect('D', 2, 4, 10, 6);
  P.rect('d', 9, 4, 3, 6);
  P.rect('l', 3, 5, 1, 4);
  ellipse(P, 7, 3.5, 6, 3, (u, v) => (u < 0.06 || u > 0.94 || v < 0.1 || v > 0.9 ? 'K' : (u - 0.5) ** 2 * 4 + (v - 0.5) ** 2 * 4 < 0.12 ? 'l' : (u - 0.5) ** 2 * 4 + (v - 0.5) ** 2 * 4 < 0.4 ? 'L' : 'l'));
  P.set(7, 3, 'D');
  P.set(1, 10, 'K');
  P.rect('K', 0, 9, 2, 2);
  P.rect('K', 12, 9, 2, 2);
  return done(P, 7, 10);
}

export function well(): Anchored {
  const P = new Pix(30, 36);
  // Roof frame: two posts, a small terracotta roof, crank and rope.
  P.box('D', 'K', 4, 7, 3, 21);
  P.box('D', 'K', 23, 7, 3, 21);
  P.rect('l', 5, 8, 1, 19);
  P.rect('K', 6, 12, 18, 2);
  P.rect('n', 6, 12, 18, 1);
  P.rect('A', 15, 13, 1, 10);
  P.box('D', 'K', 13, 21, 5, 5);
  P.rect('n', 13, 22, 5, 1);
  P.rect('K', 24, 11, 4, 1);
  P.rect('K', 27, 11, 1, 4);
  for (let y = 0; y < 8; y++) {
    const inset = Math.max(0, 3 - y);
    for (let x = inset; x < 30 - inset; x++) {
      const edge = y === 0 || y === 7 || x === inset || x === 29 - inset;
      P.set(x, y, edge ? 'K' : y === 1 ? 'r' : (x + (y % 2) * 2) % 4 === 0 ? 'z' : y >= 6 ? 'z' : 'Z');
    }
  }
  // Stone ring with dark water.
  cylinder(P, 15, 27, 12, 4.5, 4, (_u, v) => (v < 0.4 ? 'K' : 'b'), 2);
  // Bucket on the rim.
  P.box('D', 'K', 23, 26, 6, 6);
  P.rect('n', 24, 28, 4, 1);
  P.rect('c', 24, 27, 4, 1);
  return done(P, 15, 35);
}

export function cart(): Anchored {
  const P = new Pix(34, 24);
  // Handles.
  P.rect('K', 24, 13, 10, 3);
  P.rect('l', 25, 14, 9, 1);
  // Bed.
  P.box('l', 'K', 0, 8, 26, 9);
  P.rect('L', 1, 9, 24, 1);
  for (let x = 1; x < 25; x += 6) P.rect('D', x, 10, 1, 6);
  P.rect('D', 1, 15, 24, 1);
  // Sacks + crate in the bed.
  for (const sx of [2, 9]) {
    ellipse(P, sx + 3.5, 6, 4, 4, (u, v) => (u < 0.1 || u > 0.9 || v < 0.1 ? 'k' : u + v < 0.75 ? 'I' : u > 0.7 ? 't' : 'i'));
    P.rect('A', sx + 3, 3, 2, 1);
  }
  P.box('l', 'K', 16, 2, 8, 7);
  P.rect('J', 17, 2, 6, 1);
  P.rect('4', 18, 3, 2, 1);
  // Wheel.
  ellipse(P, 9, 18, 5.5, 5.5, (u, v, x, y) => {
    const d = Math.hypot(x + 0.5 - 9, y + 0.5 - 18);
    if (d > 4.6) return 'K';
    if (d > 3.4) return u + v < 0.9 ? 'l' : 'D';
    if (d < 1.2) return 'n';
    return x === 8 || y === 17 ? 'D' : null;
  });
  return done(P, 14, 23);
}

export function logPile(): Anchored {
  const P = new Pix(28, 17);
  for (const [x, y] of [
    [0, 7],
    [9, 7],
    [18, 7],
    [4, 0],
    [13, 0],
  ] as const) {
    P.rect('K', x + 1, y, 8, 10);
    P.rect('K', x, y + 1, 10, 8);
    ellipse(P, x + 5, y + 5, 4, 4, (u, v) => {
      const d = (u - 0.5) ** 2 + (v - 0.5) ** 2;
      return d > 0.2 ? 'D' : d > 0.12 ? 'L' : d > 0.05 ? 'l' : 'L';
    });
    P.set(x + 5, y + 5, 'D');
  }
  return done(P, 14, 16);
}

export function mailbox(): Anchored {
  const P = new Pix(12, 22);
  P.box('D', 'K', 4, 10, 4, 12);
  P.rect('l', 5, 11, 1, 10);
  P.rect('K', 0, 2, 12, 10);
  P.rect('K', 1, 1, 10, 1);
  P.rect('K', 2, 0, 8, 1);
  P.rect('4', 1, 3, 10, 8);
  P.rect('4', 2, 2, 8, 1);
  P.rect('3', 8, 3, 3, 8);
  P.rect('Q', 2, 3, 1, 5);
  P.rect('K', 3, 6, 5, 1);
  P.rect('6', 3, 8, 4, 2);
  // Flag.
  P.rect('K', 11, 3, 1, 6);
  P.rect('5', 11, 3, 1, 2);
  return done(P, 6, 21);
}

// ---------------------------------------------------------------- harbour + pier

export function boat(): Anchored {
  const P = new Pix(36, 16);
  const cx = 17.5;
  // Hull side (front face) then the open top.
  for (let d = 4; d >= 0; d--) ellipse(P, cx, 6 + d, 17.5, 5.5, () => 'K');
  for (let d = 4; d >= 1; d--) ellipse(P, cx, 6 + d, 16.5, 4.6, (u) => (d === 2 ? '4' : u < 0.25 ? 'l' : u > 0.8 ? 'd' : 'D'));
  ellipse(P, cx, 6, 16.5, 4.6, (u, v) => (v < 0.25 || u < 0.08 || u > 0.92 ? 'L' : 'l'));
  ellipse(P, cx, 6.4, 14.5, 3.2, (u, v, x) => (x % 5 === 0 ? 'd' : v < 0.35 ? 'd' : 'D'));
  // Thwarts + oars.
  for (const x of [11, 23]) P.rect('L', x, 3, 2, 7);
  for (let k = 0; k < 9; k++) P.set(9 - k, 11 + Math.round(k * 0.3), 'L');
  P.rect('l', 0, 13, 3, 2);
  // Waterline foam.
  for (let x = 4; x < 32; x += 2) P.set(x, 15, 'C');
  return done(P, 18, 13);
}

export function lighthouse(): Anchored {
  const w = 44;
  const h = 118;
  const P = new Pix(w, h);
  const cx = 22;
  // Rocky base.
  cylinder(P, cx, h - 9, 20, 5, 5, (u, v) => (u + v < 0.8 ? 'M' : 'm'), 2);
  // Tapered tower with red and white bands.
  const top = 30;
  const bot = h - 10;
  for (let y = top; y < bot; y++) {
    const half = Math.round(9 + ((y - top) / (bot - top)) * 5);
    const band = Math.floor((y - top) / 12) % 2 === 0;
    for (let x = cx - half; x < cx + half; x++) {
      const u = (x - (cx - half) + 0.5) / (2 * half);
      let c = band ? (u < 0.25 ? 'I' : u < 0.7 ? 'i' : 't') : u < 0.25 ? '4' : u < 0.7 ? '4' : '3';
      if (!band && u < 0.12) c = 'Q';
      if ((y - top) % 12 === 11) c = DARK[c] ?? c;
      P.set(x, y, c);
    }
    P.set(cx - half - 1, y, 'K');
    P.set(cx + half, y, 'K');
  }
  // Windows.
  for (const y of [top + 16, top + 40, top + 64]) {
    P.box('S', 'K', cx - 3, y, 5, 7);
    P.rect('b', cx - 2, y + 3, 3, 3);
    P.rect('I', cx - 4, y + 7, 7, 1);
  }
  // Door with a little step.
  P.rect('K', cx - 5, bot - 15, 10, 16);
  P.rect('D', cx - 4, bot - 14, 8, 15);
  P.rect('d', cx, bot - 14, 1, 15);
  P.rect('l', cx - 4, bot - 14, 1, 15);
  P.set(cx + 2, bot - 7, '5');
  P.rect('K', cx - 5, bot - 16, 10, 1);
  P.rect('K', cx - 7, bot, 14, 3);
  P.rect('m', cx - 6, bot, 12, 1);
  // Gallery with railing.
  P.rect('K', cx - 15, top - 3, 30, 4);
  P.rect('N', cx - 14, top - 2, 28, 1);
  P.rect('n', cx - 14, top - 1, 28, 1);
  P.rect('K', cx - 15, top - 9, 30, 1);
  for (let x = cx - 15; x < cx + 15; x += 2) P.rect('K', x, top - 8, 1, 5);
  P.rect('n', cx - 14, top - 9, 28, 1);
  // Lamp room.
  P.rect('K', cx - 9, top - 21, 18, 13);
  for (let y = top - 20; y < top - 9; y++)
    for (let x = cx - 8; x < cx + 8; x++) {
      const d = Math.hypot(x + 0.5 - cx, (y + 0.5 - (top - 15)) * 1.2);
      P.set(x, y, d < 2.5 ? 'W' : d < 4.5 ? '6' : d < 6.5 ? '5' : 'S');
    }
  for (const x of [cx - 4, cx + 3]) P.rect('K', x, top - 20, 1, 11);
  // Domed red cap + vane.
  for (let y = 0; y < 9; y++) {
    const half = Math.round(3 + (y / 8) * 8);
    for (let x = cx - half; x < cx + half; x++) {
      const edge = x === cx - half || x === cx + half - 1 || y === 8;
      const u = (x - (cx - half)) / (2 * half);
      P.set(x, top - 30 + y, edge ? 'K' : u < 0.3 ? '4' : u < 0.75 ? '3' : 'z');
    }
  }
  P.rect('K', cx - 1, top - 36, 2, 6);
  P.rect('5', cx - 1, top - 35, 1, 4);
  P.rect('K', cx - 2, top - 37, 4, 2);
  return done(P, cx, h - 1);
}

/** Arcade cabinet; arg = screen colour (each screen gets its own cabinet colours and tiny game). */
export function arcadeCabinet(screen: string): Anchored {
  const BODY: Record<string, [string, string, string]> = {
    b: ['9', '0', 'b'],
    '5': ['3', '4', 'z'],
    P: ['X', 'Y', 'K'],
    c: ['T', 'U', 'K'],
    '4': ['d', 'l', 'K'],
  };
  const [body, light, shade] = BODY[screen] ?? ['X', 'Y', 'K'];
  const P = new Pix(15, 28);
  P.rect('K', 0, 0, 15, 28);
  P.rect(body, 1, 1, 13, 26);
  P.rect(light, 1, 1, 2, 25);
  P.rect(shade, 12, 1, 2, 26);
  // Marquee.
  P.rect('K', 1, 3, 13, 1);
  P.rect('6', 2, 1, 10, 2);
  P.rect('5', 3, 2, 8, 1);
  // Screen with a tiny game.
  P.rect('K', 2, 5, 11, 9);
  P.rect(screen === 'b' ? 'b' : 'K', 3, 6, 9, 7);
  const ink = screen === 'b' ? 'C' : screen;
  for (const [x, y] of [[5, 7], [7, 7], [9, 7], [4, 8], [6, 8], [8, 8], [10, 8]] as const) P.set(x, y, ink);
  P.rect(ink, 6, 11, 3, 1);
  P.set(7, 10, ink);
  P.set(4, 6, 'M');
  // Control panel.
  P.rect('K', 1, 15, 13, 4);
  P.rect('n', 2, 16, 11, 2);
  P.rect('N', 2, 16, 11, 1);
  P.rect('K', 4, 14, 1, 2);
  P.set(4, 13, '4');
  P.set(8, 16, '5');
  P.set(10, 16, '4');
  P.set(9, 17, 'c');
  // Coin door.
  P.rect('K', 5, 21, 5, 4);
  P.rect('5', 6, 22, 1, 2);
  P.rect('4', 8, 22, 1, 2);
  return done(P, 7, 27);
}

export function workbench(): Anchored {
  const P = new Pix(42, 26);
  // Patch panel rack.
  P.box('n', 'K', 6, 0, 28, 11);
  P.rect('N', 7, 1, 26, 1);
  for (let x = 8; x < 33; x += 3) {
    P.set(x, 3, 'K');
    P.set(x, 6, 'K');
    P.set(x + 1, 3, x % 2 ? 'J' : '5');
  }
  // Patch cables looping down.
  const cables = ['4', '5', 'c', 'J', 'P', '0'];
  cables.forEach((c, i) => {
    const x0 = 8 + i * 4;
    for (let k = 0; k < 6; k++) P.set(x0 + Math.round(Math.sin(k / 2) * 2), 7 + k, c);
  });
  // Bench.
  P.box('l', 'K', 0, 12, 42, 6);
  P.rect('L', 1, 13, 40, 1);
  P.rect('D', 1, 16, 40, 1);
  P.box('D', 'K', 2, 17, 4, 9);
  P.box('D', 'K', 36, 17, 4, 9);
  P.rect('K', 6, 22, 30, 1);
  // Tools on the bench: multimeter, screwdriver.
  P.box('5', 'K', 2, 9, 6, 5);
  P.rect('S', 3, 10, 4, 1);
  P.rect('4', 34, 11, 3, 2);
  P.rect('m', 37, 12, 4, 1);
  return done(P, 21, 25);
}

export function fence(len: number): Anchored {
  const w = len;
  const P = new Pix(w + 3, 13);
  for (const y of [4, 8]) {
    P.rect('K', 0, y - 1, w + 3, 3);
    P.rect('l', 0, y, w + 3, 1);
  }
  for (let x = 0; x <= w; x += 8) {
    P.box('l', 'K', x, 1, 3, 12);
    P.set(x + 1, 0, 'K');
    P.set(x + 1, 1, 'L');
    P.set(x + 1, 2, 'L');
  }
  return done(P, 0, 12);
}

export function bollard(): Anchored {
  const P = new Pix(9, 11);
  P.box('n', 'K', 1, 3, 7, 8);
  P.rect('N', 2, 4, 2, 6);
  ellipse(P, 4.5, 2.5, 4.5, 2.5, (u, v) => (u < 0.1 || u > 0.9 || v < 0.15 || v > 0.85 ? 'K' : u < 0.5 ? 'M' : 'm'));
  P.rect('A', 1, 6, 7, 1);
  P.set(2, 7, 'a');
  return done(P, 4, 10);
}

export function buoy(): Anchored {
  const P = new Pix(9, 12);
  P.rect('K', 4, 0, 1, 3);
  ellipse(P, 4.5, 6.5, 4.5, 5, (u, v) => (u < 0.08 || u > 0.92 || v < 0.06 || v > 0.94 ? 'K' : v > 0.4 && v < 0.65 ? 'I' : u < 0.35 ? '4' : '3'));
  for (let x = 0; x < 9; x += 2) P.set(x, 11, 'C');
  return done(P, 4, 10);
}

/** Vegetable bed: soil mound with a row of cabbages (arg 'c') or carrots (arg 'k'). */
export function crops(kind = 'c'): Anchored {
  const P = new Pix(34, 12);
  P.rect('k', 0, 4, 34, 8);
  for (let x = 1; x < 33; x++) {
    P.set(x, 5, 'v');
    P.set(x, 6, x % 3 ? 'u' : 'v');
    P.rect('u', x, 7, 1, 3);
    P.set(x, 10, 'd');
  }
  for (let i = 0; i < 6; i++) {
    const x = 2 + i * 5;
    if (kind === 'k') {
      P.rect('j', x + 1, 0, 1, 5);
      P.rect('J', x + 2, 1, 1, 4);
      P.rect('j', x + 3, 2, 1, 3);
      P.rect('r', x + 1, 5, 3, 2);
    } else
      ellipse(P, x + 2.5, 4.5, 3, 2.8, (u, v) => (u < 0.1 || u > 0.9 || v > 0.9 ? 'f' : u + v < 0.7 ? 'J' : u + v > 1.2 ? 'F' : 'j'));
  }
  return done(P, 17, 11);
}

export function doghouse(): Anchored {
  const P = new Pix(24, 22);
  P.box('l', 'K', 3, 9, 18, 12);
  for (let y = 10; y < 20; y += 3) P.rect('D', 4, y, 16, 1);
  // Arched doorway.
  P.rect('K', 9, 12, 6, 9);
  P.rect('k', 10, 13, 4, 8);
  P.set(9, 12, 'l');
  P.set(14, 12, 'l');
  // Roof.
  for (let y = 0; y < 10; y++) {
    const half = 3 + y;
    for (let x = 12 - half; x < 12 + half; x++) {
      const edge = x === 12 - half || x === 12 + half - 1 || y === 9;
      P.set(x, y, edge ? 'K' : x < 12 ? (y % 3 === 0 ? 'Z' : 'r') : y % 3 === 0 ? 'z' : 'Z');
    }
  }
  // Bowl.
  P.box('9', 'K', 17, 18, 7, 4);
  P.rect('L', 18, 18, 5, 1);
  return done(P, 12, 21);
}

export function scarecrow(): Anchored {
  const P = new Pix(18, 30);
  P.box('D', 'K', 7, 10, 4, 20);
  P.rect('K', 0, 11, 18, 3);
  P.rect('D', 1, 12, 16, 1);
  // Shirt + straw hands.
  P.box('0', 'K', 4, 10, 10, 9);
  P.rect('9', 10, 11, 3, 7);
  P.rect('4', 5, 13, 2, 2);
  P.rect('e', 0, 12, 2, 2);
  P.rect('e', 16, 12, 2, 2);
  // Head + hat.
  P.box('i', 'K', 6, 4, 6, 7);
  P.set(8, 7, 'K');
  P.set(10, 7, 'K');
  P.rect('K', 2, 3, 14, 2);
  P.rect('A', 3, 3, 12, 1);
  P.box('e', 'K', 5, 0, 8, 4);
  P.rect('4', 6, 2, 6, 1);
  return done(P, 9, 29);
}

/** Café table with a parasol (arg = parasol colour). */
export function table(cloth = '4'): Anchored {
  const P = new Pix(30, 30);
  // Pole.
  P.rect('K', 14, 6, 2, 20);
  // Table top + legs + stools.
  ellipse(P, 15, 20, 8, 3, (u, v) => (u < 0.08 || u > 0.92 || v < 0.15 || v > 0.85 ? 'K' : u < 0.4 ? 'L' : 'l'));
  P.rect('K', 14, 22, 2, 6);
  P.rect('K', 11, 27, 8, 1);
  for (const sx of [2, 24]) {
    P.box('D', 'K', sx, 22, 5, 3);
    P.rect('K', sx + 2, 25, 1, 4);
    P.rect('l', sx + 1, 22, 3, 1);
  }
  // Parasol.
  for (let y = 0; y < 9; y++) {
    const half = 2 + Math.round(y * 1.6);
    for (let x = 15 - half; x < 15 + half; x++) {
      const edge = x === 15 - half || x === 15 + half - 1 || y === 8;
      const seg = Math.floor(((x - 15) / half + 1) * 2.5);
      P.set(x, y, edge ? 'K' : seg % 2 ? cloth : 'I');
    }
  }
  P.rect('K', 14, 0, 2, 1);
  P.darken(4, 9, 22, 1, true);
  return done(P, 15, 28);
}

export function bucket(): Anchored {
  const P = new Pix(8, 8);
  P.box('D', 'K', 1, 2, 6, 6);
  P.rect('n', 2, 4, 4, 1);
  P.rect('c', 2, 3, 4, 1);
  P.rect('K', 1, 0, 6, 1);
  P.set(1, 1, 'K');
  P.set(6, 1, 'K');
  return done(P, 4, 7);
}

/** Invisible collision helper (e.g. the fountain basin): solid placements block its bottom 8 rows. */
export function blocker(w: number): Anchored {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = 16;
  return { sprite: { canvas: c, w: c.width, h: 16 }, ax: c.width >> 1, ay: 15 };
}

/** Registry: map placements (town/map.ts PROPS, town/decor.ts) refer to props by kind. Add new kinds here. */
export const PROP_KINDS: Record<string, (arg?: string) => Anchored> = {
  fountain: () => fountain(),
  signpost: (a) => signpost(a ?? ''),
  noticeboard: () => noticeboard(),
  stall: (a) => stall((a ?? '4,I').split(',') as [string, string]),
  lamp: () => lamp(),
  well: () => well(),
  logPile: () => logPile(),
  cart: () => cart(),
  barrel: () => barrel(),
  crate: () => crate(),
  stump: () => stump(),
  mailbox: () => mailbox(),
  lighthouse: () => lighthouse(),
  boat: () => boat(),
  workbench: () => workbench(),
  fence: (a) => fence(Number(a ?? 64)),
  arcade: (a) => arcadeCabinet(a ?? 'b'),
  bench: () => bench(),
  planter: (a) => planter(a ?? '4'),
  pot: (a) => pot(a ?? 'P'),
  stoneLantern: () => stoneLantern(),
  haystack: () => haystack(),
  woodpile: () => woodpile(),
  banner: (a) => banner(a ?? '4'),
  scaffold: () => scaffold(),
  dish: () => dish(),
  crateStack: () => crateStack(),
  sacks: () => sacks(),
  bollard: () => bollard(),
  buoy: () => buoy(),
  crops: (a) => crops(a ?? 'c'),
  doghouse: () => doghouse(),
  scarecrow: () => scarecrow(),
  table: (a) => table(a ?? '4'),
  bucket: () => bucket(),
  block: (a) => blocker(Number(a ?? 16)),
};
