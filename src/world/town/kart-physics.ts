/**
 * LEGACY (single-circuit karts). The game now races on src/world/racing/*; this file stays only because kart-art.ts and
 * ground.ts still paint the old paddock circuit from its Track/buildTrack/posAt helpers. Its AI no longer has any
 * rubber-banding (it used to slow the leader and speed up the field).
 *
 * Kart vehicle model and race logic. Pure and deterministic: no DOM, no engine imports, seeded RNG.
 *
 * Conventions (screen space, y points down):
 * - heading h = 0 faces +x; h grows clockwise on screen.
 * - steering RIGHT (+1) always adds +yaw (clockwise), LEFT (-1) always adds -yaw: going forward, in reverse and
 *   while braking through zero. The yaw rate only scales with |forward speed|, never with its sign.
 * - the track runs clockwise; "right of travel" is the +d side of the centreline.
 */

// ---------------------------------------------------------------- constants

export const MAX = 165; // px/s on asphalt
export const ACCEL = 190;
export const BRAKE = 320;
export const REVERSE_MAX = 55;
export const COAST = 0.6; // 1/s drag when off the throttle
export const YAW = 3.4; // rad/s at full lock (before speed shaping)
export const G_ASPHALT = 14; // lateral grip (1/s)
export const G_DRIFT = 4.5; // spec 3.5; with the lower drift yaw below this keeps the slip angle near 30 degrees
export const G_GRASS = 2.5;
export const GRASS_BAND = 10; // px of grass beyond the asphalt before the tyre wall
export const KART_R = 6; // kart-kart collision radius
export const LAPS = 2;
export const BOOST_MAX_ADD = 30; // MAX rises to ~195 during a boost
export const COIN_SPEED = 6;
export const COIN_STACK = 3;

export const DRIFT_MIN_SPEED = 90;
export const DRIFT_CHARGE_1 = 0.6;
export const DRIFT_CHARGE_2 = 1.2;

// ---------------------------------------------------------------- helpers

export const wrapAngle = (a: number) => {
  // fast path for the common small angles
  if (a > -Math.PI && a <= Math.PI) return a;
  return Math.atan2(Math.sin(a), Math.cos(a));
};
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Sprite index for a heading: 0 = facing +x (right), growing clockwise on screen. */
export function headingIndex(h: number, steps = 32) {
  return ((Math.round((h / (Math.PI * 2)) * steps) % steps) + steps) % steps;
}

// ---------------------------------------------------------------- track

export type Proj = { s: number; d: number; dist: number; nx: number; ny: number; tx: number; ty: number; idx: number };
export type SandZone = { s0: number; s1: number; side: 1 | -1 };
export type Track = {
  n: number;
  L: number;
  half: number;
  wall: number; // centreline distance of the tyre wall
  xs: Float64Array;
  ys: Float64Array;
  ss: Float64Array;
  tx: Float64Array;
  ty: Float64Array;
  len: Float64Array;
  kappa: Float64Array; // curvature (1/px) at each sample
  win: number; // window (in segments) for hinted projection
  sand: SandZone[];
};

export const newProj = (): Proj => ({ s: 0, d: 0, dist: 0, nx: 0, ny: 1, tx: 1, ty: 0, idx: 0 });

/** Build a closed track from a dense centreline (any spacing; the polyline closes from the last point to the first). */
export function buildTrack(pts: readonly { x: number; y: number }[], half: number): Track {
  const n = pts.length;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const ss = new Float64Array(n);
  const tx = new Float64Array(n);
  const ty = new Float64Array(n);
  const len = new Float64Array(n);
  let s = 0;
  for (let i = 0; i < n; i++) {
    xs[i] = pts[i].x;
    ys[i] = pts[i].y;
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ex = xs[j] - xs[i];
    const ey = ys[j] - ys[i];
    const l = Math.hypot(ex, ey) || 1e-6;
    ss[i] = s;
    len[i] = l;
    tx[i] = ex / l;
    ty[i] = ey / l;
    s += l;
  }
  const L = s;
  const avg = L / n;
  const win = Math.ceil(70 / avg);
  // Curvature from the heading change across ~24 px.
  const k = Math.max(1, Math.round(12 / avg));
  const kappa = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i - k + n) % n;
    const b = (i + k) % n;
    const dh = wrapAngle(Math.atan2(ty[b], tx[b]) - Math.atan2(ty[a], tx[a]));
    kappa[i] = Math.abs(dh) / (2 * k * avg);
  }
  return { n, L, half, wall: half + GRASS_BAND, xs, ys, ss, tx, ty, len, kappa, win, sand: [] };
}

function segProject(t: Track, i: number, x: number, y: number) {
  const ax = t.xs[i];
  const ay = t.ys[i];
  const l = t.len[i];
  const u = clamp(((x - ax) * t.tx[i] + (y - ay) * t.ty[i]) / l, 0, 1);
  const px = ax + t.tx[i] * l * u;
  const py = ay + t.ty[i] * l * u;
  return { u, d2: (x - px) * (x - px) + (y - py) * (y - py) };
}

/** Nearest point on the centreline. `hint` (a previous idx) restricts the search to a window; -1 searches everywhere. */
export function project(t: Track, x: number, y: number, hint: number, out: Proj): Proj {
  const n = t.n;
  let best = Infinity;
  let bi = 0;
  let bu = 0;
  const search = (from: number, count: number) => {
    for (let c = 0; c < count; c++) {
      const i = (((from + c) % n) + n) % n;
      const r = segProject(t, i, x, y);
      if (r.d2 < best) {
        best = r.d2;
        bi = i;
        bu = r.u;
      }
    }
  };
  if (hint >= 0) search(hint - t.win, t.win * 2 + 1);
  const lim = t.wall + 28;
  if (hint < 0 || best > lim * lim) {
    best = Infinity;
    search(0, n);
  }
  const l = t.len[bi];
  const px = t.xs[bi] + t.tx[bi] * l * bu;
  const py = t.ys[bi] + t.ty[bi] * l * bu;
  const dx = x - px;
  const dy = y - py;
  const dist = Math.sqrt(best);
  out.idx = bi;
  out.s = t.ss[bi] + l * bu;
  out.tx = t.tx[bi];
  out.ty = t.ty[bi];
  out.dist = dist;
  out.d = dx * -t.ty[bi] + dy * t.tx[bi];
  if (dist > 1e-6) {
    out.nx = dx / dist;
    out.ny = dy / dist;
  } else {
    out.nx = -t.ty[bi];
    out.ny = t.tx[bi];
  }
  return out;
}

const wrapS = (t: Track, s: number) => ((s % t.L) + t.L) % t.L;

function idxAt(t: Track, s: number) {
  s = wrapS(t, s);
  let lo = 0;
  let hi = t.n - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (t.ss[m] <= s) lo = m;
    else hi = m - 1;
  }
  return lo;
}

/** Position, heading and tangent at arc length s, offset sideways by `off` (positive = right of travel). */
export function posAt(t: Track, s: number, off: number, out: { x: number; y: number; h: number; tx: number; ty: number }) {
  s = wrapS(t, s);
  const i = idxAt(t, s);
  const u = s - t.ss[i];
  const x = t.xs[i] + t.tx[i] * u;
  const y = t.ys[i] + t.ty[i] * u;
  out.x = x - t.ty[i] * off;
  out.y = y + t.tx[i] * off;
  out.tx = t.tx[i];
  out.ty = t.ty[i];
  out.h = Math.atan2(t.ty[i], t.tx[i]);
  return out;
}

export const curvatureAt = (t: Track, s: number) => t.kappa[idxAt(t, s)];

// ---------------------------------------------------------------- car

export type CarInput = {
  /** -1 (left) .. +1 (right) */
  steer: number;
  /** 0..1 */
  gas: number;
  /** 0..1: brakes while moving forward, reverses once stopped */
  brake: number;
  drift: boolean;
  /** analogue steering (touch) responds a little faster than the keyboard */
  analog?: boolean;
};

export type Car = {
  x: number;
  y: number;
  h: number;
  vx: number;
  vy: number;
  /** smoothed steering axis */
  steer: number;
  /** forward / lateral velocity components (updated every step) */
  vf: number;
  vl: number;
  /** 0 = none, otherwise the drift direction (+1 right, -1 left) */
  drifting: 0 | 1 | -1;
  driftT: number;
  /** level of the drift charge: 0 none, 1 teal, 2 ember */
  driftLevel: 0 | 1 | 2;
  boostT: number;
  /** 0 asphalt .. 1 fully on grass */
  grass: number;
  sand: boolean;
  topBonus: number;
  /** impact speed of a wall hit during the last step (0 when none) */
  hit: number;
  wallContact: boolean;
  /** last step's track projection */
  s: number;
  d: number;
  idx: number;
  /** yaw delta applied during the last step (rad) */
  yaw: number;
};

export function newCar(x = 0, y = 0, h = 0): Car {
  return { x, y, h, vx: 0, vy: 0, steer: 0, vf: 0, vl: 0, drifting: 0, driftT: 0, driftLevel: 0, boostT: 0, grass: 0, sand: false, topBonus: 0, hit: 0, wallContact: false, s: 0, d: 0, idx: -1, yaw: 0 };
}

export function topSpeed(c: Car) {
  const surface = 1 - 0.5 * c.grass * (c.sand ? 1.4 : 1);
  return (MAX + c.topBonus) * surface + (c.boostT > 0 ? BOOST_MAX_ADD : 0);
}

export function addBoost(c: Car, seconds: number, impulse: number) {
  c.boostT = Math.max(c.boostT, seconds);
  const fx = Math.cos(c.h);
  const fy = Math.sin(c.h);
  c.vx += fx * impulse;
  c.vy += fy * impulse;
}

const scratch = newProj();
const isSand = (t: Track, s: number, side: number) => {
  for (const z of t.sand) if (z.side === side && s >= z.s0 && s <= z.s1) return true;
  return false;
};

/**
 * Advance one car by dt seconds. `track` may be null (open asphalt, used by tests).
 * Order: steer smoothing -> yaw -> split velocity -> grip / throttle / brake -> recompose -> trapezoid move -> walls.
 */
export function stepCar(c: Car, inp: CarInput, dt: number, track: Track | null) {
  c.hit = 0;
  // ---- surface from the previous position
  if (track) {
    const p = project(track, c.x, c.y, c.idx, scratch);
    c.idx = p.idx;
    c.s = p.s;
    c.d = p.d;
    const outside = p.dist > track.half;
    c.sand = outside && isSand(track, p.s, p.d > 0 ? 1 : -1);
    const target = outside ? 1 : 0;
    c.grass += (target - c.grass) * (1 - Math.exp(-10 * dt));
  } else c.grass = 0;
  const gr = c.grass;

  // ---- steering axis: smoothed (keyboard ~9/s, touch ~16/s)
  c.steer += (clamp(inp.steer, -1, 1) - c.steer) * (1 - Math.exp(-(inp.analog ? 16 : 9) * dt));

  // ---- velocity split
  const ovx = c.vx;
  const ovy = c.vy;
  let fx = Math.cos(c.h);
  let fy = Math.sin(c.h);
  let vf = ovx * fx + ovy * fy;
  let vl = -ovx * fy + ovy * fx;

  // ---- drift state
  const gas = inp.brake > 0 ? 0 : clamp(inp.gas, 0, 1);
  if (c.drifting === 0) {
    if (inp.drift && vf > DRIFT_MIN_SPEED && Math.abs(inp.steer) > 0.3 && gr < 0.4) {
      c.drifting = inp.steer > 0 ? 1 : -1;
      c.driftT = 0;
      c.driftLevel = 0;
    }
  } else if (!inp.drift || vf < 55 || gr > 0.6) {
    // Releasing the button pays out the charge as a boost; losing speed or leaving the asphalt just ends it.
    if (!inp.drift && vf >= 55 && c.driftT >= DRIFT_CHARGE_1) {
      const big = c.driftT >= DRIFT_CHARGE_2;
      c.boostT = Math.max(c.boostT, big ? 1.0 : 0.6);
      vf += 40;
    }
    c.drifting = 0;
    c.driftT = 0;
    c.driftLevel = 0;
  } else {
    c.driftT += dt;
    c.driftLevel = c.driftT >= DRIFT_CHARGE_2 ? 2 : c.driftT >= DRIFT_CHARGE_1 ? 1 : 0;
  }
  if (c.boostT > 0) c.boostT = Math.max(0, c.boostT - dt);

  // ---- yaw: RIGHT is +yaw whatever the sign of vf (magnitude only)
  let axis = c.steer;
  if (c.drifting !== 0) axis = c.drifting * clamp(0.7 + 0.3 * c.drifting * c.steer, 0.4, 1);
  const av = Math.abs(vf);
  const yaw = axis * YAW * Math.min(1, av / 50) * (1 - 0.3 * Math.min(1.2, av / MAX)) * (c.drifting !== 0 ? 1.2 : 1);
  const dh = yaw * dt;
  c.yaw = dh;
  c.h += dh;
  if (c.h > Math.PI) c.h -= Math.PI * 2;
  else if (c.h <= -Math.PI) c.h += Math.PI * 2;
  fx = Math.cos(c.h);
  fy = Math.sin(c.h);
  // world velocity stays put while the body turns: re-split in the new frame
  const wvx = vf * Math.cos(c.h - dh) - vl * Math.sin(c.h - dh);
  const wvy = vf * Math.sin(c.h - dh) + vl * Math.cos(c.h - dh);
  vf = wvx * fx + wvy * fy;
  vl = -wvx * fy + wvy * fx;

  // ---- lateral grip
  const G = (c.drifting !== 0 ? G_DRIFT : G_ASPHALT) * (1 - gr) + G_GRASS * gr;
  const vl0 = vl;
  vl *= Math.exp(-G * dt);
  // Most of the sideways speed that grip removes turns into forward speed (the car is steered round, not braked):
  // full on asphalt, a little less in a drift, very little on grass. Nothing is gained when standing still.
  const keep = ((c.drifting !== 0 ? 0.8 : 0.85) * (1 - gr) + 0.3 * gr) * Math.min(1, Math.abs(vf) / 30);
  const gain = keep * (vl0 * vl0 - vl * vl);
  if (gain > 0) vf = (vf >= 0 ? 1 : -1) * Math.sqrt(vf * vf + gain);

  // ---- throttle / brake / drag
  const top = topSpeed(c);
  if (gas > 0) {
    if (vf < 0) vf = Math.min(0, vf + BRAKE * dt);
    else vf += ACCEL * gas * Math.max(0, 1 - vf / top) * dt * (c.boostT > 0 ? 1.6 : 1);
  } else if (inp.brake > 0) {
    if (vf > 2) vf = Math.max(0, vf - BRAKE * inp.brake * dt);
    else vf -= ACCEL * 0.6 * inp.brake * Math.max(0, 1 + vf / REVERSE_MAX) * dt;
  } else {
    vf -= vf * COAST * (1 + 1.5 * gr) * dt;
  }
  // a speed above the current cap (grass, end of a boost) eases down exponentially, never in one step
  if (vf > top) vf -= (vf - top) * (1 - Math.exp(-(c.sand ? 3.5 : 2.5) * dt));
  if (vf < -REVERSE_MAX) vf = -REVERSE_MAX;

  // ---- recompose and move (trapezoid: same result at 60 and 120 Hz)
  c.vf = vf;
  c.vl = vl;
  const nvx = vf * fx - vl * fy;
  const nvy = vf * fy + vl * fx;
  c.vx = nvx;
  c.vy = nvy;
  c.x += 0.5 * (ovx + nvx) * dt;
  c.y += 0.5 * (ovy + nvy) * dt;

  // ---- tyre wall
  if (track) {
    const p = project(track, c.x, c.y, c.idx, scratch);
    c.idx = p.idx;
    c.s = p.s;
    c.d = p.d;
    const w = track.wall - KART_R * 0.5;
    if (p.dist > w) {
      const over = p.dist - w;
      c.x -= p.nx * over;
      c.y -= p.ny * over;
      const vn = c.vx * p.nx + c.vy * p.ny;
      if (vn > 0) {
        c.vx -= 0.6 * vn * p.nx;
        c.vy -= 0.6 * vn * p.ny;
        if (!c.wallContact) {
          // first touch: keep 85% of the sliding speed
          const tn = c.vx * -p.ny + c.vy * p.nx;
          c.vx -= (1 - 0.85) * tn * -p.ny;
          c.vy -= (1 - 0.85) * tn * p.nx;
        }
        if (vn > 18) c.hit = vn;
      }
      // scraping along the wall: a little friction and a nudge toward the wall's direction
      const scrub = Math.exp(-1.2 * dt);
      c.vx *= scrub;
      c.vy *= scrub;
      const wallH = Math.atan2(p.ty, p.tx);
      const along = c.vx * p.tx + c.vy * p.ty;
      const target = along >= 0 ? wallH : wallH + Math.PI;
      if (Math.abs(along) > 25) c.h += wrapAngle(target - c.h) * Math.min(1, 2.5 * dt);
      c.wallContact = true;
      if (c.drifting !== 0) {
        c.drifting = 0;
        c.driftT = 0;
        c.driftLevel = 0;
      }
    } else c.wallContact = false;
  }
}

// ---------------------------------------------------------------- race

export type Racer = {
  id: number;
  player: boolean;
  name: string;
  skill: number;
  offset: number; // AI preferred lateral offset
  car: Car;
  input: CarInput;
  lap: number; // completed laps
  sectors: number; // sector gates cleared this lap (0..3)
  started: boolean; // crossed the line from the grid
  prevS: number;
  sEff: number;
  progress: number;
  lapStart: number;
  lapTimes: number[];
  bestLap: number | null;
  done: number | null;
  place: number;
  coins: number;
  gasPressedAt: number;
  gasHeld: boolean;
  startBoosted: boolean;
  wrongT: number;
  wrongWay: boolean;
  stuckT: number;
  reverseT: number;
  padCool: number;
  swerve: number; // avoidance offset
  lastRespawn: number;
};

export type Coin = { x: number; y: number; s: number; d: number };
export type Pad = { x: number; y: number; s: number; d: number; h: number };
export type RaceEvent = { type: 'lights' | 'go' | 'start-boost' | 'sector' | 'lap' | 'finish' | 'coin' | 'pad' | 'wall' | 'bump' | 'respawn' | 'drift-level' | 'boost'; id: number; a?: number };

export type RacePhase = 'countdown' | 'race' | 'finish' | 'results';

export type Race = {
  track: Track;
  laps: number;
  phase: RacePhase;
  /** time since this phase began (real seconds) */
  t: number;
  /** race clock, starts at green (scaled seconds) */
  time: number;
  clock: number; // countdown clock
  racers: Racer[];
  standings: number[]; // racer ids, leader first
  coins: Coin[];
  coinGot: Uint8Array;
  pads: Pad[];
  events: RaceEvent[];
  /** real seconds since the player crossed the line (-1 while racing) */
  finishT: number;
  rand: () => number;
  lights: number; // lit red lights during the countdown (0..3)
};

export const LIGHT_AT = [0.9, 1.7, 2.5];
export const GREEN_AT = 3.3;
export const GO_SHOW = 0.6;
export const SECTORS = 4;

/** deterministic RNG (mulberry32) */
export function makeRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ['YOU', 'PIP', 'ROOK', 'SAGE'];

export function newRacer(id: number, player: boolean, skill: number, offset: number): Racer {
  return {
    id,
    player,
    name: NAMES[id] ?? `K${id}`,
    skill,
    offset,
    car: newCar(),
    input: { steer: 0, gas: 0, brake: 0, drift: false },
    lap: 0,
    sectors: 0,
    started: false,
    prevS: 0,
    sEff: 0,
    progress: 0,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    done: null,
    place: 0,
    coins: 0,
    gasPressedAt: -1,
    gasHeld: false,
    startBoosted: false,
    wrongT: 0,
    wrongWay: false,
    stuckT: 0,
    reverseT: 0,
    padCool: 0,
    swerve: 0,
    lastRespawn: -10,
  };
}

const tmp = { x: 0, y: 0, h: 0, tx: 0, ty: 1 };

/** Lantern coins (3 clusters per lap) and boost pads along the track. */
function pickups(track: Track) {
  const L = track.L;
  const coins: Coin[] = [];
  const clusters: [number, number][] = [
    [0.1, 8],
    [0.46, -8],
    [0.84, 6],
  ];
  for (const [f, off] of clusters)
    for (let i = 0; i < 4; i++) {
      const s = f * L + (i - 1.5) * 11;
      posAt(track, s, off, tmp);
      coins.push({ x: tmp.x, y: tmp.y, s, d: off });
    }
  const pads: Pad[] = [];
  for (const [f, off] of [
    [0.4, 0],
    [0.93, 0],
  ] as const) {
    posAt(track, f * L, off, tmp);
    pads.push({ x: tmp.x, y: tmp.y, s: f * L, d: off, h: tmp.h });
  }
  return { coins, pads };
}

/** Place a racer on the centreline (+offset) facing along the track; velocity zero. */
export function placeRacer(r: Racer, track: Track, s: number, off: number) {
  posAt(track, s, off, tmp);
  const c = r.car;
  c.x = tmp.x;
  c.y = tmp.y;
  c.h = tmp.h;
  c.vx = c.vy = c.vf = c.vl = 0;
  c.steer = 0;
  c.drifting = 0;
  c.driftT = 0;
  c.driftLevel = 0;
  c.boostT = 0;
  c.grass = 0;
  c.idx = -1;
  c.wallContact = false;
  const p = project(track, c.x, c.y, -1, scratch);
  c.idx = p.idx;
  c.s = p.s;
  c.d = p.d;
  r.prevS = p.s;
}

export function startRace(track: Track, seed: number, laps = LAPS): Race {
  const rand = makeRng(seed);
  const racers = [0, 1, 2, 3].map((i) => newRacer(i, i === 0, i === 0 ? 1 : 0.9 + rand() * 0.07, [0, -8, 0, 8][i]));
  // 2x2 grid behind the line, the player at the back so there is someone to overtake.
  const grid: [number, number][] = [
    [-22, -9],
    [-22, 9],
    [-46, -9],
    [-46, 9],
  ];
  const order = [3, 0, 1, 2]; // racer id for each grid slot: AIs ahead, the player last
  order.forEach((id, slot) => {
    const r = racers[id];
    placeRacer(r, track, track.L + grid[slot][0], grid[slot][1]);
  });
  // The race starts with the grid behind the line: prevS wraps naturally.
  for (const r of racers) {
    r.sEff = r.car.s - track.L;
    r.progress = r.sEff;
  }
  const { coins, pads } = pickups(track);
  const race: Race = {
    track,
    laps,
    phase: 'countdown',
    t: 0,
    time: 0,
    clock: 0,
    racers,
    standings: [],
    coins,
    coinGot: new Uint8Array(coins.length),
    pads,
    events: [],
    finishT: -1,
    rand,
    lights: 0,
  };
  race.standings = rank(race);
  return race;
}

/** Restore a fresh race (same track and seed family). */
export const restartRace = (r: Race, seed: number) => startRace(r.track, seed, r.laps);

function rank(race: Race) {
  return [...race.racers]
    .sort((a, b) => {
      if (a.done !== null && b.done !== null) return a.done - b.done;
      if (a.done !== null) return -1;
      if (b.done !== null) return 1;
      return b.progress - a.progress;
    })
    .map((r) => r.id);
}

export const player = (race: Race) => race.racers[0];
export const placeOf = (race: Race) => race.standings.indexOf(0) + 1;
export const timeScale = (race: Race) => (race.finishT < 0 ? 1 : race.finishT < 0.6 ? 0.35 : Math.min(1, 0.35 + ((race.finishT - 0.6) / 0.5) * 0.65));

/**
 * Gate bookkeeping for one racer given its new arc length s (used by the race step and exposed for tests).
 * Four gates: the line (s = 0) and three sectors at L/4, L/2, 3L/4, passed in order. A lap counts only when
 * the line is crossed with all three sectors cleared, so cutting across the infield never scores.
 * Returns 'lap' when a lap completed.
 */
export function updateGates(r: Racer, s: number, L: number): 'lap' | 'sector' | null {
  const prev = r.prevS;
  r.prevS = s;
  let out: 'lap' | 'sector' | null = null;
  const dwrap = s - prev;
  if (dwrap < -L / 2 && prev > L * 0.75 && s < L * 0.25) {
    // forward across the line
    if (r.sectors === 3) {
      r.lap += 1;
      r.sectors = 0;
      out = 'lap';
    } else if (!r.started) r.started = true;
  } else if (dwrap > L / 2 && prev < L * 0.25 && s > L * 0.75) {
    // backwards across the line
    if (r.sectors === 0 && r.lap > 0) {
      r.lap -= 1;
      r.sectors = 3;
    } else if (r.sectors === 0 && r.started) r.started = false;
  } else if (Math.abs(dwrap) < 40) {
    // (a bigger jump that is not a line crossing is a projection jump across the infield: it clears no gates)
    for (let g = 1; g <= 3; g++) {
      const at = (g * L) / SECTORS;
      if (prev < at && s >= at && r.sectors === g - 1 && r.started) {
        r.sectors = g;
        out = 'sector';
      } else if (prev >= at && s < at && r.sectors === g) r.sectors = g - 1;
    }
  }
  r.sEff = r.started || r.lap > 0 ? s : s > L / 2 ? s - L : s;
  r.progress = r.lap * L + r.sEff;
  return out;
}

const ev = (race: Race, type: RaceEvent['type'], id: number, a?: number) => race.events.push({ type, id, a });

// ---------------------------------------------------------------- AI

const A_LAT = 270; // px/s^2 the AI is willing to pull in a corner
const AI_BRAKE = 210;

export function aiDrive(race: Race, r: Racer, dt: number) {
  const { track } = race;
  const c = r.car;
  const inp = r.input;
  const finished = r.done !== null;
  // stuck detection
  if (race.phase !== 'countdown') {
    if (Math.abs(c.vf) < 15 && race.time - r.lastRespawn > 1.5) r.stuckT += dt;
    else r.stuckT = Math.max(0, r.stuckT - dt * 2);
  }
  if (r.stuckT > 3) {
    placeRacer(r, track, c.s + 6, clamp(r.offset, -10, 10));
    r.stuckT = 0;
    r.reverseT = 0;
    r.lastRespawn = race.time;
    ev(race, 'respawn', r.id);
    return;
  }
  if (r.reverseT > 0) {
    r.reverseT -= dt;
    posAt(track, c.s + 20, 0, tmp);
    const want = Math.atan2(tmp.y - c.y, tmp.x - c.x);
    // backing out: RIGHT adds +yaw in reverse too, so turn the nose toward the line of travel
    inp.steer = clamp(wrapAngle(want - c.h) * 2, -1, 1);
    inp.gas = 0;
    inp.brake = 1;
    inp.drift = false;
    return;
  }
  if (r.stuckT > 1.2 && r.reverseT <= 0 && Math.abs(c.vf) < 15) {
    r.reverseT = 0.9;
    return;
  }
  // avoidance: a kart within 18 px ahead pushes the aim point sideways
  const fx = Math.cos(c.h);
  const fy = Math.sin(c.h);
  let avoid = 0;
  let close = 1e9;
  for (const o of race.racers) {
    if (o === r) continue;
    const dx = o.car.x - c.x;
    const dy = o.car.y - c.y;
    const ahead = dx * fx + dy * fy;
    if (ahead > 0 && ahead < 18) {
      const side = -dx * fy + dy * fx; // + = other kart is on my right
      if (Math.abs(side) < 11) {
        avoid += side >= 0 ? -1 : 1;
        close = Math.min(close, ahead);
      }
    }
  }
  r.swerve += (clamp(avoid, -1, 1) * 12 - r.swerve) * (1 - Math.exp(-6 * dt));
  const speed = Math.max(0, c.vf);
  const look = 30 + 0.35 * speed;
  const off = clamp(r.offset + r.swerve, -(track.half - 9), track.half - 9);
  posAt(track, c.s + look, off, tmp);
  const want = Math.atan2(tmp.y - c.y, tmp.x - c.x);
  const diff = wrapAngle(want - c.h);
  inp.steer = clamp(diff * 2.6, -1, 1);
  inp.drift = false;
  // target speed from the curvature ahead, allowing for braking distance
  let target = MAX * r.skill; // no catch-up and no slow-down for the leader: every driver is held to the same physics
  if (finished) target = MAX * 0.5;
  for (let d = 0; d <= 160; d += 16) {
    const k = Math.max(curvatureAt(track, c.s + d), 1e-5);
    const vmax = Math.sqrt(A_LAT / k);
    const allowed = Math.sqrt(vmax * vmax + 2 * AI_BRAKE * d);
    if (allowed < target) target = allowed;
  }
  if (close < 10) target = Math.min(target, 0.8 * speed + 10);
  if (race.phase === 'countdown') target = 0;
  const e = target - c.vf;
  inp.gas = e > 6 ? clamp(e / 20, 0.3, 1) : 0;
  inp.brake = e < -12 ? clamp((-e - 12) / 40, 0.2, 1) : 0;
  // when the car is badly misaligned, slow to a crawl rather than tear off
  if (Math.abs(diff) > 1.3 && speed > 40) {
    inp.gas = 0;
    inp.brake = 0.6;
  }
}

// ---------------------------------------------------------------- race step

export type PlayerInput = { steer: number; gas: number; brake: number; drift: boolean; analog?: boolean };

/**
 * Advance the whole race. `dt` is real seconds; the finish slow motion scales simulation time internally.
 * Phases: countdown (lights then green) -> race -> finish (flag, slow motion) -> results (panel; AI keep racing).
 */
export function stepRace(race: Race, dt: number, pin: PlayerInput) {
  race.events.length = 0;
  const { track } = race;
  race.t += dt;
  const sdt = dt * timeScale(race);
  const pl = race.racers[0];

  if (race.phase === 'countdown') {
    race.clock += dt;
    const lit = race.clock >= LIGHT_AT[2] ? 3 : race.clock >= LIGHT_AT[1] ? 2 : race.clock >= LIGHT_AT[0] ? 1 : 0;
    if (lit !== race.lights) {
      race.lights = lit;
      ev(race, 'lights', 0, lit);
    }
    // note when the throttle is first pressed: pressing on the last light earns a start boost
    if (pin.gas > 0 && !pl.gasHeld) pl.gasPressedAt = race.clock;
    pl.gasHeld = pin.gas > 0;
    for (const r of race.racers) {
      r.car.vx = r.car.vy = 0;
      r.car.steer = 0;
    }
    if (race.clock >= GREEN_AT) {
      race.phase = 'race';
      race.t = 0;
      race.time = 0;
      ev(race, 'go', 0);
      const good = pl.gasHeld && pl.gasPressedAt >= LIGHT_AT[2] - 0.05;
      if (good) {
        addBoost(pl.car, 0.5, 22);
        pl.startBoosted = true;
        ev(race, 'start-boost', 0);
      }
      // AIs get an even start with a little variation
      for (const r of race.racers) if (!r.player && race.rand() < 0.5) addBoost(r.car, 0.4, 14);
    }
    return;
  }

  race.time += sdt;
  if (race.phase === 'finish' || race.phase === 'results') {
    race.finishT += dt;
    if (race.phase === 'finish' && race.finishT > 1.8) {
      race.phase = 'results';
      race.t = 0;
    }
  }
  // a late press just after green still counts for the start boost
  if (race.phase === 'race' && race.time < 0.15 && !pl.startBoosted && pin.gas > 0 && !pl.gasHeld) {
    addBoost(pl.car, 0.5, 22);
    pl.startBoosted = true;
    ev(race, 'start-boost', 0);
  }

  for (const r of race.racers) {
    const c = r.car;
    const inp = r.input;
    if (r.player && r.done === null) {
      inp.steer = pin.steer;
      inp.gas = pin.gas;
      inp.brake = pin.brake;
      inp.drift = pin.drift;
      inp.analog = pin.analog;
    } else aiDrive(race, r, sdt);
    r.padCool = Math.max(0, r.padCool - sdt);
    const lvl = c.driftLevel;
    stepCar(c, inp, sdt, track);
    if (c.driftLevel !== lvl && c.driftLevel > 0) ev(race, 'drift-level', r.id, c.driftLevel);
    if (c.hit > 0) ev(race, 'wall', r.id, c.hit);

    // ---- gates, laps
    const g = updateGates(r, c.s, track.L);
    if (g === 'sector') ev(race, 'sector', r.id, r.sectors);
    if (g === 'lap') {
      const lapT = race.time - r.lapStart;
      r.lapStart = race.time;
      r.lapTimes.push(lapT);
      if (r.bestLap === null || lapT < r.bestLap) r.bestLap = lapT;
      ev(race, 'lap', r.id, lapT);
      if (r.player) race.coinGot.fill(0);
      if (r.lap >= race.laps && r.done === null) {
        r.done = race.time;
        r.place = race.racers.filter((o) => o.done !== null).length;
        ev(race, 'finish', r.id, r.place);
        if (r.player && race.phase === 'race') {
          race.phase = 'finish';
          race.t = 0;
          race.finishT = 0;
        }
      }
    }
    // ---- wrong way (player only matters for the HUD)
    const vt = c.vx * track.tx[c.idx] + c.vy * track.ty[c.idx];
    if (vt < -20 && !c.wallContact) r.wrongT += sdt;
    else r.wrongT = Math.max(0, r.wrongT - sdt * 2);
    r.wrongWay = r.wrongT > 0.8;

    // ---- pads
    if (r.padCool === 0)
      for (const p of race.pads) {
        let ds = c.s - p.s;
        if (ds > track.L / 2) ds -= track.L;
        else if (ds < -track.L / 2) ds += track.L;
        if (Math.abs(ds) < 9 && Math.abs(c.d - p.d) < 13) {
          addBoost(c, 0.8, 30);
          r.padCool = 1.2;
          ev(race, 'pad', r.id);
          break;
        }
      }
    // ---- coins (player)
    if (r.player && r.done === null)
      for (let i = 0; i < race.coins.length; i++) {
        if (race.coinGot[i]) continue;
        const k = race.coins[i];
        if ((k.x - c.x) ** 2 + (k.y - c.y) ** 2 < 11 * 11) {
          race.coinGot[i] = 1;
          r.coins += 1;
          c.topBonus = COIN_SPEED * Math.min(COIN_STACK, r.coins);
          ev(race, 'coin', r.id, r.coins);
        }
      }
  }

  // ---- kart-kart collisions
  const R = race.racers;
  for (let i = 0; i < R.length; i++)
    for (let j = i + 1; j < R.length; j++) {
      const a = R[i].car;
      const b = R[j].car;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const min = KART_R * 2;
      if (d2 < min * min && d2 > 1e-9) {
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const push = (min - d) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel > 0) {
          const jn = 0.5 * 1.3 * rel;
          a.vx -= jn * nx;
          a.vy -= jn * ny;
          b.vx += jn * nx;
          b.vy += jn * ny;
          if (rel > 25) ev(race, 'bump', R[i].id, rel);
        }
      }
    }
  // keep each kart on the right side of the wall after pushes
  for (const r of R) {
    const p = project(track, r.car.x, r.car.y, r.car.idx, scratch);
    const w = track.wall - KART_R * 0.5;
    if (p.dist > w) {
      r.car.x -= p.nx * (p.dist - w);
      r.car.y -= p.ny * (p.dist - w);
    }
  }
  race.standings = rank(race);
  for (const r of R) if (r.done === null) r.place = race.standings.indexOf(r.id) + 1;
}
