/**
 * Pixel toolkit: one palette, palette-indexed sprite grids, seeded RNG, Bayer dither.
 * Everything in the world is authored in code with these primitives (original art only).
 */

/**
 * Bright town palette (docs/art-bible.md). Hue-shifted ramps, warm dark outlines (never pure black).
 * Only the orchestrator adds colours. Light comes from the top-left; shadows fall down-right.
 */
export const PAL: Readonly<Record<string, string>> = {
  // outlines / darks
  K: '#2b1d14', k: '#4a3020', O: '#33421c',
  // ochre ground (dirt paths)
  u: '#8f5320', v: '#c47c2e', w: '#e39c42', x: '#f3c070',
  // sand
  s: '#b8935f', t: '#dcbc88', y: '#efdcae',
  // grass
  g: '#2e6a2c', G: '#4c9a34', h: '#7bc246', H: '#b6e26c',
  // foliage
  f: '#204a2a', F: '#3a7a36', j: '#5fa642', J: '#9dd25c',
  // blossom: coral and apricot (the ramps named 'pink': Belle, blossom trees, flowers)
  p: '#a2402f', P: '#d97a5c', q: '#f2b195', Q: '#ffe4d4',
  // water
  b: '#1d4c88', B: '#2e84c4', c: '#3ec0d6', C: '#92eaf0', W: '#ffffff',
  // stone
  n: '#585e6c', N: '#8a909a', m: '#bcc2c8', M: '#e8ecf0',
  // straw / thatch
  a: '#7a5822', A: '#b0883a', e: '#d6b25a', E: '#f2da8c',
  // wood
  d: '#5a381c', D: '#8a5a2c', l: '#b67e42', L: '#dcaa68',
  // plaster
  o: '#c4602c', r: '#e88a4a', i: '#f2e2c0', I: '#fff7e2',
  // terracotta roof
  z: '#a3432a', Z: '#d8683e',
  // teal roof / glass
  T: '#1e7676', U: '#2ea89e', V: '#7ed8c8', S: '#b6e4f4',
  // reds / yellows
  '3': '#b8322e', '4': '#ea574a', '5': '#f2c230', '6': '#ffe680',
  // skin / cloth
  '7': '#f4c69c', '8': '#c88a60', '9': '#3a5ea8', '0': '#6a86d8',
  // verdigris (the ramps named 'violet': Prismix roof, a few trees and crystals)
  X: '#1f6f66', Y: '#6cc4b0',
  // iteration 4 additions (orchestrator)
  R: '#d49a6a', '1': '#b07648', '2': '#845333', // warm-brown skin: light, mid, shadow
  '!': '#1c1b22', '#': '#2c2a35', $: '#45414f', // cloth black: dark, mid, light
  '%': '#154a47', // dark verdigris (roof shadows)
  '&': '#bd5734', // mid terracotta (between z and Z)
  '*': '#d68b37', // mid ochre (between v and w)
  '+': '#d9786c', // lip / blush
};

export type Grid = readonly string[];

export type Sprite = {
  readonly canvas: HTMLCanvasElement;
  readonly w: number;
  readonly h: number;
};

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const RGB_CACHE = new Map<string, [number, number, number]>();
export function rgb(ch: string): [number, number, number] {
  let v = RGB_CACHE.get(ch);
  if (!v) {
    const hex = PAL[ch];
    if (!hex) throw new Error(`Unknown palette char "${ch}"`);
    v = hexToRgb(hex);
    RGB_CACHE.set(ch, v);
  }
  return v;
}

/** Compile a palette-indexed grid ('.' = transparent) to an offscreen canvas. */
export function compile(grid: Grid, name = 'sprite'): Sprite {
  const h = grid.length;
  const w = grid[0].length;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    if (grid[y].length !== w) {
      throw new Error(`${name}: row ${y} has width ${grid[y].length}, expected ${w}`);
    }
    for (let x = 0; x < w; x++) {
      const ch = grid[y][x];
      if (ch === '.' || ch === ' ') continue;
      const [r, g, b] = rgb(ch);
      const i = (y * w + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { canvas, w, h };
}

/** Deterministic RNG so baked art is identical on every load. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
] as const;

/** Ordered-dither threshold in (0,1) for a pixel; stable under scrolling when used in layer space. */
export function bayer(x: number, y: number): number {
  return (BAYER4[y & 3][x & 3] + 0.5) / 16;
}

export function fillCh(ctx: CanvasRenderingContext2D, ch: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = PAL[ch];
  ctx.fillRect(x, y, w, h);
}

/** Dithered vertical gradient between a list of palette chars (top to bottom). */
export function ditherBands(
  ctx: CanvasRenderingContext2D,
  stops: readonly string[],
  x: number,
  y: number,
  w: number,
  h: number,
) {
  // Bulk pixel buffer: far cheaper than one fillRect (and fillStyle parse) per pixel.
  const img = ctx.createImageData(w, h);
  const n = stops.length - 1;
  for (let row = 0; row < h; row++) {
    const t = (row / Math.max(1, h - 1)) * n;
    const i = Math.min(n - 1, Math.floor(t));
    const f = t - i;
    for (let col = 0; col < w; col++) {
      const [r, g, bl] = rgb(f > bayer(col, row) ? stops[i + 1] : stops[i]);
      const o = (row * w + col) * 4;
      img.data[o] = r;
      img.data[o + 1] = g;
      img.data[o + 2] = bl;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, x, y);
}

/** Tiny 3x5 bitmap font for in-world labels (original). Rows are 3-bit strings. */
const G = (s: string): readonly string[] => s.split('/');
const FONT: Readonly<Record<string, readonly string[]>> = {
  A: G('010/101/111/101/101'), B: G('110/101/110/101/110'), C: G('011/100/100/100/011'),
  D: G('110/101/101/101/110'), E: G('111/100/110/100/111'), F: G('111/100/110/100/100'),
  G: G('011/100/101/101/011'), H: G('101/101/111/101/101'), I: G('111/010/010/010/111'),
  J: G('001/001/001/101/010'), K: G('101/101/110/101/101'), L: G('100/100/100/100/111'),
  M: G('101/111/111/101/101'), N: G('110/101/101/101/101'), O: G('010/101/101/101/010'),
  P: G('110/101/110/100/100'), Q: G('010/101/101/110/011'), R: G('110/101/110/101/101'),
  S: G('011/100/010/001/110'), T: G('111/010/010/010/010'), U: G('101/101/101/101/111'),
  V: G('101/101/101/101/010'), W: G('101/101/111/111/101'), X: G('101/101/010/101/101'),
  Y: G('101/101/010/010/010'), Z: G('111/001/010/100/111'),
  '0': G('111/101/101/101/111'), '1': G('010/110/010/010/111'), '2': G('110/001/010/100/111'),
  '3': G('110/001/010/001/110'), '4': G('101/101/111/001/001'), '5': G('111/100/110/001/110'),
  '6': G('011/100/111/101/111'), '7': G('111/001/010/010/010'), '8': G('111/101/111/101/111'),
  '9': G('111/101/111/001/110'),
  '.': G('000/000/000/000/010'), '-': G('000/000/111/000/000'), ':': G('000/010/000/010/000'),
  '/': G('001/001/010/100/100'), '&': G('010/101/010/101/011'), "'": G('010/010/000/000/000'),
  '!': G('010/010/010/000/010'), '?': G('110/001/010/000/010'), ' ': G('000/000/000/000/000'),
};

/** Draw text with the 3x5 font (uppercased); 1px gap between glyphs. Returns the drawn width. */
export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, ch: string): number {
  ctx.fillStyle = PAL[ch];
  let cx = x;
  for (const c of text.toUpperCase()) {
    const g = FONT[c];
    if (g) {
      for (let r = 0; r < 5; r++) {
        for (let k = 0; k < 3; k++) if (g[r][k] === '1') ctx.fillRect(cx + k, y + r, 1, 1);
      }
    }
    cx += 4;
  }
  return cx - x - 1;
}

export const textWidth = (text: string) => Math.max(0, text.length * 4 - 1);
