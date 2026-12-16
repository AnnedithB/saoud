/**
 * Race state machine for the F1-inspired karting game. Pure: no DOM, no engine imports, seeded RNG, no allocation
 * in the per-step hot path.
 *
 * ---------------------------------------------------------------- INTEGRATOR API
 *
 *   const net    = buildNetwork(ROADS, { connectors });          // graph.ts: roads (tiles) -> junction network
 *   const tracks = buildTracks(net);                             // sprint | circuit | grand | trial, derived from the roads
 *   const profile = loadProfile(localStorage);                   // profile.ts, key 'town-racing-v1'
 *   const race = createRace({
 *     track: tracks[1], kart: 'lantern', cars: 8,                // 8 by default, up to 12; trial = player only
 *     seed: 1, difficulty: 0.6, assist: 0.5,                     // difficulty only changes AI decision quality
 *     solid: (x, y) => boolean,                                  // walls / buildings / water (world px). Optional.
 *     surfaceAt: (x, y) => Surface,                              // asphalt|cobble|dirt|grass|sand|wood. Optional.
 *     profile,                                                   // optional: AI learns from it, results are committed to it
 *     ghost: profile.ghosts[track.key],                          // optional (trial): ghost of the best lap
 *   });
 *   // every frame (any rate; the sim runs fixed 1/120 s substeps, at most 12 per call, extra time is dropped):
 *   const events = stepRace(race, dt, input);                    // input: { steer, gas, brake, drift, analog?, reset? }
 *   // render with interpolation between the last two substeps:
 *   poseOf(race, id, out)  // out.x/y/h = prev + (cur - prev) * race.alpha; race.racers[id].car has speed, drift, boost...
 *   player(race)           // the player's Racer (id 0)
 *   race.order             // racer ids, leader first; racer.place / racer.gap (s to the car ahead) / racer.gapLeader
 *   race.phase             // 'countdown' | 'race' | 'finish' | 'results'; race.lights 0..3; race.time = race clock
 *   results(race)          // classification rows with podium flags (estimated times for unfinished cars)
 *   ghostPose(race, out)   // trial ghost, true when there is one
 *   finalize(race)         // phase 'results' does this itself once: commits to the profile, returns the CommitResult
 *   // then saveProfile(localStorage, profile)
 *
 * Events (events.ts) are valid until the next stepRace call: lights, go, start-boost, checkpoint, lap, final-lap,
 * finish, coin, boost, drift-tier, great-drift, overtake, wall, bump, respawn.
 *
 * Rules: gates are ordered and cannot be skipped (segment crossings, not projections). A branch declares the gates
 * it covers and has a segment in each, so a shortcut must be driven through. Pressing `reset` puts the kart back
 * between the last and the next gate. Steering right is always clockwise; +y is down; heading 0 = +x.
 * Player and AI share one vehicle model, one `assist` value, one surface lookup and the same input type; the AI
 * has no speed bonus, no rubber-banding and only sees geometry and the karts around it.
 */
import { cast, driverFor, type Entry } from './director';
import { drive, type Driver, type DriverView } from './driver';
import { emit, newEventQueue, type EventQueue, type RaceEvent } from './events';
import { paramsFor, kartById } from './garage';
import { clamp } from './math';
import { learnedFor, commitRace, type CommitResult, type Profile } from './profile';
import { makeRng } from './rng';
import { markDirty, markJump, markTraffic, newTelemetry, recordPass, recordStep, type Telemetry } from './telemetry';
import { crossesGate, locate, mainS, newLoc, newPose, pathOf, samplePath, trackCorridor, type Loc, type Track } from './track';
import { addBoost, CAR_R, collideWalls, newCar, newInput, placeCar, stepCar, type Car, type CarInput, type Solid, type Surface, type VehicleParams } from './vehicle';

export const STEP = 1 / 120;
export const MAX_SUBSTEPS = 12;
export const LIGHT_AT = [0.8, 1.6, 2.4] as const;
export const GREEN_AT = 3.2;
export const GO_SHOW = 0.8;
export const DEFAULT_CARS = 8;
export const MAX_CARS = 12;

export type Phase = 'countdown' | 'race' | 'finish' | 'results';
export type PlayerInput = CarInput;

export type Racer = {
  id: number;
  player: boolean;
  name: string;
  kart: string;
  params: VehicleParams;
  car: Car;
  input: CarInput;
  /** pose at the start of the last substep (render interpolation) */
  prevX: number;
  prevY: number;
  prevH: number;
  loc: Loc;
  driver: Driver | null;
  lap: number;
  nextGate: number;
  gatesDone: number;
  progress: number;
  place: number;
  /** seconds behind the car ahead / the leader (estimates from distance and speed) */
  gap: number;
  gapLeader: number;
  finished: boolean;
  finishTime: number;
  lapStart: number;
  lapTimes: number[];
  bestLap: number;
  coins: number;
  coinGot: Uint8Array;
  wrongWay: boolean;
  wrongT: number;
  resetCool: number;
  resetHeld: boolean;
  /** seconds of ghosting (no kart collisions) after a reset */
  ghostT: number;
  gasSince: number;
  startChecked: boolean;
  startBoosted: boolean;
  padCool: number;
  bumpCool: number;
  passCool: number;
  inWall: number;
  /** times this kart has taken an alternate branch */
  branchTrips: number;
};

export type Pickup = { x: number; y: number; h: number };

export type Race = {
  track: Track;
  laps: number;
  phase: Phase;
  /** seconds since the lights sequence began */
  clock: number;
  /** race time: 0 at green */
  time: number;
  /** seconds in the current phase */
  t: number;
  lights: number;
  greenAt: number;
  lastLightAt: number;
  racers: Racer[];
  /** racer ids, leader first */
  order: number[];
  events: RaceEvent[];
  /** fraction of a substep left over: render pose = prev + (cur - prev) * alpha */
  alpha: number;
  coins: Pickup[];
  pads: Pickup[];
  /** seconds since the player finished (-1 racing) */
  finishT: number;
  assist: number;
  solid: Solid;
  surfaceAt: (x: number, y: number) => Surface;
  profile: Profile | null;
  tel: Telemetry;
  committed: CommitResult | null;
  // internals
  acc: number;
  rand: () => number;
  q: EventQueue;
  view: DriverView;
  gateTimes: Float64Array;
  autopilot: Driver | null;
  ghostPlay: number[] | null;
  ghostBest: number[] | null;
  ghostRec: Float32Array;
  ghostN: number;
  ghostTick: number;
  entries: Entry[];
  seed: number;
  difficulty: number;
};

export type RaceOptions = {
  track: Track;
  kart?: string;
  cars?: number;
  laps?: number;
  seed?: number;
  difficulty?: number;
  assist?: number;
  solid?: Solid;
  surfaceAt?: (x: number, y: number) => Surface;
  profile?: Profile | null;
  ghost?: number[] | null;
  /** player's grid slot (default: last) */
  slot?: number;
  /** replace the generated AI field */
  entries?: Entry[];
  name?: string;
};

const tmpPose = newPose();

function newRacer(id: number, player: boolean, name: string, kart: string, nCoins: number): Racer {
  const x = newCar();
  return {
    id,
    player,
    name,
    kart,
    params: paramsFor(kart),
    car: x,
    input: newInput(),
    prevX: 0,
    prevY: 0,
    prevH: 0,
    loc: newLoc(),
    driver: null,
    lap: 0,
    nextGate: 0,
    gatesDone: 0,
    progress: 0,
    place: id + 1,
    gap: 0,
    gapLeader: 0,
    finished: false,
    finishTime: -1,
    lapStart: 0,
    lapTimes: [],
    bestLap: Infinity,
    coins: 0,
    coinGot: new Uint8Array(nCoins),
    wrongWay: false,
    wrongT: 0,
    resetCool: 0,
    resetHeld: false,
    ghostT: 0,
    gasSince: -1,
    startChecked: false,
    startBoosted: false,
    padCool: 0,
    bumpCool: 0,
    passCool: 0,
    inWall: 0,
    branchTrips: 0,
  };
}

function pickups(track: Track) {
  const L = track.main.length;
  const base = track.closed ? 0 : track.startS + 80;
  const span = track.closed ? L : L - base - 120;
  const coins: Pickup[] = [];
  const pads: Pickup[] = [];
  const clusters = Math.max(2, Math.floor(span / 650));
  for (let c = 0; c < clusters; c++) {
    const s = base + ((c + 0.5) * span) / clusters;
    const off = ((c % 3) - 1) * 0.4;
    for (let i = 0; i < 4; i++) {
      samplePath(track.main, s + (i - 1.5) * 12, 0, tmpPose);
      samplePath(track.main, s + (i - 1.5) * 12, off * tmpPose.half, tmpPose);
      coins.push({ x: tmpPose.x, y: tmpPose.y, h: tmpPose.h });
    }
  }
  const n = Math.max(1, Math.floor(span / 1100));
  for (let p = 0; p < n; p++) {
    const centre = base + ((p + 0.7) * span) / (n + 0.4);
    let best = centre;
    let k = Infinity;
    for (let s = centre - 150; s <= centre + 150; s += 6) {
      const i = Math.min(track.main.n - 1, Math.max(0, Math.floor((((s % L) + L) % L) / track.main.ds)));
      const v = Math.abs(track.main.kappa[i]);
      if (v < k) {
        k = v;
        best = s;
      }
    }
    samplePath(track.main, best, 0, tmpPose);
    pads.push({ x: tmpPose.x, y: tmpPose.y, h: tmpPose.h });
  }
  return { coins, pads };
}

function place(race: Race, r: Racer, path: number, s: number, off: number) {
  const p = pathOf(race.track, path);
  samplePath(p, s, clamp(off, -(p.half[Math.min(p.n - 1, Math.max(0, Math.floor(s / p.ds)))] - 12), p.half[Math.min(p.n - 1, Math.max(0, Math.floor(s / p.ds)))] - 12), tmpPose);
  placeCar(r.car, tmpPose.x, tmpPose.y, tmpPose.h);
  r.prevX = r.car.x;
  r.prevY = r.car.y;
  r.prevH = r.car.h;
  r.loc.path = path;
  r.loc.idx = -1;
  locate(race.track, r.loc, r.car.x, r.car.y);
}

export function createRace(o: RaceOptions): Race {
  const track = o.track;
  const seed = o.seed ?? 1;
  const kart = kartById(o.kart ?? 'lantern').id;
  const trial = track.format === 'trial';
  const cars = clamp(Math.floor(o.cars ?? (trial ? 1 : DEFAULT_CARS)), 1, MAX_CARS);
  const rand = makeRng(seed);
  const corridor = !o.solid || !o.surfaceAt ? trackCorridor(track) : null;
  const { coins, pads } = pickups(track);
  const difficulty = clamp(o.difficulty ?? 0.6, 0, 1);
  const entries = cars > 1 ? (o.entries ?? cast(cars - 1, seed, difficulty, kart)).slice(0, cars - 1) : [];
  const learned = learnedFor(o.profile, track);
  const racers: Racer[] = [newRacer(0, true, o.name ?? 'YOU', kart, coins.length)];
  entries.forEach((e, i) => {
    const r = newRacer(i + 1, false, e.name, e.kart, coins.length);
    r.driver = driverFor(track, e, learned);
    racers.push(r);
  });
  const gates = track.gates.length;
  const laps = Math.max(1, Math.floor(o.laps ?? track.laps));
  const q = newEventQueue();
  const hold = rand() * 0.35;
  const race: Race = {
    track,
    laps,
    phase: 'countdown',
    clock: 0,
    time: 0,
    t: 0,
    lights: 0,
    greenAt: GREEN_AT + hold,
    lastLightAt: 1e9,
    racers,
    order: racers.map((r) => r.id),
    events: q.list,
    alpha: 0,
    coins,
    pads,
    finishT: -1,
    assist: clamp(o.assist ?? 0.5, 0, 1),
    solid: o.solid ?? corridor!.solid,
    surfaceAt: o.surfaceAt ?? corridor!.surfaceAt,
    profile: o.profile ?? null,
    tel: newTelemetry(track, racers.map((r) => r.params.top), racers.map((r) => r.params.grip), 0),
    committed: null,
    acc: 0,
    rand,
    q,
    view: { track, racers, phase: 'countdown', clock: 0, lastLightAt: 1e9, time: 0 },
    gateTimes: new Float64Array(gates * laps + 2).fill(-1),
    autopilot: null,
    ghostPlay: o.ghost && o.ghost.length >= 7 ? o.ghost : null,
    ghostBest: null,
    ghostRec: new Float32Array(3 * 10 * 400),
    ghostN: 0,
    ghostTick: 0,
    entries,
    seed,
    difficulty,
  };
  // grid: two columns, the player in the requested slot (default the back)
  const slotOf = (i: number) => (i === 0 ? clamp(Math.floor(o.slot ?? cars - 1), 0, cars - 1) : -1);
  const taken = slotOf(0);
  let next = 0;
  racers.forEach((r, i) => {
    let slot = slotOf(i);
    if (i > 0) {
      if (next === taken) next++;
      slot = next++;
    }
    const row = slot >> 1;
    const col = slot & 1;
    place(race, r, 0, track.startS - 22 - row * 24 - col * 10, (col ? 1 : -1) * 10);
    r.progress = mainS(track, 0, r.loc.s) - (track.closed && r.loc.s > track.startS + track.main.length / 2 ? track.main.length : 0);
  });
  sortOrder(race);
  race.tel.player = 0;
  return race;
}

export const player = (race: Race) => race.racers[0];

/** Interpolated render pose of a racer between its last two substeps. */
export function poseOf(race: Race, id: number, out: { x: number; y: number; h: number }) {
  const r = race.racers[id];
  const a = race.alpha;
  out.x = r.prevX + (r.car.x - r.prevX) * a;
  out.y = r.prevY + (r.car.y - r.prevY) * a;
  let d = r.car.h - r.prevH;
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  out.h = r.prevH + d * a;
  return out;
}

// ---------------------------------------------------------------- ordering

function ahead(a: Racer, b: Racer) {
  if (a.finished !== b.finished) return a.finished;
  if (a.finished) return a.finishTime < b.finishTime;
  return a.progress > b.progress;
}

function sortOrder(race: Race) {
  const o = race.order;
  for (let i = 1; i < o.length; i++) {
    const id = o[i];
    let j = i - 1;
    while (j >= 0 && ahead(race.racers[id], race.racers[o[j]])) {
      o[j + 1] = o[j];
      j--;
    }
    o[j + 1] = id;
  }
}

function updateProgress(race: Race, r: Racer) {
  const t = race.track;
  const L = t.main.length;
  const prevS = r.nextGate > 0 ? t.gates[r.nextGate - 1].s : t.closed ? 0 : t.startS;
  const nextS = t.gates[r.nextGate].s;
  let s = mainS(t, r.loc.path, r.loc.s);
  if (t.closed && s - prevS > L / 2) s -= L;
  r.progress = r.lap * L + clamp(s, prevS - 120, nextS);
}

// ---------------------------------------------------------------- resets

function resetRacer(race: Race, r: Racer) {
  const t = race.track;
  const L = t.main.length;
  const prevS = r.nextGate > 0 ? t.gates[r.nextGate - 1].s : t.closed ? 0 : t.startS;
  const nextS = t.gates[r.nextGate].s;
  let s = mainS(t, r.loc.path, r.loc.s);
  if (t.closed && s - prevS > L / 2) s -= L;
  const lo = r.nextGate === 0 && r.lap === 0 ? -1e9 : prevS;
  let path = 0;
  let at = clamp(s, lo, nextS - 16);
  if (r.loc.dist > 400) at = Math.max(lo === -1e9 ? at : prevS + 10, prevS + 10);
  let off = 0;
  if (r.loc.path > 0 && s >= prevS && s <= nextS - 16 && r.loc.dist < 200) {
    path = r.loc.path;
    at = r.loc.s;
    off = r.loc.d;
  } else if (r.loc.path === 0 && r.loc.dist < 200) off = r.loc.d;
  if (path === 0 && t.closed) at = ((at % L) + L) % L;
  place(race, r, path, at, off);
  r.ghostT = 1.4;
  r.wrongT = 0;
  r.inWall = 0;
  if (r.driver) {
    r.driver.path = path;
    r.driver.loc.idx = -1;
    r.driver.dev = 0;
    r.driver.driftOn = 0;
    r.driver.reverseT = 0;
  }
  markJump(race.tel, r.id);
  emit(race.q, 'respawn', r.id, 0, r.car.x, r.car.y);
}

// ---------------------------------------------------------------- the step

export function stepRace(race: Race, dt: number, input: PlayerInput): readonly RaceEvent[] {
  race.q.list.length = 0;
  race.acc += Math.max(0, dt);
  let n = 0;
  while (race.acc >= STEP && n < MAX_SUBSTEPS) {
    substep(race, input);
    race.acc -= STEP;
    n++;
  }
  if (race.acc >= STEP) race.acc = 0; // too far behind: drop the rest instead of spiralling
  race.alpha = race.acc / STEP;
  return race.q.list;
}

function substep(race: Race, pin: PlayerInput) {
  const q = race.q;
  const R = race.racers;
  const view = race.view;
  race.t += STEP;
  for (const r of R) {
    r.prevX = r.car.x;
    r.prevY = r.car.y;
    r.prevH = r.car.h;
  }
  view.phase = race.phase;
  view.clock = race.clock;
  view.lastLightAt = race.lastLightAt;
  view.time = race.time;

  if (race.phase === 'countdown') {
    race.clock += STEP;
    const lit = race.clock >= LIGHT_AT[2] ? 3 : race.clock >= LIGHT_AT[1] ? 2 : race.clock >= LIGHT_AT[0] ? 1 : 0;
    if (lit !== race.lights) {
      race.lights = lit;
      if (lit === 3) race.lastLightAt = race.clock;
      emit(q, 'lights', 0, lit, 0, 0);
    }
    for (const r of R) {
      if (r.driver) drive(r.driver, view, r.id, STEP, r.input);
      else {
        r.input.steer = pin.steer;
        r.input.gas = pin.gas;
        r.input.brake = pin.brake;
        r.input.drift = pin.drift;
      }
      const held = r.input.gas > 0;
      if (held && r.gasSince < 0) r.gasSince = race.clock;
      else if (!held) r.gasSince = -1;
      r.car.steer = 0;
    }
    if (race.clock >= race.greenAt) {
      race.phase = 'race';
      race.t = 0;
      race.time = 0;
      emit(q, 'go', 0, 0, 0, 0);
      for (const r of R) {
        if (r.gasSince >= 0) {
          r.startChecked = true;
          if (r.gasSince >= race.greenAt - 0.5) startBoost(race, r);
        }
      }
    }
    return;
  }

  race.time += STEP;
  if (race.phase === 'finish' || race.phase === 'results') race.finishT += STEP;
  if (race.phase === 'finish' && race.finishT > 2) {
    race.phase = 'results';
    race.t = 0;
    finalize(race);
  }

  for (const r of R) {
    const c = r.car;
    const inp = r.input;
    // ---- input
    if (r.player && !r.finished) {
      inp.steer = pin.steer;
      inp.gas = pin.gas;
      inp.brake = pin.brake;
      inp.drift = pin.drift;
      inp.analog = pin.analog;
      inp.reset = pin.reset;
    } else if (r.driver) drive(r.driver, view, r.id, STEP, inp);
    else if (r.player) {
      if (!race.autopilot) race.autopilot = driverFor(race.track, { name: '', kart: r.kart, me: { aggression: 0.2, risk: 0.2, drift: 0, shortcut: 0, consistency: 1 }, difficulty: 0.7, seed: 1, style: { pace: 0.5, brakeScale: 1, lineBias: 0, steerNoise: 0, mistakeScale: 0 } }, null);
      drive(race.autopilot, view, 0, STEP, inp);
    }
    // a late tap right after green still earns the start boost
    if (!r.startChecked && race.time < 0.12 && inp.gas > 0 && r.gasSince < 0) {
      r.startChecked = true;
      startBoost(race, r);
    }
    if (race.time >= 0.12) r.startChecked = true;
    if (inp.gas > 0 && r.gasSince < 0) r.gasSince = race.time;
    else if (inp.gas <= 0) r.gasSince = -1;

    r.resetCool = Math.max(0, r.resetCool - STEP);
    r.ghostT = Math.max(0, r.ghostT - STEP);
    r.padCool = Math.max(0, r.padCool - STEP);
    r.bumpCool = Math.max(0, r.bumpCool - STEP);
    r.passCool = Math.max(0, r.passCool - STEP);
    const wantReset = !!inp.reset && (r.player ? !r.resetHeld : true);
    r.resetHeld = !!inp.reset;
    if (wantReset && r.resetCool === 0) {
      resetRacer(race, r);
      r.resetCool = 1.5;
      continue;
    }

    // ---- physics
    const surface = race.surfaceAt(c.x, c.y);
    const ox = c.x;
    const oy = c.y;
    stepCar(c, inp, STEP, r.params, surface, race.assist);
    collideWalls(c, race.solid, ox, oy, STEP);
    if (c.tierUp) emit(q, 'drift-tier', r.id, c.tierUp, c.x, c.y);
    if (c.released) {
      emit(q, 'boost', r.id, c.released, c.x, c.y);
      if (c.released === 3) emit(q, 'great-drift', r.id, c.releasedCharge, c.x, c.y);
    }
    if (c.hit > 0) {
      emit(q, 'wall', r.id, c.hit, c.x, c.y);
      markDirty(race.tel, r.id);
    }
    // a kart that ends up inside a solid is put back on the road
    if (race.solid(c.x, c.y)) {
      r.inWall += STEP;
      if (r.inWall > 1) {
        resetRacer(race, r);
        continue;
      }
    } else r.inWall = 0;

    const was = r.loc.path;
    locate(race.track, r.loc, c.x, c.y);
    if (was === 0 && r.loc.path > 0) r.branchTrips++;
    gates(race, r);
    if (!r.finished || r.player === false) pickupsFor(race, r);
    wrongWay(race, r);
    updateProgress(race, r);
    if (!r.finished) recordStep(race.tel, race.track, r.id, r.loc, c, inp, race.time, pathOf(race.track, r.loc.path).half[r.loc.idx]);
  }

  collide(race);
  const was = R[0].place;
  sortOrder(race);
  standings(race, was);
  ghostStep(race);
}

function startBoost(race: Race, r: Racer) {
  r.startBoosted = true;
  addBoost(r.car, 0.7, 20);
  emit(race.q, 'start-boost', r.id, 0, r.car.x, r.car.y);
}

function gates(race: Race, r: Racer) {
  const t = race.track;
  if (r.finished) return;
  const g = t.gates[r.nextGate];
  if (!crossesGate(g, r.prevX, r.prevY, r.car.x, r.car.y)) return;
  const index = r.nextGate;
  r.gatesDone++;
  if (race.gateTimes[r.gatesDone] < 0) race.gateTimes[r.gatesDone] = race.time;
  r.gap = 0;
  if (r.player) emit(race.q, 'checkpoint', r.id, index, r.car.x, r.car.y);
  if (index === t.gates.length - 1) {
    r.nextGate = 0;
    r.lap++;
    const lapT = race.time - r.lapStart;
    r.lapStart = race.time;
    r.lapTimes.push(lapT);
    if (lapT < r.bestLap) r.bestLap = lapT;
    r.coinGot.fill(0);
    emit(race.q, 'lap', r.id, lapT, r.car.x, r.car.y);
    if (r.player) lapGhost(race, lapT);
    if (r.lap >= race.laps) finishRacer(race, r);
    else if (r.player && r.lap === race.laps - 1 && race.laps > 1) emit(race.q, 'final-lap', r.id, 0, r.car.x, r.car.y);
  } else r.nextGate++;
}

function finishRacer(race: Race, r: Racer) {
  r.finished = true;
  r.finishTime = race.time;
  r.place = race.racers.filter((o) => o.finished).length;
  emit(race.q, 'finish', r.id, r.place, r.car.x, r.car.y);
  if (r.player && race.phase === 'race') {
    race.phase = 'finish';
    race.t = 0;
    race.finishT = 0;
  }
}

function pickupsFor(race: Race, r: Racer) {
  const c = r.car;
  if (r.padCool === 0)
    for (const p of race.pads)
      if ((p.x - c.x) ** 2 + (p.y - c.y) ** 2 < 14 * 14) {
        addBoost(c, 0.7, 22);
        r.padCool = 1.2;
        emit(race.q, 'boost', r.id, 0, c.x, c.y);
        break;
      }
  for (let i = 0; i < race.coins.length; i++) {
    if (r.coinGot[i]) continue;
    const k = race.coins[i];
    if ((k.x - c.x) ** 2 + (k.y - c.y) ** 2 < 15 * 15) {
      r.coinGot[i] = 1;
      r.coins++;
      c.topBonus = 3 * Math.min(5, r.coins);
      if (r.player) emit(race.q, 'coin', r.id, r.coins, c.x, c.y);
    }
  }
}

function wrongWay(race: Race, r: Racer) {
  const p = pathOf(race.track, r.loc.path);
  const vt = r.car.vx * p.tx[r.loc.idx] + r.car.vy * p.ty[r.loc.idx];
  if (vt < -25 && !r.car.wallContact) r.wrongT += STEP;
  else r.wrongT = Math.max(0, r.wrongT - STEP * 2);
  r.wrongWay = r.wrongT > 0.8;
}

function collide(race: Race) {
  const R = race.racers;
  for (let i = 0; i < R.length; i++)
    for (let j = i + 1; j < R.length; j++) {
      if (R[i].ghostT > 0 || R[j].ghostT > 0) continue;
      const a = R[i].car;
      const b = R[j].car;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const min = CAR_R * 2;
      if (d2 < 784) {
        markTraffic(race.tel, i);
        markTraffic(race.tel, j);
      }
      if (d2 >= min * min || d2 < 1e-9) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const ma = R[i].params.mass;
      const mb = R[j].params.mass;
      const push = min - d;
      const wa = mb / (ma + mb);
      a.x -= nx * push * wa;
      a.y -= ny * push * wa;
      b.x += nx * push * (1 - wa);
      b.y += ny * push * (1 - wa);
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rel > 0) {
        const jn = (1.25 * rel) / (1 / ma + 1 / mb);
        a.vx -= (jn / ma) * nx;
        a.vy -= (jn / ma) * ny;
        b.vx += (jn / mb) * nx;
        b.vy += (jn / mb) * ny;
        if (rel > 25 && (R[i].player || R[j].player) && R[i].bumpCool === 0) {
          R[i].bumpCool = 0.25;
          emit(race.q, 'bump', R[i].player ? R[i].id : R[j].id, rel, (a.x + b.x) / 2, (a.y + b.y) / 2);
        }
      }
    }
}

function standings(race: Race, playerWas: number) {
  const R = race.racers;
  const o = race.order;
  for (let k = 0; k < o.length; k++) {
    const r = R[o[k]];
    if (!r.finished) r.place = k + 1;
    if (k === 0) {
      r.gap = 0;
      r.gapLeader = 0;
    } else {
      const a = R[o[k - 1]];
      const v = Math.max(80, Math.hypot(r.car.vx, r.car.vy));
      r.gap = Math.max(0, (a.progress - r.progress) / v);
      r.gapLeader = r.finished && a.finished ? r.finishTime - R[o[0]].finishTime : R[o[k - 1]].gapLeader + r.gap;
    }
  }
  const pl = R[0];
  if (race.phase === 'race' && race.time > 2 && !pl.finished && pl.place < playerWas && pl.passCool === 0) {
    const passed = R[o[pl.place]];
    pl.passCool = 1;
    emit(race.q, 'overtake', 0, passed.id, pl.car.x, pl.car.y);
    if (passed.loc.path === pl.loc.path) recordPass(race.tel, 0, Math.sign(pl.loc.d - passed.loc.d));
  }
}

// ---------------------------------------------------------------- ghost (time trial)

function lapGhost(race: Race, lapT: number) {
  const n = race.ghostN;
  const cur = race.ghostBest;
  if (n >= 3 && (!cur || lapT < cur[0])) {
    const g = new Array<number>(1 + n);
    g[0] = lapT;
    for (let i = 0; i < n; i++) g[1 + i] = race.ghostRec[i];
    race.ghostBest = g;
  }
  race.ghostN = 0;
  race.ghostTick = 0;
  if (race.ghostBest && (!race.ghostPlay || race.ghostBest[0] < race.ghostPlay[0])) race.ghostPlay = race.ghostBest;
}

function ghostStep(race: Race) {
  if (race.track.format !== 'trial' || race.phase === 'countdown') return;
  const pl = race.racers[0];
  if (pl.finished || race.ghostN + 3 > race.ghostRec.length) return;
  if (race.ghostTick++ % 12 === 0) {
    race.ghostRec[race.ghostN++] = Math.round(pl.car.x);
    race.ghostRec[race.ghostN++] = Math.round(pl.car.y);
    race.ghostRec[race.ghostN++] = Math.round(pl.car.h * 100);
  }
}

/** The ghost of the best lap at the player's current lap time (10 Hz samples, interpolated). */
export function ghostPose(race: Race, out: { x: number; y: number; h: number }): boolean {
  const g = race.ghostPlay;
  if (!g || race.phase === 'countdown') return false;
  const t = race.time - race.racers[0].lapStart;
  if (t > g[0]) return false;
  const f = t * 10;
  const i = Math.min(Math.floor((g.length - 1) / 3) - 2, Math.floor(f));
  if (i < 0) return false;
  const u = clamp(f - i, 0, 1);
  const o = 1 + i * 3;
  out.x = g[o] + (g[o + 3] - g[o]) * u;
  out.y = g[o + 1] + (g[o + 4] - g[o + 1]) * u;
  out.h = (g[o + 2] + (g[o + 5] - g[o + 2]) * u) / 100;
  return true;
}

// ---------------------------------------------------------------- results

export type ResultRow = { id: number; name: string; kart: string; place: number; time: number; estimated: boolean; gap: number; bestLap: number | null; coins: number; player: boolean; podium: boolean };

/** Classification. Cars that have not finished get an estimated time from their progress and average speed. */
export function results(race: Race): ResultRow[] {
  const L = race.track.main.length;
  const total = race.track.closed ? L * race.laps : L - race.track.startS;
  const rows = race.racers.map((r) => {
    const done = r.finished;
    const start = race.track.closed ? 0 : race.track.startS;
    const covered = Math.max(1, r.progress - start);
    const time = done ? r.finishTime : race.time + Math.max(0, total - covered) / Math.max(60, covered / Math.max(1, race.time));
    return { r, done, time };
  });
  rows.sort((a, b) => (a.done !== b.done ? (a.done ? -1 : 1) : a.time - b.time));
  const lead = rows[0]?.time ?? 0;
  return rows.map((q, i) => ({
    id: q.r.id,
    name: q.r.name,
    kart: q.r.kart,
    place: i + 1,
    time: q.time,
    estimated: !q.done,
    gap: q.time - lead,
    bestLap: q.r.lapTimes.length ? q.r.bestLap : null,
    coins: q.r.coins,
    player: q.r.player,
    podium: i < 3 && rows.length > 1,
  }));
}

/** Commit the race to the profile (once). Runs by itself when the phase reaches 'results'. */
export function finalize(race: Race): CommitResult | null {
  if (race.committed || !race.profile) return race.committed;
  const rows = results(race);
  const me = rows.find((x) => x.player)!;
  const pl = race.racers[0];
  race.committed = commitRace(
    race.profile,
    race.track,
    race.tel,
    { place: me.place, racers: rows.length, coins: pl.coins, time: pl.finished ? pl.finishTime : 0, bestLap: pl.lapTimes.length ? pl.bestLap : null, kart: pl.kart },
    race.ghostBest,
  );
  race.profile.kart = pl.kart;
  return race.committed;
}

/** Refresh and return the AI's view of the race (sim.ts drives scripted bots with it). */
export function driverView(race: Race): DriverView {
  const v = race.view;
  v.phase = race.phase;
  v.clock = race.clock;
  v.lastLightAt = race.lastLightAt;
  v.time = race.time;
  return v;
}
