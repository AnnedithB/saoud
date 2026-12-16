import { RAIL_CORNERS, STATIONS } from './structures';

/**
 * The enchanted railway: one train that always runs a closed loop and dwells at each station.
 * Everything is a pure function of the elapsed time (no integration), so it is deterministic and independent of
 * the frame rate. Positions are in screen px on the viaduct (see structures.ts for the projection).
 */

export const CORNER_R = 24;
export const DWELL = 10; // seconds at a station
export const AVG_SPEED = 84; // px/s between stations (the ease makes the peak about 1.5x)
export const CAR_GAP = 30; // px between car centres
export const CARS = 4; // engine + three carriages

export type RailPoint = { x: number; y: number; /** heading, radians, clockwise on screen (0 = east) */ a: number; s: number };

/** The loop, as dense samples 4 px apart, with the corners rounded. */
function buildLoop(): { pts: RailPoint[]; length: number } {
  const pts: RailPoint[] = [];
  const n = RAIL_CORNERS.length;
  let s = 0;
  const push = (x: number, y: number) => {
    const last = pts[pts.length - 1];
    if (last) s += Math.hypot(x - last.x, y - last.y);
    pts.push({ x, y, a: 0, s });
  };
  for (let i = 0; i < n; i++) {
    const p0 = RAIL_CORNERS[(i + n - 1) % n];
    const p1 = RAIL_CORNERS[i];
    const p2 = RAIL_CORNERS[(i + 1) % n];
    const d0 = [Math.sign(p1[0] - p0[0]), Math.sign(p1[1] - p0[1])];
    const d1 = [Math.sign(p2[0] - p1[0]), Math.sign(p2[1] - p1[1])];
    // corner arc: from p1 - d0*R to p1 + d1*R, centre at p1 - d0*R + d1*R
    const a0 = [p1[0] - d0[0] * CORNER_R, p1[1] - d0[1] * CORNER_R];
    const c = [a0[0] + d1[0] * CORNER_R, a0[1] + d1[1] * CORNER_R];
    const steps = 12;
    for (let k = 0; k <= steps; k++) {
      const t = (k / steps) * (Math.PI / 2);
      // rotate the vector (a0 - c) by t towards d1
      const vx = a0[0] - c[0];
      const vy = a0[1] - c[1];
      const cross = d0[0] * d1[1] - d0[1] * d1[0]; // +1 = clockwise turn on screen
      const ang = t * cross;
      push(c[0] + vx * Math.cos(ang) - vy * Math.sin(ang), c[1] + vx * Math.sin(ang) + vy * Math.cos(ang));
    }
    // straight run to the next corner's arc start: sample every 4 px
    const next = RAIL_CORNERS[(i + 1) % n];
    const e0 = [p1[0] + d1[0] * CORNER_R, p1[1] + d1[1] * CORNER_R];
    const e1 = [next[0] - d1[0] * CORNER_R, next[1] - d1[1] * CORNER_R];
    const len = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]);
    for (let q = 4; q < len; q += 4) push(e0[0] + d1[0] * q, e0[1] + d1[1] * q);
  }
  // close the loop
  const first = pts[0];
  const last = pts[pts.length - 1];
  const length = last.s + Math.hypot(first.x - last.x, first.y - last.y);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    a.a = Math.atan2(b.y - a.y, b.x - a.x);
  }
  return { pts, length };
}

const LOOP = buildLoop();
export const RAIL_LENGTH = LOOP.length;

/** Position and heading at arc length s along the loop (wraps). */
export function railAt(s: number): { x: number; y: number; a: number } {
  const L = LOOP.length;
  const w = ((s % L) + L) % L;
  const pts = LOOP.pts;
  let lo = 0;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].s <= w) lo = mid;
    else hi = mid - 1;
  }
  const a = pts[lo];
  const b = pts[(lo + 1) % pts.length];
  const segLen = lo + 1 < pts.length ? b.s - a.s : L - a.s;
  const u = segLen > 0 ? (w - a.s) / segLen : 0;
  let da = b.a - a.a;
  if (da > Math.PI) da -= Math.PI * 2;
  if (da < -Math.PI) da += Math.PI * 2;
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, a: a.a + da * u };
}

/** Heading index 0..15 for the art (0 = facing +x, clockwise on screen). */
export const headingIndex = (a: number) => ((Math.round((a / (Math.PI * 2)) * 16) % 16) + 16) % 16;

/** Arc length of the point of the loop nearest to (x, y). */
function project(x: number, y: number): number {
  let best = 0;
  let bd = Infinity;
  for (const p of LOOP.pts) {
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bd) {
      bd = d;
      best = p.s;
    }
  }
  return best;
}

/** Where along the loop each station's train stops (the middle of the train), in order of travel. */
export const STOPS: number[] = STATIONS.map((st) => project(st.stop.x, st.stop.y));

const smoother = (u: number) => u * u * u * (u * (u * 6 - 15) + 10);

const legLen = (i: number) => {
  const a = STOPS[i];
  const b = STOPS[(i + 1) % STOPS.length];
  return b > a ? b - a : b + LOOP.length - a;
};
const legTime = (i: number) => Math.max(8, legLen(i) / AVG_SPEED);
/** One full circuit: every dwell plus every leg. */
export const CYCLE = STATIONS.reduce((t, _, i) => t + DWELL + legTime(i), 0);

export type TrainState = {
  /** arc length of the middle of the train */
  s: number;
  /** station index while the train stands at one, otherwise -1 */
  at: number;
  /** the next station it will stop at (the one it stands at while dwelling) */
  next: number;
  /** seconds until it leaves (while dwelling) or arrives (while running) */
  eta: number;
  /** px/s */
  speed: number;
};

/** The train at time t (seconds). At t = 0 it has just arrived at the first station. */
export function trainAt(t: number): TrainState {
  let w = ((t % CYCLE) + CYCLE) % CYCLE;
  for (let i = 0; i < STATIONS.length; i++) {
    if (w < DWELL) return { s: STOPS[i], at: i, next: i, eta: DWELL - w, speed: 0 };
    w -= DWELL;
    const T = legTime(i);
    if (w < T) {
      const u = w / T;
      const L = legLen(i);
      const dsdt = (30 * u * u * (1 - u) * (1 - u) * L) / T;
      return { s: STOPS[i] + L * smoother(u), at: -1, next: (i + 1) % STATIONS.length, eta: T - w, speed: dsdt };
    }
    w -= T;
  }
  return { s: STOPS[0], at: 0, next: 0, eta: DWELL, speed: 0 };
}

/** Time (seconds, within the cycle) when the train arrives at station i (the start of its dwell). */
export function arrivalTime(i: number): number {
  let t = 0;
  for (let k = 0; k < i; k++) t += DWELL + legTime(k);
  return t;
}

/** Cars of the train: engine first. Each has a position, a heading index and its arc length. */
export function carsAt(s: number): { x: number; y: number; a: number; heading: number; engine: boolean }[] {
  const out = [];
  const half = ((CARS - 1) * CAR_GAP) / 2;
  for (let k = 0; k < CARS; k++) {
    const p = railAt(s + half - k * CAR_GAP);
    out.push({ ...p, heading: headingIndex(p.a), engine: k === 0 });
  }
  return out;
}

/** Seconds from time t until the train next stands at station i (0 if it stands there now). */
export function untilAt(t: number, i: number): number {
  const w = ((t % CYCLE) + CYCLE) % CYCLE;
  const a = arrivalTime(i);
  if (w >= a && w < a + DWELL) return 0;
  return (a - w + CYCLE) % CYCLE;
}
