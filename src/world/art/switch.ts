import { DARK, Pix, hash, type Building, type BuildingSpec } from './buildings';

/**
 * Switch Communications office (iteration 4): a bespoke sprite modelled on the real building the owner
 * works in. A modern two-storey flat-roof office in cream plaster with a light grey parapet, tall bands of
 * black horizontal louvre slats, black steel box frames over some windows, a central light-stone entrance
 * tower (organic lattice screen, SWITCH sign with a teal wave mark) flanked by black fins, a wide teal glass
 * entrance, blank warm-wood sign boards along the roofline, a tilted solar array and water tanks on the roof,
 * white and blue planters and an octagonal paver strip in front.
 * Owner: switch-building art agent. Light from the top-left, warm dark outlines (docs/art-bible.md).
 */

/** One step darker, extended for the near-black cladding ramp and kept grey for stone. */
const SH: Record<string, string> = { ...DARK, $: '#', '#': '!', '!': '!', n: 'n', N: 'n', m: 'N', M: 'm' };

function shade(P: Pix, x: number, y: number, w: number, h: number, dither = false) {
  for (let yy = y; yy < y + h; yy++)
    for (let xx = x; xx < x + w; xx++) {
      if (dither && (xx + yy) % 2) continue;
      const c = P.get(xx, yy);
      if (c) P.set(xx, yy, SH[c] ?? c);
    }
}

// ---------------------------------------------------------------- facade materials

/** Smooth cream plaster: calm, a few speckles, lit left edge. */
function cream(P: Pix, x: number, y0: number, y1: number, w: number, seed: number) {
  for (let y = y0; y <= y1; y++)
    for (let xx = x; xx < x + w; xx++) {
      const v = hash(xx, y, seed);
      P.set(xx, y, xx === x ? 'I' : v < 0.025 ? 't' : v > 0.982 ? 'I' : 'i');
    }
}

/** Black horizontal louvre slats: lit slat top, slat body, dark gap; lit left edge, shaded right edge. */
function louvre(P: Pix, x: number, y0: number, y1: number, w: number) {
  for (let y = y0; y <= y1; y++) {
    const r = (y1 - y) % 3; // aligned to the ground line
    for (let xx = x; xx < x + w; xx++) {
      let c = r === 2 ? (xx - x < w * 0.4 ? 'n' : '$') : r === 1 ? '#' : '!'; // slat top lit from the left
      if (xx === x + w - 1) c = r === 2 ? '#' : '!'; // shaded right edge
      P.set(xx, y, c);
    }
  }
  // Cast shadow on the plaster to the right (the band stands proud of the wall).
  shade(P, x + w, y0 + 1, 1, y1 - y0);
}

/** Vertical black fins with narrow gaps (beside the tower). */
function fins(P: Pix, x: number, y0: number, y1: number, w: number) {
  for (let xx = x; xx < x + w; xx++) {
    const fin = (xx - x) % 2 === 0;
    for (let y = y0; y <= y1; y++) P.set(xx, y, fin ? (y === y0 ? '$' : '#') : '!');
    if (fin) P.set(xx, y0 + 1, '$');
  }
}

/** Light stone cladding in large panels (N/m/M). */
function stone(P: Pix, x: number, y0: number, y1: number, w: number) {
  for (let y = y0; y <= y1; y++)
    for (let xx = x; xx < x + w; xx++) {
      const ry = (y1 - y) % 9;
      const rx = (xx - x + (Math.floor((y1 - y) / 9) % 2) * 5) % 10;
      let c = 'm';
      if (ry === 8) c = 'N';
      else if (rx === 9) c = 'N';
      else if (ry === 7 || rx === 0) c = 'M';
      if (xx === x) c = 'M';
      if (xx === x + w - 1) c = 'N';
      P.set(xx, y, c);
    }
}

// ---------------------------------------------------------------- windows + frames

/** Dark-framed glass with a soft sky reflection. */
function windowPane(P: Pix, x: number, y: number, w: number, h: number, mullions: number) {
  P.rect('!', x, y, w, h);
  for (let yy = 1; yy < h - 1; yy++)
    for (let xx = 1; xx < w - 1; xx++) {
      const d = (xx + yy) % 11;
      let c = yy === 1 ? 'N' : 'S';
      if (yy > 1 && (d === 5 || d === 6) && yy < h * 0.75) c = 'M';
      else if (yy > 1 && yy >= h - 4 && xx >= w - 5) c = 'c';
      else if (yy > 1 && xx === 1) c = 'c';
      P.set(x + xx, y + yy, c);
    }
  if (w > 4 && h > 4) P.set(x + 2, y + 2, 'W');
  for (let k = 1; k <= mullions; k++) P.rect('!', x + Math.round((w * k) / (mullions + 1)), y + 1, 1, h - 2);
  // Sill.
  P.rect('M', x - 1, y + h, w + 2, 1);
  P.rect('N', x - 1, y + h + 1, w + 2, 1);
}

/** Black steel box frame standing proud of a window, slats on top, small cast shadow. */
function pergola(P: Pix, x: number, y: number, w: number, h: number) {
  const x0 = x - 2;
  const x1 = x + w + 1;
  // Shadow first (on glass and wall), then the frame.
  shade(P, x0 + 1, y - 1, x1 - x0, 2);
  shade(P, x1 + 1, y - 2, 1, h + 3);
  // Slatted top seen from above: back rail, slats, front rail.
  P.rect('!', x0, y - 4, x1 - x0 + 1, 1);
  for (let xx = x0; xx <= x1; xx++) P.set(xx, y - 3, (xx - x0) % 2 === 0 ? '$' : '!');
  P.rect('#', x0, y - 2, x1 - x0 + 1, 1);
  P.set(x0, y - 2, '$');
  // Thin side posts down to the sill.
  P.rect('#', x0, y - 1, 1, h + 2);
  P.rect('!', x1, y - 1, 1, h + 2);
}

/** Black flower box with red/yellow blooms on a window ledge. */
function flowerBox(P: Pix, x: number, y: number, w: number, seed: number) {
  P.rect('!', x, y, w, 3);
  P.rect('#', x + 1, y + 1, w - 2, 1);
  const blooms = ['4', '5', '3', '6', '4', '5'];
  for (let xx = x; xx < x + w; xx++) {
    const v = hash(xx, y, seed);
    P.set(xx, y - 1, v < 0.5 ? 'j' : 'F');
    if (xx > x && xx < x + w - 1) {
      if (v > 0.45) P.set(xx, y - 2, blooms[Math.floor(v * 61) % blooms.length]);
      else if (v > 0.2) P.set(xx, y - 2, 'J');
    }
    if (v < 0.12) P.set(xx, y + 3, 'j'); // trailing leaf
  }
}

/** Organic lattice screen: light tree-like branches (growing up and forking) on a black panel. */
function lattice(P: Pix, x: number, y: number, w: number, h: number, seed: number) {
  P.rect('K', x - 1, y - 1, w + 2, h + 2);
  // Organic cells (jittered Voronoi, slightly tall cells so the ribs read as rising branches).
  const pts: [number, number][] = [];
  const cols = Math.max(2, Math.round(w / 5));
  const rows = Math.max(2, Math.round(h / 6));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      pts.push([((c + 0.1 + hash(c, r, seed) * 0.8) * w) / cols, ((r + 0.1 + hash(r, c, seed + 3) * 0.8) * h) / rows]);
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++) {
      let d1 = 1e9;
      let d2 = 1e9;
      for (const [px, py] of pts) {
        const d = Math.hypot(xx + 0.5 - px, (yy + 0.5 - py) * 0.8);
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) d2 = d;
      }
      let c = d1 < 1.1 ? '#' : '!';
      if (d2 - d1 < 0.8) c = xx + yy < (w + h) * 0.4 && hash(xx, yy, seed + 5) < 0.6 ? 'm' : 'N';
      P.set(x + xx, y + yy, c);
    }
  // Recess shadow under the stone head.
  P.rect('#', x, y, w, 1);
}

/** Teal wave mark (a small swoosh). */
function wave(P: Pix, x: number, y: number) {
  const g = ['.UUV.....VU', 'U...U...U..', 'T....UUU...'];
  for (let r = 0; r < g.length; r++) for (let c = 0; c < g[r].length; c++) if (g[r][c] !== '.') P.set(x + c, y + r, g[r][c]);
}

// ---------------------------------------------------------------- roof structures

/** Tilted solar array on a thin steel frame: dark blue cells, light grid, lit top rail, legs and shadow. */
function solar(P: Pix, x0: number, x1: number, top: number, bottom: number, deckY: number) {
  const h = bottom - top + 1;
  const shear = (y: number) => Math.floor((y - top) / 4); // lower rows sit further left: reads as a tilt
  const maxS = shear(bottom);
  // Legs + shadow on the deck.
  for (let lx = x0 + 2; lx <= x1 - 2; lx += 9) {
    P.rect('n', lx - maxS, bottom + 1, 1, deckY - bottom);
    P.rect('N', lx - maxS - 1, bottom + 1, 1, deckY - bottom - 1);
  }
  shade(P, x0 - maxS + 2, bottom + 1, x1 - x0, deckY - bottom + 1);
  for (let y = top; y <= bottom; y++) {
    const s = shear(y);
    const r = y - top;
    for (let xx = x0; xx <= x1; xx++) {
      const X = xx - s + maxS;
      const u = xx - x0;
      let c: string;
      if (xx === x0 || xx === x1 || r === 0 || r === h - 1) c = 'K';
      else if (r === 1) c = 'M';
      else if (r === h - 2) c = 'n';
      else if ((r - 2) % 4 === 3 || u % 5 === 0) c = 'm';
      else c = (r - 2) % 4 === 0 && u % 5 === 1 ? '0' : (u + r) % 7 === 0 ? '9' : 'b';
      P.set(X - maxS, y, c);
    }
  }
}

/** White cylindrical water tank. */
function tank(P: Pix, x: number, base: number, w: number, h: number) {
  const top = base - h;
  // Rounded silhouette: a domed lid on a cylinder.
  P.rect('K', x - 1, top + 2, w + 2, h - 2);
  P.rect('K', x, top + 1, w, h);
  P.rect('K', x + 1, top, w - 2, 1);
  for (let y = top + 2; y < base; y++)
    for (let xx = x; xx < x + w; xx++) {
      const u = (xx - x) / (w - 1);
      P.set(xx, y, u < 0.15 ? 'm' : u < 0.5 ? 'I' : u < 0.75 ? 'M' : u < 0.9 ? 'm' : 'N');
    }
  // Dome lid (lit), rim shadow, hoops, outlet pipe.
  P.rect('M', x + 1, top + 1, w - 2, 1);
  P.rect('I', x + 1, top + 1, 2, 1);
  P.rect('m', x, top + 3, w, 1);
  P.rect('N', x + w - 1, top + 3, 1, 1);
  P.rect('m', x, base - 3, w, 1);
  P.rect('n', x + w, base - 2, 2, 1);
  // Short steel stand + contact shadow on the deck.
  P.rect('n', x, base + 1, 1, 2);
  P.rect('n', x + w - 1, base + 1, 1, 2);
  shade(P, x + 1, base + 1, w, 2);
}

// ---------------------------------------------------------------- planters

function pot(P: Pix, cx: number, base: number, w: number, h: number, white: boolean) {
  const [lit, body, dark, rim] = white ? ['I', 'M', 'm', 'I'] : ['0', '9', 'b', '0'];
  const x = cx - (w >> 1);
  for (let r = 0; r < h; r++) {
    const ins = r > h - 3 ? 1 : 0;
    const y = base - h + r;
    P.rect('K', x - 1 + ins, y, w + 2 - ins * 2, 1);
    for (let xx = x + ins; xx < x + w - ins; xx++) {
      const u = (xx - x) / (w - 1);
      P.set(xx, y, r === 0 ? rim : u < 0.25 ? lit : u > 0.78 ? dark : body);
    }
  }
  P.rect('K', x - 1, base - h - 1, w + 2, 1);
  P.rect('K', x, base, w, 1);
}

/** Leafy round shrub (lit top-left, dark rim), optional blooms. */
function shrub(P: Pix, cx: number, cy: number, rx: number, ry: number, seed: number, bloom?: string) {
  for (let y = -ry - 1; y <= ry + 1; y++)
    for (let x = -rx - 1; x <= rx + 1; x++) {
      const wob = (hash(cx + x, cy + y, seed) - 0.5) * 0.35;
      const d = (x / (rx + 0.5)) ** 2 + (y / (ry + 0.5)) ** 2 + wob;
      if (d > 1) continue;
      const v = hash(x, y, seed + 7);
      let c = d > 0.72 ? 'f' : x + y < -rx * 0.6 ? 'J' : x + y < rx * 0.4 ? 'j' : 'F';
      if (bloom && c !== 'f' && v < 0.16) c = bloom;
      P.set(cx + x, cy + y, c);
    }
}

/** Palm-like plant: thin ringed trunk and drooping fronds. */
function palm(P: Pix, cx: number, base: number, h: number, seed: number) {
  const top = base - h;
  for (let y = top; y < base; y++) P.set(cx, y, (y - top) % 2 ? 'D' : 'l');
  const fronds: [number, number][] = [
    [168, 8], [140, 7], [112, 6], [78, 6], [44, 7], [14, 8], [198, 5], [-18, 5],
  ];
  for (const [deg, len] of fronds) {
    const a = (deg * Math.PI) / 180;
    for (let t = 1; t <= len; t++) {
      const x = Math.round(cx + Math.cos(a) * t);
      const y = Math.round(top - Math.sin(a) * t * 0.8 + 0.07 * t * t);
      const v = hash(x, y, seed);
      P.set(x, y, t >= len - 1 ? 'j' : 'F');
      if (deg > 20 && deg < 160 && t < len - 1) P.set(x, y - 1, v < 0.6 ? 'J' : 'j');
      else if (t < len - 1) P.set(x, y + 1, 'f');
    }
  }
  P.set(cx, top, 'J');
  P.set(cx, top - 1, 'j');
}

// ---------------------------------------------------------------- ground

/** Octagonal pavers (octagon + small square dots), foreshortened. */
function pavers(P: Pix, x0: number, x1: number, y0: number, y1: number, skip: (x: number, y: number) => boolean) {
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      if (skip(x, y)) continue;
      const row = y - y0;
      const ry = row % 4;
      const course = Math.floor(row / 4);
      const u = (x - x0 + (course % 2) * 3) % 6;
      let c = 'm';
      if (u === 5 || ry === 3) c = 'N'; // grout
      if ((u === 5 || u === 0 || u === 4) && (ry === 3 || ry === 0) && !(u === 5 && ry === 3)) c = 'N';
      if (u === 5 && ry === 3) c = 'n'; // square dot
      if (ry === 0 && u >= 1 && u <= 3) c = 'M';
      if (y === y1) c = c === 'M' ? 'm' : 'N';
      P.set(x, y, c);
    }
}

// ---------------------------------------------------------------- the building

export function switchOffice(spec: BuildingSpec): Building {
  const seed = spec.seed ?? 11;
  const W = 132; // front wall width (even: centre on a whole pixel)
  const PADX = 12;
  const P = new Pix(W + PADX * 2, 126);
  const wx = PADX;
  const B = P.h - 9; // ground line: the wall occupies rows < B
  const cx = wx + W / 2;
  const X = (lx: number) => wx + lx;

  // Vertical layout (rows relative to the ground line B).
  const wallTop = B - 52; // first wall row under the parapet
  const parTop = B - 58; // parapet top surface
  const deckTop = B - 76; // first roof-deck row
  const backTop = B - 81; // back parapet outline
  const floorY = B - 28; // slab line between the storeys

  // Facade segments (x relative to the wall's left edge).
  type Seg = { k: 'cream' | 'louvre' | 'fins' | 'tower'; x: number; w: number };
  const segs: Seg[] = [
    { k: 'louvre', x: 0, w: 7 },
    { k: 'cream', x: 7, w: 17 },
    { k: 'louvre', x: 24, w: 10 },
    { k: 'cream', x: 34, w: 13 },
    { k: 'fins', x: 47, w: 4 },
    { k: 'tower', x: 51, w: 30 },
    { k: 'fins', x: 81, w: 4 },
    { k: 'cream', x: 85, w: 13 },
    { k: 'louvre', x: 98, w: 10 },
    { k: 'cream', x: 108, w: 17 },
    { k: 'louvre', x: 125, w: 7 },
  ];
  const tower = segs.find((s) => s.k === 'tower')!;
  const tx = X(tower.x);
  const tw = tower.w;

  // ---- roof (seen over the parapet): back parapet, side parapets, deck
  P.rect('K', wx - 1, backTop, W + 2, parTop - backTop + 1);
  for (let y = deckTop; y < parTop; y++)
    for (let x = wx + 2; x < wx + W - 2; x++) {
      const v = hash(x, y, seed + 40);
      P.set(x, y, v < 0.05 ? 'n' : v > 0.95 ? 'm' : (x - wx) % 22 === 0 ? 'n' : 'N');
    }
  P.rect('M', wx, backTop + 1, W, 1);
  P.rect('m', wx, backTop + 2, W, 3);
  P.rect('N', wx, deckTop - 1, W, 1);
  P.rect('M', wx, backTop + 1, 2, parTop - backTop - 1);
  P.rect('m', wx + W - 2, backTop + 1, 2, parTop - backTop - 1);
  P.rect('N', wx + W - 1, backTop + 2, 1, parTop - backTop - 2);
  // Shadow of the back and left parapets on the deck.
  shade(P, wx + 2, deckTop, W - 4, 2);
  shade(P, wx + 2, deckTop + 2, 2, parTop - deckTop - 2);

  // ---- rooftop: solar arrays on steel frames, water tanks, a vent
  solar(P, X(6), X(46), B - 90, B - 74, B - 64);
  solar(P, X(88), X(112), B - 90, B - 74, B - 64);
  tank(P, X(115), B - 63, 7, 13);
  tank(P, X(123), B - 66, 6, 11);

  // ---- front wall
  P.rect('K', wx - 1, wallTop - 6, W + 2, B - wallTop + 6);
  for (const s of segs) {
    const x = X(s.x);
    if (s.k === 'cream') cream(P, x, wallTop, B - 1, s.w, seed);
  }
  // Slab line between the storeys (cream sections only, drawn before the bands).
  for (const s of segs) if (s.k === 'cream') {
    P.rect('t', X(s.x), floorY, s.w, 1);
    P.rect('I', X(s.x), floorY + 1, s.w, 1);
  }

  // ---- windows (both floors) with pergolas and flower boxes
  // Per cream section: [upper detail, ground detail] (asymmetric, like the real facade).
  const detail: ('pergola' | 'box' | null)[][] = [
    ['pergola', 'box'],
    ['box', null],
    ['box', 'pergola'],
    [null, 'pergola'],
  ];
  let wi = 0;
  for (const s of segs) {
    if (s.k !== 'cream') continue;
    const [up, gr] = detail[wi] ?? [null, null];
    const wide = s.w > 15;
    // Upper floor.
    const uy = B - 47;
    const uh = 14;
    const ux = X(s.x) + (up === 'pergola' ? 3 : 2);
    const uw = s.w - (up === 'pergola' ? 6 : 4);
    windowPane(P, ux, uy, uw, uh, wide ? 1 : 0);
    if (up === 'pergola') pergola(P, ux, uy, uw, uh);
    else if (up === 'box') flowerBox(P, ux - 1, uy + uh + 1, uw + 2, seed + wi);
    // Ground floor.
    const gy = B - 23;
    const gh = 17;
    const gx = X(s.x) + (gr === 'pergola' ? 3 : 2);
    const gw = s.w - (gr === 'pergola' ? 6 : 4);
    windowPane(P, gx, gy, gw, gh, wide ? 1 : 0);
    if (gr === 'pergola') pergola(P, gx, gy, gw, gh);
    else if (gr === 'box') flowerBox(P, gx - 1, gy + gh + 1, gw + 2, seed + 9 + wi);
    wi++;
  }

  // ---- louvre bands and fins (ground to roofline)
  for (const s of segs) {
    if (s.k === 'louvre') louvre(P, X(s.x), wallTop - 1, B - 1, s.w);
    if (s.k === 'fins') fins(P, X(s.x), wallTop - 2, B - 1, s.w);
  }

  // ---- plinth
  for (const s of segs) if (s.k === 'cream') {
    P.rect('m', X(s.x), B - 3, s.w, 1);
    P.rect('N', X(s.x), B - 2, s.w, 1);
    P.rect('n', X(s.x), B - 1, s.w, 1);
  }

  // ---- parapet band (light grey) + its shadow on the wall
  shade(P, wx, wallTop, W, 1);
  for (const s of segs) if (s.k === 'cream') shade(P, X(s.x), wallTop + 1, s.w, 1, true);
  P.rect('M', wx, parTop, W, 1);
  P.rect('m', wx, parTop + 1, W, 4);
  P.rect('M', wx, parTop + 1, W, 1);
  P.rect('N', wx, parTop + 5, W, 1);
  P.rect('K', wx - 1, parTop - 1, 1, 8);
  P.rect('K', wx + W, parTop - 1, 1, 8);
  for (let x = wx + 8; x < wx + W; x += 16) P.set(x, parTop + 3, 'N'); // coping joints

  // ---- warm wooden sign boards above each louvre band (blank, abstract dots only)
  const dots = ['4', 'U', '5', 'P', '9', '6'];
  let bi = 0;
  for (const s of segs) {
    if (s.k !== 'louvre') continue;
    const bx = X(s.x) - 1;
    const bw = s.w + 2;
    const by = parTop - 2;
    P.rect('k', bx, by, bw, 8);
    for (let y = by + 1; y < by + 7; y++)
      for (let x = bx + 1; x < bx + bw - 1; x++) P.set(x, y, (y - by) % 3 === 0 ? 'D' : (y - by) % 3 === 1 ? 'L' : 'l');
    P.rect('L', bx + 1, by + 1, 1, 6);
    const c1 = dots[bi % dots.length];
    const c2 = dots[(bi + 2) % dots.length];
    const mid = bx + (bw >> 1);
    if (bw >= 9) {
      P.set(mid - 2, by + 3, c1);
      P.set(mid - 1, by + 3, c1);
      P.set(mid + 1, by + 4, c2);
    } else P.set(mid, by + 3, c1);
    shade(P, bx + bw, by + 2, 1, 6);
    bi++;
  }

  // ---- central entrance tower (light stone, rises above the parapet)
  const towerTop = B - 86;
  P.rect('K', tx - 1, towerTop - 4, tw + 2, parTop - towerTop + 4);
  stone(P, tx, towerTop, B - 1, tw);
  // Cap (top surface seen from above) with a slight overhang.
  P.rect('K', tx - 2, towerTop - 4, tw + 4, 4);
  P.rect('M', tx - 1, towerTop - 3, tw + 2, 1);
  P.rect('m', tx - 1, towerTop - 2, tw + 2, 1);
  P.rect('N', tx - 1, towerTop - 1, tw + 2, 1);
  // Cast shadow of the tower on the roof deck and the right fins.
  shade(P, tx + tw + 1, towerTop, 3, parTop - towerTop);
  // Sign zone: recessed grey panel, teal wave, SWITCH lettering.
  const signY = towerTop + 2;
  P.rect('n', tx + 2, signY, tw - 4, 1);
  P.rect('N', tx + 2, signY + 1, tw - 4, 12);
  P.rect('m', tx + 2, signY + 13, tw - 4, 1);
  wave(P, Math.round(cx) - 6, signY + 2);
  const textX = Math.round(cx) - 12;
  P.text('SWITCH', textX + 1, signY + 7, 'n');
  P.text('SWITCH', textX, signY + 6, 'I');
  // Lattice screen window (organic branches).
  const latW = 18;
  lattice(P, Math.round(cx) - latW / 2, signY + 17, latW, B - 31 - (signY + 17), seed);
  P.rect('M', Math.round(cx) - latW / 2 - 1, B - 30, latW + 2, 1); // stone sill
  P.rect('N', Math.round(cx) - latW / 2 - 1, B - 29, latW + 2, 1);

  // ---- glass entrance: double doors with teal-tinted glass, faint SWITCH lettering
  const ew = 26;
  const ex = Math.round(cx) - ew / 2;
  const ey = B - 26;
  P.rect('K', ex - 1, ey - 1, ew + 2, B - ey + 1);
  P.rect('!', ex, ey, ew, B - 2 - ey);
  // Transom.
  for (let x = ex + 1; x < ex + ew - 1; x++) {
    P.set(x, ey + 1, 'U');
    P.set(x, ey + 2, 'V');
  }
  P.rect('!', ex, ey + 3, ew, 1);
  const dTop = ey + 4;
  const dBot = B - 3;
  for (let y = dTop; y < dBot; y++)
    for (let x = ex + 1; x < ex + ew - 1; x++) {
      const d = (x - ex + (y - dTop)) % 13;
      let c = 'V';
      if (y === dTop) c = 'U';
      else if (d === 4 || d === 5) c = 'S';
      else if (x === ex + 1) c = 'U';
      P.set(x, y, c);
    }
  P.rect('!', Math.round(cx) - 1, dTop, 2, dBot - dTop); // meeting stiles
  P.rect('!', ex + 6, dTop, 1, dBot - dTop); // side lights
  P.rect('!', ex + ew - 7, dTop, 1, dBot - dTop);
  P.rect('M', Math.round(cx) - 3, dTop + 7, 1, 5); // pull handles
  P.rect('M', Math.round(cx) + 2, dTop + 7, 1, 5);
  P.text('SWITCH', Math.round(cx) - 11, dTop + 1, 'S');
  // Threshold, doormat, steps.
  P.rect('K', ex - 3, B - 3, ew + 6, 1);
  P.rect('M', ex - 2, B - 2, ew + 4, 1);
  P.rect('m', ex - 2, B - 1, ew + 4, 1);
  P.rect('K', ex - 5, B - 1, ew + 10, 4);
  P.rect('M', ex - 4, B, ew + 8, 1);
  P.rect('N', ex - 4, B + 1, ew + 8, 1);
  for (let x = ex - 2; x < ex + ew + 4; x += 6) P.set(x, B + 1, 'n');
  P.rect('!', Math.round(cx) - 7, B - 2, 14, 2);
  P.rect('#', Math.round(cx) - 6, B - 2, 12, 1);

  // ---- octagonal paver strip along the front
  const pvX0 = wx - 4;
  const pvX1 = wx + W + 3;
  const onSteps = (x: number) => x >= ex - 5 && x < ex + ew + 5;
  for (let x = pvX0; x <= pvX1; x++) if (!onSteps(x)) P.set(x, B, 'n'); // kerb against the plinth
  pavers(P, pvX0, pvX1, B + 1, B + 6, (x, y) => onSteps(x) && y <= B + 2);

  // ---- planters: palms in white pots by the door, leafy plants in blue pots, white corner pots
  const pal = (x: number, h: number, s: number) => {
    pot(P, x, B + 2, 7, 6, true);
    palm(P, x, B - 4, h, s);
    shade(P, x + 4, B - 1, 2, 3, true);
  };
  pal(Math.round(cx) - 21, 18, seed + 1);
  pal(Math.round(cx) + 20, 18, seed + 2);
  const blue = (x: number, s: number, bloom?: string) => {
    pot(P, x, B + 2, 8, 6, false);
    shrub(P, x, B - 8, 5, 4, s, bloom);
    shade(P, x + 5, B - 1, 2, 3, true);
  };
  blue(X(28), seed + 3, '4');
  blue(X(103), seed + 4, '5');
  const corner = (x: number, s: number) => {
    pot(P, x, B + 2, 6, 5, true);
    shrub(P, x, B - 6, 4, 3, s, 'Q');
  };
  corner(X(3), seed + 5);
  corner(X(W - 4), seed + 6);

  // ---- crop + anchor
  const { sprite, ox, oy } = P.toSprite();
  return {
    sprite,
    ax: cx - ox,
    ay: B - oy,
    door: { x: Math.round(cx) - cx, y: 4 },
    footprint: { x0: -W / 2 - 2, y0: -(B - backTop) + 4, x1: W / 2 + 2, y1: 0 },
  };
}
