'use client';

import { useEffect, useRef } from 'react';

/**
 * Pixel-art dusk behind "A line I keep": a teal-to-copper sunset sky, icy green mountains with
 * snow caps, pine-dusted foothills and a still lake that mirrors it all.
 *
 * The scene is composed around the text, measured from the DOM: the sky stays dark behind the
 * Urdu line, the peaks rise in the gap between the Urdu and the translations (climbing higher
 * only at the sides, where there is no text), the sun sets in a valley in the middle, and the
 * translations sit over the darkening water. Everything is painted once into two buffers; only
 * stars, clouds, birds, a rare shooting star and the sun's glints on the water move, at 12 fps
 * while the section is on screen. Under reduced motion it is one still frame.
 */

type RGB = [number, number, number];
const rgb = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const pk = (c: RGB) => ((255 << 24) | (Math.round(c[2]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[0])) >>> 0;
const P = (h: string) => pk(rgb(h));
const un = (v: number): RGB => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255];
const lum = (v: number) => {
  const [r, g, b] = un(v);
  return r * 0.3 + g * 0.59 + b * 0.11;
};

const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const th = (x: number, y: number) => (B4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const n1 = (x: number) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash(i, 0.5) * (1 - u) + hash(i + 1, 0.5) * u;
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (t: number) => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};
function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Scene geometry in art pixels. */
type Geo = {
  W: number;
  H: number;
  /** bottom of the Urdu line: the sky above it stays dark */
  uB: number;
  /** shoreline row: mountains stand on it, the lake starts below */
  L: number;
  band: number;
  /** x-range of the Urdu text (padded): peaks stay low here */
  sL: number;
  sR: number;
  /** first row of translation text: the water is calm and dark from here down */
  tT: number;
  /** x-range of the translations: foreground banks only outside it */
  cL: number;
  cR: number;
  sx: number;
  sy: number;
  sr: number;
};

type Cloud = { c: HTMLCanvasElement; x: number; y: number; v: number };
type Star = { x: number; y: number; p: number; s: number; big: boolean };
type Scene = { g: Geo; sky: HTMLCanvasElement; land: HTMLCanvasElement; stars: Star[]; clouds: Cloud[]; seed: number };

function measure(section: HTMLElement, k: number): Geo | null {
  const ur = section.querySelector<HTMLElement>('.pf-quote-ur');
  const tr = section.querySelector<HTMLElement>('.pf-quote-translations');
  const first = section.querySelector<HTMLElement>('.pf-quote-tr');
  if (!ur || !tr) return null;
  const s = section.getBoundingClientRect();
  const u = ur.getBoundingClientRect();
  const t = tr.getBoundingClientRect();
  const fs = parseFloat(getComputedStyle(ur).fontSize) || 40;
  const W = Math.ceil(s.width / k);
  const H = Math.ceil(s.height / k);
  // The Urdu line box carries tall leading below the glyphs; trim some of it.
  const uB = Math.round((u.bottom - s.top - fs * 0.45) / k);
  const L = Math.round((t.top - s.top) / k) - 1;
  const band = L - uB;
  if (W < 20 || H < 40 || band < 10) return null;
  const sr = clamp(Math.round(band * 0.22), 4, 18);
  return {
    W,
    H,
    uB,
    L,
    band,
    tT: first ? Math.floor((first.getBoundingClientRect().top - s.top) / k) : L + 6,
    sL: Math.floor((u.left - s.left) / k) - 4,
    sR: Math.ceil((u.right - s.left) / k) + 4,
    cL: Math.floor((t.left - s.left) / k),
    cR: Math.ceil((t.right - s.left) / k),
    sx: Math.round(W * 0.5),
    sy: L - Math.round(sr * 0.5),
    sr,
  };
}

/* ------------------------------------------------------------------ sky */

function paintSky(buf: Uint32Array, g: Geo) {
  const { W, H, uB, L, sx, sy, sr } = g;
  const DARK = ['#071112', '#0a191b', '#0d2427', '#103234', '#154240', '#23504a'].map(P);
  const WARM = ['#3f5a4c', '#6b6244', '#96653c', '#c2703a', '#e08f45', '#f4ac4e', '#ffcd62'].map(P);
  const top = Math.max(4, uB - 2);
  const stops: [number, number][] = [];
  DARK.forEach((c, i) => stops.push([(i / (DARK.length - 1)) * top, c]));
  WARM.forEach((c, i) => stops.push([top + ((i + 1) / WARM.length) * (L - top), c]));
  for (let y = 0; y < H; y++) {
    let j = 0;
    while (j < stops.length - 2 && y >= stops[j + 1][0]) j++;
    const [y0, c0] = stops[j];
    const [y1, c1] = stops[j + 1];
    const t = y1 > y0 ? (y - y0) / (y1 - y0) : 1;
    const d = clamp((t - 0.5) * 2.6 + 0.5, 0, 1);
    for (let x = 0; x < W; x++) buf[y * W + x] = d > th(x, y) ? c1 : c0;
  }

  // Glow around the setting sun: dithered rings, only ever brightening, never behind the Urdu.
  const rings: [number, string, number][] = [
    [sr * 3.4, '#f28a4f', 0.55],
    [sr * 2.5, '#f9ac4b', 0.65],
    [sr * 1.7, '#ffcd62', 0.8],
    [sr + 1.6, '#ffe7a0', 0.95],
  ];
  for (const [R, h, dens] of rings) {
    const col = P(h);
    const cl = lum(col);
    for (let y = Math.max(uB + 2, Math.floor(sy - R)); y <= Math.min(H - 1, sy + R); y++)
      for (let x = Math.max(0, Math.floor(sx - R)); x <= Math.min(W - 1, Math.ceil(sx + R)); x++) {
        const dist = Math.hypot(x - sx, (y - sy) * 1.15);
        if (dist >= R) continue;
        const f = clamp((R - dist) / (R * 0.45), 0, 1) * dens;
        const i = y * W + x;
        if (f > th(x, y) && lum(buf[i]) < cl) buf[i] = col;
      }
  }
  const core = P('#fff7dc');
  const low = P('#ffe7a0');
  for (let y = sy - sr; y <= sy + sr; y++)
    for (let x = sx - sr; x <= sx + sr; x++) {
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      if (Math.hypot(x - sx, y - sy) > sr + 0.25) continue;
      const lowRow = y - sy > sr * 0.25 || (y - sy > -sr * 0.1 && th(x, y) > 0.6);
      buf[y * W + x] = lowRow ? low : core;
    }
}

/* ------------------------------------------------------------ mountains */

type RangePal = {
  snowLit: number;
  snowShd: number;
  rim: number;
  rockLit: number;
  rockShd: number;
  texLit: number;
  texShd: number;
  haze: number;
  hazeAmt: number;
  hazeRows: number;
};

function paintRange(
  land: Uint32Array,
  g: Geo,
  rand: () => number,
  opts: { scale: number; snow: number; notch: number },
  pal: RangePal,
  allowed: (x: number) => number,
) {
  const { W, L, sx, sr, band } = g;
  // Peaks must also leave a valley for the sun to set into.
  const cap = (x: number) => Math.min(allowed(x), lerp(sr * opts.notch, allowed(x), smooth(Math.abs(x - sx) / (sr * 3.6))));
  const peaks: { x: number; h: number; w: number }[] = [];
  let px = -rand() * band;
  while (px < W + band) {
    const h = cap(px) * opts.scale * lerp(0.62, 1, rand());
    const w = h * lerp(0.95, 1.5, rand()) + band * 0.2;
    peaks.push({ x: px, h, w });
    px += w * lerp(0.45, 0.85, rand());
  }
  const seed = rand() * 1000;
  for (let x = 0; x < W; x++) {
    let best = -1;
    let bh = 0;
    for (let i = 0; i < peaks.length; i++) {
      const p = peaks[i];
      const u = Math.abs(x - p.x) / p.w;
      if (u >= 1) continue;
      const h = p.h * Math.pow(1 - u, 1.3);
      if (h > bh) {
        bh = h;
        best = i;
      }
    }
    if (best < 0) continue;
    const h = Math.min(bh + (n1(x * 0.45 + seed) - 0.5) * 2.4, cap(x) + 1);
    const top = Math.round(L - h);
    if (top >= L) continue;
    const p = peaks[best];
    const peakTop = L - p.h;
    const litRight = p.x < sx; // faces turned towards the sun catch the light
    const snowy = opts.snow > 0 && p.h > band * 0.28;
    const sd = p.h * opts.snow * (0.75 + n1(x * 0.3 + seed + 50) * 0.5);
    for (let y = Math.max(0, top); y < L; y++) {
      const depth = y - peakTop;
      const sp = p.x + (n1(y * 0.4 + p.x * 0.13 + seed) - 0.5) * 3 + depth * 0.22 * (litRight ? -1 : 1);
      const lit = litRight ? x >= sp : x <= sp;
      let snow = snowy && (depth < sd - 1 || (depth < sd + 1 && th(x, y) > 0.5));
      // snow lingering in the gully down the ridge line
      if (!snow && snowy && depth < p.h * 0.72 && Math.abs(x - sp) < 1.1 && hash(x, y) > 0.3) snow = true;
      let col: number;
      if (snow) col = lit ? pal.snowLit : pal.snowShd;
      else {
        const tex = hash(x * 1.7, y * 2.3) < 0.1;
        col = lit ? (tex ? pal.texLit : pal.rockLit) : tex ? pal.texShd : pal.rockShd;
      }
      if (y === top && lit) col = pal.rim;
      const f = (y - (L - pal.hazeRows)) / pal.hazeRows;
      if (f > 0 && f * pal.hazeAmt > th(x, y)) col = pal.haze;
      land[y * W + x] = col;
    }
  }
}

type PinePal = { body: number; lit: number; snow: number; trunk: number };

function pine(land: Uint32Array, W: number, H: number, x0: number, base: number, h: number, litRight: boolean, c: PinePal) {
  const top = base - h;
  for (let r = 0; r < h; r++) {
    const y = top + r;
    if (y < 0 || y >= H) continue;
    const tier = r % 3;
    const half = Math.floor(r * 0.36) + (tier === 2 ? 1 : 0);
    for (let dx = -half; dx <= half; dx++) {
      const x = x0 + dx;
      if (x < 0 || x >= W) continue;
      let col = c.body;
      if (half > 0 && (litRight ? dx === half : dx === -half)) col = c.lit;
      if (r === 0 || (tier === 0 && r < h * 0.6 && Math.abs(dx) < half && hash(x, y) > 0.78)) col = c.snow;
      land[y * W + x] = col;
    }
  }
  if (base >= 0 && base < H && x0 >= 0 && x0 < W) land[base * W + x0] = c.trunk;
}

function paintFoothills(land: Uint32Array, g: Geo, rand: () => number) {
  const { W, H, L, sx, sr, band } = g;
  const body = P('#1d4a48');
  const lit = P('#2f6d5d');
  const dark = P('#163b3d');
  const ridge = new Int16Array(W);
  for (let x = 0; x < W; x++) {
    const open = smooth((Math.abs(x - sx) - sr * 1.4) / (sr * 3));
    const d = x < g.sL ? g.sL - x : x > g.sR ? x - g.sR : 0;
    const h = (band * 0.14 * (0.6 + 0.4 * Math.sin(x * 0.09 + 1.3)) + Math.min(d * 0.5, band * 1.3)) * open;
    ridge[x] = Math.round(L - h);
    for (let y = Math.max(0, ridge[x]); y < L; y++) {
      const edge = y - ridge[x] < 1;
      land[y * W + x] = edge ? lit : hash(x, y) < 0.07 ? dark : body;
    }
  }
  const trees: PinePal = { body: P('#12333a'), lit: P('#2a6455'), snow: P('#cfe7e2'), trunk: P('#0c2228') };
  const ph = clamp(Math.round(band * 0.16), 4, 12);
  // a ridge of pines along the hilltops, thicker where the hills are tall
  for (let x = 1; x < W - 1; ) {
    const hill = L - ridge[x];
    if (hill > 1) {
      const h = Math.round(ph * lerp(0.7, 1.25, rand()));
      pine(land, W, H, x, ridge[x] + 2, h, x < sx, trees);
      for (let yb = ridge[x] + h; yb < L - 2; yb += Math.max(3, Math.round(h * 0.7)))
        if (rand() < 0.55) pine(land, W, H, x + Math.round((rand() - 0.5) * 4), yb, Math.round(h * lerp(0.8, 1.1, rand())), x < sx, trees);
    }
    x += Math.max(2, Math.round(ph * lerp(0.35, 0.75, rand())));
  }
  // small trees right on the waterline, leaving the sun's path open
  for (let x = 0; x < W; x += 2 + Math.floor(rand() * 4)) {
    if (Math.abs(x - sx) < sr * 2.2) continue;
    pine(land, W, H, x, L - 1, 3 + Math.floor(rand() * 4), x < sx, trees);
  }
}

/* ----------------------------------------------------------------- lake */

function paintLake(sky: Uint32Array, land: Uint32Array, g: Geo) {
  const { W, H, L, band } = g;
  const span = H - L;
  const deepTop = rgb('#112a2c');
  const deepBot = rgb('#071213');
  const fade = Math.max(3, g.tT - L - 1);
  for (let y = L; y < H; y++) {
    const d = y - L + 1;
    const tt = smooth(d / span);
    const deep: RGB = [lerp(deepTop[0], deepBot[0], tt), lerp(deepTop[1], deepBot[1], tt), lerp(deepTop[2], deepBot[2], tt)];
    const a = 0.6 * Math.pow(Math.max(0, 1 - d / fade), 1.2);
    const srcY = L - 1 - Math.round(d * 0.85);
    const wob = Math.round(Math.sin(y * 0.8) * Math.min(2, d * 0.08));
    for (let x = 0; x < W; x++) {
      let col: RGB = deep;
      if (srcY >= 0 && a > 0) {
        const xs = clamp(x + wob, 0, W - 1);
        const s = un(land[srcY * W + xs] || sky[srcY * W + xs]);
        const aq = Math.floor(a * 6 + th(x, y)) / 6;
        col = [lerp(deep[0], s[0] * 0.85, aq), lerp(deep[1], s[1] * 0.85, aq), lerp(deep[2], s[2] * 0.88, aq)];
      }
      if (d > 2 && hash(Math.floor(x / 6), y) < 0.035) col = [col[0] + 6, col[1] + 12, col[2] + 12];
      land[y * W + x] = pk(col);
    }
  }
}

/** Dark banks with tall pines in the bottom corners, only where there is room beside the text. */
function paintBanks(land: Uint32Array, g: Geo, rand: () => number) {
  const { W, H, L } = g;
  const ground = P('#0c1f24');
  const edge = P('#1a3a3a');
  const trees: PinePal = { body: P('#0f2a2e'), lit: P('#24524a'), snow: P('#b8d6d3'), trunk: P('#081619') };
  const bh = Math.min((H - L) * 0.45, 46);
  const sides: [number, number, boolean][] = [
    [0, g.cL - 3, true],
    [g.cR + 3, W, false],
  ];
  for (const [a, b, left] of sides) {
    if (b - a < 10) continue;
    const tops: number[] = [];
    for (let x = a; x < b; x++) {
      const t = left ? (b - x) / (b - a) : (x - a) / (b - a);
      const top = Math.round(H - bh * (0.3 + 0.7 * smooth(t * 1.4)) - n1(x * 0.3) * 3);
      tops.push(top);
      for (let y = Math.max(L, top); y < H; y++) land[y * W + x] = y === top ? edge : ground;
    }
    const n = Math.max(1, Math.floor((b - a) / 9));
    for (let i = 0; i < n; i++) {
      const h = Math.round(lerp(18, 42, rand()) * clamp(bh / 34, 0.5, 1.2));
      const half = Math.floor(h * 0.36) + 1;
      if (b - a <= half * 2 + 2) continue;
      const x = Math.round(lerp(a + half, b - half - 1, (i + rand() * 0.8) / n));
      pine(land, W, H, x, tops[x - a] + 2, h, !left, trees);
    }
  }
}

/* ---------------------------------------------------------------- build */

function makeCloud(rand: () => number, w: number, warm: boolean) {
  const h = 3 + Math.floor(rand() * 2);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const cols = warm ? ['#a9583a', '#dd8a5c', '#ffc49a'] : ['#14302f', '#1f4442', '#3a625a'];
  for (let r = 0; r < h; r++) {
    const inset = r === 0 ? w * lerp(0.25, 0.4, rand()) : r === h - 1 ? w * lerp(0.05, 0.15, rand()) : w * lerp(0, 0.1, rand());
    const x0 = Math.round(inset * lerp(0.6, 1.4, rand()));
    const x1 = Math.round(w - inset * lerp(0.6, 1.4, rand()));
    ctx.fillStyle = r === h - 1 ? cols[2] : r === h - 2 ? cols[1] : cols[0];
    ctx.fillRect(x0, r, Math.max(2, x1 - x0), 1);
  }
  return c;
}

function bake(section: HTMLElement, k: number): Scene | null {
  const g = measure(section, k);
  if (!g) return null;
  const { W, H, uB, L, band } = g;
  const rand = mulberry(20260412);
  const sky = new Uint32Array(W * H);
  const land = new Uint32Array(W * H);
  paintSky(sky, g);

  const allowed = (x: number) => {
    const d = x < g.sL ? g.sL - x : x > g.sR ? x - g.sR : 0;
    return Math.min(band * 0.72 + d * 1.25, L * 0.8);
  };
  paintRange(
    land,
    g,
    rand,
    { scale: 1, snow: 0.42, notch: 0.4 },
    {
      snowLit: P('#fbe9d6'),
      snowShd: P('#b4d2d4'),
      rim: P('#fff3dc'),
      rockLit: P('#8fc8bb'),
      rockShd: P('#557f84'),
      texLit: P('#a8d8c8'),
      texShd: P('#48707a'),
      haze: P('#c99a72'),
      hazeAmt: 0.85,
      hazeRows: Math.max(4, Math.round(band * 0.3)),
    },
    allowed,
  );
  paintRange(
    land,
    g,
    rand,
    { scale: 0.68, snow: 0.3, notch: 0.15 },
    {
      snowLit: P('#f4fbf7'),
      snowShd: P('#9fccc6'),
      rim: P('#ffd9a8'),
      rockLit: P('#4ea48b'),
      rockShd: P('#2e6674'),
      texLit: P('#68b99c'),
      texShd: P('#255568'),
      haze: P('#8c8a6c'),
      hazeAmt: 0.5,
      hazeRows: Math.max(3, Math.round(band * 0.18)),
    },
    allowed,
  );
  paintFoothills(land, g, rand);
  paintLake(sky, land, g);
  paintBanks(land, g, rand);

  const toCanvas = (buf: Uint32Array) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const img = new ImageData(new Uint8ClampedArray(buf.buffer as ArrayBuffer), W, H);
    c.getContext('2d')!.putImageData(img, 0, 0);
    return c;
  };

  const stars: Star[] = Array.from({ length: Math.round((W * uB * 0.62) / 160) }, () => ({
    x: Math.floor(rand() * W),
    y: 2 + Math.floor(rand() * uB * 0.62),
    p: rand() * Math.PI * 2,
    s: 0.6 + rand() * 1.8,
    big: rand() < 0.12,
  }));
  const clouds: Cloud[] = [];
  for (let i = 0; i < 3; i++) {
    const w = Math.round(lerp(16, 38, rand()));
    clouds.push({ c: makeCloud(rand, w, true), x: rand() * W, y: Math.round(uB + 3 + rand() * band * 0.35), v: lerp(0.8, 1.6, rand()) });
  }
  for (let i = 0; i < 3; i++) {
    const w = Math.round(lerp(22, 48, rand()));
    clouds.push({ c: makeCloud(rand, w, false), x: rand() * W, y: Math.round(uB * lerp(0.2, 0.85, rand())), v: lerp(0.4, 0.9, rand()) });
  }
  return { g, sky: toCanvas(sky), land: toCanvas(land), stars, clouds, seed: rand() };
}

/* ----------------------------------------------------------------- draw */

function draw(ctx: CanvasRenderingContext2D, s: Scene, t: number) {
  const { g } = s;
  const { W, H, uB, L, sx, sr, band } = g;
  ctx.drawImage(s.sky, 0, 0);

  for (const st of s.stars) {
    const b = 0.5 + 0.5 * Math.sin(t * st.s + st.p);
    if (b < 0.25) continue;
    ctx.fillStyle = b > 0.8 ? '#fff7e2' : b > 0.5 ? '#d8e4d8' : '#6f9a94';
    ctx.fillRect(st.x, st.y, 1, 1);
    if (st.big && b > 0.75) {
      ctx.fillStyle = '#6f9a94';
      ctx.fillRect(st.x - 1, st.y, 1, 1);
      ctx.fillRect(st.x + 1, st.y, 1, 1);
      ctx.fillRect(st.x, st.y - 1, 1, 1);
      ctx.fillRect(st.x, st.y + 1, 1, 1);
    }
  }

  // A shooting star now and then, high in the dark sky.
  const cycle = 9;
  const n = Math.floor(t / cycle);
  const ph = t - n * cycle;
  if (t > 0 && ph < 0.8) {
    const r = hash(n, s.seed * 100);
    const x0 = Math.round(W * lerp(0.1, 0.7, r));
    const y0 = Math.round(uB * lerp(0.08, 0.3, hash(n, 3.3)));
    const p = ph / 0.8;
    const hx = x0 + Math.round(p * 30);
    const hy = y0 + Math.round(p * 12);
    const tail = ['#fff7e2', '#dcefe6', '#a9d2c6', '#74ac9f', '#477b72'];
    tail.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(hx - i * 2, hy - Math.round(i * 0.8), 2, 1);
    });
  }

  for (const c of s.clouds) {
    const span = W + c.c.width;
    const x = Math.round((((c.x + t * c.v) % span) + span) % span) - c.c.width;
    ctx.drawImage(c.c, x, c.y);
  }

  // A small flock crossing the sunset now and then.
  const fl = 22;
  const fn = Math.floor(t / fl);
  const fp = (t - fn * fl) / 14;
  if (t > 0 && fp < 1) {
    const by = Math.round(uB + band * lerp(0.12, 0.35, hash(fn, 7.7)));
    const bx = Math.round(lerp(-12, W + 12, fp));
    ctx.fillStyle = '#241a14';
    for (let i = 0; i < 4; i++) {
      const x = bx - i * 5 - (i % 2) * 2;
      const y = by + (i % 2) * 3 + Math.round(Math.sin(t * 2 + i) * 1);
      const up = Math.floor(t * 6 + i) % 2 === 0;
      ctx.fillRect(x, y, 1, 1);
      ctx.fillRect(x - 1, y + (up ? -1 : 0), 1, 1);
      ctx.fillRect(x + 1, y + (up ? -1 : 0), 1, 1);
    }
  }

  ctx.drawImage(s.land, 0, 0);

  // The sun's path on the water.
  // Bright right under the sun, fading fast so it never fights the translations below.
  const rows = Math.min(H - L - 1, Math.max(3, g.tT - L - 1));
  for (let i = 1; i < rows; i += 2) {
    if (hash(i, Math.floor(t * 3)) < 0.12) continue;
    const fall = 1 - i / rows;
    const w = Math.max(1, Math.round(sr * (0.25 + 0.85 * fall * fall) * (0.55 + 0.45 * Math.sin(t * 1.7 + i * 1.3))));
    const off = Math.sin(t * 0.9 + i * 0.7) * 1.5;
    ctx.fillStyle = i < rows * 0.2 ? '#ffe7a0' : i < rows * 0.4 ? '#d98a5a' : '#3a4a34';
    ctx.fillRect(Math.round(sx + off - w / 2), L + i, w, 1);
  }
}

export function QuoteScene() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const section = canvas?.parentElement;
    if (!canvas || !section) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let scene: Scene | null = null;
    let raf = 0;
    let visible = false;
    let started = false;
    let last = 0;
    let timer = 0;
    let cancelled = false;
    const t0 = performance.now();
    const now = () => (reduce.matches ? 0 : (performance.now() - t0) / 1000);

    const build = () => {
      if (cancelled) return;
      const k = Math.max(3, Math.round(section.clientWidth / 300));
      scene = bake(section, k);
      if (!scene) return;
      canvas.width = scene.g.W;
      canvas.height = scene.g.H;
      canvas.style.width = `${scene.g.W * k}px`;
      canvas.style.height = `${scene.g.H * k}px`;
      draw(ctx, scene, now());
      canvas.dataset.ready = 'true';
    };
    const loop = (t: number) => {
      raf = 0;
      if (!scene || reduce.matches || !visible || document.hidden) return;
      if (t - last >= 1000 / 12) {
        last = t;
        draw(ctx, scene, now());
      }
      raf = requestAnimationFrame(loop);
    };
    const kick = () => {
      if (!raf && scene && visible && !reduce.matches && !document.hidden) raf = requestAnimationFrame(loop);
    };

    const io = new IntersectionObserver(
      (entries) => {
        visible = entries.some((e) => e.isIntersecting);
        if (visible && !started) {
          started = true;
          const go = () => {
            build();
            kick();
          };
          if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 1500 });
          else setTimeout(go, 200);
        } else if (visible) kick();
      },
      { rootMargin: '300px 0px' },
    );
    io.observe(section);
    // Re-compose when the layout changes (resize, or the Nastaliq font arriving and reflowing the text).
    const ro = new ResizeObserver(() => {
      if (!started) return;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        build();
        kick();
      }, 150);
    });
    ro.observe(section);
    void document.fonts?.ready.then(() => {
      if (started) build();
    });
    const onVis = () => kick();
    document.addEventListener('visibilitychange', onVis);
    const onMotion = () => {
      if (scene) draw(ctx, scene, now());
      kick();
    };
    reduce.addEventListener('change', onMotion);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      reduce.removeEventListener('change', onMotion);
    };
  }, []);

  return <canvas ref={ref} className="pf-quote-scene" aria-hidden="true" width={1} height={1} />;
}
