import { rng } from '../px';
import type { BuildingSpec } from '../art/buildings';
import type { TreeKind } from '../art/nature';

/**
 * The town layout (docs/art-bible.md, plan "Town geography"). Tile = 16 px.
 * Everything here is data: terrain painting, buildings, props, trees, NPC routes, locations.
 *
 * Geography (iteration 4, organic layout):
 * - Town square in the middle (fixed). Lively market around it.
 * - North: the work street winds up from the square (RubrixCode -> studio -> Switch, oldest first).
 * - North-east: the castle on a raised hill (cliff + stairs); the dragon's roost on a rocky outcrop.
 * - North-west: the enchanted wood with the spring, the ruins and the Runner's Stone.
 * - West: the cottage and the library across the lane, fields, a pond, the orchard and blossom grove.
 * - A stream runs from the spring in the wood down to a lake (fishing dock) and on to the sea.
 * - East: the project quarter around a small makers' court.
 * - South: the workshop; south-east: the meadow race and stable, the lighthouse on its headland.
 * - South-west: the kart circuit. The sea along the south with a harbour path and a pier.
 */

export const TILE = 16;
export const TW = 128;
export const TH = 96;
/** The original map (iteration 1-7). Everything inside it keeps its coordinates; the world grew east and south only. */
export const OLD_TW = 96;
export const OLD_TH = 80;
export const WORLD_W = TW * TILE;
export const WORLD_H = TH * TILE;

export const enum T {
  Grass = 0,
  Dirt = 1,
  Sand = 2,
  Water = 3,
  Plaza = 4,
  Soil = 5,
  Deck = 6, // bridges and pier: walkable wood over water
  Cliff = 7, // raised ground edge (blocks movement); the ground baker draws a rock face
  Stairs = 8, // walkable steps cut into a cliff
  Track = 9, // kart circuit asphalt (walkable)
}

const px = (t: number) => t * TILE;
const OLD_W = OLD_TW * TILE;

// ---------------------------------------------------------------- paths (single source)

type Pt = readonly [number, number];

/** Catmull-Rom through control points (tiles); returns dense samples (tiles). */
export function spline(pts: readonly Pt[], closed: boolean, step = 0.2): [number, number][] {
  const out: [number, number][] = [];
  const n = pts.length;
  const get = (i: number) => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    const k = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  if (!closed) out.push([pts[n - 1][0], pts[n - 1][1]]);
  return out;
}

export type Road = { pts: Pt[]; w: number };

/** Roads and footpaths (tile control points, width in tiles). Painted as earth; bridges where they cross water. */
export const ROADS_BASE: Road[] = [
  // Work street: winds north from the square past RubrixCode and the studio to Switch's forecourt.
  { pts: [[48.5, 31], [50, 28.4], [54, 27.5], [57.4, 25.6], [58.2, 22.6], [55.6, 20.1], [50.5, 20], [45.8, 19.8], [43.6, 17], [44.4, 13.6], [47.6, 11.7], [51, 11.2]], w: 3 },
  // West road: square -> bridge -> cottage lane -> west edge.
  { pts: [[42, 38.6], [38, 38.4], [34.5, 37.6], [30, 37.4], [25.5, 36.9], [20.5, 37.5], [15.5, 37.1], [10, 37.6], [4, 38.2]], w: 3 },
  // Library lane (across from the cottage) down to the kart paddock.
  { pts: [[22, 37.6], [23.5, 41.5], [22.5, 46.6], [18, 47.4], [12.5, 47], [8.5, 48.5], [7, 51]], w: 2 },
  // Footpath north into the enchanted wood, to the ruins gate.
  { pts: [[18.5, 37], [18.2, 33.5], [17, 29], [15, 24.5], [14.3, 20], [13.5, 16.5]], w: 2 },
  // Footpath from the work street west over the stream into the wood (back door of the ruins).
  { pts: [[44, 19.4], [40, 19.8], [36, 20.8], [31, 21.2], [26, 19.6], [21.5, 16.5], [19.5, 13.5]], w: 2 },
  // Castle approach: from the square north-east to the foot of the castle stairs.
  { pts: [[57.4, 25.6], [61.5, 26.2], [66, 25.4], [70.5, 24.3], [74.5, 23.6]], w: 3 },
  // On to the dragon's outcrop.
  { pts: [[74.5, 23.6], [79.5, 24], [84, 22], [86.8, 18.5], [88.5, 14.6]], w: 2 },
  // East road into the project quarter and the makers' court.
  { pts: [[55, 38.8], [59.5, 39.6], [64.5, 41], [69, 43.4], [73.5, 45.2], [79, 47.2], [85, 47.8], [90.5, 46.6], [92.5, 42.5], [92, 37]], w: 3 },
  // Upper lane: behind JustJobs to the inn, then up to the castle road.
  { pts: [[64.5, 41], [68, 37.4], [73, 35.8], [79, 35.4], [85.5, 35.4], [92, 37]], w: 2 },
  { pts: [[79, 35.4], [79.5, 30], [77.5, 26.5], [74.5, 23.6]], w: 2 },
  // Court -> south-west lane to the south road.
  { pts: [[73.5, 45.2], [69.5, 49.8], [64.5, 51.4], [60, 51.4], [55, 50.8], [49.4, 50.4]], w: 2 },
  // South road: square -> workshop -> harbour.
  { pts: [[48.5, 45], [48.2, 48.5], [49.2, 52.4], [50, 56.2], [49.4, 60], [47, 63.4], [45, 66.6]], w: 3 },
  // Harbour path along the beach, from the lake bridge to the lighthouse.
  { pts: [[33, 66.4], [38, 66.6], [44, 66.8], [50, 66.4], [56, 66.8], [62, 66.8], [70, 66.4], [78, 66.8], [84, 68], [87, 69.6]], w: 3 },
  // From the square's south-west corner down to the fishing dock.
  { pts: [[44.2, 45.6], [43.6, 48], [43, 50.4]], w: 2 },
  // Meadow lane: south road -> stable -> race start.
  { pts: [[50, 56.4], [53.6, 58.8], [58.5, 59.2], [63.8, 58.6]], w: 2 },
];

/**
 * The grown world (iteration 8): roads of the east downs, the Lantern Quarter and the south shore. They join the old
 * roads at their old end points and close into loops: quarter -> east downs -> district -> harbour -> sound bridge
 * -> south shore road -> district, and quarter -> downs -> wizard hill -> downs.
 */
export const ROADS_NEW: Road[] = [
  // East downs road: from the quarter's east end, across the downs, then south to the Lantern Quarter.
  { pts: [[92.5, 42.5], [97.5, 41], [103, 40.4], [109, 41.6], [113.4, 46], [114.2, 52], [112.4, 58], [111.2, 64]], w: 3 },
  // North-east road to the wizard's hill, and a link back down to the downs road (a loop).
  { pts: [[92, 37], [97.5, 34.4], [103.5, 31.6], [109.5, 29.8], [112.4, 26.6], [113.6, 24.2]], w: 2 },
  { pts: [[109.5, 29.8], [113, 34.5], [113.4, 46]], w: 2 },
  // Quarter -> south-east lane across the downs, joining the downs road.
  { pts: [[85, 47.8], [91.5, 52.5], [98, 55.6], [105, 58.4], [112.4, 58]], w: 2 },
  // Into the Lantern Quarter's square.
  { pts: [[111.2, 64], [110.6, 68], [108.4, 72]], w: 3 },
  // Harbour path: from the lighthouse headland round the head of the sound into the district.
  { pts: [[87, 69.6], [92, 70.6], [97, 71.4], [101, 73.4], [104.5, 75.4]], w: 3 },
  // District: west door to the plaza, a south way to the shore road, an east loop and the way back up.
  { pts: [[104.5, 75.4], [108, 75], [112.5, 75], [117.5, 74.4], [120, 70]], w: 2 },
  { pts: [[120, 70], [119.6, 62], [118.4, 56.6], [112.4, 58]], w: 2 },
  { pts: [[108.4, 72], [108, 75], [108.6, 79.2], [109.6, 82.2], [104.5, 82.2]], w: 2 },
  { pts: [[104.5, 75.4], [103, 79], [104.5, 82.2]], w: 2 },
  // South shore road, west to the fields.
  { pts: [[104.5, 82.2], [96, 82.4], [88, 82.6], [80, 82.2], [72, 82.8], [63.4, 82.6], [56, 82.4], [46, 82.8], [36, 82.2], [26, 82.6], [16, 82.4], [9, 82.8]], w: 3 },
  // The sound crossing: a plank bridge from the harbour path to the south shore.
  { pts: [[62, 66.8], [62.4, 72.4], [62.6, 79], [63.4, 82.6]], w: 3 },
  // Footpath from the shore road up to the south-west fields.
  { pts: [[26, 82.6], [24.6, 85.4], [21, 89.6]], w: 2 },
  // The water mill's lane: a loop off the downs road, past the mill yard on the east river.
  { pts: [[113.4, 43], [115.6, 43.8], [117.4, 45.4], [116.8, 48.4], [114.2, 50.6]], w: 2 },
  // The windmill's lane: a loop off the south-east lane, under the sails.
  { pts: [[98, 55.6], [100.4, 54.6], [103.6, 54.4], [106.4, 55.6], [105, 58.4]], w: 2 },
];

/** Roads and footpaths. The racing code reads this list, so it stays the single source. */
export const ROADS: Road[] = [...ROADS_BASE, ...ROADS_NEW];

/** The stream: from the spring in the wood to the lake, then on to the sea (tiles, radius in tiles). */
export const STREAM_UP: Pt[] = [[21.5, 7.5], [23.5, 10.5], [26, 14], [29, 18], [31, 23], [32, 28.5], [32.6, 33.5], [33, 38], [34, 43], [35.8, 47.5], [38, 51.5]];
export const STREAM_DOWN: Pt[] = [[38.5, 56], [37.4, 60.5], [36.6, 64.5], [36.2, 69], [36, 73]];
/** The east river: a waterfall under the wizard's hill, down the downs to the east sea. */
export const STREAM_EAST: Pt[] = [[119.5, 23.6], [120.3, 28], [121.2, 34], [120.6, 40], [121.8, 46], [123.4, 50]];
export const SPRING = { x: 21.5, y: 6.5, rx: 3.2, ry: 2.3 };
export const POND = { x: 24.5, y: 31, rx: 2.9, ry: 2.1 };
export const LAKE = { x: 39.5, y: 54.6, rx: 6.2, ry: 3.9 };

/** Meadow pony race: a dirt loop (closed, tiles). */
export const RACE_LOOP: Pt[] = [[65.6, 58.2], [69, 55.8], [74.5, 55.2], [80.5, 55.8], [83.6, 58.4], [81.5, 61.4], [75, 62.1], [68.5, 61.6], [65.2, 60.4]];

/** Kart circuit centreline (closed, clockwise on screen, first point on the start/finish line). Tiles. */
export const KART_LOOP: Pt[] = [
  // Top straight, then a hairpin (semicircle, centreline radius ~50 px), a long return straight, a sweeping chicane and the west bend.
  [14, 53.6], [21, 53.6], [24.2, 53.62], [27.4, 53.65], [28.59, 53.89], [29.59, 54.56], [30.26, 55.56], [30.5, 56.75], [30.26, 57.94], [29.59, 58.94], [28.59, 59.61], [27.4, 59.85],
  [25.4, 60.15], [22.6, 60.05], [19.8, 60.4], [16.8, 62], [13.2, 64.8], [8, 65.4], [4.6, 63], [4, 58.2], [6.6, 54.4],
];
/** Kart asphalt half-width (px) and the start/finish line (world px, vertical line across the top straight). */
export const KART_HALF = 26;
export const KART_START = { x: 14 * TILE, y: 53.6 * TILE };

/** Dense kart centreline in world px with arc length s (px), starting at the start/finish line. */
export function kartCentreline(): { x: number; y: number; s: number }[] {
  const pts = spline(KART_LOOP, true, 0.1);
  let s = 0;
  return pts.map(([x, y], i) => {
    if (i > 0) s += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]) * TILE;
    return { x: x * TILE, y: y * TILE, s };
  });
}

/** Raised ground (castle hill and the dragon's outcrop): ellipse-ish blobs with noisy rims. */
const HILLS = [
  { x: 74.5, y: 9, rx: 12.6, ry: 13, p: 3, stairs: [73, 75] as const },
  { x: 90.4, y: 9, rx: 4.6, ry: 4.4, p: 2.6, stairs: [88, 89] as const },
  // The wizard's hill in the north-east (iteration 8).
  { x: 114.5, y: 12.5, rx: 8, ry: 9, p: 2.8, stairs: [113, 114] as const },
];
function inHill(h: (typeof HILLS)[number], tx: number, ty: number) {
  const dx = (tx + 0.5 - h.x) / h.rx;
  const dy = (ty + 0.5 - h.y) / h.ry;
  const a = Math.atan2(dy, dx);
  const wob = 1 + 0.05 * Math.sin(a * 3 + h.x) + 0.035 * Math.sin(a * 5 + 1.3);
  return (Math.abs(dx) ** h.p + Math.abs(dy) ** h.p) ** (1 / h.p) < wob;
}

/** Tiles that sit on top of a hill (including its cliff band). Used by the ground baker for rock-side shading. */
export function raisedMask(): Uint8Array {
  const m = new Uint8Array(TW * TH);
  for (const h of HILLS) for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) if (inHill(h, tx, ty)) m[ty * TW + tx] = 1;
  return m;
}

const sampled = (r: Road) => spline(r.pts, false);

/** Tiles that must stay clear of solid clutter: roads, paths, bridges, stairs, the race loop and the kart circuit. */
export function roadMask(roads: Road[] = ROADS): Uint8Array {
  const g = buildTerrain();
  const m = new Uint8Array(TW * TH);
  const disc = (cx: number, cy: number, r: number) => {
    for (let ty = Math.floor(cy - r - 1); ty <= Math.ceil(cy + r + 1); ty++)
      for (let tx = Math.floor(cx - r - 1); tx <= Math.ceil(cx + r + 1); tx++)
        if (tx >= 0 && ty >= 0 && tx < TW && ty < TH && Math.hypot(tx + 0.5 - cx, ty + 0.5 - cy) < r) m[ty * TW + tx] = 1;
  };
  for (const r of roads) for (const [x, y] of sampled(r)) disc(x, y, r.w / 2 + 0.05);
  for (const [x, y] of spline(RACE_LOOP, true)) disc(x, y, 1.6);
  for (let i = 0; i < TW * TH; i++) if (g[i] === T.Track || g[i] === T.Stairs || g[i] === T.Deck) m[i] = 1;
  return m;
}

/** Terrain grid (tiles). Organic pixel edges are added by the ground baker. */
export function buildTerrain(): Uint8Array {
  const g = new Uint8Array(TW * TH);
  const get = (x: number, y: number) => (x >= 0 && y >= 0 && x < TW && y < TH ? g[y * TW + x] : T.Grass);
  const set = (x: number, y: number, v: T) => {
    if (x >= 0 && y >= 0 && x < TW && y < TH) g[y * TW + x] = v;
  };
  const R = rng(42);
  // Base: grass, with warm earth around the lively parts of town (square, market, work street, quarter, harbour).
  // The original 96x80 map is painted first, in its original order, so every old tile keeps its value.
  const EARTH = [
    { x: 48.5, y: 38.5, rx: 11, ry: 9 },
    { x: 52, y: 24, rx: 6, ry: 6 },
    { x: 53, y: 12, rx: 7, ry: 3 },
    { x: 73, y: 42, rx: 11, ry: 5 },
    { x: 47, y: 62, rx: 6, ry: 3.5 },
  ];
  // Earth patches of the grown world: the downs crossroads, the Lantern Quarter, the south shore yards.
  const EARTH2 = [
    { x: 112, y: 42, rx: 6, ry: 4 },
    { x: 108, y: 75, rx: 8, ry: 5.5 },
    { x: 112, y: 59, rx: 5, ry: 3 },
    { x: 62, y: 84.5, rx: 6, ry: 2.5 },
    { x: 24, y: 85, rx: 5, ry: 2.5 },
  ];
  for (let y = 0; y < OLD_TH; y++)
    for (let x = 0; x < OLD_TW; x++) {
      const n = Math.sin(x * 0.61 + R() * 0.4) * Math.cos(y * 0.53) + Math.sin((x + y) * 0.23);
      const inEarth = EARTH.some((e) => Math.hypot((x - e.x) / e.rx, (y - e.y) / e.ry) < 1 + n * 0.12);
      set(x, y, inEarth && n < 0.3 ? T.Dirt : T.Grass);
    }
  const R2 = rng(43);
  for (let y = 0; y < TH; y++)
    for (let x = 0; x < TW; x++) {
      if (x < OLD_TW && y < OLD_TH) continue;
      const n = Math.sin(x * 0.61 + R2() * 0.4) * Math.cos(y * 0.53) + Math.sin((x + y) * 0.23);
      const inEarth = EARTH2.some((e) => Math.hypot((x - e.x) / e.rx, (y - e.y) / e.ry) < 1 + n * 0.12);
      set(x, y, inEarth && n < 0.3 ? T.Dirt : T.Grass);
    }
  // Coasts. The old sea along the south is now a sheltered SOUND: the harbour keeps its pier and boats, a south
  // shore lies beyond it (fields, a shore road, the Lantern Quarter), and the open sea wraps the new south and east.
  const bank = (x: number) => Math.round(81.6 + Math.sin(x / 6) * 0.8 + Math.sin(x / 11 + 1) * 0.9); // north edge of the south shore
  const shoreOld = (x: number) => {
    const head = 3.2 * Math.exp(-(((x - 89.5) / 4.5) ** 2));
    return Math.round(70.6 + Math.sin(x / 5.5) * 0.9 + Math.sin(x / 13 + 2) * 1.2 + head);
  };
  const north = (x: number) => {
    if (x < 96) return shoreOld(x);
    const k = Math.min(1, (x - 95) / 6);
    return Math.round(shoreOld(95) + (bank(x) - shoreOld(95)) * k * k * (3 - 2 * k)); // the sound's head closes in a cove
  };
  const outerS = (x: number) => Math.round(92.4 + Math.sin(x / 7) * 0.9 + Math.sin(x / 17 + 2) * 0.7);
  const outerE = (y: number) => Math.round(123.6 + Math.sin(y / 6.5) * 1.2 + Math.sin(y / 15) * 1.0);
  for (let x = 0; x < TW; x++) {
    const beach = 3 + Math.round(Math.sin(x / 7 + 1) * 0.8);
    const sn = north(x);
    const bk = bank(x);
    for (let y = sn - beach; y < bk; y++) set(x, y, y < sn ? T.Sand : T.Water);
    if (sn >= bk) for (let y = bk - 1; y <= bk + 1; y++) set(x, y, T.Sand); // sound closed: a sand bar
    // the south shore: a two-tile beach on the sound, then grass
    for (let y = bk; y < bk + 2; y++) set(x, y, T.Sand);
    // the open sea along the south edge, with a beach
    const os = outerS(x);
    for (let y = os - 2; y < TH; y++) set(x, y, y < os ? T.Sand : T.Water);
  }
  for (let y = 0; y < TH; y++) {
    const oe = outerE(y);
    for (let x = oe - 2; x < TW; x++) set(x, y, x < oe ? T.Sand : T.Water);
  }
  // Water: spring pond, stream, village pond, lake.
  const ell = (e: { x: number; y: number; rx: number; ry: number }, v: T) => {
    for (let y = Math.floor(e.y - e.ry - 1); y <= e.y + e.ry + 1; y++)
      for (let x = Math.floor(e.x - e.rx - 1); x <= e.x + e.rx + 1; x++) {
        const a = Math.atan2(y + 0.5 - e.y, x + 0.5 - e.x);
        if (Math.hypot((x + 0.5 - e.x) / e.rx, (y + 0.5 - e.y) / e.ry) < 1 + 0.08 * Math.sin(a * 3 + e.x)) set(x, y, v);
      }
  };
  const river = (pts: Pt[], r0: number, r1: number) => {
    const s = spline(pts, false);
    s.forEach(([cx, cy], i) => {
      const r = r0 + ((r1 - r0) * i) / s.length + 0.18 * Math.sin(i * 0.09);
      for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++)
        for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < r) set(x, y, T.Water);
    });
  };
  ell(SPRING, T.Water);
  river(STREAM_UP, 1.05, 1.6);
  river(STREAM_DOWN, 1.5, 1.8);
  river(STREAM_EAST, 0.9, 1.4);
  ell(POND, T.Water);
  ell(LAKE, T.Water);
  // The Lantern Quarter's canal: a channel from the head of the sound along the south side of the square. The roads
  // that cross it (below) turn into plank footbridges.
  for (let x = 98; x < 114; x++) for (let y = 79; y < 81; y++) if (x > 99 || y === 79) set(x, y, T.Water);
  // Hills: grass on top, a cliff ring (two tiles deep on the south face), stairs cut through the south face.
  for (const h of HILLS) {
    const inside = (x: number, y: number) => y >= 0 && inHill(h, x, y);
    for (let y = 0; y < TH; y++)
      for (let x = 0; x < TW; x++) {
        if (!inside(x, y)) continue;
        const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y + 1) || !inside(x, y + 2);
        set(x, y, edge ? T.Cliff : T.Grass);
      }
    // Stairs: a straight two-step-tile flight at the lowest point of the south face, opened to the top.
    let bottom = 0;
    for (let x = h.stairs[0]; x <= h.stairs[1]; x++) for (let y = 0; y < TH; y++) if (get(x, y) === T.Cliff && y > h.y) bottom = Math.max(bottom, y);
    for (let x = h.stairs[0]; x <= h.stairs[1]; x++) {
      set(x, bottom, T.Stairs);
      set(x, bottom - 1, T.Stairs);
      for (let y = bottom - 2; y > h.y && get(x, y) === T.Cliff; y--) set(x, y, T.Grass);
    }
  }
  // Fields by the cottage.
  for (let y = 27; y < 33; y++) for (let x = 3; x < 9; x++) if (!(x === 3 && y === 27)) set(x, y, T.Soil);
  // Crop fields of the grown world: the downs (east) and the south shore.
  const field = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (get(x, y) === T.Grass) set(x, y, T.Soil);
  };
  field(99, 44, 107, 50);
  field(117, 29, 122, 35);
  field(14, 88, 30, 91);
  field(40, 88, 56, 91);
  field(70, 88, 84, 91);
  // Roads (bridges over water).
  const paint = (cx: number, cy: number, r: number, v: T) => {
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++)
      for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
        if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) >= r) continue;
        const t = get(x, y);
        if (t === T.Plaza || t === T.Cliff || t === T.Stairs || t === T.Soil) continue;
        set(x, y, t === T.Water || t === T.Deck ? T.Deck : v);
      }
  };
  for (const r of ROADS) sampled(r).forEach(([x, y], i) => paint(x, y, r.w / 2 + 0.05 + 0.12 * Math.sin(i * 0.05 + r.pts[0][0]), T.Dirt));
  // The race: a dirt loop through the south-east meadow (grass infield).
  for (const [x, y] of spline(RACE_LOOP, true)) paint(x, y, 0.85, T.Dirt);
  // Town square (fixed) and the small paved squares.
  for (let y = 30; y < 47; y++) for (let x = 40; x < 57; x++) if (Math.hypot(x + 0.5 - 48.5, y + 0.5 - 38.5) < 7) set(x, y, T.Plaza);
  for (let y = 8; y < 13; y++) for (let x = 46; x < 60; x++) if (Math.hypot((x + 0.5 - 53) / 6.2, (y + 0.5 - 11.2) / 1.9) < 1) set(x, y, T.Plaza); // Switch forecourt
  for (let y = 42; y < 49; y++) for (let x = 70; x < 78; x++) if (Math.hypot((x + 0.5 - 73.6) / 3.1, (y + 0.5 - 45.4) / 2.2) < 1) set(x, y, T.Plaza); // makers' court
  for (let y = 18; y < 21; y++) for (let x = 70; x < 79; x++) if (get(x, y) === T.Grass && Math.hypot((x + 0.5 - 74.5) / 4.2, (y + 0.5 - 19.6) / 1.3) < 1) set(x, y, T.Plaza); // castle terrace
  // The Lantern Quarter's square and the little paved yards (station forecourts are drawn by the structures).
  for (let y = 70; y < 81; y++) for (let x = 102; x < 115; x++) if (Math.hypot((x + 0.5 - 108.5) / 4.6, (y + 0.5 - 75.5) / 3.4) < 1) set(x, y, T.Plaza);
  // Kart circuit: asphalt tiles cover every pixel within KART_HALF of the centreline (the baker trims to the curve).
  for (const [cx, cy] of spline(KART_LOOP, true, 0.1)) {
    const r = KART_HALF / TILE;
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++)
      for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
        const dx = Math.max(0, Math.abs(cx - x - 0.5) - 0.5);
        const dy = Math.max(0, Math.abs(cy - y - 0.5) - 0.5);
        if (Math.hypot(dx, dy) < r) set(x, y, T.Track);
      }
  }
  // Fishing dock on the lake's north shore (the dock sprite sits on these planks) and the pier into the sea.
  for (let y = 50; y < 53; y++) for (let x = 42; x < 44; x++) set(x, y, y === 50 ? T.Dirt : T.Deck);
  for (let y = 68; y < 78; y++) for (let x = 44; x < 47; x++) if (get(x, y) === T.Water || y >= 70) set(x, y, T.Deck);
  // A second, narrower pier further east (the sailboats' mooring).
  for (let y = 69; y < 77; y++) for (let x = 76; x < 78; x++) if (get(x, y) === T.Water || get(x, y) === T.Sand) set(x, y, T.Deck);
  return g;
}

export type LocationId =
  | 'plaza'
  | 'about'
  | 'education'
  | 'rubrixcode'
  | 'freelance'
  | 'switch'
  | 'belle'
  | 'justjobs'
  | 'holiday-upsell'
  | 'fileconverter'
  | 'autest'
  | 'prismix'
  | 'skills'
  | 'contact';

export type Group = 'Start' | 'About' | 'Experience' | 'Projects' | 'Skills' | 'Contact';

export type Location = {
  id: LocationId;
  hash: string;
  label: string;
  group: Group;
  prompt: string;
  dialog: string;
  /** interaction point (world px); filled from the building door when `building` is set */
  at: { x: number; y: number };
  building?: BuildingSpec & { x: number; y: number };
};

const B = (x: number, y: number, spec: BuildingSpec) => ({ ...spec, x: px(x), y: px(y) });

export const LOCATIONS: Location[] = [
  { id: 'plaza', hash: 'start', label: 'Town square', group: 'Start', prompt: 'READ', dialog: 'dlg-welcome', at: { x: px(52), y: px(34) } },
  { id: 'about', hash: 'about', label: 'Home', group: 'About', prompt: 'OPEN PROFILE', dialog: 'dlg-about', at: { x: 0, y: 0 }, building: B(13, 35, { w: 72, roof: 'thatch', wall: 'cream', chimney: true, sign: 'HOME', seed: 3, look: 'home' }) },
  { id: 'education', hash: 'education', label: 'Library', group: 'About', prompt: 'ENTER', dialog: 'dlg-education', at: { x: 0, y: 0 }, building: B(19.6, 45.2, { w: 88, roof: 'teal', wall: 'stone', tall: 6, doorX: 6, sign: 'LIBRARY', seed: 5, look: 'library' }) },
  { id: 'rubrixcode', hash: 'rubrixcode', label: 'RubrixCode', group: 'Experience', prompt: 'VIEW ROLE', dialog: 'dlg-rubrixcode', at: { x: 0, y: 0 }, building: B(53.5, 25.5, { w: 80, roof: 'terracotta', wall: 'plaster', sign: 'RUBRIXCODE', seed: 7, look: 'office' }) },
  { id: 'freelance', hash: 'freelance', label: 'Freelance studio', group: 'Experience', prompt: 'VIEW ROLE', dialog: 'dlg-freelance', at: { x: 0, y: 0 }, building: B(48, 18.25, { w: 72, roof: 'plank', wall: 'timber', chimney: true, sign: 'STUDIO', seed: 9, look: 'studio' }) },
  { id: 'switch', hash: 'switch', label: 'Switch Communications', group: 'Experience', prompt: 'ENTER', dialog: 'dlg-switch', at: { x: 0, y: 0 }, building: B(53, 9.5, { w: 120, roof: 'slate', wall: 'cream', tall: 16, antenna: true, sign: 'SWITCH', seed: 11, look: 'telecom' }) },
  { id: 'belle', hash: 'belle', label: 'Belle', group: 'Projects', prompt: 'VIEW PROJECT', dialog: 'dlg-belle', at: { x: 0, y: 0 }, building: B(61, 37.5, { w: 60, roof: 'pink', wall: 'pink', tall: 18, doorX: -6, sign: 'BELLE', seed: 13, look: 'boutique' }) },
  { id: 'justjobs', hash: 'justjobs', label: 'JustJobs', group: 'Projects', prompt: 'VIEW PROJECT', dialog: 'dlg-justjobs', at: { x: 0, y: 0 }, building: B(73.5, 42.5, { w: 72, roof: 'terracotta', wall: 'cream', sign: 'JUSTJOBS', seed: 15, look: 'post' }) },
  { id: 'holiday-upsell', hash: 'holiday-upsell', label: 'Holiday Upsell', group: 'Projects', prompt: 'VIEW PROJECT', dialog: 'dlg-holiday-upsell', at: { x: 0, y: 0 }, building: B(84, 33.5, { w: 72, roof: 'thatch', wall: 'plaster', chimney: true, sign: 'INN', seed: 17, look: 'inn' }) },
  { id: 'fileconverter', hash: 'fileconverter', label: 'FileConverter', group: 'Projects', prompt: 'VIEW PROJECT', dialog: 'dlg-fileconverter', at: { x: 0, y: 0 }, building: B(64.5, 49.5, { w: 80, roof: 'metal', wall: 'stone', sign: 'FILES', seed: 19, look: 'warehouse' }) },
  { id: 'autest', hash: 'autest', label: 'AuTest', group: 'Projects', prompt: 'VIEW PROJECT', dialog: 'dlg-autest', at: { x: 0, y: 0 }, building: B(81, 46, { w: 64, roof: 'blue', wall: 'glass', sign: 'AUTEST', seed: 21, look: 'lab' }) },
  { id: 'prismix', hash: 'prismix', label: 'Prismix (in development)', group: 'Projects', prompt: 'VIEW PROJECT', dialog: 'dlg-prismix', at: { x: 0, y: 0 }, building: B(88.2, 43.7, { w: 48, roof: 'violet', wall: 'cream', sign: 'PRISMIX', seed: 23, look: 'site' }) },
  { id: 'skills', hash: 'skills', label: 'Workshop', group: 'Skills', prompt: 'OPEN PATCH PANEL', dialog: 'dlg-skills', at: { x: 0, y: 0 }, building: B(44.5, 62, { w: 80, roof: 'plank', wall: 'timber', chimney: true, sign: 'WORKSHOP', seed: 25, look: 'workshop' }) },
  { id: 'contact', hash: 'contact', label: 'Lighthouse', group: 'Contact', prompt: 'SEND MESSAGE', dialog: 'dlg-contact', at: { x: px(87.5), y: px(71) + 6 } },
];

export const SPAWN = { x: px(48) + 8, y: px(42) };

/** Large fantasy structures (castle keep, stable, ruins gate) from art/fantasy.ts FANTASY_BUILDINGS. */
export type LandmarkPlacement = { kind: string; x: number; y: number };
export const LANDMARKS: LandmarkPlacement[] = [
  { kind: 'castle', x: px(74.5), y: px(18.5) },
  { kind: 'stable', x: px(60), y: px(57.5) },
  { kind: 'ruinsGate', x: px(13.5), y: px(15.5) },
];

export type PropPlacement = { kind: string; x: number; y: number; arg?: string; solid?: boolean };

/** Hand-placed props (ground decals like flowers/tufts are scattered by the ground baker). */
export const PROPS: PropPlacement[] = [
  // Town square (kept as the owner likes it).
  { kind: 'fountain', x: px(48) + 8, y: px(39), solid: true },
  { kind: 'signpost', x: px(52) + 8, y: px(34) + 2, arg: 'WELCOME', solid: true },
  { kind: 'noticeboard', x: px(44), y: px(34), solid: true },
  { kind: 'stall', x: px(43), y: px(44), arg: '4,I', solid: true },
  { kind: 'stall', x: px(54), y: px(44), arg: 'U,I', solid: true },
  { kind: 'lamp', x: px(46), y: px(32), solid: true },
  { kind: 'lamp', x: px(51), y: px(46), solid: true },
  // Signposts at the forks.
  { kind: 'signpost', x: px(45) + 12, y: px(33) + 2, arg: 'WORK', solid: true },
  { kind: 'signpost', x: px(58) + 6, y: px(36) + 12, arg: 'PROJECTS', solid: true },
  { kind: 'signpost', x: px(39), y: px(36) + 8, arg: 'HOME', solid: true },
  { kind: 'signpost', x: px(45) + 14, y: px(50), arg: 'HARBOUR', solid: true },
  { kind: 'signpost', x: px(59), y: px(32) + 12, arg: 'CASTLE', solid: true },
  { kind: 'signpost', x: px(20) + 8, y: px(41), arg: 'KARTS', solid: true },
  { kind: 'signpost', x: px(20) + 4, y: px(34) + 4, arg: 'RUINS', solid: true },
  // West village.
  { kind: 'well', x: px(26) + 4, y: px(34) + 12, solid: true },
  { kind: 'stump', x: px(27), y: px(42) },
  { kind: 'fence', x: px(2) + 8, y: px(26) + 6, arg: '112' },
  { kind: 'fence', x: px(2) + 8, y: px(33) + 6, arg: '112' },
  // Work street.
  { kind: 'cart', x: px(59) + 8, y: px(32) + 4, solid: true },
  { kind: 'lamp', x: px(46), y: px(25), solid: true },
  { kind: 'lamp', x: px(60), y: px(21), solid: true },
  { kind: 'lamp', x: px(41) + 8, y: px(13), solid: true },
  // Project quarter.
  { kind: 'lamp', x: px(63), y: px(43) + 8, solid: true },
  { kind: 'lamp', x: px(83), y: px(45) + 8, solid: true },
  // Harbour + lighthouse.
  { kind: 'mailbox', x: px(85) + 8, y: px(71) + 6, solid: true },
  { kind: 'lighthouse', x: px(90), y: px(71) + 4, solid: true },
  { kind: 'boat', x: px(29), y: px(75) },
  { kind: 'boat', x: px(66), y: px(75) },
  { kind: 'workbench', x: px(40) + 8, y: px(62) + 10, solid: true },
];

export const ARCADE_CABINETS: PropPlacement[] = [];

export type TreePlacement = { kind: TreeKind; x: number; y: number; seed: number };

/** Areas kept free of tree candidates (world px ellipses): open meadows, courts, approaches, paths. */
const NO_TREES: { x: number; y: number; rx: number; ry: number }[] = [
  { x: px(13.5), y: px(12.5), rx: px(6.5), ry: px(5) }, // ruins court
  { x: px(6.5), y: px(10), rx: px(2.4), ry: px(2) }, // the egg's hollow
  { x: px(9), y: px(11.5), rx: px(2.5), ry: px(0.9) }, // the hidden gap to it
  { x: px(74.5), y: px(21), rx: px(7), ry: px(3) }, // castle terrace + stairs
  { x: px(74.5), y: px(58.6), rx: px(12), ry: px(5.4) }, // race meadow
  { x: px(17.5), y: px(59.5), rx: px(17), ry: px(9.5) }, // kart circuit
  { x: px(60), y: px(58.8), rx: px(4), ry: px(1.6) }, // stable front
  { x: px(43), y: px(50), rx: px(2.5), ry: px(1.5) }, // dock
  { x: px(16), y: px(49), rx: px(7), ry: px(2) }, // library front + kart arch
  { x: px(48.5), y: px(38.5), rx: px(10), ry: px(10) }, // square
  { x: px(90.3), y: px(10), rx: px(3), ry: px(2.5) }, // roost
];

/** Trees: forest borders, the dense enchanted wood, groves and orchards, and scattered trees. */
export function buildTreeCandidates(): TreePlacement[] {
  let R = rng(7);
  const out: TreePlacement[] = [];
  // The original pass sees only the original roads, so every old tree keeps its place (and its random draws).
  let road = roadMask(ROADS_BASE);
  const onRoad = (x: number, y: number) => road[Math.max(0, Math.min(TH - 1, Math.floor(y / TILE))) * TW + Math.max(0, Math.min(TW - 1, Math.floor(x / TILE)))] === 1;
  const ok = (x: number, y: number) =>
    !NO_TREES.some((z) => Math.hypot((x - z.x) / z.rx, (y - z.y) / z.ry) < 1) && !onRoad(x - 6, y - 6) && !onRoad(x + 6, y - 6) && !onRoad(x - 6, y + 2) && !onRoad(x + 6, y + 2);
  const push = (kind: TreeKind, x: number, y: number) => {
    if (ok(x, y)) out.push({ kind, x: Math.round(x), y: Math.round(y), seed: Math.floor(R() * 1000) });
  };
  // Natural stands: random points kept at least `gap` px apart (a cheap Poisson-disc), so the wood and the
  // borders read as growth with clearings, never as a lattice. Seeded, so every build is identical.
  const stand = (x0: number, y0: number, x1: number, y1: number, gap: number, tries: number, pick: () => TreeKind) => {
    const placed: { x: number; y: number }[] = [];
    for (let i = 0; i < tries; i++) {
      const x = x0 + R() * (x1 - x0);
      const y = y0 + R() * (y1 - y0);
      if (placed.some((q) => Math.hypot(q.x - x, q.y - y) < gap)) continue;
      // thin out toward the stand's inner edge a little, so clearings appear
      if (R() < 0.12) continue;
      placed.push({ x, y });
      push(pick(), x, y);
    }
  };
  // Enchanted wood (north-west): dense, darker mix of conifers and round trees.
  stand(12, 22, px(29), px(23), 17, 2200, () => (R() < 0.5 ? 'conifer' : 'round'));
  // Forest border (north edge east of the wood, west and east edges).
  stand(px(29), 22, OLD_W, 62, 19, 900, () => (R() < 0.35 ? 'conifer' : 'round'));
  stand(12, px(23), 52, px(49), 19, 700, () => (R() < 0.4 ? 'conifer' : 'round'));
  stand(OLD_W - 52, px(20), OLD_W - 12, px(66), 19, 900, () => (R() < 0.4 ? 'conifer' : 'round'));
  // Castle hill: trees behind and beside the keep.
  for (let i = 0; i < 26; i++) push(R() < 0.55 ? 'conifer' : 'round', px(64 + R() * 21), px(3 + R() * 14));
  // Blossom grove (west of the library) and the orchard (between the library and the stream).
  for (let i = 0; i < 10; i++) push('blossom', px(3 + (i % 4) * 2.4) + Math.floor(R() * 12), px(40 + Math.floor(i / 4) * 2.6) + Math.floor(R() * 10));
  for (let i = 0; i < 9; i++) push('fruit', px(25.6 + (i % 3) * 1.9) + Math.floor(R() * 6), px(40.5 + Math.floor(i / 3) * 2.2) + Math.floor(R() * 6));
  for (let i = 0; i < 4; i++) push('fruit', px(10.5 + i * 1.6), px(25.5) + Math.floor(R() * 6));
  // Quiet garden copses and meadow trees (east and north-east).
  for (let i = 0; i < 14; i++) push(R() < 0.3 ? 'blossom' : 'round', px(78 + R() * 16), px(20 + R() * 10));
  for (let i = 0; i < 10; i++) push(R() < 0.5 ? 'round' : 'fruit', px(86 + R() * 8), px(50 + R() * 14));
  // Scattered trees everywhere else (the engine drops those off grass, on paths or near buildings).
  const kinds: TreeKind[] = ['round', 'round', 'conifer', 'round', 'blossom', 'fruit'];
  for (let i = 0; i < 170; i++) push(kinds[Math.floor(R() * kinds.length)], Math.floor(R() * OLD_W), Math.floor(R() * px(68)));
  // ---- The grown world (own random stream, all roads): east forest edge, the downs, the south shore.
  R = rng(8);
  road = roadMask();
  const mixed = () => (R() < 0.38 ? 'conifer' : 'round');
  stand(px(96), 22, px(124), px(26), 21, 700, mixed); // north-east, around the wizard's hill
  stand(px(97), px(26), px(124), px(48), 21, 600, mixed);
  stand(px(96), px(48), px(124), px(79), 22, 600, mixed);
  stand(px(113), px(14), px(124), px(22), 20, 200, () => 'conifer');
  stand(px(0), px(81), px(128), px(92), 24, 700, mixed); // south shore, thin
  for (let i = 0; i < 70; i++) push(kinds[Math.floor(R() * kinds.length)], Math.floor(px(96) + R() * px(32)), Math.floor(R() * px(76)));
  for (let i = 0; i < 40; i++) push(kinds[Math.floor(R() * kinds.length)], Math.floor(R() * px(96)), Math.floor(px(81) + R() * px(10)));
  for (let i = 0; i < 8; i++) push('blossom', px(99 + (i % 4) * 2.2) + Math.floor(R() * 10), px(52 + Math.floor(i / 4) * 2.4) + Math.floor(R() * 8)); // a blossom copse south of the fields
  return out;
}

export type NpcSpec = { look: number; route: { x: number; y: number }[]; line?: string; name?: string };

/** Villagers. Lines are true, short hints (no invented testimonials). */
export const NPCS: NpcSpec[] = [
  { look: 0, route: [{ x: px(44), y: px(37) }, { x: px(53), y: px(37) }, { x: px(53), y: px(42) }, { x: px(44), y: px(42) }], name: 'Baker', line: 'Welcome! The work street is north of the square: three jobs, oldest first.' },
  { look: 1, route: [{ x: px(49.6), y: px(29.6) }, { x: px(54), y: px(28) }, { x: px(57.6), y: px(24.4) }, { x: px(58.3), y: px(22.2) }, { x: px(55.4), y: px(20.6) }, { x: px(46), y: px(20.4) }, { x: px(44), y: px(15) }, { x: px(48), y: px(12) }, { x: px(44), y: px(15) }, { x: px(46), y: px(20.4) }, { x: px(55.4), y: px(20.6) }, { x: px(58.3), y: px(22.2) }, { x: px(57.6), y: px(24.4) }, { x: px(54), y: px(28) }], name: 'Courier', line: 'At the end of the work street is Switch Communications. Ask to see the Parity Board.' },
  { look: 2, route: [{ x: px(59.5), y: px(40) }, { x: px(65), y: px(41.8) }, { x: px(70), y: px(44.4) }], name: 'Gardener', line: 'These six buildings are Saoud’s six projects. Each door opens its case study.' },
  { look: 3, route: [{ x: px(9), y: px(38.2) }, { x: px(25), y: px(37.6) }], name: 'Neighbour', line: 'The cottage is Saoud’s. The library across the lane holds his degree.' },
  { look: 4, route: [{ x: px(40), y: px(67.2) }, { x: px(62), y: px(67.4) }, { x: px(78), y: px(67.4) }], name: 'Fisher', line: 'Fish off the pier any time. The lighthouse at the far end is where you send Saoud a message.' },
  { look: 5, route: [{ x: px(48.6), y: px(49) }, { x: px(50), y: px(55) }, { x: px(48.6), y: px(61) }] },
  { look: 7, route: [{ x: px(50), y: px(43) + 4 }, { x: px(54), y: px(43) + 4 }], name: 'Wren', line: 'Not sure where to go? The Wayfinder table by the fountain shows every place in town. Press M for the map from anywhere, or pin a place and I will point the way.' },
  { look: 8, route: [{ x: px(55), y: px(59.4) }, { x: px(62.4), y: px(59.4) }], name: 'Stable keeper', line: 'Fancy a gallop? One lap of the meadow, through all four flags.' },
  { look: 9, route: [{ x: px(11), y: px(13.8) }, { x: px(16), y: px(13.8) }], name: 'Scholar', line: 'This is the Runner’s Stone. The line carved at its foot is Saoud’s, in Urdu. Press E at the stone to read it.' },
  { look: 6, route: [{ x: px(44), y: px(46) }, { x: px(52), y: px(46) }], name: 'Knight', line: 'A dragon lives on the high rock in the north-east. It is friendly if you are polite.' },
  { look: 2, route: [{ x: 640, y: 622 }, { x: 704, y: 626 }], name: 'Conductor', line: 'The enchanted railway runs a loop round the whole world and stops at four stations. Climb the stone stairs, wait on the platform, and press E when the train is in.' },
  { look: 5, route: [{ x: px(105.6), y: px(77.8) }, { x: px(111), y: px(77.8) }], name: 'Lamplighter', line: 'This is the Lantern Quarter, new ground east of the harbour. I light every lantern at dusk.' },
];
