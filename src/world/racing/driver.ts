/**
 * One AI driver. It produces a CarInput and nothing else: the car it steers is the same model, with the same
 * parameters, as the player's. It only reads what a driver could see: the road geometry, its own car, and the
 * karts around it. There is no rubber-banding and no hidden speed: difficulty changes how far ahead it looks,
 * how closely it holds the racing line and how confidently it brakes.
 */
import { clamp, lerp, wrapAngle } from './math';
import { indexAt, newLoc, newPose, pathOf, projectPath, samplePath, SECTION, wrapS, type Loc, type Path, type Pose, type Track } from './track';
import { DRIFT_AUTH, DRIFT_BASE, yawRate, type Car, type CarInput, type VehicleParams } from './vehicle';

export type Personality = {
  /** closes gaps and passes close; defends the inside line */
  aggression: number;
  /** brakes later, carries more speed through corners */
  risk: number;
  /** how often it slides a corner for the boost */
  drift: number;
  /** how often it takes a shortcut */
  shortcut: number;
  /** 0 = error prone, 1 = metronome */
  consistency: number;
};

/** Overrides used by scripted bots (sim.ts). Normal AI uses DEFAULT_STYLE. */
export type Style = {
  pace: number;
  brakeScale: number;
  lineBias: number;
  steerNoise: number;
  mistakeScale: number;
  /** forces a drift / shortcut probability instead of the personality's */
  drift?: number;
  shortcut?: number;
};
export const DEFAULT_STYLE: Style = { pace: 1, brakeScale: 1, lineBias: 0, steerNoise: 0, mistakeScale: 1 };

/** What the profile taught this driver, per main-line section (see director.ts). */
export type Learned = {
  w: Float32Array;
  lat: Float32Array; // 4 per section
  brake: Float32Array; // multiplier on braking confidence
  gf: Float32Array; // fraction of the grip budget the player used in the section's corners
  drift: Float32Array; // 0..1
  side: Float32Array; // -1 left .. +1 right preference when passing
  branchW: Float32Array;
  branchP: Float32Array; // preference for taking branch k, 0..1
};

export type DriverCar = { car: Car; finished: boolean };
export type DriverView = {
  track: Track;
  racers: readonly DriverCar[];
  phase: 'countdown' | 'race' | 'finish' | 'results';
  /** seconds since the lights sequence began */
  clock: number;
  /** clock value at which the last red light came on */
  lastLightAt: number;
  /** race time (s) */
  time: number;
};

type Line = { off: Float32Array; kappa: Float32Array };

export type Driver = {
  p: VehicleParams;
  me: Personality;
  difficulty: number;
  style: Style;
  rand: () => number;
  lines: Line[];
  /** curvature of the line this driver actually follows (own line + bias + learned), per path */
  kap: Float32Array[];
  learned: Learned | null;
  /** how much of the learned data this personality uses */
  adapt: number;
  path: number;
  loc: Loc;
  decided: Int8Array;
  dev: number;
  devTarget: number;
  passT: number;
  passDev: number;
  defendCool: number;
  mistakeIn: number;
  mistakeT: number;
  mistakeKind: number;
  mistakeDev: number;
  driftOn: number;
  driftWait: number;
  noProg: number;
  progAcc: number;
  lastS: number;
  reverseT: number;
  slowT: number;
  offT: number;
  pressDelay: number;
  noiseT: number;
  noise: number;
  resetCool: number;
  aim: Pose;
  look: Pose;
  // outputs for debugging and telemetry
  target: number;
};

const lineCache = new WeakMap<Path, Line>();

/** Racing line by relaxation: every point moves toward the chord of its neighbours, inside the road. */
export function racingLine(p: Path): Line {
  const hit = lineCache.get(p);
  if (hit) return hit;
  const n = p.n;
  const off = new Float32Array(n);
  const lim = (i: number) => Math.max(0, p.half[i] - 9);
  const at = (i: number) => (p.closed ? (i + n) % n : clamp(i, 0, n - 1));
  const px = (j: number) => p.xs[j] - p.ty[j] * off[j];
  const py = (j: number) => p.ys[j] + p.tx[j] * off[j];
  for (const [k, iters] of [[9, 140], [3, 70]] as const)
    for (let it = 0; it < iters; it++)
      for (let i = 0; i < n; i++) {
        if (!p.closed && (i < 3 || i > n - 4)) {
          off[i] = 0;
          continue;
        }
        const a = at(i - k);
        const b = at(i + k);
        const mx = (px(a) + px(b)) / 2 - px(i);
        const my = (py(a) + py(b)) / 2 - py(i);
        const delta = mx * -p.ty[i] + my * p.tx[i];
        off[i] = clamp(off[i] + 0.5 * delta, -lim(i), lim(i));
      }
  const kappa = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = at(i - 2);
    const b = at(i + 2);
    const ax = px(i) - px(a);
    const ay = py(i) - py(a);
    const bx = px(b) - px(i);
    const by = py(b) - py(i);
    const turn = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
    kappa[i] = turn / (Math.hypot(ax, ay) / 2 + Math.hypot(bx, by) / 2 + 1e-6);
  }
  const line = { off, kappa };
  lineCache.set(p, line);
  return line;
}

export function createDriver(track: Track, p: VehicleParams, me: Personality, difficulty: number, rand: () => number, style: Style = DEFAULT_STYLE): Driver {
  const lines = [racingLine(track.main), ...track.branches.map((b) => racingLine(b.path))];
  const slow = 1 - me.consistency;
  return {
    p,
    me,
    difficulty,
    style,
    rand,
    lines,
    kap: lines.map((l) => l.kappa),
    learned: null,
    adapt: 0.45 + 0.4 * me.consistency + 0.15 * me.risk,
    path: 0,
    loc: newLoc(),
    decided: new Int8Array(track.branches.length),
    dev: 0,
    devTarget: 0,
    passT: 0,
    passDev: 0,
    defendCool: 0,
    mistakeIn: 5 + rand() * 12,
    mistakeT: 0,
    mistakeKind: 0,
    mistakeDev: 0,
    driftOn: 0,
    driftWait: 0,
    noProg: 0,
    progAcc: 0,
    lastS: 0,
    reverseT: 0,
    slowT: 0,
    offT: 0,
    pressDelay: 0.3 + slow * 0.5 + (1 - difficulty) * 0.25 + rand() * 0.3,
    noiseT: 0,
    noise: 0,
    resetCool: 0,
    aim: newPose(),
    look: newPose(),
    target: 0,
  };
}

// ---------------------------------------------------------------- helpers over the intended route

let aPath = 0;
let aS = 0;
const sgap = (p: Path, from: number, to: number) => {
  const d = to - from;
  if (!p.closed) return d;
  return d > p.length / 2 ? d - p.length : d < -p.length / 2 ? d + p.length : d;
};

/** Where `dist` px ahead lands on the route this driver intends to follow (sets aPath, aS). */
function ahead(d: Driver, t: Track, dist: number) {
  if (d.path === 0) {
    const s = d.loc.s;
    for (let k = 0; k < t.branches.length; k++) {
      if (d.decided[k] !== 1) continue;
      const to = sgap(t.main, s, t.branches[k].s0);
      if (to >= -4 && to < dist) {
        aPath = k + 1;
        aS = dist - Math.max(0, to);
        return;
      }
    }
    aPath = 0;
    aS = s + dist;
    return;
  }
  const b = t.branches[d.path - 1];
  const s = d.loc.s + dist;
  if (s > b.path.length) {
    aPath = 0;
    aS = b.s1 + (s - b.path.length);
  } else {
    aPath = d.path;
    aS = s;
  }
}

/** Lateral offset (px) of the line this driver wants at (pathId, s). */
export function lineOffset(d: Driver, t: Track, pathId: number, s: number) {
  const path = pathOf(t, pathId);
  const i = indexAt(path, s);
  let o = d.lines[pathId].off[i] * (0.5 + 0.5 * d.difficulty) + d.style.lineBias;
  const L = d.learned;
  if (pathId === 0 && L) {
    // blend smoothly between the quarter-section samples, so the line stays a line
    const nq = L.lat.length;
    const u = (wrapS(path, s) / SECTION) * 4 - 0.5;
    const q0 = Math.floor(u);
    const f = u - q0;
    const a = (((q0 % nq) + nq) % nq) | 0;
    const b = (a + 1) % nq;
    const wa = L.w[a >> 2] * d.adapt * (1 - f);
    const wb = L.w[b >> 2] * d.adapt * f;
    o = o * (1 - wa - wb) + L.lat[a] * wa + L.lat[b] * wb;
  }
  return clamp(o, -(path.half[i] - 8), path.half[i] - 8);
}

/** Recompute the curvature of the line the driver will really drive. Call after changing `learned` or the style. */
export function refreshLine(d: Driver, t: Track) {
  d.kap = d.lines.map((_, pathId) => {
    const p = pathOf(t, pathId);
    const n = p.n;
    const px = new Float64Array(n);
    const py = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const o = lineOffset(d, t, pathId, i * p.ds);
      px[i] = p.xs[i] - p.ty[i] * o;
      py[i] = p.ys[i] + p.tx[i] * o;
    }
    const k = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = p.closed ? (i - 2 + n) % n : Math.max(0, i - 2);
      const b = p.closed ? (i + 2) % n : Math.min(n - 1, i + 2);
      const ax = px[i] - px[a];
      const ay = py[i] - py[a];
      const bx = px[b] - px[i];
      const by = py[b] - py[i];
      k[i] = Math.atan2(ax * by - ay * bx, ax * bx + ay * by) / (Math.hypot(ax, ay) / 2 + Math.hypot(bx, by) / 2 + 1e-6);
    }
    return k;
  });
}

const learnedAt = (d: Driver, s: number) => {
  const L = d.learned;
  if (!L) return -1;
  return Math.min(L.w.length - 1, Math.floor(s / SECTION));
};

// ---------------------------------------------------------------- the driver

/** Fill `out` for racer `me`. Call every simulation step. */
export function drive(d: Driver, view: DriverView, me: number, dt: number, out: CarInput) {
  const t = view.track;
  const car = view.racers[me].car;
  const finished = view.racers[me].finished;
  out.analog = false;
  out.reset = false;
  out.drift = false;

  if (view.phase === 'countdown') {
    out.steer = 0;
    out.brake = 0;
    out.gas = view.clock >= view.lastLightAt + d.pressDelay ? 1 : 0;
    return;
  }

  // ---- where am I on the route I mean to follow
  let path = pathOf(t, d.path);
  projectPath(path, car.x, car.y, d.loc.idx, d.loc);
  if (d.path === 0) {
    for (let k = 0; k < t.branches.length; k++) {
      const b = t.branches[k];
      const to = sgap(t.main, d.loc.s, b.s0);
      if (to > 200) d.decided[k] = 0;
      if (d.decided[k] === 0 && to > 0 && to < 150) {
        const m = d.me;
        let p = d.style.shortcut ?? (b.shortcut ? 0.15 + 0.7 * m.shortcut : 0.1 + 0.3 * m.shortcut);
        if (d.learned && d.style.shortcut === undefined) p = lerp(p, d.learned.branchP[k], d.learned.branchW[k] * d.adapt);
        d.decided[k] = d.rand() < p ? 1 : -1;
      }
      if (d.decided[k] === 1 && to <= 6 && to > -80) {
        d.path = k + 1;
        path = b.path;
        projectPath(path, car.x, car.y, -1, d.loc);
        d.lastS = d.loc.s;
        d.progAcc = 0;
        break;
      }
    }
  } else {
    const b = t.branches[d.path - 1];
    if (d.loc.s >= b.path.length - 3) {
      d.path = 0;
      path = t.main;
      projectPath(path, car.x, car.y, indexAt(t.main, b.s1), d.loc);
      d.lastS = d.loc.s;
      d.progAcc = 0;
    }
  }
  const s = d.loc.s;
  const half = path.half[d.loc.idx];
  const diff = d.difficulty;
  const vf = car.vf;
  const speed = Math.max(0, vf);
  const sec = d.path === 0 ? learnedAt(d, s) : -1;

  // ---- progress watchdog: reverse out of trouble, then ask for a reset like a player would
  d.resetCool = Math.max(0, d.resetCool - dt);
  let adv = s - d.lastS;
  if (path.closed) adv = sgap(path, d.lastS, s);
  d.lastS = s;
  d.progAcc += adv;
  if (d.progAcc > 40) {
    d.progAcc = 0;
    d.noProg = 0;
  } else d.noProg += dt;
  if (Math.abs(vf) < 12 && !finished) d.slowT += dt;
  else d.slowT = Math.max(0, d.slowT - dt * 2);
  if (d.loc.dist > half + 60) d.offT += dt;
  else d.offT = Math.max(0, d.offT - dt);
  if ((d.noProg > 5 || d.offT > 3) && d.resetCool === 0) {
    out.reset = true;
    d.noProg = 0;
    d.offT = 0;
    d.progAcc = 0;
    d.resetCool = 3;
    d.reverseT = 0;
    d.slowT = 0;
    d.driftOn = 0;
  }
  if (d.reverseT <= 0 && (d.slowT > 0.7 || (d.noProg > 2.5 && Math.abs(vf) < 30)) && !finished) {
    d.reverseT = 0.9;
    d.slowT = 0;
  }

  // ---- aim point (pure pursuit on the racing line)
  const look = 22 + speed * (0.12 + 0.12 * diff) + 6 * (1 - diff);
  ahead(d, t, look);
  const aimPath = pathOf(t, aPath);
  const aimOff = lineOffset(d, t, aPath, aS) + d.dev;
  samplePath(aimPath, aS, clamp(aimOff, -(half - 6), half - 6), d.aim);
  const want = Math.atan2(d.aim.y - car.y, d.aim.x - car.x);
  const heading = car.h + (speed > 40 ? car.slip * 0.6 : 0);
  const alpha = wrapAngle(want - heading);

  if (d.reverseT > 0) {
    d.reverseT -= dt;
    out.steer = alpha >= 0 ? 1 : -1;
    out.gas = 0;
    out.brake = 1;
    return;
  }

  // ---- mistakes (human-like, personality and consistency driven)
  if (view.phase === 'race' && !finished) {
    if (d.mistakeT > 0) {
      d.mistakeT -= dt;
      if (d.mistakeT <= 0) d.mistakeDev = 0;
    } else {
      d.mistakeIn -= dt;
      if (d.mistakeIn <= 0) {
        d.mistakeKind = Math.floor(d.rand() * 3);
        d.mistakeT = 0.5 + d.rand() * 0.5;
        const sign = d.rand() < 0.5 ? -1 : 1;
        d.mistakeDev = d.mistakeKind === 1 ? sign * (10 + d.rand() * 6) : 0;
        const rate = 0.35 + (1 - d.me.consistency) * 1.6 + (1 - diff) * 0.5;
        d.mistakeIn = (7 + d.rand() * 14) / (rate * Math.max(0.05, d.style.mistakeScale));
      }
    }
  }
  const lateBrake = d.mistakeT > 0 && d.mistakeKind === 0;
  const lazy = d.mistakeT > 0 && d.mistakeKind === 2;

  // ---- traffic: pass, defend
  let capSpeed = 1e9;
  let nearest = 1e9;
  let nearSide = 0;
  let nearV = 0;
  let behindGap = 1e9;
  let behindV = 0;
  let behindSide = 0;
  const fx = Math.cos(car.h);
  const fy = Math.sin(car.h);
  for (let i = 0; i < view.racers.length; i++) {
    if (i === me) continue;
    const o = view.racers[i].car;
    const dx = o.x - car.x;
    const dy = o.y - car.y;
    const along = dx * fx + dy * fy;
    const side = -dx * fy + dy * fx;
    if (along > 4 && along < 90 && Math.abs(side) < 15 && along < nearest) {
      nearest = along;
      nearSide = side;
      nearV = o.vf;
    } else if (along < -4 && along > -60 && Math.abs(side) < 20 && -along < behindGap) {
      behindGap = -along;
      behindV = o.vf;
      behindSide = side;
    }
  }
  d.passT = Math.max(0, d.passT - dt);
  d.defendCool = Math.max(0, d.defendCool - dt);
  if (nearest < 1e8) {
    const reach = 38 + 40 * d.me.aggression;
    if (d.passT === 0 && nearest < reach && speed > nearV - 4) {
      const od = d.loc.d + nearSide;
      const lean = sec >= 0 ? d.learned!.side[sec] * d.learned!.w[sec] * d.adapt * 24 : 0;
      const right = half - 10 - od + lean;
      const leftRoom = half - 10 + od - lean;
      const dir = right >= leftRoom ? 1 : -1;
      d.passDev = clamp(od + dir * 19, -(half - 10), half - 10) - lineOffset(d, t, d.path, s);
      d.passT = 1.3;
    }
    if (nearest < 20 && Math.abs(nearSide) < 11 && d.passT === 0) capSpeed = nearV + 12;
  }
  let devTarget = d.passT > 0 ? d.passDev : 0;
  if (d.passT === 0 && d.defendCool === 0 && d.me.aggression > 0.55 && behindGap < 45 && behindV > speed + 5 && !finished) {
    ahead(d, t, 90);
    const k = d.kap[aPath][indexAt(pathOf(t, aPath), aS)];
    devTarget = clamp(Math.sign(k) * 9 - behindSide * 0.3, -11, 11);
    d.defendCool = 2.5;
    d.devTarget = devTarget;
  } else if (d.passT === 0 && d.defendCool > 1.6) devTarget = d.devTarget;
  d.dev += (devTarget + d.mistakeDev - d.dev) * (1 - Math.exp(-5 * dt));

  // ---- target speed from the corners ahead
  const grip = d.p.grip * car.gripK;
  const aOwn = grip * Math.min(0.85, 0.5 + 0.24 * diff + 0.06 * d.me.risk) * d.style.pace;
  const bOwn = d.p.brake * (0.4 + 0.38 * diff + 0.1 * d.me.risk) * d.style.brakeScale * (lateBrake ? 1.5 : 1);
  const L = d.learned;
  const margin = speed * 0.12 * (1 - diff);
  let target = d.p.top * 1.25 * d.style.pace;
  const horizon = Math.min(330, (speed * speed) / (2 * Math.min(d.p.brake * 0.95, bOwn)) + 90);
  for (let dist = 0; dist <= horizon; dist += 10) {
    ahead(d, t, dist);
    let aLat = aOwn;
    let bUse = bOwn;
    if (L && aPath === 0) {
      // what the player has shown is clean and fast here raises this driver's confidence, never lowers it
      const k2 = Math.min(L.w.length - 1, Math.floor(wrapS(t.main, aS) / SECTION));
      const w2 = L.w[k2] * d.adapt;
      if (w2 > 0) {
        aLat = Math.max(aLat, lerp(aLat, Math.min(0.92, L.gf[k2]) * grip, Math.min(1, w2 * 1.5)));
        bUse *= lerp(1, L.brake[k2], w2);
      }
    }
    bUse = Math.min(d.p.brake * 0.95, bUse);
    const k = Math.abs(d.kap[aPath][indexAt(pathOf(t, aPath), aS)]);
    const vmax = Math.sqrt(aLat / Math.max(k, 1e-4));
    const allowed = Math.sqrt(vmax * vmax + 2 * bUse * Math.max(0, dist - margin));
    if (allowed < target) target = allowed;
  }
  if (capSpeed < target) target = capSpeed;
  if (finished) target = Math.min(target, d.p.top * 0.5);
  d.target = target;

  // ---- steering
  const dist = Math.max(20, Math.hypot(d.aim.x - car.x, d.aim.y - car.y));
  const rNeed = (2 * Math.max(speed, 50) * Math.sin(alpha)) / dist;
  let steer = clamp((rNeed / Math.max(1, yawRate(d.p, Math.max(speed, 55)))) * 1.15, -1, 1);

  // ---- drift: slide a long corner for the boost, steering the slide with the same counter-steer a player uses
  d.driftWait = Math.max(0, d.driftWait - dt);
  if (d.driftOn === 0 && d.driftWait === 0 && speed > 105 && car.gripK > 0.8 && !finished && view.phase === 'race') {
    let turnAhead = 0;
    for (let k = 14; k <= 130; k += 12) {
      ahead(d, t, k);
      turnAhead += d.kap[aPath][indexAt(pathOf(t, aPath), aS)] * 12;
    }
    if (Math.abs(turnAhead) > 1 && Math.abs(turnAhead) < 3) {
      const fond = d.style.drift ?? lerp(d.me.drift * 0.7, sec >= 0 ? d.learned!.drift[sec] : d.me.drift * 0.7, sec >= 0 ? d.learned!.w[sec] * d.adapt : 0);
      d.driftWait = 2.2;
      if (d.rand() < fond) d.driftOn = turnAhead > 0 ? 1 : -1;
    }
  }
  if (d.driftOn !== 0) {
    let remain = 0;
    for (let k = 4; k <= 70; k += 11) {
      ahead(d, t, k);
      remain += d.kap[aPath][indexAt(pathOf(t, aPath), aS)] * 11;
    }
    if (remain * d.driftOn < 0.3 || speed < 70 || car.gripK < 0.75 || d.loc.dist > half - 2 || (car.drifting === 0 && car.wallContact)) {
      d.driftOn = 0;
      d.driftWait = Math.max(d.driftWait, 1);
    } else {
      out.drift = true;
      if (car.drifting === 0) steer = d.driftOn * Math.max(0.6, Math.abs(steer));
      else steer = clamp((rNeed - d.driftOn * DRIFT_BASE) / DRIFT_AUTH + d.driftOn * 0.3 * Math.min(1, remain * d.driftOn), -1, 1);
    }
  }

  // ---- hand noise for sloppy drivers
  if (d.style.steerNoise > 0) {
    d.noiseT -= dt;
    if (d.noiseT <= 0) {
      d.noiseT = 0.15 + d.rand() * 0.2;
      d.noise = (d.rand() * 2 - 1) * d.style.steerNoise;
    }
    steer = clamp(steer + d.noise, -1, 1);
  }
  out.steer = steer;

  // ---- pedals
  const e = target - vf;
  let gas = clamp((e + 4) / 10, 0, 1);
  let brake = e < -6 ? clamp((-e - 6) / 26, 0.2, 1) : 0;
  if (lazy) gas *= 0.5;
  if (Math.abs(alpha) > 1.3 && speed > 40) {
    gas = 0;
    brake = Math.max(brake, 0.6);
  }
  out.gas = brake > 0 ? 0 : gas;
  out.brake = brake;
}
