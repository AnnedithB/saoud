import { buildTerrain, KART_LOOP, LOCATIONS, RACE_LOOP, raisedMask, ROADS, spline, T, TH, TILE, TW } from '@/world/town/map';

/**
 * The atlas inset: a line-art plan of the town, derived at build time from the SAME terrain grid,
 * roads, circuit and building positions the Explore World uses (src/world/town/map.ts). Marching
 * squares over a lightly blurred mask gives the coastline / hill contours; everything is simplified
 * and written as short SVG path strings (units: 1/10 tile). Server-only: no client code.
 */

type P = [number, number];
const U = 10; // path units per tile

// ---------------------------------------------------------------- scalar field + marching squares

/** Box-blurs a 0/1 mask `passes` times (3x3). Edges clamp. */
function blur(mask: Float32Array, passes: number): Float32Array {
  let a = mask;
  for (let p = 0; p < passes; p++) {
    const b = new Float32Array(a.length);
    for (let y = 0; y < TH; y++)
      for (let x = 0; x < TW; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = Math.min(TW - 1, Math.max(0, x + dx));
            const yy = Math.min(TH - 1, Math.max(0, y + dy));
            s += a[yy * TW + xx];
          }
        b[y * TW + x] = s / 9;
      }
    a = b;
  }
  return a;
}

/** Contour polylines of `f` (sampled at tile centres) at `level`. Points are in tile coordinates. */
function contour(f: Float32Array, level: number): P[][] {
  const v = (x: number, y: number) => f[y * TW + x];
  // an edge is identified by its two sample corners; the crossing sits between their centres
  const key = (x0: number, y0: number, x1: number, y1: number) => `${x0},${y0}|${x1},${y1}`;
  const pt = new Map<string, P>();
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const k = key(x0, y0, x1, y1);
    if (!pt.has(k)) {
      const a = v(x0, y0);
      const b = v(x1, y1);
      const t = (level - a) / (b - a);
      pt.set(k, [x0 + 0.5 + (x1 - x0) * t, y0 + 0.5 + (y1 - y0) * t]);
    }
    return k;
  };
  const adj = new Map<string, string[]>();
  const link = (a: string, b: string) => {
    (adj.get(a) ?? adj.set(a, []).get(a)!).push(b);
    (adj.get(b) ?? adj.set(b, []).get(b)!).push(a);
  };
  for (let y = 0; y < TH - 1; y++)
    for (let x = 0; x < TW - 1; x++) {
      const tl = v(x, y) >= level;
      const tr = v(x + 1, y) >= level;
      const br = v(x + 1, y + 1) >= level;
      const bl = v(x, y + 1) >= level;
      const idx = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
      if (idx === 0 || idx === 15) continue;
      const top = () => edge(x, y, x + 1, y);
      const right = () => edge(x + 1, y, x + 1, y + 1);
      const bottom = () => edge(x, y + 1, x + 1, y + 1);
      const left = () => edge(x, y, x, y + 1);
      switch (idx) {
        case 1: case 14: link(left(), bottom()); break;
        case 2: case 13: link(bottom(), right()); break;
        case 3: case 12: link(left(), right()); break;
        case 4: case 11: link(top(), right()); break;
        case 6: case 9: link(top(), bottom()); break;
        case 7: case 8: link(left(), top()); break;
        case 5:
        case 10: {
          const centre = (v(x, y) + v(x + 1, y) + v(x + 1, y + 1) + v(x, y + 1)) / 4 >= level;
          if ((idx === 5) === centre) {
            link(left(), top());
            link(bottom(), right());
          } else {
            link(left(), bottom());
            link(top(), right());
          }
          break;
        }
      }
    }
  // chain segments into polylines
  const seen = new Set<string>();
  const out: P[][] = [];
  const walk = (start: string) => {
    const line: P[] = [];
    let prev = '';
    let cur = start;
    for (;;) {
      seen.add(cur);
      line.push(pt.get(cur)!);
      const next = (adj.get(cur) ?? []).find((n) => n !== prev && !seen.has(n));
      if (!next) {
        // closed ring: finish by returning to the start
        if ((adj.get(cur) ?? []).includes(start) && line.length > 2) line.push(pt.get(start)!);
        break;
      }
      prev = cur;
      cur = next;
    }
    return line;
  };
  // open chains first (start at degree-1 nodes), then rings
  for (const [k, n] of adj) if (n.length === 1 && !seen.has(k)) out.push(walk(k));
  for (const k of adj.keys()) if (!seen.has(k)) out.push(walk(k));
  return out;
}

// ---------------------------------------------------------------- simplify + write

function dp(pts: P[], tol: number): P[] {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1e-9;
  let worst = 0;
  let wi = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + b[0] * a[1] - b[1] * a[0]) / len;
    if (d > worst) {
      worst = d;
      wi = i;
    }
  }
  if (worst <= tol) return [a, b];
  return [...dp(pts.slice(0, wi + 1), tol).slice(0, -1), ...dp(pts.slice(wi), tol)];
}

const n1 = (n: number) => String(Math.round(n * U));

/** Smooth quadratic path through midpoints of a simplified polyline. */
function pathOf(line: P[], tol: number, minLen = 0): string {
  const isRing = line.length > 3 && Math.hypot(line[0][0] - line[line.length - 1][0], line[0][1] - line[line.length - 1][1]) < 1e-6;
  let pts: P[];
  if (isRing) {
    // a ring has no usable chord: split it at the point farthest from the start, simplify both halves
    let fi = 1;
    let fd = 0;
    for (let i = 1; i < line.length - 1; i++) {
      const d = Math.hypot(line[i][0] - line[0][0], line[i][1] - line[0][1]);
      if (d > fd) {
        fd = d;
        fi = i;
      }
    }
    pts = [...dp(line.slice(0, fi + 1), tol).slice(0, -1), ...dp(line.slice(fi), tol)];
  } else pts = dp(line, tol);
  if (pts.length < 2) return '';
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  if (len < minLen) return '';
  const closed = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-6;
  if (pts.length === 2) return `M${n1(pts[0][0])} ${n1(pts[0][1])}L${n1(pts[1][0])} ${n1(pts[1][1])}`;
  const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let d = '';
  if (closed) {
    const ring = pts.slice(0, -1);
    const m0 = mid(ring[ring.length - 1], ring[0]);
    d = `M${n1(m0[0])} ${n1(m0[1])}`;
    for (let i = 0; i < ring.length; i++) {
      const m = mid(ring[i], ring[(i + 1) % ring.length]);
      d += `Q${n1(ring[i][0])} ${n1(ring[i][1])} ${n1(m[0])} ${n1(m[1])}`;
    }
    return d + 'Z';
  }
  d = `M${n1(pts[0][0])} ${n1(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const m = mid(pts[i], pts[i + 1]);
    d += `Q${n1(pts[i][0])} ${n1(pts[i][1])} ${n1(m[0])} ${n1(m[1])}`;
  }
  const l = pts[pts.length - 1];
  return d + `L${n1(l[0])} ${n1(l[1])}`;
}

const pathsOf = (lines: P[][], tol: number, minLen: number) => lines.map((l) => pathOf(l, tol, minLen)).filter(Boolean).join('');

// ---------------------------------------------------------------- the atlas

export type Atlas = {
  /** viewBox of the drawing (1/10 tile units) */
  viewBox: string;
  w: number;
  h: number;
  /** shoreline, soundings (inside the water), hill rings, summit rings */
  shore: string;
  sound: string;
  hills: string;
  summit: string;
  /** roads (open), circuit + race loop (closed) */
  roads: string;
  circuit: string;
  race: string;
  /** the six project buildings (slug, label, position in path units) and the town square */
  markers: { slug: string; label: string; x: number; y: number }[];
  square: { x: number; y: number };
};

let cache: Atlas | null = null;

export function buildAtlas(): Atlas {
  if (cache) return cache;
  const terrain = buildTerrain();
  const water = new Float32Array(TW * TH);
  for (let i = 0; i < water.length; i++) {
    const x = i % TW;
    const y = Math.floor(i / TW);
    // bridges read as water (the stream stays one line); the pier into the sea stays land
    const pier = y >= 68 && x >= 44 && x <= 46;
    water[i] = terrain[i] === T.Water || (terrain[i] === T.Deck && !pier) ? 1 : 0;
  }
  const hill = new Float32Array(TW * TH);
  const raised = raisedMask();
  for (let i = 0; i < hill.length; i++) hill[i] = raised[i];

  const wf = blur(water, 2);
  const hf = blur(hill, 2);
  const shore = pathsOf(contour(wf, 0.5), 0.14, 1.4);
  // soundings: the same field pushed a little deeper, so the sea and lake read as depth contours
  const sound = pathsOf(contour(wf, 0.86), 0.18, 3);
  const hills = pathsOf(contour(hf, 0.5), 0.14, 1.4);
  const summit = pathsOf(contour(hf, 0.86), 0.16, 1.6);

  const roads = ROADS.map((r) => pathOf(spline(r.pts, false, 0.25) as P[], 0.12)).join('');
  const circuit = pathOf([...spline(KART_LOOP, true, 0.2), ...spline(KART_LOOP, true, 0.2).slice(0, 1)] as P[], 0.1);
  const race = pathOf([...spline(RACE_LOOP, true, 0.2), ...spline(RACE_LOOP, true, 0.2).slice(0, 1)] as P[], 0.1);

  const slugs = ['belle', 'justjobs', 'holiday-upsell', 'fileconverter', 'autest', 'prismix'];
  const markers = slugs.flatMap((slug) => {
    const loc = LOCATIONS.find((l) => l.id === slug);
    if (!loc?.building) return [];
    // the building's footprint centre: its x is the centre, its y the base line
    return [{ slug, label: loc.label, x: Math.round((loc.building.x / TILE) * U), y: Math.round((loc.building.y / TILE - 1.1) * U) }];
  });
  const plaza = LOCATIONS.find((l) => l.id === 'plaza')!;
  const square = { x: Math.round((plaza.at.x / TILE) * U), y: Math.round((plaza.at.y / TILE) * U) };

  cache = { viewBox: `0 0 ${TW * U} ${TH * U}`, w: TW * U, h: TH * U, shore, sound, hills, summit, roads, circuit, race, markers, square };
  return cache;
}
