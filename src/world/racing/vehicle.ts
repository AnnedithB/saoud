/**
 * The kart model, shared byte for byte by the player and the AI. Pure and allocation-free.
 *
 * Screen convention: +y is down, heading 0 = +x, steering +1 (right) always turns clockwise, going forward or in
 * reverse. Call stepCar with a FIXED dt (race.ts uses 1/120 s).
 *
 * Model in one paragraph: the body has a yaw rate with inertia; the velocity stays in world space while the body
 * turns under it; tyres then remove the sideways component, up to a grip budget that braking and throttle eat into
 * (friction circle + load transfer). Ask for more than the budget and the kart slides. The drift button lowers rear
 * grip and gives the body a rotation of its own, which counter-steering cancels.
 */
import { clamp, wrapAngle } from './math';

export type Surface = 'asphalt' | 'cobble' | 'dirt' | 'grass' | 'sand' | 'wood';

export const SURFACES: Readonly<Record<Surface, { grip: number; top: number; drag: number }>> = {
  asphalt: { grip: 1, top: 1, drag: 0 },
  cobble: { grip: 0.93, top: 0.98, drag: 0 },
  wood: { grip: 0.88, top: 0.97, drag: 0 },
  dirt: { grip: 0.84, top: 0.94, drag: 0.02 },
  grass: { grip: 0.55, top: 0.6, drag: 0.45 },
  sand: { grip: 0.5, top: 0.45, drag: 0.9 },
};

/** Ratings on a 1..10 scale (5 is the reference kart). */
export type KartStats = { speed: number; accel: number; braking: number; grip: number; drift: number; weight: number };

export type VehicleParams = {
  top: number; // px/s on asphalt
  accel: number; // px/s^2
  brake: number; // px/s^2
  grip: number; // lateral px/s^2
  charge: number; // drift charge multiplier
  mass: number; // collisions only
  yawResponse: number; // 1/s
  maxYaw: number; // rad/s
};

export function vehicleParams(s: KartStats): VehicleParams {
  return {
    top: 147 + 4.6 * s.speed,
    accel: 130 + 14 * s.accel,
    brake: 230 + 18 * s.braking,
    grip: 335 + 17 * s.grip,
    charge: 0.7 + 0.06 * s.drift,
    mass: 0.7 + 0.06 * s.weight,
    yawResponse: 15 - 0.6 * s.weight,
    maxYaw: 3.5,
  };
}

export type CarInput = {
  /** -1 (left) .. +1 (right) */
  steer: number;
  /** 0..1 */
  gas: number;
  /** 0..1: brakes while moving forward, reverses once stopped */
  brake: number;
  drift: boolean;
  /** analogue steering (touch / stick) ramps faster than a key */
  analog?: boolean;
  /** ask to be put back on the track (race.ts) */
  reset?: boolean;
};

export const newInput = (): CarInput => ({ steer: 0, gas: 0, brake: 0, drift: false, analog: false, reset: false });

export type Car = {
  x: number;
  y: number;
  h: number;
  vx: number;
  vy: number;
  /** yaw rate (rad/s, + = clockwise) */
  r: number;
  /** ramped steering axis */
  steer: number;
  vf: number;
  vl: number;
  /** slip angle atan2(vl, |vf|): negative while sliding through a right-hander */
  slip: number;
  /** 0 = none, else the drift direction */
  drifting: 0 | 1 | -1;
  driftTime: number;
  /** drift charge in rad*s (slip angle integrated over time) */
  charge: number;
  tier: 0 | 1 | 2 | 3;
  boost: number; // seconds left
  load: number; // -1 braking .. +1 throttle, filtered
  gripK: number;
  topK: number;
  dragK: number;
  surface: Surface;
  /** extra top speed from coins (px/s) */
  topBonus: number;
  wallContact: boolean;
  /** one-step flags, read by race.ts */
  hit: number;
  tierUp: number;
  released: number;
  /** charge of the drift that just paid out (rad*s) */
  releasedCharge: number;
};

export function newCar(x = 0, y = 0, h = 0): Car {
  return { x, y, h, vx: 0, vy: 0, r: 0, steer: 0, vf: 0, vl: 0, slip: 0, drifting: 0, driftTime: 0, charge: 0, tier: 0, boost: 0, load: 0, gripK: 1, topK: 1, dragK: 0, surface: 'asphalt', topBonus: 0, wallContact: false, hit: 0, tierUp: 0, released: 0, releasedCharge: 0 };
}

/** Put a car somewhere at rest (grid, reset). Coins (topBonus) survive. */
export function placeCar(c: Car, x: number, y: number, h: number) {
  c.x = x;
  c.y = y;
  c.h = h;
  c.vx = c.vy = c.r = c.steer = c.vf = c.vl = c.slip = c.load = 0;
  c.boost = 0;
  c.gripK = c.topK = 1;
  c.dragK = 0;
  c.wallContact = false;
  c.hit = 0;
  endDrift(c);
}

export const DRIFT_BASE = 1.5; // rad/s of rotation the drift itself provides
export const DRIFT_AUTH = 1.8; // rad/s the steering adds or takes away while drifting
export const DRIFT_TIERS = [0.22, 0.5, 0.95] as const; // charge (rad*s) for boost tiers 1..3
export const DRIFT_BOOST = [0.5, 0.85, 1.3] as const; // seconds
const DRIFT_KICK = [26, 38, 52] as const; // px/s
export const DRIFT_MIN_SPEED = 80;
export const BOOST_ADD = 36;
export const REVERSE_MAX = 60;
export const CAR_R = 6;

/** Full-lock yaw rate of a kart at a given forward speed (grip clamp not included). */
export function yawRate(p: VehicleParams, speed: number) {
  const v = Math.abs(speed);
  return p.maxYaw * Math.min(1, v / 55) * (1 - 0.32 * Math.min(1.2, v / 170));
}

function endDrift(c: Car) {
  c.drifting = 0;
  c.driftTime = 0;
  c.charge = 0;
  c.tier = 0;
}

export function addBoost(c: Car, seconds: number, kick: number) {
  if (seconds > c.boost) c.boost = seconds;
  c.vx += Math.cos(c.h) * kick;
  c.vy += Math.sin(c.h) * kick;
}

/** Advance one kart by a fixed dt. `assist` 0..1 is the automatic counter-steer. Walls are collideWalls(). */
export function stepCar(c: Car, inp: CarInput, dt: number, p: VehicleParams, surface: Surface, assist: number) {
  const S = SURFACES[surface];
  const blend = 1 - Math.exp(-10 * dt);
  c.surface = surface;
  c.gripK += (S.grip - c.gripK) * blend;
  c.topK += (S.top - c.topK) * blend;
  c.dragK += (S.drag - c.dragK) * blend;
  c.tierUp = 0;
  c.released = 0;

  // ---- steering ramp: fast back to centre, gentler outwards on keys
  const want = clamp(inp.steer, -1, 1);
  const ramp = Math.abs(want) < Math.abs(c.steer) || want * c.steer < 0 ? 16 : inp.analog ? 18 : 9;
  c.steer += (want - c.steer) * (1 - Math.exp(-ramp * dt));

  const ovx = c.vx;
  const ovy = c.vy;
  let fx = Math.cos(c.h);
  let fy = Math.sin(c.h);
  let vf = ovx * fx + ovy * fy;
  let vl = -ovx * fy + ovy * fx;
  const brake = clamp(inp.brake, 0, 1);
  const gas = brake > 0 ? 0 : clamp(inp.gas, 0, 1);

  // ---- drift state
  if (c.drifting === 0) {
    if (inp.drift && vf > DRIFT_MIN_SPEED && Math.abs(want) > 0.3 && c.gripK > 0.65) c.drifting = want > 0 ? 1 : -1;
  } else if (!inp.drift || vf < 55 || c.gripK < 0.62) {
    // letting go of the button pays out the charge; losing speed or leaving the road does not
    if (!inp.drift && vf >= 55 && c.tier > 0) {
      const i = c.tier - 1;
      c.released = c.tier;
      c.releasedCharge = c.charge;
      if (DRIFT_BOOST[i] > c.boost) c.boost = DRIFT_BOOST[i];
      vf += DRIFT_KICK[i];
    }
    endDrift(c);
  }

  // ---- yaw: a target rate reached with inertia. Every term added to the steering part is smaller than the
  // steering authority, so more right input always means more clockwise rotation.
  const av = Math.abs(vf);
  const low = Math.min(1, av / 55);
  const cap = p.grip * c.gripK;
  const beta = Math.atan2(vl, av);
  const turnIn = 1 - 0.12 * c.load; // load transfer: braking sharpens the nose, throttle dulls it
  let rt: number;
  if (c.drifting !== 0) {
    rt = (c.drifting * DRIFT_BASE + c.steer * DRIFT_AUTH) * turnIn;
    const excess = -beta * c.drifting - 0.55;
    if (excess > 0) rt -= c.drifting * excess * (6 + 4 * assist);
  } else {
    const lim = (1.15 * cap) / Math.max(40, av);
    rt = clamp(c.steer * yawRate(p, vf), -lim, lim) * turnIn;
    if (vf > 40 && Math.abs(beta) > 0.22) rt -= (beta - Math.sign(beta) * 0.22) * 1.1 * low; // oversteer
  }
  if (vf > 20) rt += clamp(beta * 3, -1, 1) * 1.1 * assist * (1 - Math.abs(c.steer)) * low;
  c.r += (rt - c.r) * (1 - Math.exp(-p.yawResponse * dt));
  c.h = wrapAngle(c.h + c.r * dt);
  fx = Math.cos(c.h);
  fy = Math.sin(c.h);
  vf = ovx * fx + ovy * fy;
  vl = -ovx * fy + ovy * fx;

  // ---- longitudinal demand
  const boosting = c.boost > 0;
  const top = p.top * c.topK + c.topBonus + (boosting ? BOOST_ADD : 0);
  let a = 0;
  if (gas > 0) {
    if (vf < -2) a = p.brake * gas;
    else {
      const u = clamp(vf / top, 0, 1);
      a = p.accel * gas * (1 - u * u * u) * (boosting ? 1.7 : 1) * Math.min(1, c.gripK * 1.25);
    }
  } else if (brake > 0) {
    if (vf > 2) a = -p.brake * brake;
    else a = -120 * brake * Math.max(0, 1 + vf / REVERSE_MAX);
  }
  c.load += ((brake > 0 && vf > 2 ? -brake : gas) - c.load) * (1 - Math.exp(-8 * dt));

  // ---- tyres: what braking / throttle use is not there for cornering
  const used = Math.min(1, Math.abs(a) / (p.grip * 1.2));
  let latCap = cap * Math.sqrt(Math.max(0.3, 1 - used * used)) * (1 - 0.1 * Math.max(0, -c.load));
  let k = 13 * c.gripK;
  if (c.drifting !== 0) {
    latCap *= 0.72;
    k = 4.2 * c.gripK;
  }
  const vl0 = vl;
  if (Math.abs(vl) * k <= latCap) vl *= Math.exp(-k * dt);
  else vl -= Math.sign(vl) * latCap * dt;
  // most of the sideways speed the tyres remove is carried forward: a kart is steered round, not stopped
  const gain = (c.drifting !== 0 ? 0.7 : 0.8) * Math.min(1, Math.abs(vf) / 30) * (vl0 * vl0 - vl * vl);
  if (gain > 0) vf = (vf >= 0 ? 1 : -1) * Math.sqrt(vf * vf + gain);

  const before = vf;
  vf += a * dt;
  if (brake > 0 && before > 2 && vf < 0) vf = 0;
  if (before < -2 && gas > 0 && vf > 0) vf = 0;
  const drag = c.dragK + (gas === 0 && brake === 0 ? 0.45 : 0);
  if (drag > 0) vf *= Math.exp(-drag * dt);
  if (vf > top) vf -= (vf - top) * (1 - Math.exp(-2.5 * dt));
  if (vf < -REVERSE_MAX) vf = -REVERSE_MAX;

  // ---- drift charge = slip angle x time
  c.slip = Math.atan2(vl, Math.abs(vf));
  if (c.drifting !== 0) {
    c.driftTime += dt;
    const angle = -c.slip * c.drifting;
    if (angle > 0.1) c.charge += angle * dt * p.charge;
    const tier = c.charge >= DRIFT_TIERS[2] ? 3 : c.charge >= DRIFT_TIERS[1] ? 2 : c.charge >= DRIFT_TIERS[0] ? 1 : 0;
    if (tier > c.tier) {
      c.tier = tier;
      c.tierUp = tier;
    }
    if (Math.abs(c.slip) > 1.2) endDrift(c); // spun it: no boost
  }
  if (c.boost > 0) c.boost = Math.max(0, c.boost - dt);

  c.vf = vf;
  c.vl = vl;
  c.vx = vf * fx - vl * fy;
  c.vy = vf * fy + vl * fx;
  c.x += 0.5 * (ovx + c.vx) * dt;
  c.y += 0.5 * (ovy + c.vy) * dt;
}

const PROBES = 8;
const PX = new Float64Array(PROBES);
const PY = new Float64Array(PROBES);
for (let i = 0; i < PROBES; i++) {
  PX[i] = Math.cos((i / PROBES) * Math.PI * 2);
  PY[i] = Math.sin((i / PROBES) * Math.PI * 2);
}
export type Solid = (x: number, y: number) => boolean;

function touching(solid: Solid, x: number, y: number) {
  for (let i = 0; i < PROBES; i++) if (solid(x + PX[i] * CAR_R, y + PY[i] * CAR_R)) return true;
  return false;
}

/** Keep a kart out of solids. (ox, oy) is where it was before this step. */
export function collideWalls(c: Car, solid: Solid, ox: number, oy: number, dt: number) {
  c.hit = 0;
  let nx = 0;
  let ny = 0;
  let blocked = 0;
  for (let i = 0; i < PROBES; i++)
    if (solid(c.x + PX[i] * CAR_R, c.y + PY[i] * CAR_R)) {
      nx -= PX[i];
      ny -= PY[i];
      blocked++;
    }
  if (blocked === 0) {
    c.wallContact = false;
    return;
  }
  let m = Math.hypot(nx, ny);
  if (m < 1e-6) {
    nx = -c.vx;
    ny = -c.vy;
    m = Math.hypot(nx, ny) || 1;
  }
  nx /= m;
  ny /= m;
  for (let k = 0; k < 6 && touching(solid, c.x, c.y); k++) {
    c.x += nx * 0.75;
    c.y += ny * 0.75;
  }
  if (solid(c.x, c.y)) {
    c.x = ox;
    c.y = oy;
  }
  const vn = c.vx * nx + c.vy * ny;
  if (vn < 0) {
    c.vx -= 1.35 * vn * nx;
    c.vy -= 1.35 * vn * ny;
    if (!c.wallContact) {
      const tn = c.vx * -ny + c.vy * nx;
      c.vx -= 0.14 * tn * -ny;
      c.vy -= 0.14 * tn * nx;
    }
    if (-vn > 18) c.hit = -vn;
    if (-vn > 60) endDrift(c);
  }
  const scrub = Math.exp(-1.2 * dt);
  c.vx *= scrub;
  c.vy *= scrub;
  // swing the nose along the wall so a kart never sits pinned against it
  if (c.vx * Math.cos(c.h) + c.vy * Math.sin(c.h) > 25) c.h = wrapAngle(c.h + wrapAngle(Math.atan2(c.vy, c.vx) - c.h) * Math.min(1, 3 * dt));
  c.wallContact = true;
}
