import { DARK, Pix, hash } from './buildings';
import { done, ellipse, memo, mossTuft } from './masonry';
import type { Anchored, Anim } from './types';

/**
 * Props of the grown world (iteration 8): covered market stalls, strings of lanterns, the windmill, the mill wheel,
 * sailing boats, the rune circle, the rune door, the braziers of the gate and the wyrm that circles the wizard's hill.
 * Same rules as the rest of the kit: three-quarter view, light from the top-left, warm dark outlines, palette
 * chars only, no purple. Animated pieces are baked frames (one drawImage per piece per frame, nothing per-frame).
 */

const frameOf = (f: number, n = 4) => ((Math.floor(f) % n) + n) % n;

// ---------------------------------------------------------------- the market

const GOODS: readonly (readonly [string, string])[] = [
  ['4', '3'],
  ['5', 'A'],
  ['J', 'j'],
  ['P', 'p'],
  ['6', '5'],
  ['U', 'T'],
];

/**
 * A covered market stall: a peaked striped roof on four posts, a deep counter with goods, hanging wares under the
 * eaves. arg = "main,second,wares" (palette chars for the stripes, wares 0 fruit / 1 cloth / 2 pots / 3 loaves).
 */
export function coveredStall(arg = '4,I,0'): Anchored {
  return memo(`cstall:${arg}`, () => {
    const [a = '4', b = 'I', v = '0'] = arg.split(',');
    const wares = Number(v) || 0;
    const W = 58;
    const H = 56;
    const P = new Pix(W, H);
    const base = H - 3;
    // Back cloth and the shadow under the roof.
    P.rect('K', 5, 17, W - 10, 22);
    P.rect('d', 6, 18, W - 12, 20);
    P.darken(6, 18, W - 12, 6);
    // Posts.
    for (const x of [2, W - 6]) {
      P.box('D', 'K', x, 12, 4, base - 12);
      P.rect('l', x + 1, 13, 1, base - 14);
    }
    // Hanging wares from the beam: strings of garlic, copper pots, a ham.
    P.rect('K', 4, 17, W - 8, 2);
    P.rect('L', 5, 17, W - 10, 1);
    for (let i = 0; i < 5; i++) {
      const x = 9 + i * 10 + (i % 2) * 2;
      const kind = (i + wares) % 3;
      P.rect('k', x, 19, 1, 3 + (i % 2));
      if (kind === 0) {
        for (let k = 0; k < 5; k++) P.set(x - (k % 2), 22 + k, k % 2 ? 'I' : 'i');
        P.set(x, 27, 'a');
      } else if (kind === 1) {
        P.box('z', 'K', x - 3, 23, 7, 6);
        P.rect('x', x - 2, 24, 2, 2);
        P.rect('Z', x - 1, 27, 4, 1);
      } else {
        P.box('3', 'K', x - 2, 23, 5, 7);
        P.rect('4', x - 1, 24, 2, 3);
        P.set(x, 30, 'K');
      }
    }
    // Counter.
    P.box('l', 'K', 3, base - 17, W - 6, 16);
    P.rect('L', 4, base - 16, W - 8, 2);
    for (let x = 6; x < W - 6; x += 6) P.rect('D', x, base - 12, 1, 10);
    P.rect('D', 4, base - 3, W - 8, 1);
    P.rect('d', 4, base - 14, W - 8, 1);
    // Wares on the counter.
    for (let i = 0; i < 7; i++) {
      const gx = 6 + i * 7;
      const [g1, g2] = GOODS[(i + wares * 2) % GOODS.length];
      if (wares === 0) {
        P.box('D', 'K', gx - 1, base - 22, 7, 5); // crate of fruit
        ellipse(P, gx + 2.5, base - 23, 3.2, 2, (u, vv) => (vv < 0.4 ? g1 : g2));
        P.set(gx + 1, base - 24, 'I');
      } else if (wares === 1) {
        P.box(g1, 'K', gx, base - 24, 6, 8); // bolts of cloth
        P.rect(g2, gx + 1, base - 23, 1, 6);
        P.rect('I', gx + 3, base - 22, 2, 1);
      } else if (wares === 2) {
        ellipse(P, gx + 3, base - 21, 3.2, 4, (u, vv) => (vv < 0.3 ? 'L' : u < 0.35 ? 'Z' : u > 0.75 ? 'z' : '&'));
        P.rect('K', gx + 1, base - 26, 4, 1);
        P.set(gx + 2, base - 22, 'x');
      } else {
        ellipse(P, gx + 3, base - 20, 3.4, 2.6, (u, vv) => (vv < 0.35 ? 'x' : u < 0.4 ? 'w' : 'v'));
        P.rect('K', gx, base - 18, 7, 1);
        P.set(gx + 2, base - 22, 'E');
      }
    }
    // The roof: a hip of two coloured stripes, a scalloped valance, a ridge and a little flag.
    for (let y = 0; y < 14; y++) {
      const inset = Math.round(8 * (1 - y / 13) ** 1.2);
      for (let x = inset; x < W - inset; x++) {
        const edge = x === inset || x === W - inset - 1 || y === 0;
        const stripe = Math.floor((x + 1) / 5) % 2 === 0;
        const c = stripe ? a : b;
        let ch = edge ? 'K' : c;
        if (!edge && y < 2) ch = DARK[c] ?? c;
        if (!edge && y > 10) ch = DARK[c] ?? c;
        P.set(x, y + 3, ch);
      }
    }
    for (let x = 1; x < W - 1; x++) {
      const stripe = Math.floor((x + 1) / 5) % 2 === 0;
      const c = stripe ? a : b;
      const scallop = Math.abs(((x + 1) % 5) - 2);
      P.set(x, 17, 'K');
      for (let k = 0; k < 3 - Math.floor(scallop / 1.5); k++) P.set(x, 18 + k, k === 2 - Math.floor(scallop / 1.5) ? 'K' : c);
    }
    P.rect('K', 6, 2, W - 12, 1);
    P.rect('K', W / 2 - 1, -1, 2, 1);
    P.rect('K', Math.floor(W / 2), 0, 1, 3);
    P.rect('5', Math.floor(W / 2) + 1, 0, 4, 2);
    P.rect('3', Math.floor(W / 2) + 1, 1, 3, 1);
    P.rect('W', 10, 5, 2, 1);
    // Crates and a sack at the feet.
    P.box('l', 'K', 3, base - 1, 9, 4);
    P.box('l', 'K', W - 13, base - 1, 9, 4);
    P.rect('4', 4, base - 1, 7, 1);
    P.rect('J', W - 12, base - 1, 7, 1);
    return done(P, W >> 1, base + 2);
  });
}

// ---------------------------------------------------------------- lanterns

/**
 * Two lamp posts with a sagging cord of five paper-and-glass lanterns between them, which glow in turn (frames 0..3).
 * Anchor = middle of the cord at ground level; the posts stand 34 px either side of it.
 */
export function lanternString(frame: number, span = 68): Anchored {
  const f = frameOf(frame);
  const S = Math.max(40, Math.round(span / 2) * 2);
  return memo(`lstring:${S}:${f}`, () => {
    const W = S + 22;
    const H = 58;
    const P = new Pix(W, H);
    const base = H - 3;
    const lx = 5;
    const rx = W - 8;
    for (const x of [lx, rx]) {
      slabFoot(P, x - 3, base - 4, 9, 5);
      P.box('D', 'K', x, 12, 3, base - 14);
      P.rect('l', x + 1, 13, 1, base - 17);
      P.rect('Z', x, 20, 3, 1);
      P.rect('K', x - 1, 10, 5, 3);
      P.set(x + 1, 9, '5');
    }
    // The cord, sagging, and the lanterns hanging off it.
    const sag = 9;
    const cordY = (x: number) => 13 + Math.round(sag * (1 - ((x - (lx + 1.5) - (rx - lx) / 2) / ((rx - lx) / 2)) ** 2));
    for (let x = lx + 2; x <= rx + 1; x++) P.set(x, cordY(x), 'k');
    const n = 5;
    for (let i = 0; i < n; i++) {
      const x = lx + 2 + Math.round(((i + 1) * (rx - lx - 1)) / (n + 1));
      const y = cordY(x) + 1;
      const lv = [0, 1, 2, 1][(f + i * 3) % 4];
      P.rect('k', x, y, 1, 3);
      P.rect('Z', x - 2, y + 3, 5, 1);
      P.box(i % 2 ? '5' : 'Z', 'K', x - 2, y + 4, 5, 7);
      P.rect(lv === 0 ? '5' : '6', x - 1, y + 5, 3, 5);
      if (lv === 2) P.rect('W', x, y + 6, 1, 3);
      P.rect('K', x - 1, y + 11, 3, 1);
      // a warm halo
      if (lv > 0) for (const [dx, dy] of [[-4, 6], [4, 6], [0, 13]] as const) P.set(x + dx, y + dy, lv === 2 ? '6' : 'x');
    }
    return done(P, W >> 1, base);
  });
}

function slabFoot(P: Pix, x: number, y: number, w: number, h: number) {
  P.box('N', 'k', x, y, w, h);
  P.rect('M', x + 1, y + 1, w - 2, 1);
  P.rect('n', x + w - 3, y + 2, 2, h - 3);
}

/** An iron brazier on a tripod with a living flame (frames 0..3); anchor = foot. */
export function brazier(frame: number): Anchored {
  const f = frameOf(frame);
  return memo(`brazier:${f}`, () => {
    const P = new Pix(20, 32);
    const cx = 10;
    const base = 29;
    for (const dx of [-5, 0, 5]) {
      const x = cx + dx;
      for (let k = 0; k < 10; k++) P.set(x - Math.round((dx / 10) * k) * 0 + (dx < 0 ? Math.round(k * 0.4) : dx > 0 ? -Math.round(k * 0.4) : 0), base - k, 'K');
    }
    P.rect('K', cx - 7, base, 14, 1);
    ellipse(P, cx, base - 12, 7, 3, (u, v) => (v < 0.45 ? 'n' : u < 0.3 ? 'N' : 'k'));
    ellipse(P, cx, base - 13, 5.5, 2, () => 'K');
    // Embers and flame.
    const sway = [0, 1, 0, -1][f];
    const h = [9, 12, 10, 13][f];
    for (let y = 0; y < h; y++) {
      const half = Math.max(0, Math.round(3.5 * Math.sin((Math.PI * (y + 1)) / (h + 2)) + 0.4));
      const ox = Math.round(sway * (y / h));
      for (let x = -half; x <= half; x++) P.set(cx + ox + x, base - 14 - y, y < 3 ? (Math.abs(x) < 2 ? '6' : '5') : y > h - 4 ? '4' : Math.abs(x) < half - 1 ? '5' : '4');
    }
    P.set(cx + sway, base - 15, 'W');
    P.set(cx + [-5, 4, -3, 5][f], base - 14 - h - 2, '6');
    return done(P, cx, base);
  });
}

// ---------------------------------------------------------------- windmill

/** Rotate-and-draw a sail blade: a spar with a latticed cloth to one side. */
function blade(P: Pix, hx: number, hy: number, ang: number, len: number) {
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  const px = -dy;
  const py = dx;
  for (let t = 4; t <= len; t += 0.5) {
    for (let w = 1; w <= 6; w++) {
      const x = Math.round(hx + dx * t + px * w);
      const y = Math.round(hy + dy * t + py * w);
      const lattice = Math.floor(t) % 4 === 0 || w === 6;
      P.set(x, y, lattice ? 'd' : t > len - 2 ? 'k' : (Math.floor(t / 2) + w) % 5 === 0 ? 't' : 'I');
    }
  }
  for (let t = 2; t <= len + 1; t += 0.5) {
    P.set(Math.round(hx + dx * t), Math.round(hy + dy * t), 'K');
    P.set(Math.round(hx + dx * t + px), Math.round(hy + dy * t + py), 'D');
  }
}

/**
 * A windmill on a stone-and-plaster tower with a thatched cap and four latticed sails; frames 0..3 turn the sails a
 * quarter of a quarter turn each. Anchor = foot of the tower. Collision: use a `block` of ~30 px.
 */
export function windmill(frame: number): Anchored {
  const f = frameOf(frame);
  return memo(`windmill:${f}`, () => {
    const W = 84;
    const H = 112;
    const P = new Pix(W, H);
    const cx = 42;
    const base = H - 4;
    const topY = base - 54;
    const hubY = topY - 4;
    // Tower: a tapering drum, plaster over a stone foot.
    for (let y = topY; y < base; y++) {
      const half = Math.round(10 + ((y - topY) / (base - topY)) * 7);
      for (let x = cx - half; x < cx + half; x++) {
        const u = (x - (cx - half) + 0.5) / (2 * half);
        let c = y > base - 13 ? (hash(x >> 1, y >> 1, 3) < 0.5 ? 'N' : 'm') : hash(x, y, 9) < 0.05 ? 't' : 'i';
        if (u < 0.22) c = c === 'i' || c === 't' ? 'I' : 'M';
        else if (u > 0.66) c = DARK[c] ?? c;
        if (u > 0.88) c = DARK[c] ?? c;
        P.set(x, y, c);
      }
    }
    // Timber bands and a door and windows.
    for (const y of [topY + 14, topY + 34]) {
      const half = Math.round(10 + ((y - topY) / (base - topY)) * 7);
      P.rect('d', cx - half, y, half * 2, 2);
      P.rect('l', cx - half, y, half, 1);
    }
    P.rect('K', cx - 4, base - 20, 9, 20);
    P.rect('D', cx - 3, base - 19, 7, 19);
    P.rect('d', cx, base - 19, 1, 19);
    P.rect('5', cx + 2, base - 9, 1, 2);
    P.rect('K', cx - 5, base - 22, 11, 2);
    for (const [wx, wy] of [[cx - 9, topY + 20], [cx + 5, topY + 24]] as const) {
      P.box('S', 'K', wx, wy, 4, 6);
      P.rect('c', wx + 1, wy + 3, 2, 2);
    }
    P.rect('K', cx - 18, base - 2, 36, 2);
    // Cap: a thatched dome with a little gable.
    for (let y = 0; y < 14; y++) {
      const half = Math.round(13 * Math.sqrt(Math.max(0, 1 - ((13 - y) / 14) ** 2)));
      for (let x = cx - half; x <= cx + half; x++) {
        const u = (x - (cx - half)) / Math.max(1, 2 * half);
        const edge = x === cx - half || x === cx + half || y === 0;
        const c = edge ? 'k' : (y + x) % 4 === 0 ? 'a' : u < 0.3 ? 'E' : u > 0.7 ? 'A' : 'e';
        P.set(x, topY - 12 + y, c);
      }
    }
    P.rect('k', cx - 14, topY + 1, 28, 2);
    P.rect('A', cx - 13, topY + 1, 26, 1);
    P.rect('K', cx - 1, topY - 17, 2, 6);
    P.rect('3', cx, topY - 17, 4, 2);
    // Hub and the four sails.
    const turn = (f * Math.PI) / 8 + 0.35;
    for (let k = 0; k < 4; k++) blade(P, cx, hubY, turn + (k * Math.PI) / 2, 29);
    P.rect('K', cx - 3, hubY - 3, 6, 6);
    P.rect('L', cx - 2, hubY - 2, 4, 4);
    P.rect('5', cx - 1, hubY - 1, 2, 2);
    mossTuft(P, cx - 17, base - 1, 8, 3);
    mossTuft(P, cx + 8, base - 1, 7, 4);
    return done(P, cx, base);
  });
}

// ---------------------------------------------------------------- mill wheel

/** The water wheel of the mill: a ring of paddles turning in the stream (frames 0..3); anchor = foot of the axle post. */
export function millWheel(frame: number): Anchored {
  const f = frameOf(frame);
  return memo(`wheel:${f}`, () => {
    const R = 15;
    const W = 2 * R + 16;
    const H = 2 * R + 22;
    const P = new Pix(W, H);
    const cx = W >> 1;
    const cy = R + 4;
    // Support frame.
    P.box('D', 'K', cx - R - 3, cy - 2, 4, R + 18);
    P.box('D', 'K', cx + R - 1, cy - 2, 4, R + 18);
    // Rim and spokes (8 paddles, 45 degrees apart; the frames turn it by a quarter of that each).
    const turn = (f * Math.PI) / 16;
    for (let a = 0; a < 720; a++) {
      const t = (a / 720) * Math.PI * 2;
      for (const [r, c] of [[R, 'K'], [R - 1, 'l'], [R - 2, 'D'], [R - 5, 'd']] as const) P.set(Math.round(cx + Math.cos(t) * r), Math.round(cy + Math.sin(t) * r * 0.92), c);
    }
    for (let k = 0; k < 8; k++) {
      const t = turn + (k * Math.PI) / 4;
      for (let r = 2; r <= R; r += 0.5) P.set(Math.round(cx + Math.cos(t) * r), Math.round(cy + Math.sin(t) * r * 0.92), r > R - 4 ? 'L' : 'l');
      // paddle
      for (let w = -2; w <= 2; w++) {
        const px = Math.cos(t + Math.PI / 2) * w;
        const py = Math.sin(t + Math.PI / 2) * w * 0.92;
        P.set(Math.round(cx + Math.cos(t) * (R - 1) + px), Math.round(cy + Math.sin(t) * (R - 1) * 0.92 + py), w === 0 ? 'D' : 'd');
      }
    }
    ellipse(P, cx, cy, 3.5, 3.5, (u, v) => (u + v < 0.9 ? '5' : 'a'));
    P.rect('K', cx - 4, cy - 4, 1, 8);
    // Spray where the paddles dip.
    const wy = cy + R - 1;
    for (let i = 0; i < 6; i++) P.set(cx - 12 + ((i * 5 + f * 3) % 26), wy + 1 + (i % 3), i % 2 ? 'W' : 'C');
    outlineSoft(P);
    return done(P, cx, cy + R + 14);
  });
}

function outlineSoft(P: Pix) {
  const marks: number[] = [];
  for (let y = 0; y < P.h; y++) for (let x = 0; x < P.w; x++) if (!P.get(x, y) && (P.get(x - 1, y) || P.get(x + 1, y) || P.get(x, y - 1) || P.get(x, y + 1))) marks.push(x, y);
  for (let i = 0; i < marks.length; i += 2) P.set(marks[i], marks[i + 1], 'k');
}

// ---------------------------------------------------------------- boats

/** A little sailing boat with a coloured sail, bobbing on two frames; anchor = waterline under the mast. */
export function sailboat(frame: number, cloth = '4'): Anchored {
  const f = frameOf(frame, 2);
  return memo(`sailboat:${cloth}:${f}`, () => {
    const W = 50;
    const H = 62;
    const P = new Pix(W, H);
    const cx = 24;
    const wl = H - 6 - f; // waterline
    // Mast and sails.
    P.rect('K', cx - 1, 6, 3, wl - 16);
    P.rect('D', cx, 7, 1, wl - 18);
    for (let y = 0; y < 30; y++) {
      const w = Math.round(1 + y * 0.62);
      for (let x = 0; x < w; x++) P.set(cx + 2 + x, 10 + y, x === w - 1 || y === 29 ? 'k' : x < 2 ? 'I' : (x + y) % 9 === 0 ? 't' : y > 19 && x > w - 7 ? 'i' : 'I');
    }
    for (let y = 0; y < 12; y++) {
      const w = Math.round(1 + y * 0.8);
      for (let x = 0; x < w; x++) P.set(cx - 2 - x, 17 + y, x === w - 1 || y === 11 ? 'k' : cloth);
    }
    P.rect(cloth, cx + 6, 26, 10, 2);
    P.rect('K', cx + 2, 40, 17, 1);
    P.rect('K', cx, 5, 1, 2);
    P.rect('3', cx + 1, 4, 5, 2);
    // Hull: a deep curve with a red strake.
    for (let y = 0; y < 9; y++) {
      const half = Math.round(21 - y * 1.7 - (y > 6 ? 1 : 0));
      for (let x = cx - half; x <= cx + half + 2; x++) {
        const edge = x === cx - half || x === cx + half + 2 || y === 8;
        const u = (x - (cx - half)) / (2 * half + 2);
        P.set(x, wl - 9 + y, edge ? 'K' : y === 2 ? 'L' : y === 3 || y === 4 ? '3' : u < 0.25 ? 'l' : u > 0.75 ? 'd' : 'D');
      }
    }
    P.rect('L', cx - 20, wl - 10, 43, 1);
    P.rect('K', cx - 21, wl - 11, 45, 1);
    for (let x = cx - 18; x < cx + 20; x += 5) P.set(x, wl - 7, 'I');
    // Waterline foam.
    for (let x = cx - 18; x < cx + 20; x += 2) P.set(x + (f ? 1 : 0), wl + 1, x % 4 ? 'C' : 'W');
    return done(P, cx, wl);
  });
}

// ---------------------------------------------------------------- magic

/** A ring of standing rune slabs on the ground that glow in turn (frames 0..3); anchor = centre. */
export function runeCircle(frame: number): Anchored {
  const f = frameOf(frame);
  return memo(`runecircle:${f}`, () => {
    const rx = 34;
    const ry = 16;
    const P = new Pix(rx * 2 + 12, ry * 2 + 26);
    const cx = rx + 6;
    const cy = ry + 16;
    // Worn ground ring.
    for (let a = 0; a < 1000; a++) {
      const t = (a / 1000) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(t) * (rx - 4));
      const y = Math.round(cy + Math.sin(t) * (ry - 2));
      P.set(x, y, hash(x, y, 4) < 0.5 ? 'm' : 'N');
      if (a % 3 === 0) P.set(Math.round(cx + Math.cos(t) * (rx - 6)), Math.round(cy + Math.sin(t) * (ry - 3)), 'M');
    }
    // Inner sigil: a pulsing diamond.
    const lv = [0, 1, 2, 1][f];
    for (let k = 0; k < 10; k++) {
      P.set(cx + k, cy - Math.round(k * 0.45), lv ? 'U' : 'X');
      P.set(cx - k, cy + Math.round(k * 0.45), lv ? 'U' : 'X');
      P.set(cx + k, cy + Math.round(k * 0.45), 'X');
      P.set(cx - k, cy - Math.round(k * 0.45), 'X');
    }
    P.set(cx, cy, lv === 2 ? 'W' : 'C');
    // Eight little stones standing on the ring.
    const n = 8;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2 + 0.2;
      const x = Math.round(cx + Math.cos(t) * (rx - 3));
      const y = Math.round(cy + Math.sin(t) * (ry - 1));
      const h = 8 + (i % 3) * 2;
      P.box('N', 'k', x - 2, y - h, 5, h);
      P.rect('m', x - 1, y - h + 1, 1, h - 2);
      P.rect('n', x + 1, y - h + 2, 1, h - 3);
      const glow = (f + i) % 4 < 2 ? ((f + i) % 4 === 0 ? 2 : 1) : 0;
      if (glow) {
        P.rect(glow === 2 ? 'C' : 'U', x, y - h + 3, 1, 3);
        P.set(x, y - h + 4, glow === 2 ? 'W' : 'V');
      } else P.rect('X', x, y - h + 3, 1, 3);
      P.set(x - 3, y, 'g');
      P.set(x + 3, y, 'g');
    }
    // A mote rising from the sigil.
    P.set(cx + [-3, 2, -1, 3][f], cy - 10 - f * 2, 'C');
    return done(P, cx, cy);
  });
}

const DOOR_RUNES: readonly (readonly string[])[] = [
  ['#.#', '.#.', '###', '.#.', '#.#'],
  ['.#.', '###', '.#.', '#.#', '#.#'],
];

/** An arched stone door set into a cliff, its runes pulsing (frames 0..3). Anchor = foot of the threshold. */
export function runeDoor(frame: number): Anchored {
  const f = frameOf(frame);
  return memo(`runedoor:${f}`, () => {
    const W = 36;
    const H = 46;
    const P = new Pix(W, H);
    const cx = 18;
    const base = H - 3;
    const lv = [0, 1, 2, 1][f];
    // Rock face around the door.
    for (let y = 4; y < base + 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const edge = x < 3 || x > W - 4;
        const v = hash(x >> 1, y >> 1, 12);
        P.set(x, y, edge ? 'n' : v < 0.2 ? 'n' : v > 0.82 ? 'M' : x < 14 ? 'N' : 'm');
      }
    // Lintel with a carved key stone.
    P.rect('K', 5, 5, W - 10, 3);
    P.rect('M', 6, 4, W - 12, 2);
    // Door opening: tall arch, dark inside.
    for (let y = 8; y < base; y++) {
      const half = y < 18 ? Math.round(8 * Math.sqrt(Math.max(0, 1 - ((18 - y) / 10) ** 2))) : 8;
      for (let x = cx - half - 1; x <= cx + half; x++) {
        const inner = x > cx - half && x <= cx + half - 1;
        P.set(x, y, inner ? (y % 6 === 2 ? 'k' : 'K') : 'n');
      }
    }
    // Pulsing runes down the door leaf and an ember-bright keyhole.
    const g = DOOR_RUNES[0];
    for (let r = 0; r < 5; r++)
      for (let k = 0; k < 3; k++)
        if (g[r][k] === '#') {
          P.set(cx - 1 + k, 14 + r, lv === 2 ? 'C' : lv === 1 ? 'U' : 'X');
          P.set(cx - 1 + k, 25 + r, lv === 2 ? 'C' : lv === 1 ? 'U' : 'X');
        }
    P.rect(lv === 2 ? 'W' : 'C', cx, 21, 1, 2);
    for (const [dx, dy] of [[-6, 12], [6, 16], [-5, 27], [6, 30]] as const) if (lv > 0) P.set(cx + dx, dy, lv === 2 ? 'C' : 'V');
    // Steps and moss.
    P.rect('k', 3, base, W - 6, 1);
    P.rect('N', 6, base - 1, W - 12, 1);
    P.rect('m', 8, base - 2, W - 16, 1);
    mossTuft(P, 2, base, 8, 5);
    mossTuft(P, W - 12, base, 8, 6);
    outlineSoft(P);
    return done(P, cx, base);
  });
}

// ---------------------------------------------------------------- the wyrm

type V2 = readonly [number, number];

function fillPoly(P: Pix, pts: readonly V2[], paint: (x: number, y: number) => string | null) {
  let y0 = Infinity;
  let y1 = -Infinity;
  let x0 = Infinity;
  let x1 = -Infinity;
  for (const [x, y] of pts) {
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
  }
  for (let y = Math.floor(y0); y <= Math.ceil(y1); y++)
    for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > y + 0.5 !== yj > y + 0.5 && x + 0.5 < ((xj - xi) * (y + 0.5 - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) {
        const c = paint(x, y);
        if (c) P.set(x, y, c);
      }
    }
}

/** One dragon, small, seen a little from above, facing `dir` (1 right, -1 left); `flap` 0..3 lifts and lowers the wings. */
function wyrmAt(P: Pix, cx: number, cy: number, dir: 1 | -1, flap: number) {
  const m = (x: number): number => cx + dir * x;
  const lift = [-15, -7, 5, -6][flap]; // wing tip height relative to the shoulder
  // Far wing (shaded), then the body, then the near wing.
  const wing = (far: boolean) => {
    const sx = far ? 3 : 1; // shoulder
    const tipX = far ? -1 : -5;
    const tipY = cy - 2 + lift * (far ? 0.75 : 1);
    const pts: V2[] = [
      [m(sx + 3), cy - 2],
      [m(sx + 1), cy - 2 + lift * 0.55],
      [m(tipX + 4), tipY - 1],
      [m(tipX), tipY],
      [m(tipX - 5), tipY + 5 - lift * 0.1],
      [m(tipX - 8), cy - 1 + lift * 0.35],
      [m(sx - 11), cy - 1],
      [m(sx - 4), cy],
    ];
    fillPoly(P, pts, (x, y) => (y < cy - 2 + lift * 0.3 ? (far ? 'X' : 'U') : far ? '%' : 'T'));
    // Finger bones and the leading edge.
    for (const [bx, by] of [[tipX + 4, tipY - 1], [tipX, tipY], [tipX - 5, tipY + 5]] as const) {
      for (let k = 0; k <= 8; k++) P.set(Math.round(m(sx + ((bx - sx) * k) / 8)), Math.round(cy - 2 + ((by - cy + 2) * k) / 8), far ? '%' : 'X');
    }
    P.set(Math.round(m(tipX + 4)), Math.round(tipY - 2), far ? 'X' : 'V');
  };
  wing(true);
  // Tail, body, neck and head.
  for (let k = 0; k < 14; k++) P.set(Math.round(m(-9 - k)), Math.round(cy + 1 + Math.sin(k / 2.6) * 1.6 + k * 0.1), k < 11 ? 'T' : 'K');
  P.set(Math.round(m(-23)), cy + 2, 'K');
  P.set(Math.round(m(-24)), cy + 1, '5');
  for (let y = -3; y <= 3; y++)
    for (let x = -9; x <= 8; x++) {
      const e = (x / 9.5) ** 2 + (y / 3.6) ** 2;
      if (e > 1) continue;
      P.set(Math.round(m(x)), cy + y, e > 0.8 ? 'K' : y > 1 ? 'V' : y < -1 ? 'U' : 'T');
    }
  for (let k = 0; k < 5; k++) {
    P.set(Math.round(m(8 + k)), cy - 1 - Math.round(k * 0.9), k > 3 ? 'K' : 'T');
    P.set(Math.round(m(8 + k)), cy - 2 - Math.round(k * 0.9), 'K');
    P.set(Math.round(m(8 + k)), cy - Math.round(k * 0.9), 'U');
  }
  fillPoly(P, [[m(12), cy - 8], [m(17), cy - 7], [m(20), cy - 5], [m(16), cy - 4], [m(12), cy - 5]], (x, y) => (y < cy - 7 ? 'U' : 'T'));
  P.set(Math.round(m(15)), cy - 7, 'W');
  P.set(Math.round(m(20)), cy - 5, '4');
  P.set(Math.round(m(11)), cy - 9, '5');
  for (let x = -7; x <= 6; x += 3) P.set(Math.round(m(x)), cy - 4, '5');
  wing(false);
}

const WYRM_FRAMES = 48;
/**
 * The wyrm: a small teal dragon that circles above a point on a lazy ellipse, with its shadow sliding over the ground.
 * The whole orbit is baked as frames (the anchors move with it), so nothing is computed while playing.
 * Anchor = the ground point under the centre of the circle.
 */
export function wyrm(): Anim {
  return memo2('wyrm', () => {
    const frames: Anchored[] = [];
    const W = 150;
    const H = 150;
    const cx = 75;
    const gy = 112; // ground (anchor) row
    for (let i = 0; i < WYRM_FRAMES; i++) {
      const P = new Pix(W, H);
      const t = (i / WYRM_FRAMES) * Math.PI * 2;
      const ox = Math.cos(t) * 48;
      const oy = Math.sin(t) * 15;
      const alt = 66 + Math.sin(t) * 5; // it is higher on the far side
      // Shadow on the ground: a dithered oval, smaller than the beast.
      const sx = cx + ox * 0.9;
      const sy = gy + oy * 0.9;
      for (let y = -4; y <= 4; y++) for (let x = -14; x <= 14; x++) if ((x / 14) ** 2 + (y / 3.6) ** 2 <= 1 && (x + y + 64) % 2 === 0) P.set(Math.round(sx + x), Math.round(sy + y), 'f');
      const dir: 1 | -1 = -Math.sin(t) >= 0 ? 1 : -1; // heading: clockwise on screen
      wyrmAt(P, Math.round(cx + ox), Math.round(gy + oy - alt), dir, Math.floor(i / 3) % 4);
      frames.push(done(P, cx, gy));
    }
    return { frames, fps: 12 };
  });
}

const anims = new Map<string, Anim>();
function memo2(key: string, make: () => Anim): Anim {
  let a = anims.get(key);
  if (!a) anims.set(key, (a = make()));
  return a;
}

// ---------------------------------------------------------------- registry

const anim = (frames: number, fps: number, make: (f: number) => Anchored): Anim => ({ frames: Array.from({ length: frames }, (_, f) => make(f)), fps });

/** Placement kinds of the grown world (merged into FANTASY_KINDS). Args: coveredStall = "main,second,wares". */
export const REALM_KINDS: Record<string, (arg?: string) => Anchored | Anim> = {
  coveredStall: (a) => coveredStall(a || '4,I,0'),
  lanternString: (a) => anim(4, 3, (f) => lanternString(f, Number(a) || 68)),
  brazier: () => anim(4, 6, (f) => brazier(f)),
  windmill: () => anim(4, 2, (f) => windmill(f)),
  millWheel: () => anim(4, 4, (f) => millWheel(f)),
  sailboat: (a) => anim(2, 1.2, (f) => sailboat(f, a || '4')),
  runeCircle: () => anim(4, 3, (f) => runeCircle(f)),
  runeDoor: () => anim(4, 3, (f) => runeDoor(f)),
  wyrm: () => wyrm(),
};
