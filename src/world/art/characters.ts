import { compile, type Sprite } from '../px';
import type { Anchored, CharacterSprites, Dir, Dir8, HeroSprites, MountSprites } from './types';

/**
 * Character kit: chibi figures (18x28 canvas, ~14x24 visible) seen from three-quarter overhead.
 * Big round head (~half the height), readable face, styled hair with a top-left highlight,
 * 3-tone clothes with role details (apron, overalls, vest, scarf, satchel, backpack, hats).
 * 4 facing directions: idle + 4 walk frames (contact, passing, contact, passing) with leg
 * alternation, arm swing and a 1 px body bob. Left is the mirror of right.
 * Everything is painted into a palette-indexed grid, then compiled once. Rules: docs/art-bible.md.
 */

/** Three tones, dark -> light. */
type R3 = readonly [string, string, string];
/** Two tones: [shadow, base]. */
type R2 = readonly [string, string];

export type HairStyle = 'short' | 'spiky' | 'bob' | 'long' | 'bun' | 'pony';
export type HatKind = 'cap' | 'beanie' | 'straw' | 'toque' | 'helmet' | 'hood';

export type Look = {
  hair: R3;
  style?: HairStyle;
  skin?: R2;
  /** Shirt / jacket (torso + sleeves). */
  shirt: R3;
  /** Open jacket or cardigan: the undershirt colour shown down the middle (front view). */
  inner?: string;
  pants: R2;
  shoes?: R2;
  belt?: string;
  hat?: { kind: HatKind; ramp: R3; accent?: string };
  apron?: R2;
  overalls?: R3;
  vest?: R3;
  scarf?: R3;
  satchel?: R3;
  backpack?: R3;
  /** Pants ramp is drawn as a skirt; legs below show skin. */
  skirt?: boolean;
  /** Pants ramp only on the top leg row; skin below. */
  shorts?: boolean;
  beard?: boolean;
  /** Blush on the cheeks (default on unless bearded). */
  blush?: boolean;
  /** Child proportions: shorter torso and legs. */
  small?: boolean;
  /** Front + back panel over the torso, to the knee (knight tabard). Emblem in `tabardMark`. */
  tabard?: R3;
  tabardMark?: string;
  /** Steel shoulder caps. */
  pauldrons?: R3;
  /** Cloak over the shoulders and down the back. */
  cloak?: R3;
  /** Ankle-length robe over the legs; `robeTrim` colours the hem. */
  robe?: R3;
  robeTrim?: string;
  /** A rolled map sticking out of the satchel (colour). */
  scroll?: string;
};

/** Player: original engineer-courier. Warm rust jacket, teal scarf, leather backpack, denim. */
export const PLAYER_LOOK: Look = {
  hair: ['k', 'd', 'D'],
  style: 'short',
  shirt: ['z', 'o', 'r'],
  inner: 'i',
  pants: ['b', '9'],
  shoes: ['k', 'D'],
  scarf: ['T', 'U', 'V'],
  backpack: ['d', 'D', 'l'],
};

/** Order matters (map.ts NPCS look index): 0 Baker, 1 Courier, 2 Gardener, 3 Neighbour, 4 Fisher, 5 Kid. */
export const VILLAGER_LOOKS: readonly Look[] = [
  // 0 Baker: white toque and apron over pink sleeves.
  {
    hair: ['d', 'D', 'l'], style: 'bob', shirt: ['p', 'P', 'q'], pants: ['d', 'D'],
    hat: { kind: 'toque', ramp: ['m', 'i', 'I'] }, apron: ['i', 'I'],
  },
  // 1 Courier: blue uniform, peaked cap with a badge, leather satchel.
  {
    hair: ['K', 'k', 'd'], style: 'short', skin: ['l', 'L'], shirt: ['b', '9', '0'], pants: ['n', 'N'],
    shoes: ['K', 'k'], belt: 'k', hat: { kind: 'cap', ramp: ['b', '9', '0'], accent: '5' }, satchel: ['d', 'D', 'l'],
  },
  // 2 Gardener: straw hat, green overalls over a cream shirt, ponytail.
  {
    hair: ['z', 'Z', 'r'], style: 'pony', shirt: ['m', 'i', 'I'], pants: ['F', 'j'],
    hat: { kind: 'straw', ramp: ['A', 'e', 'E'], accent: '3' }, overalls: ['F', 'j', 'J'],
  },
  // 3 Neighbour: grey bun, sky cardigan, terracotta skirt.
  {
    hair: ['n', 'N', 'm'], style: 'bun', shirt: ['B', 'c', 'C'], inner: 'I', pants: ['z', 'Z'], skirt: true,
  },
  // 4 Fisher: navy beanie, beard, yellow fishing vest, waders.
  {
    hair: ['d', 'D', 'l'], style: 'short', skin: ['l', 'L'], shirt: ['n', 'N', 'm'], pants: ['d', 'D'],
    shoes: ['K', 'k'], hat: { kind: 'beanie', ramp: ['b', 'B', 'c'], accent: 'I' }, vest: ['A', '5', '6'], beard: true,
  },
  // 5 Kid: smaller, spiky blond hair, red tee, shorts.
  {
    hair: ['a', 'A', 'e'], style: 'spiky', shirt: ['3', '4', '4'], pants: ['b', '9'], shorts: true, small: true,
  },
  // 6 Knight: open-faced steel helm with a teal plume, pauldrons, teal tabard with a gold mark.
  {
    hair: ['K', 'k', 'd'], style: 'short', skin: ['8', '7'], shirt: ['n', 'N', 'm'], pants: ['n', 'N'], shoes: ['K', 'k'],
    belt: 'k', hat: { kind: 'helmet', ramp: ['n', 'N', 'm'], accent: 'U' }, tabard: ['T', 'U', 'V'], tabardMark: '5',
    pauldrons: ['n', 'N', 'M'], blush: false,
  },
  // 7 Wren the cartographer: green hooded cloak, satchel with a rolled map, auburn fringe.
  {
    hair: ['z', 'Z', 'r'], style: 'short', shirt: ['a', 'A', 'e'], pants: ['d', 'D'], shoes: ['K', 'k'],
    hat: { kind: 'hood', ramp: ['f', 'F', 'j'] }, cloak: ['f', 'F', 'j'], satchel: ['d', 'D', 'l'], scroll: 'I',
  },
  // 8 Stable keeper: straw hat, leather apron over a terracotta shirt, beard, denim.
  {
    hair: ['k', 'd', 'D'], style: 'short', shirt: ['z', '&', 'Z'], pants: ['b', '9'], shoes: ['K', 'k'],
    hat: { kind: 'straw', ramp: ['A', 'e', 'E'], accent: 'D' }, apron: ['d', 'D'], beard: true,
  },
  // 9 Scholar: violet robe with a gold hem and sash, grey hair and beard.
  {
    hair: ['n', 'N', 'm'], style: 'short', shirt: ['%', 'X', 'Y'], pants: ['%', 'X'], shoes: ['K', 'k'], belt: '5',
    robe: ['%', 'X', 'Y'], robeTrim: '5', beard: true,
  },
];

const W = 18;
const H = 28;
/** Feet row (the anchor row); the row below holds the outline. */
const FY = 26;

type View = 'down' | 'up' | 'side';
type Buf = (string | null)[][];

const blank = (w = W, h = H): Buf => Array.from({ length: h }, () => new Array<string | null>(w).fill(null));

function set(b: Buf, x: number, y: number, ch: string | null) {
  if (x >= 0 && y >= 0 && y < b.length && x < b[0].length) b[y][x] = ch;
}
function row(b: Buf, y: number, x0: number, x1: number, ch: string) {
  for (let x = x0; x <= x1; x++) set(b, x, y, ch);
}
function rect(b: Buf, x: number, y: number, w: number, h: number, ch: string) {
  for (let j = 0; j < h; j++) row(b, y + j, x, x + w - 1, ch);
}

const has = (b: Buf, x: number, y: number) => x >= 0 && y >= 0 && y < b.length && x < b[0].length && b[y][x] !== null;
const near4 = (b: Buf, x: number, y: number) => has(b, x - 1, y) || has(b, x + 1, y) || has(b, x, y - 1) || has(b, x, y + 1);

/**
 * Composite `src` onto `dst`. With `ol`, first ring the layer with a 1 px line of that colour;
 * `overOnly` keeps the ring to pixels already painted (an inner line, e.g. an arm over the torso).
 */
function stamp(dst: Buf, src: Buf, ol?: string, overOnly = false) {
  const h = src.length;
  const w = src[0].length;
  if (ol)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (src[y][x] === null && near4(src, x, y) && (!overOnly || dst[y][x] !== null)) dst[y][x] = ol;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (src[y][x] !== null) dst[y][x] = src[y][x];
}

/** Head silhouette, rows r0..r10: [x0, x1]. 12 wide, centred on x = 8.5. */
const HEAD: readonly (readonly [number, number])[] = [
  [6, 11], [4, 13], [3, 14], [3, 14], [3, 14], [3, 14], [3, 14], [3, 14], [3, 14], [4, 13], [5, 12],
];

// ---------------------------------------------------------------- head

function paintHead(look: Look, view: View, hy: number): Buf {
  const b = blank();
  const [sd, sl] = look.skin ?? ['8', '7'];
  const [hd, hm, hl] = look.hair;
  const style = look.style ?? 'short';
  const Y = (r: number) => hy + r;

  // Skin base + shading (sun top-left: right edge and jaw in shadow).
  HEAD.forEach(([x0, x1], r) => row(b, Y(r), x0, x1, sl));
  if (view === 'down') for (let r = 3; r <= 9; r++) set(b, HEAD[r][1], Y(r), sd);
  else if (view === 'side') set(b, 13, Y(9), sd);
  row(b, Y(10), 5, 12, sd);

  if (view === 'down') {
    // Hair cap.
    for (let r = 0; r <= 3; r++) row(b, Y(r), HEAD[r][0], HEAD[r][1], hm);
    row(b, Y(3), 11, 14, hd);
    if (style === 'short' || style === 'pony') {
      row(b, Y(4), 3, 6, hm);
      set(b, 7, Y(4), hd);
      row(b, Y(4), 13, 14, hd);
      set(b, 3, Y(5), hd), set(b, 3, Y(6), hd), set(b, 14, Y(5), hd), set(b, 14, Y(6), hd);
      if (style === 'pony') row(b, Y(4), 12, 14, hd);
    } else if (style === 'spiky') {
      set(b, 5, Y(-1), hm), set(b, 8, Y(-1), hm), set(b, 11, Y(-1), hd);
      row(b, Y(4), 3, 4, hm), set(b, 6, Y(4), hm), row(b, Y(4), 9, 10, hd), row(b, Y(4), 13, 14, hd);
      set(b, 3, Y(5), hd), set(b, 14, Y(5), hd);
    } else if (style === 'bun') {
      row(b, Y(4), 3, 5, hm), row(b, Y(4), 12, 14, hd);
      set(b, 3, Y(5), hd), set(b, 14, Y(5), hd);
      row(b, Y(-2), 7, 10, hm), row(b, Y(-1), 6, 11, hm);
      row(b, Y(-2), 7, 8, hl), set(b, 11, Y(-1), hd);
    } else {
      // bob / long: straight fringe and side curtains.
      row(b, Y(4), 3, 14, hm);
      row(b, Y(4), 6, 7, hd), row(b, Y(4), 10, 11, hd);
      const bottom = style === 'long' ? 13 : 9;
      for (let r = 3; r <= bottom; r++) {
        set(b, 2, Y(r), hm), set(b, 15, Y(r), hd);
        if (r >= 5 && r <= 9) set(b, 3, Y(r), hm), set(b, 14, Y(r), hd);
        if (r > 10) set(b, 3, Y(r), hm), set(b, 14, Y(r), hd);
      }
    }
    // Highlight (top-left gleam).
    row(b, Y(1), 6, 8, hl), row(b, Y(2), 5, 6, hl);
    if (style !== 'bun') set(b, 9, Y(1), hl);

    // Face: eyes, blush, mouth.
    set(b, 6, Y(6), 'K'), set(b, 6, Y(7), 'K'), set(b, 11, Y(6), 'K'), set(b, 11, Y(7), 'K');
    if (look.blush ?? !look.beard) set(b, 5, Y(8), 'P'), set(b, 12, Y(8), 'P');
    if (look.beard) {
      set(b, 3, Y(8), hd), set(b, 14, Y(8), hd);
      row(b, Y(9), 4, 13, hm), row(b, Y(10), 5, 12, hm);
      row(b, Y(9), 8, 9, 'z'), set(b, 13, Y(9), hd), row(b, Y(10), 10, 12, hd);
    } else {
      row(b, Y(9), 8, 9, 'z');
    }
  } else if (view === 'up') {
    HEAD.forEach(([x0, x1], r) => row(b, Y(r), x0, x1, hm));
    for (let r = 3; r <= 9; r++) set(b, HEAD[r][1], Y(r), hd);
    row(b, Y(9), 4, 13, hd);
    row(b, Y(10), 5, 12, hd);
    row(b, Y(1), 6, 8, hl), row(b, Y(2), 5, 7, hl), set(b, 4, Y(3), hl);
    // Crown swirl.
    set(b, 9, Y(3), hd), set(b, 10, Y(4), hd);
    const neat = style === 'short' || style === 'spiky' || style === 'bun' || style === 'pony';
    if (neat) {
      row(b, Y(10), 7, 10, sd);
      set(b, 3, Y(6), sl), set(b, 14, Y(6), sd);
    }
    if (style === 'spiky') set(b, 5, Y(-1), hm), set(b, 8, Y(-1), hm), set(b, 11, Y(-1), hd);
    if (style === 'bun') {
      row(b, Y(-2), 7, 10, hm), row(b, Y(-1), 6, 11, hm), row(b, Y(-2), 7, 8, hl), set(b, 11, Y(-1), hd);
    }
    if (style === 'pony') {
      row(b, Y(8), 8, 9, look.hat?.accent ?? '3');
      for (let r = 9; r <= 13; r++) set(b, 8, Y(r), hm), set(b, 9, Y(r), hd);
      set(b, 8, Y(14), hd);
    }
    if (style === 'bob' || style === 'long') {
      const bottom = style === 'long' ? 13 : 9;
      for (let r = 3; r <= bottom; r++) set(b, 2, Y(r), hm), set(b, 15, Y(r), hd);
      row(b, Y(9), 2, 15, hm), row(b, Y(9), 13, 15, hd);
      row(b, Y(10), 3, 14, hd);
      // Strands.
      for (let r = 5; r <= 8; r++) set(b, 6, Y(r), hd), set(b, 10, Y(r), hd);
      if (style === 'long') for (let r = 11; r <= 13; r++) row(b, Y(r), 3, 14, hm), set(b, 14, Y(r), hd);
    }
  } else {
    // Side view, facing right: hair covers the top and back, face on the right.
    for (let r = 0; r <= 3; r++) row(b, Y(r), HEAD[r][0], HEAD[r][1], hm);
    row(b, Y(4), 3, 9, hm), row(b, Y(4), 13, 14, hd);
    for (let r = 5; r <= 8; r++) row(b, Y(r), 3, 7, hm);
    row(b, Y(9), 4, 7, hd), row(b, Y(10), 5, 7, hd);
    row(b, Y(8), 3, 7, hd);
    // Ear.
    set(b, 8, Y(6), sl), set(b, 8, Y(7), sd);
    // Highlight.
    row(b, Y(1), 5, 8, hl), row(b, Y(2), 4, 5, hl), set(b, 3, Y(3), hl);
    if (style === 'spiky') {
      set(b, 6, Y(-1), hm), set(b, 9, Y(-1), hm), set(b, 12, Y(-1), hd), set(b, 2, Y(3), hm), set(b, 12, Y(4), hd);
    } else if (style === 'bun') {
      row(b, Y(0), 1, 3, hm), row(b, Y(1), 1, 3, hm), row(b, Y(2), 1, 3, hd), set(b, 2, Y(0), hl);
    } else if (style === 'pony') {
      set(b, 2, Y(3), look.hat?.accent ?? '3');
      for (let r = 4; r <= 9; r++) set(b, 1, Y(r), hm), set(b, 2, Y(r), hd);
      set(b, 2, Y(10), hd);
    } else if (style === 'bob' || style === 'long') {
      const bottom = style === 'long' ? 13 : 10;
      for (let r = 3; r <= bottom; r++) set(b, 2, Y(r), hm);
      for (let r = 4; r <= 10; r++) row(b, Y(r), 3, 8, hm);
      row(b, Y(10), 2, 8, hd), set(b, 9, Y(4), hm);
      if (style === 'long') for (let r = 11; r <= 13; r++) row(b, Y(r), 2, 5, hm), set(b, 5, Y(r), hd);
    }
    // Face.
    set(b, 12, Y(6), 'K'), set(b, 12, Y(7), 'K');
    if (look.blush ?? !look.beard) set(b, 11, Y(8), 'P');
    if (look.beard) {
      set(b, 9, Y(8), hd), row(b, Y(9), 9, 13, hm), row(b, Y(10), 6, 12, hm), set(b, 13, Y(9), 'z'), row(b, Y(10), 10, 12, hd);
    } else set(b, 13, Y(9), 'z');
  }

  if (look.hat) paintHat(b, look.hat, view, Y);
  return b;
}

function paintHat(b: Buf, hat: NonNullable<Look['hat']>, view: View, Y: (r: number) => number) {
  const [d, m, l] = hat.ramp;
  const crown = (top: number) => {
    // Rounded dome from row `top` to r2.
    row(b, Y(top), 6, 11, m);
    row(b, Y(top + 1), 4, 13, m);
    for (let r = top + 2; r <= 2; r++) row(b, Y(r), 3, 14, m);
    row(b, Y(top + 1), 6, 7, l), set(b, 4, Y(top + 2), l);
    set(b, 13, Y(top + 1), d), set(b, 14, Y(top + 2), d);
  };
  if (hat.kind === 'cap') {
    crown(-1);
    row(b, Y(2), 3, 14, m), set(b, 14, Y(2), d);
    if (view === 'down') {
      row(b, Y(3), 2, 15, d), row(b, Y(3), 3, 6, m);
      if (hat.accent) row(b, Y(1), 8, 9, hat.accent);
    } else if (view === 'side') {
      row(b, Y(3), 3, 8, m), row(b, Y(3), 9, 16, d), row(b, Y(3), 10, 12, m);
      if (hat.accent) set(b, 12, Y(1), hat.accent);
    } else {
      row(b, Y(3), 3, 14, m), row(b, Y(3), 7, 10, d);
    }
  } else if (hat.kind === 'beanie') {
    crown(-1);
    for (let x = 4; x <= 13; x += 3) set(b, x, Y(1), d), set(b, x, Y(2), d);
    row(b, Y(3), 3, 14, l);
    for (let x = 4; x <= 13; x += 3) set(b, x, Y(3), m);
    if (hat.accent) row(b, Y(-2), 8, 9, hat.accent);
  } else if (hat.kind === 'straw') {
    row(b, Y(-2), 6, 11, m), row(b, Y(-2), 6, 7, l);
    row(b, Y(-1), 5, 12, m), set(b, 5, Y(-1), l), set(b, 12, Y(-1), d);
    row(b, Y(0), 5, 12, hat.accent ?? d);
    for (let x = 1; x <= 16; x++) set(b, x, Y(1), x % 2 ? l : m);
    row(b, Y(1), 13, 16, m);
    row(b, Y(2), 1, 16, d), row(b, Y(2), 2, 6, m);
    if (view === 'side') set(b, 16, Y(1), d);
  } else if (hat.kind === 'helmet') {
    // Open-faced steel helm: dome, brow rim, cheek guards, a crest plume.
    const plume = hat.accent ?? '3';
    row(b, Y(-1), 6, 11, m), row(b, Y(0), 4, 13, m);
    for (let r = 1; r <= 3; r++) row(b, Y(r), 3, 14, m);
    row(b, Y(0), 6, 8, l), set(b, 4, Y(1), l), set(b, 5, Y(1), l), set(b, 13, Y(0), d);
    for (let r = 1; r <= 3; r++) set(b, 14, Y(r), d);
    if (view === 'down') {
      row(b, Y(4), 3, 14, d), row(b, Y(4), 4, 6, m);
      for (let r = 5; r <= 9; r++) set(b, 3, Y(r), m), set(b, 4, Y(r), d), set(b, 13, Y(r), d), set(b, 14, Y(r), d);
      set(b, 3, Y(5), l);
      row(b, Y(-3), 8, 9, plume), row(b, Y(-2), 7, 10, plume), set(b, 10, Y(-3), plume);
    } else if (view === 'side') {
      row(b, Y(4), 3, 11, d);
      for (let r = 5; r <= 9; r++) row(b, Y(r), 3, 8, m), set(b, 8, Y(r), d);
      row(b, Y(9), 4, 8, d), set(b, 7, Y(6), 'K'), set(b, 7, Y(7), 'K');
      row(b, Y(-2), 5, 9, plume), row(b, Y(-1), 3, 5, plume), set(b, 2, Y(0), plume);
    } else {
      for (let r = 4; r <= 9; r++) row(b, Y(r), 3, 14, m), set(b, 14, Y(r), d), set(b, 13, Y(r), d);
      row(b, Y(9), 4, 13, d), row(b, Y(10), 5, 12, d);
      row(b, Y(-2), 7, 10, plume), row(b, Y(-1), 8, 9, plume);
      for (let r = 0; r <= 4; r++) set(b, 8, Y(r), plume), set(b, 9, Y(r), d);
    }
  } else if (hat.kind === 'hood') {
    // Peaked hood: covers the crown, frames the face, drapes to the shoulders.
    row(b, Y(-2), 7, 10, m), row(b, Y(-1), 5, 12, m), row(b, Y(0), 4, 13, m);
    for (let r = 1; r <= 3; r++) row(b, Y(r), 3, 14, m);
    row(b, Y(-1), 6, 8, l), row(b, Y(0), 5, 6, l), set(b, 4, Y(1), l);
    set(b, 12, Y(-1), d), set(b, 13, Y(0), d);
    for (let r = 1; r <= 3; r++) set(b, 14, Y(r), d);
    if (view === 'down') {
      for (let r = 3; r <= 10; r++) set(b, 2, Y(r), m), set(b, 3, Y(r), r < 5 ? m : d), set(b, 14, Y(r), d), set(b, 15, Y(r), d);
      row(b, Y(3), 4, 13, d);
      set(b, 2, Y(4), l), set(b, 2, Y(5), l);
    } else if (view === 'side') {
      for (let r = 3; r <= 10; r++) row(b, Y(r), 2, 8, m), set(b, 8, Y(r), d);
      row(b, Y(3), 9, 12, m), set(b, 12, Y(3), d);
      set(b, 2, Y(-1), m), set(b, 1, Y(0), m), set(b, 2, Y(0), m), set(b, 2, Y(4), l), set(b, 2, Y(5), l);
    } else {
      for (let r = 3; r <= 10; r++) row(b, Y(r), 2, 15, m), set(b, 15, Y(r), d), set(b, 14, Y(r), d);
      row(b, Y(10), 3, 14, d);
      for (let r = 4; r <= 9; r++) set(b, 8, Y(r), d);
      set(b, 2, Y(4), l), set(b, 2, Y(5), l);
    }
  } else {
    // Baker's toque: puffy crown and a band.
    row(b, Y(-3), 6, 11, l);
    row(b, Y(-2), 5, 12, l), set(b, 12, Y(-2), m);
    row(b, Y(-1), 4, 13, l), row(b, Y(-1), 12, 13, m), set(b, 8, Y(-1), m);
    row(b, Y(0), 4, 13, l), set(b, 7, Y(0), m), set(b, 10, Y(0), m), row(b, Y(0), 12, 13, m);
    row(b, Y(1), 3, 14, m), set(b, 14, Y(1), d);
    row(b, Y(2), 3, 14, d), row(b, Y(1), 4, 6, l);
  }
}

// ---------------------------------------------------------------- body

type Pose = {
  /** Front/back: lift of the screen-left / screen-right foot. */
  liftL: number;
  liftR: number;
  /** Front/back arm offsets (+1 forward/lower, -1 back/higher). */
  armL: number;
  armR: number;
  /** Side: stride sign (+1 forward, -1 back) and lift for the near and far leg. */
  nearS: number;
  farS: number;
  nearLift: number;
  farLift: number;
  /** Side: near arm horizontal swing. */
  armDx: number;
  bob: number;
};

function pose(step: number): Pose {
  // step -1 = idle; 0/2 = contact (stride), 1/3 = passing (body up 1 px).
  const p: Pose = { liftL: 0, liftR: 0, armL: 0, armR: 0, nearS: 0, farS: 0, nearLift: 0, farLift: 0, armDx: 0, bob: 0 };
  if (step === 0) Object.assign(p, { liftR: 1, armL: -1, armR: 1, nearS: 1, farS: -1, armDx: -2 });
  if (step === 2) Object.assign(p, { liftL: 1, armL: 1, armR: -1, nearS: -1, farS: 1, armDx: 2 });
  if (step === 1) Object.assign(p, { bob: -1, farLift: 1 });
  if (step === 3) Object.assign(p, { bob: -1, nearLift: 1 });
  return p;
}

function paint(look: Look, view: View, step: number): Buf {
  const b = blank();
  const p = pose(step);
  const [sd, sl] = look.skin ?? ['8', '7'];
  const [cd, cm, cl] = look.shirt;
  const legRamp: R2 = look.overalls ? [look.overalls[0], look.overalls[1]] : look.pants;
  const [shd, shl] = look.shoes ?? ['d', 'D'];
  const torsoRows = look.small ? 4 : 5;
  const legRows = look.small ? 2 : 3;
  const baseHy = FY - 2 - legRows - torsoRows - 11;
  const hy = baseHy + p.bob;
  const tY = hy + 11; // shoulder / chin row
  const tB = tY + torsoRows; // last torso row
  const legTop = tB + 1;
  const armLen = look.small ? 3 : 4; // sleeve rows from the shoulder

  /** Leg colour at row y: pants, or skin under shorts / skirt. */
  const legCol = (y: number): R2 => {
    if (look.skirt) return [sd, sl];
    if (look.shorts && y > legTop) return [sd, sl];
    return legRamp;
  };

  if (view !== 'side') {
    // ---- legs and shoes (front / back)
    const leg = (x0: number, lift: number, shadeX: number) => {
      const bot = FY - 2 - lift;
      for (let y = legTop; y <= bot; y++) {
        const [d, m] = legCol(y);
        row(b, y, x0, x0 + 2, lift ? d : m);
        set(b, shadeX, y, d);
      }
      row(b, bot + 1, x0, x0 + 2, shl), set(b, shadeX, bot + 1, shd);
      row(b, bot + 2, x0, x0 + 2, shd);
    };
    leg(6, p.liftL, 8);
    leg(9, p.liftR, 11);
    if (look.skirt) {
      const [d, m] = look.pants;
      row(b, legTop, 6, 11, m), row(b, legTop + 1, 5, 12, m);
      set(b, 11, legTop, d), row(b, legTop + 1, 11, 12, d), set(b, 6, legTop, look.shirt[2]);
    }
    if (look.robe) {
      const [d, m, l] = look.robe;
      for (let y = legTop; y <= FY - 2; y++) {
        const x0 = y >= FY - 3 ? 5 : 6;
        const x1 = y >= FY - 3 ? 12 : 11;
        row(b, y, x0, x1, m), set(b, x0, y, l), set(b, x1, y, d);
        if (view === 'down' && y < FY - 2) set(b, 9, y, d);
      }
      row(b, FY - 2, 5, 12, look.robeTrim ?? d);
    }
    if (look.cloak && view === 'down') {
      const [d, m] = look.cloak;
      for (let y = tY + 1; y <= tB + 1; y++) set(b, 3, y, m), set(b, 14, y, d);
    }

    // ---- torso
    rect(b, 6, tY, 6, torsoRows + 1, cm);
    for (let y = tY; y <= tB; y++) set(b, 6, y, cl), set(b, 11, y, cd);
    row(b, tB, 7, 10, cd);
    if (view === 'down' && look.inner) {
      for (let y = tY + 1; y < tB; y++) row(b, y, 8, 9, look.inner);
      set(b, 7, tY + 1, cl), set(b, 10, tY + 1, cl);
    }
    if (look.belt) {
      row(b, tB, 6, 11, look.belt);
      if (view === 'down') row(b, tB, 8, 9, '5');
    }

    // ---- arms
    const arm = (x0: number, off: number, outer: number) => {
      const end = tY + armLen - 1 + off;
      for (let y = tY; y <= end; y++) set(b, x0, y, cm), set(b, x0 + 1, y, cm), set(b, outer, y, cd);
      if (x0 < 9) for (let y = tY; y <= end; y++) set(b, x0 + 1, y, cd), set(b, x0, y, cm);
      row(b, end + 1, x0, x0 + 1, sl), set(b, outer === x0 ? x0 : x0 + 1, end + 1, sd);
    };
    arm(4, p.armL, 5);
    arm(12, p.armR, 13);

    // ---- role details
    if (look.overalls) {
      const [d, m, l] = look.overalls;
      for (let y = tY + 3; y <= tB; y++) row(b, y, 6, 11, m), set(b, 6, y, l), set(b, 11, y, d);
      if (view === 'down') {
        row(b, tY + 1, 7, 10, m), row(b, tY + 2, 7, 10, m), set(b, 7, tY + 2, l), set(b, 10, tY + 2, d);
        set(b, 7, tY + 1, '5'), set(b, 10, tY + 1, '5'), row(b, tY + 3, 8, 9, d);
      } else {
        set(b, 7, tY + 1, d), set(b, 10, tY + 1, d), row(b, tY + 2, 8, 9, d);
      }
    }
    if (look.vest) {
      const [d, m, l] = look.vest;
      if (view === 'down') {
        for (let y = tY + 1; y <= tB; y++) set(b, 6, y, l), set(b, 7, y, m), set(b, 10, y, m), set(b, 11, y, d);
        set(b, 7, tY + 3, d), set(b, 10, tY + 3, d);
      } else {
        for (let y = tY + 1; y <= tB; y++) row(b, y, 6, 11, m), set(b, 6, y, l), set(b, 11, y, d);
        row(b, tY + 2, 7, 10, l);
      }
    }
    if (look.apron) {
      const [d, m] = look.apron;
      if (view === 'down') {
        row(b, tY + 1, 7, 10, m), row(b, tY + 2, 7, 10, m), set(b, 10, tY + 2, d);
        for (let y = tY + 3; y <= tB + 1; y++) row(b, y, 6, 11, m), set(b, 11, y, d);
        row(b, tB + 1, 6, 11, d), row(b, tY + 4, 8, 9, d);
      } else {
        row(b, tY + 3, 6, 11, m), row(b, tY + 2, 8, 9, m), row(b, tY + 4, 8, 9, m), set(b, 9, tY + 3, d);
        set(b, 7, tY + 5, m), set(b, 10, tY + 5, m);
      }
    }
    if (look.backpack) {
      const [d, m, l] = look.backpack;
      if (view === 'down') {
        for (let y = tY + 1; y <= tY + 3; y++) set(b, 6, y, d), set(b, 11, y, d);
      } else {
        // The pack covers the back (flap, buckle, pocket) and gets its own soft line over the arms.
        const pk = blank();
        rect(pk, 6, tY + 2, 6, torsoRows, m);
        row(pk, tY + 2, 6, 11, l), row(pk, tY + 3, 6, 10, l), set(pk, 11, tY + 3, m);
        row(pk, tY + 4, 6, 11, d), row(pk, tY + 4, 8, 9, '5');
        for (let y = tY + 5; y <= tB + 1; y++) set(pk, 11, y, d);
        row(pk, tB + 1, 6, 11, d), row(pk, tB, 7, 10, l), row(pk, tB, 8, 9, m);
        stamp(b, pk, 'k', true);
      }
    }
    if (look.satchel) {
      const [d, m, l] = look.satchel;
      const n = tB - 1 - (tY + 1);
      for (let i = 0; i <= n; i++) {
        const x = view === 'down' ? 6 + Math.round((5 * i) / n) : 11 - Math.round((5 * i) / n);
        set(b, x, tY + 1 + i, d);
      }
      const bx = view === 'down' ? 11 : 4;
      rect(b, bx, tB - 1, 3, 3, m), row(b, tB - 1, bx, bx + 2, l), set(b, bx + 2, tB, d), row(b, tB + 1, bx, bx + 2, d);
      if (view === 'down') set(b, bx + 1, tB, '5');
    }
    if (look.tabard) {
      const [d, m, l] = look.tabard;
      for (let y = tY + 1; y <= legTop + 1; y++) row(b, y, 7, 10, m), set(b, 7, y, l), set(b, 10, y, d);
      row(b, legTop + 1, 7, 10, d);
      if (view === 'down' && look.tabardMark) {
        row(b, tY + 2, 8, 9, look.tabardMark), set(b, 8, tY + 3, look.tabardMark), set(b, 9, tY + 3, look.tabardMark);
        set(b, 9, tY + 2, '6');
      }
      if (look.belt) row(b, tB, 7, 10, look.belt);
    }
    if (look.cloak && view === 'up') {
      const [d, m, l] = look.cloak;
      for (let y = tY; y <= legTop + 1; y++) {
        const x0 = y > tB - 2 ? 3 : 4;
        const x1 = y > tB - 2 ? 14 : 13;
        row(b, y, x0, x1, m), set(b, x0, y, l), set(b, x1, y, d);
        if (y > tY + 1) set(b, 7, y, d), set(b, 11, y, d);
      }
    }
    if (look.cloak && view === 'down') {
      const [d, m, l] = look.cloak;
      row(b, tY, 4, 6, m), row(b, tY, 11, 13, d), set(b, 4, tY, l);
      set(b, 6, tY + 1, m), set(b, 11, tY + 1, d);
      row(b, tY + 1, 8, 9, '5');
    }
    if (look.pauldrons) {
      const [d, m, l] = look.pauldrons;
      row(b, tY, 4, 6, m), set(b, 4, tY, l), row(b, tY + 1, 3, 6, m), set(b, 3, tY + 1, l), set(b, 6, tY + 1, d);
      row(b, tY, 11, 13, m), set(b, 13, tY, d), row(b, tY + 1, 11, 14, d), set(b, 11, tY + 1, m);
    }
    if (look.scroll && look.satchel && view === 'down') {
      set(b, 12, tB - 2, look.scroll), set(b, 13, tB - 3, look.scroll), set(b, 13, tB - 2, 't'), set(b, 14, tB - 4, '3');
    }
    if (look.scarf) {
      const [d, m, l] = look.scarf;
      row(b, tY + 1, 5, 12, m), row(b, tY + 1, 5, 7, l), set(b, 12, tY + 1, d);
      if (view === 'down') {
        set(b, 10, tY + 2, m), set(b, 11, tY + 2, d), set(b, 10, tY + 3, m), set(b, 11, tY + 3, d), set(b, 10, tY + 4, d);
      } else if (!look.backpack) {
        set(b, 9, tY + 2, m), set(b, 10, tY + 2, d), set(b, 9, tY + 3, d);
      }
    }
    stamp(b, paintHead(look, view, hy), 'K');
  } else {
    // ---- side view (facing right)
    const legSide = (x0: number, s: number, lift: number, isNear: boolean) => {
      const bot = FY - 2 - lift;
      const len = bot - legTop + 1;
      for (let y = legTop; y <= bot; y++) {
        const i = y - legTop;
        const o = Math.round((s * 2 * i) / Math.max(1, len - 1));
        const [d, m] = legCol(y);
        if (isNear) row(b, y, x0 + o, x0 + o + 1, m), set(b, x0 + o + 2, y, d);
        else row(b, y, x0 + o, x0 + o + 2, d);
      }
      const so = s * 2;
      row(b, bot + 1, x0 + so, x0 + so + 2, isNear ? shl : shd);
      row(b, bot + 2, x0 + so, x0 + so + 3, shd);
      if (isNear) set(b, x0 + so + 3, bot + 2, shl);
    };
    if (look.cloak) {
      const [d, m, l] = look.cloak;
      for (let y = tY; y <= legTop + 1; y++) {
        const x0 = y > tB - 2 ? 2 : 3;
        row(b, y, x0, 6, m), set(b, x0, y, l), set(b, x0 + 1, y, y > tY + 1 ? d : m);
      }
    }
    legSide(8, p.farS, p.farLift, false);
    if (look.backpack) {
      const [d, m, l] = look.backpack;
      rect(b, 2, tY + 1, 4, torsoRows - 1, m);
      row(b, tY + 1, 2, 5, l), set(b, 2, tY + 2, l), row(b, tY + torsoRows - 1, 2, 5, d), set(b, 3, tY + 3, '5');
    }
    legSide(7, p.nearS, p.nearLift, true);
    if (look.robe) {
      const [d, m, l] = look.robe;
      for (let y = legTop; y <= FY - 2; y++) {
        const x0 = y >= FY - 3 ? 3 : 4;
        row(b, y, x0, 11, m), set(b, x0, y, l), set(b, 11, y, d);
      }
      row(b, FY - 2, 3, 11, look.robeTrim ?? d);
    }
    if (look.skirt) {
      const [d, m] = look.pants;
      row(b, legTop, 5, 10, m), row(b, legTop + 1, 4, 11, m), set(b, 10, legTop, d), row(b, legTop + 1, 10, 11, d);
    }

    // Torso.
    rect(b, 5, tY, 6, torsoRows + 1, cm);
    for (let y = tY; y <= tB; y++) set(b, 5, y, cl), set(b, 10, y, cd);
    row(b, tB, 7, 9, cd);
    if (look.inner) for (let y = tY + 1; y < tB; y++) set(b, 10, y, look.inner);
    if (look.belt) row(b, tB, 5, 10, look.belt);
    if (look.overalls) {
      const [d, m, l] = look.overalls;
      for (let y = tY + 3; y <= tB; y++) row(b, y, 5, 10, m), set(b, 5, y, l), set(b, 10, y, d);
      row(b, tY + 1, 9, 10, m), row(b, tY + 2, 9, 10, m), set(b, 8, tY + 1, d), set(b, 9, tY + 1, '5');
    }
    if (look.vest) {
      const [d, m, l] = look.vest;
      for (let y = tY + 1; y <= tB; y++) row(b, y, 5, 9, m), set(b, 5, y, l);
      set(b, 9, tY + 3, d);
    }
    if (look.apron) {
      const [d, m] = look.apron;
      for (let y = tY + 1; y <= tB + 1; y++) row(b, y, 9, 11, m), set(b, 11, y, d);
      row(b, tY + 3, 5, 8, m);
    }
    if (look.backpack) for (let y = tY + 1; y <= tY + 3; y++) set(b, 9, y, look.backpack[0]);
    if (look.satchel) {
      const [d, m, l] = look.satchel;
      const n = tB - 1 - (tY + 1);
      for (let i = 0; i <= n; i++) set(b, 10 - Math.round((4 * i) / n), tY + 1 + i, d);
      rect(b, 3, tB - 1, 3, 3, m), row(b, tB - 1, 3, 5, l), row(b, tB + 1, 3, 5, d);
    }
    if (look.tabard) {
      const [d, m, l] = look.tabard;
      for (let y = tY + 1; y <= legTop + 1; y++) set(b, 9, y, l), set(b, 10, y, m), set(b, 11, y, d), set(b, 5, y, d);
      if (look.tabardMark) set(b, 10, tY + 2, look.tabardMark);
    }
    if (look.scroll && look.satchel) set(b, 4, tB - 2, look.scroll), set(b, 3, tB - 3, look.scroll), set(b, 3, tB - 2, 't');
    if (look.scarf) {
      const [d, m, l] = look.scarf;
      row(b, tY + 1, 5, 11, m), row(b, tY + 1, 5, 6, l), set(b, 11, tY + 1, d);
      // Tail flutters behind while walking.
      const flap = step >= 0 ? (step % 2 ? -1 : 0) : 1;
      set(b, 4, tY + 1, m), set(b, 3, tY + 1 + flap, m), set(b, 2, tY + 1 + flap, d);
      set(b, 4, tY + 2, d);
    }

    // Near arm (in front of torso), with a soft inner line so it reads.
    const arm = blank();
    for (let i = 0; i <= armLen; i++) {
      const x = 8 + Math.round((p.armDx * i) / armLen);
      const y = tY + i;
      if (i < armLen) set(arm, x, y, cm), set(arm, x + 1, y, cd);
      else set(arm, x, y, sl), set(arm, x + 1, y, sd);
    }
    stamp(b, arm, 'k', true);
    if (look.pauldrons) {
      const [d, m, l] = look.pauldrons;
      row(b, tY, 7, 9, m), set(b, 7, tY, l), row(b, tY + 1, 6, 10, m), set(b, 6, tY + 1, l), row(b, tY + 1, 9, 10, d);
    }
    stamp(b, paintHead(look, view, hy), 'K');
  }

  outline(b);
  return b;
}

/** Warm dark 1 px outline around the silhouette (art bible: never pure black). */
function outline(b: Buf, ch = 'K') {
  const ring: [number, number][] = [];
  for (let y = 0; y < b.length; y++) for (let x = 0; x < b[0].length; x++) if (b[y][x] === null && near4(b, x, y)) ring.push([x, y]);
  for (const [x, y] of ring) b[y][x] = ch;
}

const toGrid = (b: Buf, mirror: boolean): string[] =>
  b.map((r) => (mirror ? [...r].reverse() : r).map((c) => c ?? '.').join(''));

const at = (s: Sprite, ax = W / 2, ay = FY): Anchored => ({ sprite: s, ax, ay });

export function character(look: Look): CharacterSprites {
  const dirs: Dir[] = ['down', 'up', 'left', 'right'];
  const idle = {} as Record<Dir, Anchored>;
  const walk = {} as Record<Dir, Anchored[]>;
  for (const d of dirs) {
    const view: View = d === 'left' || d === 'right' ? 'side' : d;
    const mirror = d === 'left';
    const make = (step: number) => at(compile(toGrid(paint(look, view, step), mirror), `char-${d}-${step}`));
    idle[d] = make(-1);
    walk[d] = [0, 1, 2, 3].map(make);
  }
  return { idle, walk };
}

// ================================================================ hero (the player)

/**
 * The player hero: an original chibi kid adventurer. A big round head (~55% of the height) under
 * a messy, spiky mop of black hair with a cool sheen; huge dark eyes with catch-lights, rosy cheeks
 * and a small open smile; a red-orange scarf-cape knotted at the neck that trails and flutters;
 * a loose cream shirt with a little amber pendant, olive-khaki shorts, bare legs and chunky yellow
 * rain boots. 20x30 canvas, anchored at the feet (10, 28). Hand-drawn head per view, parametric
 * body. Left-facing views mirror the right-facing ones (as in the villager kit).
 */
const HW = 20;
const HH = 30;
const HFY = 28;

type HView = 'down' | 'dr' | 'side' | 'ur' | 'up';
type Act = 'none' | 'reach' | 'wave' | 'ride' | 'rodBack' | 'rodUp' | 'rodFwd' | 'rodOut' | 'rodHold';

/** Cape (red-orange): deepest lining, shadow, base, lit edge. */
const CAPE = { deep: 'z', dark: '3', mid: '4', lit: 'r' } as const;
/** Shirt (cream), shorts (olive khaki), boots (yellow): dark, mid, light. */
const SHIRT: R3 = ['t', 'i', 'I'];
const SHORTS: R3 = ['O', 'F', 'j'];
const BOOT: R3 = ['*', '5', '6'];

/**
 * The owner's hair colour (from his photos): very dark, warm brown-black with chocolate-brown lights,
 * not a cool blue-black. The head grids keep their hair codes; they are remapped when stamped.
 */
const HERO_HAIR: Record<string, string> = { '#': 'K', '!': '!', $: 'k', n: 'd' };

/** Hero head + hair per view: 18 wide (canvas x 1..18), rows hy-3 .. hy+11. Hair: # base, ! shade, $ sheen, n gleam. */
const hg = (rows: string[]): readonly string[] => {
  for (const r of rows) if (r.length !== 18) throw new Error(`hero head row "${r}" is ${r.length} wide`);
  return rows;
};
const HERO_HEAD: Record<HView, readonly string[]> = {
  // Front: three spiky tufts on top, fringe strands over the brow, side flicks over the ears,
  // big eyes with catch-lights, blush and an open smile.
  down: hg([
    '.........#........',
    '..#.....$#....#...',
    '..##...$##...##...',
    '...##.$###..###...',
    '..#$##$####!###!..',
    '.##$n$#$#####!##!.',
    '.#$n$###$####!#!!.',
    '.#$#####!#####!##.',
    '#$##7777#!7777!!#!',
    '.##77WK7777WK78#!.',
    '.##77KK7777KK78#!.',
    '..#77Kk7777Kk78!..',
    '...7+777zz777+8...',
    '...77777++77788...',
    '.....88888888.....',
  ]),
  // Three-quarter front (facing down-right): face shifted right; the hair on the left hugs the
  // head, with tufts swept up and back.
  dr: hg([
    '..........$.......',
    '...$.....#$....$..',
    '...#$...##$...#$..',
    '....##$.###$.##$..',
    '..$!###!####!###..',
    '..#$n$#$######!##.',
    '.$!#$###$#####!!#.',
    '..#$#$####!####!#.',
    '..#$##7777#!7777!!',
    '..$##7WK7777WK7!..',
    '..$#!7KK7777KK8!..',
    '..#!#7Kk7777Kk8!..',
    '...#7+777zz77+8...',
    '....77777++7778...',
    '......88888888....',
  ]),
  // Side (facing right): hair hugs the skull. Four pointed tufts sweep up and back (sheen on
  // their tops, dark creases between), fringe spikes over the brow, the ear in front of the
  // hairline, a short spiky nape; one big eye, blush and smile.
  side: hg([
    '......$...$.......',
    '......#$..#$......',
    '..$...##$.##$.....',
    '..#$.####!###$....',
    '..!#$!####!###$...',
    '.$#!##!####!###$..',
    '..##!###$#######$.',
    '...!####!####7##!.',
    '...#$##!7777#77!..',
    '...##$#!7877WK777.',
    '...!###!8777KK777.',
    '...##!#77777Kk777.',
    '...#!#7777777+7z..',
    '....!.8777777778..',
    '........8888888...',
  ]),
  // Three-quarter back (facing up-right): tufts swept up and back, hair hugging the head, the ear
  // and a sliver of cheek on the right.
  ur: hg([
    '.........$........',
    '...$....#$....$...',
    '...#$...##$..#$...',
    '...!#$.####$.##$..',
    '..$!###$####!###..',
    '..#$n###$#####!!#.',
    '.$!n$##$###!###!!.',
    '..#$##$###!###!!#.',
    '..##$###!###!##!#!',
    '..#$###!###!##!77.',
    '..$###!###!#!7877.',
    '...#!###!###!#778.',
    '...##!##!##!##78..',
    '...#!#778#!#......',
    '......888.........',
  ]),
  // Back: the same messy mop seen from behind, jagged tips at the nape.
  up: hg([
    '........#.........',
    '...#....#$....#...',
    '...##...##$..##...',
    '...###.####$.###..',
    '..#$###$####!###..',
    '.##$n###$#####!!#.',
    '.#$n$##$###!###!!.',
    '.#$###$###!###!!#.',
    '#$##$###!###!###!!',
    '.##$###!###!###!!.',
    '.#$###!###!####!!.',
    '..##!###!###!##!..',
    '...##!##!##!##....',
    '.....#!#78#!#.....',
    '........88........',
  ]),
};

type HF = {
  bob: number;
  breath: number;
  liftL: number;
  liftR: number;
  armL: number;
  armR: number;
  nearS: number;
  farS: number;
  nearLift: number;
  farLift: number;
  armDx: number;
  /** Cape flutter phase 0..2. */
  cape: number;
  act: Act;
};
const HF0: HF = {
  bob: 0, breath: 0, liftL: 0, liftR: 0, armL: 0, armR: 0, nearS: 0, farS: 0, nearLift: 0, farLift: 0, armDx: 0, cape: 0, act: 'none',
};
const hf = (o: Partial<HF>): HF => ({ ...HF0, ...o });

/** 6-step walk: contact, down, pass, contact, down, pass (1 px bob on the down steps). */
const HERO_WALK: readonly HF[] = [
  hf({ liftR: 1, armL: -1, armR: 1, nearS: 1, farS: -1, armDx: -2, cape: 0 }),
  hf({ bob: 1, armL: -1, armR: 1, nearS: 1, farS: -1, armDx: -1, cape: 1 }),
  hf({ liftR: 1, farLift: 1, cape: 2 }),
  hf({ liftL: 1, armL: 1, armR: -1, nearS: -1, farS: 1, armDx: 2, cape: 0 }),
  hf({ bob: 1, armL: 1, armR: -1, nearS: -1, farS: 1, armDx: 1, cape: 1 }),
  hf({ liftL: 1, nearLift: 1, cape: 2 }),
];
const HERO_IDLE: readonly HF[] = [hf({}), hf({ breath: 1, cape: 1 })];

/** Chunky yellow rain boot, 4 wide x 3 tall from the cuff row; `toe` adds a toe cap (+1 right, -1 left). */
function boot(b: Buf, x0: number, top: number, toe = 0, dark = false) {
  const [d, m, l] = BOOT;
  row(b, top, x0, x0 + 3, dark ? m : l), set(b, x0 + 3, top, m);
  row(b, top + 1, x0, x0 + 3, m), set(b, x0, top + 1, dark ? m : l), set(b, x0 + 3, top + 1, d);
  row(b, top + 2, x0, x0 + 3, d);
  if (toe > 0) set(b, x0 + 4, top + 1, m), set(b, x0 + 4, top + 2, d);
  if (toe < 0) set(b, x0 - 1, top + 1, l), set(b, x0 - 1, top + 2, d);
}

/** Front / three-quarter-front / back / three-quarter-back body. */
function heroFB(b: Buf, view: HView, f: HF, tY: number) {
  const front = view === 'down' || view === 'dr';
  const ride = f.act === 'ride';
  const s = view === 'dr' ? 1 : view === 'ur' ? -1 : 0;
  const pY = tY + 3; // shorts top
  const [sd, sm, sl] = SHIRT;
  const [pd, pm, pl] = SHORTS;

  // Cape behind (front views): red edges flare past the arms; lining shows between the legs.
  if (front) {
    const hem = ride ? tY + 4 : tY + 5 + (f.cape === 2 ? 1 : 0);
    for (let y = tY + 1; y <= hem; y++) {
      const i = y - tY;
      let x0 = i === 1 ? 4 : 3;
      let x1 = i === 1 ? 15 : 16;
      if (i >= 3 && f.cape === 1) x0--, x1++;
      if (i >= 3 && f.cape === 2) x1++;
      if (view === 'dr') x0 = Math.max(1, x0 - (i >= 2 ? 1 + Math.min(1, i - 2) : 0)), x1 = Math.min(x1, 15);
      if (y > tY + 5) x0 += 1, x1 -= 2;
      row(b, y, x0, x1, CAPE.deep);
      set(b, x0, y, CAPE.mid), set(b, x0 + 1, y, CAPE.dark), set(b, x1, y, CAPE.dark);
      if (view === 'dr') set(b, x0 + 1, y, CAPE.mid), set(b, x0 + 2, y, CAPE.dark);
      if (i === 1 || i === 2) set(b, x0, y, CAPE.lit);
    }
  }

  // Legs + boots.
  if (ride) {
    // Astride: thighs out to the sides, shins and boots hanging down the flanks.
    for (const [x, lit] of [[3, true], [14, false]] as const) {
      set(b, x + 1, pY + 2, lit ? '7' : '8'), set(b, x + 2, pY + 2, '8');
      boot(b, x, pY + 3, 0, !lit);
      set(b, x + 3, pY + 3, null), set(b, x + 3, pY + 4, null), set(b, x + 3, pY + 5, null);
    }
  } else {
    const toe = view === 'dr' ? 1 : 0;
    const leg = (x0: number, lift: number, lit: boolean) => {
      const top = HFY - 2 - lift;
      for (let y = pY + 2; y < top; y++) set(b, lit ? x0 + 2 : x0, y, '7'), set(b, lit ? x0 + 3 : x0 + 1, y, '8');
      boot(b, x0, top, front ? toe : 0, !lit);
    };
    leg(5 + (view === 'dr' ? 1 : 0), f.liftL, true);
    leg(11, f.liftR, false);
  }

  // Shorts.
  if (ride) {
    row(b, pY, 6, 13, pm), set(b, 6, pY, pl), set(b, 13, pY, pd);
    row(b, pY + 1, 4, 15, pm), row(b, pY + 1, 4, 6, pl), set(b, 15, pY + 1, pd), row(b, pY + 1, 9, 10, pd);
  } else {
    row(b, pY, 6, 13, pm), set(b, 6, pY, pl), set(b, 13, pY, pd);
    row(b, pY + 1, 6, 13, pm), set(b, 6, pY + 1, pl), set(b, 13, pY + 1, pd);
    if (front) set(b, 9 + s, pY + 1, pd), set(b, 10 + s, pY + 1, pd);
    else set(b, 9 + s, pY + 1, pd);
  }

  // Shirt: loose cream tee with soft folds.
  row(b, tY, 7, 12, sm);
  row(b, tY + 1, 6, 13, sm), set(b, 6, tY + 1, sl), set(b, 7, tY + 1, sl), set(b, 13, tY + 1, sd);
  row(b, tY + 2, 6, 13, sm), set(b, 6, tY + 2, sl), set(b, 13, tY + 2, sd);
  set(b, 8 + s, tY + 2, sd), set(b, 11 + s, tY + 2, sd);
  if (front) {
    // Amber pendant on a cord.
    set(b, 9 + s, tY + 1, '5'), set(b, 9 + s, tY + 2, '*');
  }

  // Back views: the cape covers the back and flutters at the hem.
  if (!front) {
    const hem = ride ? pY + 1 : pY + 2 + (f.cape === 2 ? 1 : 0);
    for (let y = tY; y <= hem; y++) {
      const i = y - tY;
      let x0 = i === 0 ? 6 : i === 1 ? 5 : 4;
      let x1 = i === 0 ? 13 : i === 1 ? 14 : 15;
      if (i >= 3) {
        if (f.cape === 1) x0--, x1--;
        if (f.cape === 2) x1++;
        if (!ride && i >= 4) x0--, x1++;
      }
      if (view === 'ur') x0 += s - (i >= 3 ? 1 : 0), x1 += s;
      if (y === hem && f.cape === 2) x0 += 2;
      row(b, y, x0, x1, CAPE.mid);
      set(b, x0, y, CAPE.lit), set(b, x1, y, CAPE.dark);
      if (i <= 1) set(b, x0 + 1, y, CAPE.lit);
      // Folds.
      if (i >= 2) set(b, 8 + s + (i >= 4 ? f.cape % 2 : 0), y, CAPE.dark), set(b, 12 + s - (i >= 4 ? (f.cape === 2 ? 1 : 0) : 0), y, CAPE.dark);
      if (i >= 3) set(b, x1 - 1, y, CAPE.dark);
      if (y === hem) for (let x = x0; x <= x1; x++) if ((x + f.cape) % 3 === 0) set(b, x, y, CAPE.deep);
    }
  }

  // Arms: short cream sleeve, hand.
  const arm = (x0: number, off: number, lit: boolean, slim = false) => {
    const hand = tY + 2 + off;
    for (let y = tY; y < hand; y++) {
      if (slim) set(b, x0 + (lit ? 1 : 0), y, sd);
      else set(b, x0, y, lit ? sl : sm), set(b, x0 + 1, y, sd);
    }
    if (slim) set(b, x0 + (lit ? 1 : 0), hand, '8');
    else set(b, x0, hand, lit ? '7' : '7'), set(b, x0 + 1, hand, '8');
  };
  const rod = f.act.startsWith('rod');
  const raised = f.act === 'wave' || f.act === 'rodBack' || f.act === 'rodUp' || (f.act === 'reach' && view === 'up');
  if (view === 'ur') {
    // Far (left) arm mostly hidden behind the cape; a hand peeks out.
    set(b, 3, tY + 2 + f.armL, '8');
  } else arm(4, ride ? 0 : f.armL, true, false);
  if (raised) {
    // Drawn after the head (see paintHero).
  } else if ((f.act === 'reach' || rod) && view === 'down') {
    row(b, tY + 1, 14, 15, sm), set(b, 15, tY + 1, sd), set(b, 14, tY, sm);
    set(b, 16, tY + 1, '7'), set(b, 16, tY + 2, '8'), set(b, 17, tY + 1, '8');
  } else if (view === 'dr') arm(14, ride ? 0 : f.armR, false, true);
  else arm(14, ride ? 0 : f.armR, false, false);

  // Scarf-cape knot at the neck.
  if (front) {
    row(b, tY, 7 + s, 12 + s, CAPE.mid), set(b, 7 + s, tY, CAPE.lit), set(b, 12 + s, tY, CAPE.dark);
    // Knot on the right shoulder with two little tails that flick with the step.
    set(b, 11 + s, tY, CAPE.dark), set(b, 12 + s, tY, CAPE.mid), set(b, 13 + s, tY, CAPE.dark);
    set(b, 12 + s, tY + 1, CAPE.mid), set(b, 13 + s, tY + 1, CAPE.dark);
    set(b, 12 + s + (f.cape === 1 ? 1 : 0), tY + 2, CAPE.dark);
  }
}

/** Side body, facing right. */
function heroSide(b: Buf, f: HF, tY: number) {
  const ride = f.act === 'ride';
  const pY = tY + 3;
  const [sd, sm, sl] = SHIRT;
  const [pd, pm, pl] = SHORTS;

  // Cape trailing behind (left): longer, higher and wavier when moving.
  const blow = ride ? 2 : f.cape;
  const rowsN = ride ? 6 : 6 + (f.cape === 2 ? 1 : 0);
  for (let i = 0; i < rowsN; i++) {
    const y = tY + i;
    let back = [1, 2, 3, 4, 4, 5, 5][i];
    if (blow === 1 && i >= 2) back += 1;
    if (blow === 2 && i >= 3) back += i >= 5 ? 2 : 1;
    if (ride && i >= 2) back += 1;
    const x0 = 7 - back;
    const x1 = 7;
    if (i === rowsN - 1 && blow !== 0) {
      // Ragged trailing hem.
      row(b, y, x0, x0 + 2, CAPE.dark);
      continue;
    }
    row(b, y, x0, x1, CAPE.mid);
    set(b, x0, y, i < 2 ? CAPE.lit : CAPE.mid), set(b, x1, y, CAPE.deep);
    if (i <= 1) set(b, x0 + 1, y, CAPE.lit);
    if (i >= 2) set(b, x0 + 2, y, CAPE.dark);
    if (i === rowsN - 1) row(b, y, x0, x1 - 1, CAPE.dark);
  }

  if (ride) {
    // Thigh forward, shin down the flank, boot.
    row(b, pY + 1, 8, 13, pm), set(b, 8, pY + 1, pl), set(b, 13, pY + 1, pd);
    set(b, 12, pY + 2, '7'), set(b, 13, pY + 2, '8');
    boot(b, 11, pY + 3, 1);
    set(b, 11, pY + 5, null), set(b, 12, pY + 5, null), set(b, 13, pY + 5, null), set(b, 14, pY + 5, null), set(b, 15, pY + 5, null);
  } else {
    const legSide = (x0: number, st: number, lift: number, near: boolean) => {
      const top = HFY - 2 - lift;
      const o = st;
      for (let y = pY + 2; y < top; y++) set(b, x0 + o, y, near ? '7' : '8'), set(b, x0 + o + 1, y, '8');
      const bx = x0 - 1 + st * 2;
      boot(b, bx, top, 1, !near);
    };
    legSide(9, f.farS, f.farLift, false);
    legSide(8, f.nearS, f.nearLift, true);
  }

  // Shorts.
  row(b, pY, 7, 12, pm), set(b, 7, pY, pl), set(b, 12, pY, pd);
  if (!ride) row(b, pY + 1, 7, 12, pm), set(b, 7, pY + 1, pl), set(b, 12, pY + 1, pd), set(b, 10, pY + 1, pd);

  // Shirt.
  row(b, tY, 8, 12, sm);
  row(b, tY + 1, 7, 12, sm), set(b, 7, tY + 1, sl), set(b, 12, tY + 1, sd);
  row(b, tY + 2, 7, 13, sm), set(b, 7, tY + 2, sl), set(b, 13, tY + 2, sd), set(b, 10, tY + 2, sd);
  set(b, 12, tY + 1, '*');

  // Scarf collar and the knot at the throat.
  row(b, tY, 7, 12, CAPE.mid), set(b, 8, tY, CAPE.lit), set(b, 12, tY, CAPE.dark), set(b, 13, tY, CAPE.dark);

  // Near arm.
  const arm = blank(HW, HH);
  if (f.act === 'reach') {
    row(arm, tY + 1, 9, 11, sm), set(arm, 9, tY + 1, sl);
    set(arm, 12, tY + 1, '7'), set(arm, 13, tY + 1, '7'), set(arm, 13, tY + 2, '8');
  } else {
    const dx = ride ? 2 : f.armDx;
    const len = 3;
    for (let i = 0; i < len; i++) {
      const x = 9 + Math.round((dx * i) / (len - 1));
      const y = tY + i;
      if (i < len - 1) set(arm, x, y, sl), set(arm, x + 1, y, sm);
      else set(arm, x, y, '7'), set(arm, x + 1, y, '8');
    }
  }
  stamp(b, arm, sd, true);
}

function paintHero(view: HView, f: HF): Buf {
  const b = blank(HW, HH);
  const hy = 8 + f.bob + f.breath;
  const tY = 20 + f.bob;
  if (view === 'side') heroSide(b, f, tY);
  else heroFB(b, view, f, tY);

  const head = blank(HW, HH);
  HERO_HEAD[view].forEach((r, i) => {
    for (let x = 0; x < 18; x++) if (r[x] !== '.') set(head, x + 1, hy - 3 + i, HERO_HAIR[r[x]] ?? r[x]);
  });
  stamp(b, head);

  if (f.act === 'rodBack' || f.act === 'rodUp' || (f.act === 'reach' && view === 'up')) {
    // Arm raised beside the head.
    const a = blank(HW, HH);
    for (let y = tY - 3; y <= tY; y++) set(a, 17, y, y < tY - 1 ? 'I' : 'i'), set(a, 18, y, 't');
    set(a, 17, tY - 4, '7'), set(a, 18, tY - 4, '8'), set(a, 17, tY - 5, '7');
    stamp(b, a, 'K');
  }
  if (f.act === 'wave') {
    // Waving: the far arm is up beside the head; armR picks which of the two hand tilts.
    const a = blank(HW, HH);
    const o = f.armR ? 1 : 0;
    for (let y = tY - 3; y <= tY; y++) set(a, 17, y, y < tY - 1 ? 'I' : 'i'), set(a, 18, y, 't');
    set(a, 17 + o, tY - 4, '7'), set(a, 18 + o, tY - 4, '8'), set(a, 17 + o, tY - 5, '7'), set(a, 18 + o, tY - 5, '8');
    stamp(b, a, 'K');
  }
  outline(b);
  return b;
}

const HERO_VIEW: Record<Dir8, [HView, boolean]> = {
  down: ['down', false],
  up: ['up', false],
  right: ['side', false],
  left: ['side', true],
  downRight: ['dr', false],
  downLeft: ['dr', true],
  upRight: ['ur', false],
  upLeft: ['ur', true],
};

/** Bresenham line into a buffer. */
function line(b: Buf, x0: number, y0: number, x1: number, y1: number, ch: (i: number, n: number) => string) {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  const n = Math.max(dx, -dy);
  for (let i = 0; ; i++) {
    set(b, x0, y0, ch(i, n));
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) (err += dy), (x0 += sx);
    if (e2 <= dx) (err += dx), (y0 += sy);
  }
}

/**
 * Fishing frames: the hero (facing down) on a larger 36x40 canvas with room for a little rod.
 * In the hold pose the rod tip sits at feet + (6, -16), where the engine starts the line.
 */
const FW = 36;
const FH = 40;
const FOX = 6;
const FOY = 4;
function paintFish(act: Act): Buf {
  const body = paintHero('down', hf({ act }));
  const b = blank(FW, FH);
  for (let y = 0; y < HH; y++) for (let x = 0; x < HW; x++) if (body[y][x] !== null) set(b, x + FOX, y + FOY, body[y][x]);
  const tY = 20 + FOY;
  const rod = (i: number, n: number) => (i < 2 ? 'D' : i < n * 0.6 ? 'l' : 'L');
  if (act === 'rodBack' || act === 'rodUp') {
    // Hand raised beside the head at (FOX + 17, tY - 5).
    const hx = FOX + 17;
    const hy = tY - 5;
    if (act === 'rodBack') line(b, hx, hy - 1, hx - 9, hy - 12, rod);
    else line(b, hx, hy - 1, hx + 3, hy - 15, rod);
  } else if (act === 'rodHold') {
    // Rod held up beside the head, bending under the line; its tip sits at feet + (6, -16), where
    // the engine starts the line. Outlined where it crosses open ground so it reads on any tile.
    const r = blank(FW, FH);
    const pts: readonly (readonly [number, number, string])[] = [
      [17, 20, 'D'], [18, 19, 'D'], [18, 18, 'l'], [19, 17, 'l'], [19, 16, 'l'], [19, 15, 'L'], [19, 14, 'L'], [18, 13, 'L'], [17, 12, 'L'], [16, 12, 'L'],
    ];
    for (const [x, y, c] of pts) set(r, x + FOX, y + FOY, c);
    for (let y = 0; y < FH; y++)
      for (let x = 0; x < FW; x++) if (r[y][x] === null && b[y][x] === null && near4(r, x, y)) b[y][x] = 'K';
    stamp(b, r);
  } else {
    const hx = FOX + 17;
    const hy = tY + 1;
    const tip: [number, number] = act === 'rodFwd' ? [hx + 9, hy + 3] : [hx + 10, hy + 7];
    line(b, hx, hy, tip[0], tip[1], rod);
    if (act === 'rodOut') {
      set(b, tip[0] + 1, tip[1] + 1, 'M'), set(b, tip[0] + 1, tip[1] + 3, 'M'), set(b, tip[0] + 2, tip[1] + 5, 'M');
    }
  }
  return b;
}

/** The player hero: chibi kid adventurer with a red cape. Idle 2 / walk 6 per 8 directions. */
export function hero(): HeroSprites {
  const make = (view: HView, mirror: boolean, f: HF, name: string, ax = HW / 2, ay = HFY): Anchored =>
    at(compile(toGrid(paintHero(view, f), mirror), name), mirror ? HW - ax : ax, ay);
  const idle = {} as Record<Dir8, readonly Anchored[]>;
  const walk = {} as Record<Dir8, readonly Anchored[]>;
  for (const d of Object.keys(HERO_VIEW) as Dir8[]) {
    const [view, mirror] = HERO_VIEW[d];
    idle[d] = HERO_IDLE.map((f, i) => make(view, mirror, f, `hero-idle-${d}-${i}`));
    walk[d] = HERO_WALK.map((f, i) => make(view, mirror, f, `hero-walk-${d}-${i}`));
  }
  const four: Dir[] = ['down', 'up', 'left', 'right'];
  const interact = {} as Record<Dir, Anchored>;
  const ride = {} as Record<Dir, Anchored>;
  for (const d of four) {
    const [view, mirror] = HERO_VIEW[d];
    interact[d] = make(view, mirror, hf({ act: 'reach' }), `hero-reach-${d}`);
    // Ride: anchor = the seat (bottom of the shorts), so the rider sits at mount feet + saddle.
    ride[d] = make(view, mirror, hf({ act: 'ride' }), `hero-ride-${d}`, view === 'side' ? 9 : HW / 2, 24);
  }
  const wave = [0, 1].map((i) => make('down', false, hf({ act: 'wave', armR: i, cape: i }), `hero-wave-${i}`));
  const fishA = (act: Act, name: string) => at(compile(toGrid(paintFish(act), false), name), FOX + HW / 2, FOY + HFY);
  return {
    idle,
    walk,
    interact,
    fish: {
      cast: [fishA('rodBack', 'hero-cast-0'), fishA('rodUp', 'hero-cast-1'), fishA('rodFwd', 'hero-cast-2'), fishA('rodOut', 'hero-cast-3')],
      hold: fishA('rodHold', 'hero-fish-hold'),
    },
    ride,
    wave,
  };
}

// ================================================================ mounts

/**
 * Rideable mounts, 4 directions x 4-frame trot. Each frame is anchored at the feet (ground
 * centre); the rider (`hero().ride[dir]`, anchored at the seat) is drawn on top at
 * mount feet + `saddle[dir]` (so `saddle.y` is negative). The saddle line never bobs, so the
 * rider stays seated; legs, head, tail and wings carry the motion.
 */

/** Filled ellipse shaded from the top-left (ramp dark, mid, light). */
function ell(b: Buf, cx: number, cy: number, rx: number, ry: number, r: R3) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const nx = (x + 0.5 - cx) / rx;
      const ny = (y + 0.5 - cy) / ry;
      if (nx * nx + ny * ny > 1) continue;
      const s = (nx + ny) * 0.7;
      set(b, x, y, s < -0.5 ? r[2] : s > 0.42 ? r[0] : r[1]);
    }
}

/** Filled triangle (pixel centres). */
function tri(b: Buf, p: readonly (readonly [number, number])[], ch: (x: number, y: number) => string) {
  const [[ax, ay], [bx, by], [cx, cy]] = p;
  const x0 = Math.floor(Math.min(ax, bx, cx));
  const x1 = Math.ceil(Math.max(ax, bx, cx));
  const y0 = Math.floor(Math.min(ay, by, cy));
  const y1 = Math.ceil(Math.max(ay, by, cy));
  const e = (px: number, py: number, qx: number, qy: number, x: number, y: number) => (qx - px) * (y - py) - (qy - py) * (x - px);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const X = x + 0.5;
      const Y = y + 0.5;
      const d1 = e(ax, ay, bx, by, X, Y);
      const d2 = e(bx, by, cx, cy, X, Y);
      const d3 = e(cx, cy, ax, ay, X, Y);
      const neg = d1 < 0 || d2 < 0 || d3 < 0;
      const pos = d1 > 0 || d2 > 0 || d3 > 0;
      if (!(neg && pos)) set(b, x, y, ch(x, y));
    }
}

/** A leg from `top` to the ground row `fy`, leaning `dx` at the foot, raised by `lift`. */
function mleg(b: Buf, x0: number, top: number, fy: number, w: number, dx: number, lift: number, col: string, shade: string, sock: string | null, foot: string) {
  const bot = fy - lift;
  const len = Math.max(1, bot - top);
  for (let y = top; y <= bot; y++) {
    const o = Math.round((dx * (y - top)) / len);
    const ch = y === bot ? foot : sock && y === bot - 1 ? sock : col;
    row(b, y, x0 + o, x0 + o + w - 1, ch);
    if (y < bot - (sock ? 1 : 0)) set(b, x0 + o + w - 1, y, shade);
  }
}

type MView = 'down' | 'up' | 'side';
/** Trot: legs in diagonal pairs (A = near-front + far-back). [dxA, liftA, dxB, liftB, headBob, swish] */
const TROT: readonly (readonly [number, number, number, number, number, number])[] = [
  [1, 1, -1, 0, 0, 1],
  [0, 0, 0, 0, 1, 0],
  [-1, 0, 1, 1, 0, -1],
  [0, 0, 0, 0, 1, 0],
];

const PONY: R3 = ['d', 'D', 'l'];
const MANE: R3 = ['t', 'i', 'I'];

function paintPony(view: MView, t: number): { b: Buf; ax: number; ay: number; seat: [number, number] } {
  const [dA, lA, dB, lB, hb, sw] = TROT[t];
  if (view === 'side') {
    const b = blank(34, 28);
    const fy = 25;
    // Tail.
    for (let y = 11; y <= 21; y++) {
      const k = Math.round((y - 11) / 3) + (y > 15 ? sw : 0);
      row(b, y, 6 - k, 8 - k, 'i'), set(b, 6 - k, y, 'I'), set(b, 8 - k, y, 't');
    }
    // Far legs (darker).
    mleg(b, 12, 18, fy, 2, dA, lA, 'd', 'k', 't', 'k');
    mleg(b, 22, 18, fy, 2, dB, lB, 'd', 'k', 't', 'k');
    ell(b, 16, 15, 8.6, 4.6, PONY);
    row(b, 19, 12, 21, 'd');
    // Near legs.
    mleg(b, 10, 18, fy, 2, dB, lB, 'D', 'd', 'i', 'k');
    mleg(b, 20, 18, fy, 2, dA, lA, 'D', 'd', 'i', 'k');
    // Neck, head, muzzle, ear, eye.
    for (let y = 6 + hb; y <= 14; y++) {
      const cx = 21 + Math.round(((14 - y) * 4) / 8);
      row(b, y, cx - 1, cx + 2, 'D'), set(b, cx + 2, y, 'd'), set(b, cx - 1, y, 'l');
    }
    ell(b, 27.5, 7.5 + hb, 3.6, 2.8, PONY);
    ell(b, 30.5, 9 + hb, 2, 1.8, ['D', 'l', 'L']);
    set(b, 31, 9 + hb, 'd');
    set(b, 25, 3 + hb, 'D'), set(b, 25, 4 + hb, 'D'), set(b, 26, 4 + hb, 'l'), set(b, 26, 3 + hb, 'd');
    set(b, 27, 6 + hb, 'K'), set(b, 27, 7 + hb, 'K'), set(b, 28, 6 + hb, 'W');
    set(b, 28, 9 + hb, '+');
    // Cream mane along the neck and a forelock.
    for (let y = 4 + hb; y <= 12; y++) {
      const cx = 21 + Math.round(((14 - y) * 4) / 8);
      set(b, cx - 2, y, y % 2 ? 'i' : 'I'), set(b, cx - 1, y, 'i');
    }
    row(b, 4 + hb, 27, 28, 'I'), set(b, 29, 5 + hb, 'i');
    // Saddle on a teal blanket.
    row(b, 12, 12, 19, 'U'), row(b, 13, 12, 19, 'T'), set(b, 12, 12, 'V');
    row(b, 10, 13, 18, 'D'), row(b, 11, 13, 18, 'd'), row(b, 10, 13, 14, 'l'), set(b, 18, 9, 'D'), set(b, 13, 9, 'D');
    set(b, 16, 13, 'm'), set(b, 16, 14, 'N');
    outline(b);
    return { b, ax: 17, ay: fy, seat: [16, 11] };
  }
  const b = blank(24, 30);
  const fy = 27;
  if (view === 'down') {
    // Back legs peek behind, then the body (back seen from above), chest, front legs, head.
    mleg(b, 6, 17, fy - 1, 2, 0, lB, 'd', 'k', 't', 'k');
    mleg(b, 16, 17, fy - 1, 2, 0, lA, 'd', 'k', 't', 'k');
    ell(b, 12, 12, 7, 5.5, PONY);
    ell(b, 12, 18, 4.6, 2.6, PONY);
    mleg(b, 8, 19, fy, 2, 0, lA, 'D', 'd', 'i', 'k');
    mleg(b, 14, 19, fy, 2, 0, lB, 'D', 'd', 'i', 'k');
    // Saddle + blanket hanging on the flanks.
    for (let y = 9; y <= 13; y++) set(b, 5, y, 'U'), set(b, 6, y, 'T'), set(b, 18, y, 'T'), set(b, 17, y, 'T');
    row(b, 7, 8, 15, 'D'), row(b, 8, 7, 16, 'D'), row(b, 9, 7, 16, 'd'), row(b, 7, 8, 10, 'l'), row(b, 6, 9, 14, 'D');
    // Head toward the viewer.
    ell(b, 12, 15 + hb, 3.3, 4.6, PONY);
    ell(b, 12, 19 + hb, 2.7, 1.9, ['D', 'l', 'L']);
    set(b, 11, 19 + hb, 'd'), set(b, 13, 19 + hb, 'd');
    set(b, 10, 14 + hb, 'K'), set(b, 10, 15 + hb, 'K'), set(b, 14, 14 + hb, 'K'), set(b, 14, 15 + hb, 'K');
    set(b, 9, 16 + hb, '+'), set(b, 15, 16 + hb, '+');
    set(b, 9, 10 + hb, 'D'), set(b, 9, 9 + hb, 'd'), set(b, 15, 10 + hb, 'D'), set(b, 15, 9 + hb, 'd');
    row(b, 11 + hb, 11, 13, 'I'), set(b, 12, 12 + hb, 'i'), set(b, 11, 12 + hb, 't');
    outline(b);
    return { b, ax: 12, ay: fy, seat: [12, 9] };
  }
  // up: rump toward the viewer, head far away at the top.
  ell(b, 12, 6 + hb, 3, 3, PONY);
  set(b, 10, 2 + hb, 'D'), set(b, 10, 3 + hb, 'D'), set(b, 14, 2 + hb, 'D'), set(b, 14, 3 + hb, 'd');
  rect(b, 10, 7, 5, 4, 'D'), set(b, 14, 8, 'd'), set(b, 14, 9, 'd');
  for (let y = 4 + hb; y <= 10; y++) set(b, 12, y, 'i'), set(b, 11, y, y % 2 ? 'I' : 'i');
  mleg(b, 9, 19, fy - 1, 2, 0, lA, 'd', 'k', 't', 'k');
  mleg(b, 14, 19, fy - 1, 2, 0, lB, 'd', 'k', 't', 'k');
  ell(b, 12, 14, 7, 6, PONY);
  mleg(b, 6, 19, fy, 2, 0, lB, 'D', 'd', 'i', 'k');
  mleg(b, 16, 19, fy, 2, 0, lA, 'D', 'd', 'i', 'k');
  row(b, 9, 8, 15, 'D'), row(b, 10, 7, 16, 'D'), row(b, 11, 7, 16, 'd'), row(b, 9, 8, 10, 'l');
  for (let y = 10; y <= 14; y++) set(b, 5, y, 'U'), set(b, 18, y, 'T');
  // Tail swishing down the middle.
  for (let y = 14; y <= 23; y++) {
    const k = y > 17 ? sw : 0;
    row(b, y, 11 + k, 13 + k, 'i'), set(b, 11 + k, y, 'I'), set(b, 13 + k, y, 't');
  }
  outline(b);
  return { b, ax: 12, ay: fy, seat: [12, 10] };
}

const DRAGON: R3 = ['T', 'U', 'V'];
const BELLY: R3 = ['t', 'i', 'I'];
const wingCh = (bx: number, by: number) => (x: number, y: number) =>
  Math.abs(x - bx) + Math.abs(y - by) < 3 ? 'Y' : (x + y) % 4 === 0 ? '%' : 'X';

function paintDragon(view: MView, t: number): { b: Buf; ax: number; ay: number; seat: [number, number] } {
  const [dA, lA, dB, lB, hb, sw] = TROT[t];
  const wf = [0, -1, -2, -1][t];
  if (view === 'side') {
    const b = blank(36, 30);
    const fy = 26;
    // Tail: tapering curve with a spade tip.
    for (let k = 0; k <= 7; k++) {
      const x = 10 - k * 1.2;
      const y = 18 - k * 0.9 + (sw * k) / 7;
      ell(b, x, y, Math.max(0.9, 2.4 - k * 0.22), Math.max(0.9, 2.2 - k * 0.2), DRAGON);
    }
    const tx = 1;
    const ty = Math.round(11 + sw);
    set(b, tx, ty, 'U'), set(b, tx + 1, ty - 1, 'V'), set(b, tx + 1, ty, 'U'), set(b, tx + 1, ty + 1, 'T'), set(b, tx, ty - 1, 'V'), set(b, tx + 2, ty, 'U');
    // Far wing (behind), far legs.
    tri(b, [[16, 12], [12, 3 + wf], [20, 6 + wf]], wingCh(15, 7));
    mleg(b, 12, 20, fy, 3, dA, lA, 'T', 'T', null, 'i');
    mleg(b, 20, 20, fy, 3, dB, lB, 'T', 'T', null, 'i');
    // Body with a cream belly.
    ell(b, 16, 17, 7.6, 5, DRAGON);
    for (let y = 18; y <= 22; y++)
      for (let x = 9; x <= 23; x++) if (b[y][x] !== null && (x - 16) ** 2 / 56 + (y - 17) ** 2 / 25 <= 1 && y >= 19) set(b, x, y, y % 2 ? 'i' : 'I');
    // Near legs (stubby, cream claws).
    mleg(b, 10, 20, fy, 3, dB, lB, 'U', 'T', null, 'I');
    mleg(b, 19, 20, fy, 3, dA, lA, 'U', 'T', null, 'I');
    // Neck and big round head.
    for (let y = 10 + hb; y <= 16; y++) {
      const cx = 21 + Math.round(((16 - y) * 4) / 6);
      row(b, y, cx - 1, cx + 2, 'U'), set(b, cx + 2, y, 'i'), set(b, cx - 1, y, 'V');
    }
    ell(b, 27, 8 + hb, 4.6, 4, DRAGON);
    ell(b, 31, 10 + hb, 2.6, 2, ['U', 'V', 'V']);
    row(b, 12 + hb, 26, 32, 'i'), row(b, 11 + hb, 29, 32, 'V');
    row(b, 11 + hb, 30, 32, 'T');
    set(b, 33, 9 + hb, 'T');
    // Eye (big, friendly), blush, horns, little spines.
    set(b, 27, 7 + hb, 'K'), set(b, 28, 7 + hb, 'K'), set(b, 27, 8 + hb, 'K'), set(b, 28, 8 + hb, 'K'), set(b, 27, 7 + hb, 'W');
    set(b, 29, 10 + hb, '+');
    set(b, 25, 4 + hb, '5'), set(b, 24, 3 + hb, '5'), set(b, 23, 2 + hb, '6');
    set(b, 27, 3 + hb, '5'), set(b, 27, 2 + hb, '6');
    set(b, 21, 9 + hb, '5'), set(b, 20, 11, '5');
    // Saddle (red blanket) and the near wing folded up behind it.
    row(b, 13, 13, 20, '3'), row(b, 14, 13, 20, '4'), set(b, 13, 14, '3');
    row(b, 11, 14, 19, 'D'), row(b, 12, 14, 19, 'd'), row(b, 11, 14, 15, 'l'), set(b, 19, 10, 'D'), set(b, 14, 10, 'D');
    tri(b, [[14, 13], [8, 5 + wf], [13, 4 + wf]], wingCh(13, 6));
    line(b, 14, 13, 9, 5 + wf, () => 'T');
    outline(b);
    return { b, ax: 18, ay: fy, seat: [17, 12] };
  }
  const b = blank(30, 30);
  const fy = 27;
  if (view === 'down') {
    // Wings spread behind, body, legs, then the big friendly face.
    tri(b, [[10, 13], [1, 4 + wf], [3, 15]], wingCh(6, 8));
    tri(b, [[19, 13], [28, 4 + wf], [26, 15]], wingCh(23, 8));
    line(b, 10, 13, 1, 4 + wf, () => 'T'), line(b, 19, 13, 28, 4 + wf, () => 'T');
    ell(b, 15, 13, 7, 5.6, DRAGON);
    mleg(b, 9, 19, fy - 1, 3, 0, lB, 'T', 'T', null, 'i');
    mleg(b, 18, 19, fy - 1, 3, 0, lA, 'T', 'T', null, 'i');
    ell(b, 15, 20, 5, 3, BELLY);
    mleg(b, 10, 21, fy, 3, 0, lA, 'U', 'T', null, 'I');
    mleg(b, 17, 21, fy, 3, 0, lB, 'U', 'T', null, 'I');
    row(b, 7, 11, 18, 'D'), row(b, 8, 10, 19, 'D'), row(b, 9, 10, 19, 'd'), row(b, 7, 11, 13, 'l');
    for (let y = 9; y <= 12; y++) set(b, 8, y, '3'), set(b, 21, y, '3');
    ell(b, 15, 16 + hb, 5.6, 4.6, DRAGON);
    ell(b, 15, 19 + hb, 3.2, 2, ['U', 'V', 'V']);
    set(b, 14, 19 + hb, 'T'), set(b, 16, 19 + hb, 'T');
    for (const ex of [12, 17]) {
      set(b, ex, 15 + hb, 'K'), set(b, ex + 1, 15 + hb, 'K'), set(b, ex, 16 + hb, 'K'), set(b, ex + 1, 16 + hb, 'K'), set(b, ex, 15 + hb, 'W');
    }
    set(b, 11, 18 + hb, '+'), set(b, 19, 18 + hb, '+');
    set(b, 11, 12 + hb, '5'), set(b, 10, 11 + hb, '6'), set(b, 18, 12 + hb, '5'), set(b, 19, 11 + hb, '6');
    outline(b);
    return { b, ax: 15, ay: fy, seat: [15, 9] };
  }
  // up
  ell(b, 15, 6 + hb, 4, 3.4, DRAGON);
  set(b, 12, 3 + hb, '5'), set(b, 11, 2 + hb, '6'), set(b, 18, 3 + hb, '5'), set(b, 19, 2 + hb, '6');
  rect(b, 13, 8, 5, 4, 'U'), set(b, 17, 9, 'T'), set(b, 17, 10, 'T'), set(b, 15, 9, '5');
  tri(b, [[10, 13], [1, 4 + wf], [3, 15]], wingCh(6, 8));
  tri(b, [[19, 13], [28, 4 + wf], [26, 15]], wingCh(23, 8));
  line(b, 10, 13, 1, 4 + wf, () => 'T'), line(b, 19, 13, 28, 4 + wf, () => 'T');
  ell(b, 15, 15, 7, 6, DRAGON);
  mleg(b, 8, 20, fy, 3, 0, lB, 'U', 'T', null, 'I');
  mleg(b, 19, 20, fy, 3, 0, lA, 'U', 'T', null, 'I');
  row(b, 9, 11, 18, 'D'), row(b, 10, 10, 19, 'D'), row(b, 11, 10, 19, 'd'), row(b, 9, 11, 13, 'l');
  for (let y = 11; y <= 14; y++) set(b, 8, y, '3'), set(b, 21, y, '3');
  for (let y = 17; y <= 25; y++) {
    const k = y > 20 ? sw : 0;
    const w = y < 21 ? 1 : 0;
    row(b, y, 14 + k - w, 16 + k + w, 'U'), set(b, 16 + k + w, y, 'T'), set(b, 14 + k - w, y, 'V');
  }
  row(b, 26, 14 + sw, 16 + sw, 'V'), set(b, 15 + sw, 27, 'U');
  for (let y = 13; y <= 18; y += 2) set(b, 15, y, '5');
  outline(b);
  return { b, ax: 15, ay: fy, seat: [15, 10] };
}

/** A rideable mount: a chestnut pony with a cream mane, or a friendly teal dragon. */
export function mount(kind: 'pony' | 'dragon'): MountSprites {
  const paintM = kind === 'pony' ? paintPony : paintDragon;
  const walk = {} as Record<Dir, readonly Anchored[]>;
  const saddle = {} as Record<Dir, { x: number; y: number }>;
  for (const d of ['down', 'up', 'left', 'right'] as Dir[]) {
    const view: MView = d === 'left' || d === 'right' ? 'side' : d;
    const mirror = d === 'left';
    walk[d] = [0, 1, 2, 3].map((t) => {
      const { b, ax, ay, seat } = paintM(view, t);
      const w = b[0].length;
      if (t === 0) saddle[d] = { x: mirror ? ax - seat[0] : seat[0] - ax, y: seat[1] - ay };
      return at(compile(toGrid(b, mirror), `${kind}-${d}-${t}`), mirror ? w - ax : ax, ay);
    });
  }
  return { walk, saddle };
}
