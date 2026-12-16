/**
 * Track geometry: dense uniform centrelines (px), projection, ordered gates, alternate branches and a default
 * wall/surface corridor. Built by graph.ts; read by race.ts and the AI.
 */
import { clamp } from './math';
import type { Solid, Surface } from './vehicle';

export type Format = 'sprint' | 'circuit' | 'grand' | 'trial';

export type Path = {
  n: number;
  ds: number;
  length: number;
  closed: boolean;
  xs: Float64Array;
  ys: Float64Array;
  tx: Float64Array;
  ty: Float64Array;
  /** signed curvature (1/px), + = turns right (clockwise) */
  kappa: Float32Array;
  half: Float32Array;
};

/** An alternate way from main arc length s0 to s1 (s0 < s1). Its path starts and ends on the main line. */
export type Branch = { path: Path; s0: number; s1: number; shortcut: boolean };

/** Ordered checkpoint. `segs` holds [x1, y1, x2, y2, tx, ty] per way through it (main line first). */
export type Gate = { s: number; segs: number[] };

export type Track = {
  id: string;
  /** stable key for saved data: id plus rounded length */
  key: string;
  name: string;
  format: Format;
  closed: boolean;
  laps: number;
  main: Path;
  branches: Branch[];
  /** passed strictly in order; the last one is the finish line */
  gates: Gate[];
  /** arc length of the start line */
  startS: number;
};

export type Loc = { path: number; idx: number; s: number; d: number; dist: number };
export const newLoc = (): Loc => ({ path: 0, idx: -1, s: 0, d: 0, dist: 0 });
export type Pose = { x: number; y: number; h: number; tx: number; ty: number; half: number };
export const newPose = (): Pose => ({ x: 0, y: 0, h: 0, tx: 1, ty: 0, half: 24 });

const STEP = 6;

// ---------------------------------------------------------------- construction

function resample(X: number[], Y: number[], H: number[], closed: boolean) {
  const n = X.length;
  const segs = closed ? n : n - 1;
  let total = 0;
  for (let i = 0; i < segs; i++) total += Math.hypot(X[(i + 1) % n] - X[i], Y[(i + 1) % n] - Y[i]);
  const count = Math.max(8, Math.round(total / STEP));
  const ds = total / (closed ? count : count - 1);
  const x: number[] = [];
  const y: number[] = [];
  const h: number[] = [];
  let seg = 0;
  let at = 0;
  for (let k = 0; k < count; k++) {
    const s = k * ds;
    let l = Math.hypot(X[(seg + 1) % n] - X[seg], Y[(seg + 1) % n] - Y[seg]);
    while (seg < segs - 1 && at + l < s) {
      at += l;
      seg++;
      l = Math.hypot(X[(seg + 1) % n] - X[seg], Y[(seg + 1) % n] - Y[seg]);
    }
    const u = l > 1e-9 ? clamp((s - at) / l, 0, 1) : 0;
    const j = (seg + 1) % n;
    x.push(X[seg] + (X[j] - X[seg]) * u);
    y.push(Y[seg] + (Y[j] - Y[seg]) * u);
    h.push(H[seg] + (H[j] - H[seg]) * u);
  }
  return { x, y, h };
}

/** Round off junction corners: Laplacian smoothing that never strays more than `dev` px from the road. */
function smooth(x: number[], y: number[], closed: boolean, iterations: number, dev: number) {
  const n = x.length;
  const ox = x.slice();
  const oy = y.slice();
  const nx = x.slice();
  const ny = y.slice();
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) continue;
      const a = (i - 1 + n) % n;
      const b = (i + 1) % n;
      let px = x[i] + 0.5 * ((x[a] + x[b]) / 2 - x[i]);
      let py = y[i] + 0.5 * ((y[a] + y[b]) / 2 - y[i]);
      const d = Math.hypot(px - ox[i], py - oy[i]);
      if (d > dev) {
        px = ox[i] + ((px - ox[i]) / d) * dev;
        py = oy[i] + ((py - oy[i]) / d) * dev;
      }
      nx[i] = px;
      ny[i] = py;
    }
    for (let i = 0; i < n; i++) {
      x[i] = nx[i];
      y[i] = ny[i];
    }
  }
}

/** Dense uniform path from a rough polyline (px) with a half-width per point. */
export function makePath(X: number[], Y: number[], H: number[], closed: boolean): Path {
  let r = resample(X, Y, H, closed);
  smooth(r.x, r.y, closed, 90, 14);
  r = resample(r.x, r.y, r.h, closed);
  return finishPath(r.x, r.y, r.h, closed);
}

/** A path from already uniform samples. */
export function finishPath(x: ArrayLike<number>, y: ArrayLike<number>, h: ArrayLike<number>, closed: boolean): Path {
  const n = x.length;
  const xs = Float64Array.from(x);
  const ys = Float64Array.from(y);
  const tx = new Float64Array(n);
  const ty = new Float64Array(n);
  const kappa = new Float32Array(n);
  const half = Float32Array.from(h);
  let total = 0;
  for (let i = 0; i < (closed ? n : n - 1); i++) total += Math.hypot(xs[(i + 1) % n] - xs[i], ys[(i + 1) % n] - ys[i]);
  const ds = total / (closed ? n : n - 1);
  const at = (i: number) => (closed ? (i + n) % n : clamp(i, 0, n - 1));
  for (let i = 0; i < n; i++) {
    const a = at(i - 1);
    const b = at(i + 1);
    const ex = xs[b] - xs[a];
    const ey = ys[b] - ys[a];
    const l = Math.hypot(ex, ey) || 1;
    tx[i] = ex / l;
    ty[i] = ey / l;
  }
  for (let i = 0; i < n; i++) {
    const a = at(i - 2);
    const b = at(i + 2);
    const turn = Math.atan2(tx[a] * ty[b] - ty[a] * tx[b], tx[a] * tx[b] + ty[a] * ty[b]);
    kappa[i] = turn / (4 * ds);
  }
  return { n, ds, length: total, closed, xs, ys, tx, ty, kappa, half };
}

// ---------------------------------------------------------------- queries (no allocation)

export const wrapS = (p: Path, s: number) => (p.closed ? ((s % p.length) + p.length) % p.length : clamp(s, 0, p.length));
export const indexAt = (p: Path, s: number) => Math.min(p.n - 1, Math.floor(wrapS(p, s) / p.ds));

/** Position at arc length s, offset sideways (+ = right of travel). */
export function samplePath(p: Path, s: number, off: number, out: Pose): Pose {
  const w = wrapS(p, s);
  const i = Math.min(p.n - 1, Math.floor(w / p.ds));
  const j = p.closed ? (i + 1) % p.n : Math.min(p.n - 1, i + 1);
  const u = clamp(w / p.ds - i, 0, 1);
  const tx = p.tx[i] + (p.tx[j] - p.tx[i]) * u;
  const ty = p.ty[i] + (p.ty[j] - p.ty[i]) * u;
  const l = Math.hypot(tx, ty) || 1;
  out.tx = tx / l;
  out.ty = ty / l;
  out.x = p.xs[i] + (p.xs[j] - p.xs[i]) * u - out.ty * off;
  out.y = p.ys[i] + (p.ys[j] - p.ys[i]) * u + out.tx * off;
  out.h = Math.atan2(out.ty, out.tx);
  out.half = p.half[i];
  return out;
}

let bestD2 = 0;
let bestI = 0;
let bestU = 0;
function scan(p: Path, x: number, y: number, from: number, count: number) {
  const n = p.n;
  const last = p.closed ? n : n - 1;
  for (let c = 0; c < count; c++) {
    let i = from + c;
    if (p.closed) i = ((i % n) + n) % n;
    else if (i < 0 || i >= last) continue;
    const j = i + 1 === n ? 0 : i + 1;
    const ax = p.xs[i];
    const ay = p.ys[i];
    const ex = p.xs[j] - ax;
    const ey = p.ys[j] - ay;
    const l2 = ex * ex + ey * ey || 1e-9;
    let u = ((x - ax) * ex + (y - ay) * ey) / l2;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const dx = x - ax - ex * u;
    const dy = y - ay - ey * u;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestI = i;
      bestU = u;
    }
  }
}

/** Nearest point on a path. `hint` (a previous idx, -1 for none) keeps the search local, so crossings do not jump. */
export function projectPath(p: Path, x: number, y: number, hint: number, out: Loc): Loc {
  bestD2 = Infinity;
  bestI = 0;
  bestU = 0;
  if (hint >= 0) {
    scan(p, x, y, hint - 12, 25);
    if (bestD2 > 70 * 70) scan(p, x, y, hint - 60, 121);
  }
  if (hint < 0 || bestD2 > 170 * 170) scan(p, x, y, 0, p.n);
  const i = bestI;
  const j = i + 1 === p.n ? 0 : i + 1;
  const px = p.xs[i] + (p.xs[j] - p.xs[i]) * bestU;
  const py = p.ys[i] + (p.ys[j] - p.ys[i]) * bestU;
  out.idx = i;
  out.s = (i + bestU) * p.ds;
  out.d = (x - px) * -p.ty[i] + (y - py) * p.tx[i];
  out.dist = Math.sqrt(bestD2);
  return out;
}

export const pathOf = (t: Track, path: number) => (path === 0 ? t.main : t.branches[path - 1].path);

/** Main-line arc length equivalent to position s on any path. */
export function mainS(t: Track, path: number, s: number) {
  if (path === 0) return s;
  const b = t.branches[path - 1];
  return b.s0 + (s / b.path.length) * (b.s1 - b.s0);
}

const probe = newLoc();
/** Follow a moving point across the main line and branches. Mutates loc. */
export function locate(t: Track, loc: Loc, x: number, y: number): Loc {
  projectPath(pathOf(t, loc.path), x, y, loc.idx, loc);
  if (loc.path === 0) {
    for (let k = 0; k < t.branches.length; k++) {
      const b = t.branches[k];
      if (loc.s < b.s0 - 30 || loc.s > b.s0 + 220) continue;
      projectPath(b.path, x, y, -1, probe);
      if (probe.dist + 8 < loc.dist && probe.s < 260) {
        loc.path = k + 1;
        loc.idx = probe.idx;
        loc.s = probe.s;
        loc.d = probe.d;
        loc.dist = probe.dist;
        break;
      }
    }
  } else {
    const b = t.branches[loc.path - 1];
    const nearEnd = loc.s > b.path.length - 40;
    const nearStart = loc.s < 120;
    if (nearEnd || nearStart || loc.dist > 40) {
      const around = indexAt(t.main, nearStart ? b.s0 + loc.s : nearEnd ? b.s1 : mainS(t, loc.path, loc.s));
      projectPath(t.main, x, y, around, probe);
      if (loc.s > b.path.length - 6 || probe.dist + 8 < loc.dist) {
        loc.path = 0;
        loc.idx = probe.idx;
        loc.s = probe.s;
        loc.d = probe.d;
        loc.dist = probe.dist;
      }
    }
  }
  return loc;
}

/** Did the move (x0,y0)->(x1,y1) cross this gate in the racing direction, by any of its ways? */
export function crossesGate(g: Gate, x0: number, y0: number, x1: number, y1: number) {
  const q = g.segs;
  for (let i = 0; i < q.length; i += 6) {
    const tx = q[i + 4];
    const ty = q[i + 5];
    const mx = (q[i] + q[i + 2]) / 2;
    const my = (q[i + 1] + q[i + 3]) / 2;
    const a = (x0 - mx) * tx + (y0 - my) * ty;
    const b = (x1 - mx) * tx + (y1 - my) * ty;
    if (a >= 0 || b < 0) continue;
    const u = a / (a - b);
    const cx = x0 + (x1 - x0) * u - mx;
    const cy = y0 + (y1 - y0) * u - my;
    const reach = Math.hypot(q[i + 2] - q[i], q[i + 3] - q[i + 1]) / 2;
    if (Math.abs(-cx * ty + cy * tx) <= reach) return true;
  }
  return false;
}

const GATE_EVERY = 320;

function gateSeg(p: Path, s: number, out: number[]) {
  const pose = samplePath(p, s, 0, newPose());
  const reach = pose.half + 20;
  out.push(pose.x + pose.ty * reach, pose.y - pose.tx * reach, pose.x - pose.ty * reach, pose.y + pose.tx * reach, pose.tx, pose.ty);
}

/** Gates every ~320 px, the finish line last; every branch declares (gets a segment in) the gates it replaces. */
export function makeGates(main: Path, branches: Branch[], startS: number): Gate[] {
  const L = main.length;
  const end = main.closed ? L : L - 14;
  const from = main.closed ? 0 : startS;
  const m = Math.max(3, Math.round((end - from) / GATE_EVERY));
  const at: number[] = [];
  for (let k = 1; k <= m; k++) at.push(from + ((end - from) * k) / m);
  for (const b of branches) if (!at.some((s) => s > b.s0 + 30 && s < b.s1 - 30)) at.push((b.s0 + b.s1) / 2);
  at.sort((a, b) => a - b);
  return at.map((s) => {
    const segs: number[] = [];
    gateSeg(main, s, segs);
    for (const b of branches) {
      if (s <= b.s0 + 30 || s >= b.s1 - 30) continue;
      gateSeg(b.path, clamp((s - b.s0) / (b.s1 - b.s0), 0.12, 0.88) * b.path.length, segs);
    }
    return { s, segs };
  });
}

// ---------------------------------------------------------------- default world callbacks

export type Corridor = { solid: Solid; surfaceAt: (x: number, y: number) => Surface };

/** Walls `verge` px outside the drivable width, grass between: used by sim.ts, tests and as an in-app fallback. */
export function trackCorridor(t: Track, verge = 14, road: Surface = 'asphalt'): Corridor {
  const paths = [t.main, ...t.branches.map((b) => b.path)];
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of paths)
    for (let i = 0; i < p.n; i++) {
      x0 = Math.min(x0, p.xs[i]);
      y0 = Math.min(y0, p.ys[i]);
      x1 = Math.max(x1, p.xs[i]);
      y1 = Math.max(y1, p.ys[i]);
    }
  const CELL = 4;
  const pad = 64 + verge;
  x0 -= pad;
  y0 -= pad;
  const w = Math.ceil((x1 + pad - x0) / CELL);
  const h = Math.ceil((y1 + pad - y0) / CELL);
  const grid = new Uint8Array(w * h); // 0 wall, 1 verge, 2 road
  for (const p of paths)
    for (let i = 0; i < p.n; i++) {
      const inner = p.half[i];
      const outer = inner + verge;
      const cx = p.xs[i] - x0;
      const cy = p.ys[i] - y0;
      for (let gy = Math.floor((cy - outer) / CELL); gy <= (cy + outer) / CELL; gy++)
        for (let gx = Math.floor((cx - outer) / CELL); gx <= (cx + outer) / CELL; gx++) {
          if (gx < 0 || gy < 0 || gx >= w || gy >= h) continue;
          const d = Math.hypot((gx + 0.5) * CELL - cx, (gy + 0.5) * CELL - cy);
          const v = d <= inner ? 2 : d <= outer ? 1 : 0;
          if (v > grid[gy * w + gx]) grid[gy * w + gx] = v;
        }
    }
  const cell = (x: number, y: number) => {
    const gx = Math.floor((x - x0) / CELL);
    const gy = Math.floor((y - y0) / CELL);
    return gx < 0 || gy < 0 || gx >= w || gy >= h ? 0 : grid[gy * w + gx];
  };
  return { solid: (x, y) => cell(x, y) === 0, surfaceAt: (x, y) => (cell(x, y) === 2 ? road : 'grass') };
}

/** Length (px) of a telemetry / learning section along the main line. */
export const SECTION = 240;
export const sectionCount = (t: Track) => Math.max(1, Math.ceil(t.main.length / SECTION));
