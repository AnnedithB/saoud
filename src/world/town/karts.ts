import { PAL } from '../px';
import { courseById, raceWorld, routePoints, worldCourses, type Course, type RaceWorldFns } from '../racing/world';
import { createRace, finalize, ghostPose, player, results, stepRace, type PlayerInput, type Race, type Racer, type ResultRow } from '../racing/race';
import type { RaceEvent } from '../racing/events';
import { GARAGE, isUnlocked, kartById, unlockText } from '../racing/garage';
import { summarize, type CommitResult, type Profile } from '../racing/profile';
import { DRIFT_TIERS } from '../racing/vehicle';
import { samplePath, newPose } from '../racing/track';
import { P, bakeKarts, drawCoin, drawConfetti, drawFx, drawPad, drawSkid, drawSpeedLines, emit, fxRand, kartFxTint, kartSprite, newFx, skidMark, stepFx, type Fx, type Skid } from './kart-art';

/**
 * Kart racing across the whole town. This file is the bridge between the pure racing modules (src/world/racing:
 * graph, race, driver, profile) and the world: a race session, render interpolation, effects, the HUD snapshot
 * the React overlay reads, the results data and the keyboard / touch -> kart input mapping.
 *
 * The overlay itself (garage, HUD, results, ?racedebug) is DOM, in src/components/world/race-*.tsx.
 */

export const ordinal = (n: number) => `${n}${n === 1 ? 'ST' : n === 2 ? 'ND' : n === 3 ? 'RD' : 'TH'}`;
export const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// ---------------------------------------------------------------- setup (what the garage screen edits)

export type Steering = 'screen' | 'car';
export type RaceSetup = {
  course: Course['id'];
  kart: string;
  /** grid size including the player (ignored for the time trial) */
  cars: number;
  laps: number;
  /** 0..1: decision quality of the AI. Nothing else about the AI changes. */
  difficulty: number;
  /** 0..1 steering assist, shared by every car */
  assist: number;
  steering: Steering;
};

export const DIFFICULTIES = [
  { id: 'relaxed', label: 'Relaxed', value: 0.35 },
  { id: 'standard', label: 'Standard', value: 0.6 },
  { id: 'fierce', label: 'Fierce', value: 0.85 },
] as const;
export const ASSISTS = [
  { id: 'low', label: 'Low', value: 0.25 },
  { id: 'medium', label: 'Medium', value: 0.5 },
  { id: 'high', label: 'High', value: 0.8 },
] as const;
export const GRID_SIZES = [8, 10, 12] as const;
export const SETUP_KEY = 'town-race-opts-v1';

export const defaultSetup = (): RaceSetup => ({ course: 'circuit', kart: 'lantern', cars: 8, laps: 3, difficulty: 0.6, assist: 0.5, steering: 'screen' });

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Read the saved garage choices; anything odd falls back to the defaults. */
export function loadSetup(store: Store | null | undefined): RaceSetup {
  const out = defaultSetup();
  try {
    const raw: unknown = JSON.parse(store?.getItem(SETUP_KEY) ?? 'null');
    if (raw && typeof raw === 'object') {
      const r = raw as Record<string, unknown>;
      if (typeof r.course === 'string') out.course = r.course as Course['id'];
      if (typeof r.kart === 'string') out.kart = r.kart;
      if (typeof r.cars === 'number') out.cars = clamp(Math.round(r.cars), 8, 12);
      if (typeof r.laps === 'number') out.laps = clamp(Math.round(r.laps), 1, 8);
      if (typeof r.difficulty === 'number') out.difficulty = clamp(r.difficulty, 0, 1);
      if (typeof r.assist === 'number') out.assist = clamp(r.assist, 0, 1);
      if (r.steering === 'screen' || r.steering === 'car') out.steering = r.steering;
    }
  } catch {
    /* corrupt or blocked storage */
  }
  return out;
}

export function saveSetup(store: Store | null | undefined, s: RaceSetup) {
  try {
    store?.setItem(SETUP_KEY, JSON.stringify(s));
  } catch {
    /* quota or blocked storage */
  }
}

/** The options the garage screen shows: courses, karts with unlock state, career numbers. */
export type GarageInfo = {
  courses: { id: Course['id']; name: string; blurb: string; format: Course['format']; laps: number; cars: number; closed: boolean; lengthPx: number; shortcuts: number; best: number | null; bestLap: number | null; races: number }[];
  karts: { id: string; name: string; blurb: string; stats: { speed: number; accel: number; braking: number; grip: number; drift: number; weight: number }; unlocked: boolean; need: string }[];
  career: Profile['career'];
  setup: RaceSetup;
};

export function garageInfo(profile: Profile, setup: RaceSetup): GarageInfo {
  const w = worldCourses();
  const summary = summarize(profile);
  return {
    courses: w.courses.map((c) => {
      const best = profile.best[c.track.key];
      return {
        id: c.id,
        name: c.name,
        blurb: c.blurb,
        format: c.format,
        laps: c.laps,
        cars: c.cars,
        closed: c.track.closed,
        lengthPx: c.lengthPx,
        shortcuts: c.shortcuts,
        best: best && best.time > 0 ? best.time : null,
        bestLap: best && best.lap > 0 ? best.lap : null,
        races: summary.routes.find((r) => r.key === c.track.key)?.races ?? 0,
      };
    }),
    karts: GARAGE.map((k) => ({ id: k.id, name: k.name, blurb: k.blurb, stats: k.stats, unlocked: isUnlocked(k, profile.career), need: unlockText(k) })),
    career: profile.career,
    setup,
  };
}

/** Make a saved setup valid for this profile (unknown course, locked kart, silly lap count). */
export function fitSetup(s: RaceSetup, profile: Profile): RaceSetup {
  const w = worldCourses();
  const course = courseById(w, s.course) ?? w.courses[1] ?? w.courses[0];
  const kart = isUnlocked(kartById(s.kart), profile.career) ? kartById(s.kart).id : 'lantern';
  const laps = course.track.closed ? clamp(s.laps, 1, course.id === 'grand' ? 2 : 8) : 1;
  return { ...s, course: course.id, kart, laps, cars: course.format === 'trial' ? 1 : clamp(s.cars, 8, 12) };
}

// ---------------------------------------------------------------- HUD snapshot (read by the overlay, never allocated per frame)

export type HudRow = { id: number; name: string; kart: string; place: number; gap: number; player: boolean; finished: boolean };
export type Hud = {
  stage: 'menu' | 'countdown' | 'race' | 'finish' | 'results';
  lights: number;
  /** "GO!" is on screen */
  go: boolean;
  lap: number;
  laps: number;
  place: number;
  field: number;
  time: number;
  lapTime: number;
  bestLap: number;
  lastLap: number;
  speed: number;
  /** 0..1.4: speed / top speed (above 1 while boosting) */
  speedFrac: number;
  boost: boolean;
  tier: number;
  charge: number;
  coins: number;
  wrongWay: boolean;
  goodStart: boolean;
  gapAhead: number;
  gapBehind: number;
  nameAhead: string;
  nameBehind: string;
  /** trial: seconds the player is ahead of the ghost (null: no ghost) */
  ghostDelta: number | null;
  rows: HudRow[];
  /** x, y per racer (world px), player first */
  pos: Float32Array;
  count: number;
  /** a short banner and a screen-reader sentence; the id changes whenever either is new */
  banner: string;
  bannerT: number;
  announce: string;
  announceId: number;
  courseName: string;
  kart: string;
  format: Course['format'];
};

const newHud = (): Hud => ({
  stage: 'menu', lights: 0, go: false, lap: 1, laps: 1, place: 1, field: 1, time: 0, lapTime: 0, bestLap: 0, lastLap: 0, speed: 0, speedFrac: 0, boost: false, tier: 0, charge: 0, coins: 0, wrongWay: false, goodStart: false,
  gapAhead: 0, gapBehind: 0, nameAhead: '', nameBehind: '', ghostDelta: null, rows: [], pos: new Float32Array(24), count: 0, banner: '', bannerT: 0, announce: '', announceId: 0, courseName: '', kart: 'lantern', format: 'circuit',
});

export type RaceResults = {
  rows: ResultRow[];
  me: ResultRow;
  commit: CommitResult | null;
  course: string;
  format: Course['format'];
  laps: number;
  newKarts: { id: string; name: string }[];
  /** races this route has taught the rivals from, and how many sections they changed their mind about this time */
  learnedRaces: number;
  learnedSections: number;
  bestTime: number | null;
  bestLap: number | null;
  coins: number;
};

// ---------------------------------------------------------------- session

type Item = { y: number; draw: (ctx: CanvasRenderingContext2D, cx: number, cy: number, t: number) => void };

export type SessionEnv = {
  terrain: Uint8Array;
  /** the town's nav grid: buildings, props and trees (off the road only) */
  blocked: (x: number, y: number) => boolean;
  profile: Profile;
  reduced: boolean;
};

export type KartSession = {
  setup: RaceSetup;
  /** null while the garage screen is up */
  race: Race | null;
  course: Course | null;
  fns: RaceWorldFns | null;
  fx: Fx;
  skid: Skid;
  look: { x: number; y: number };
  shake: number;
  items: Item[];
  snap: (v: number) => number;
  reduced: boolean;
  odo: number[];
  hud: Hud;
  results: RaceResults | null;
  confettiDone: boolean;
  vw: number;
  vh: number;
  alpha: number;
  /** start line segment x1, y1, x2, y2 */
  line: number[];
  /** minimap outline of the route (world px, NaN separates branches) */
  outline: number[];
  /** committed to the profile and saved */
  saved: boolean;
  lastAnnounce: number;
  lastAnnouncedPlace: number;
  steerHold: number;
  ghost: { x: number; y: number; h: number; on: boolean };
  ghostCar: string;
  tmp: { x: number; y: number; h: number };
};

export function menuSession(setup: RaceSetup, reduced: boolean): KartSession {
  const hud = newHud();
  hud.stage = 'menu';
  return {
    setup,
    race: null,
    course: null,
    fns: null,
    fx: newFx(),
    skid: null,
    look: { x: 0, y: 0 },
    shake: 0,
    items: [],
    snap: (v) => v,
    reduced,
    odo: [],
    hud,
    results: null,
    confettiDone: false,
    vw: 360,
    vh: 225,
    alpha: 0,
    line: [0, 0, 0, 0],
    outline: [],
    saved: false,
    lastAnnounce: -9,
    lastAnnouncedPlace: 0,
    steerHold: 1,
    ghost: { x: 0, y: 0, h: 0, on: false },
    ghostCar: 'lantern',
    tmp: { x: 0, y: 0, h: 0 },
  };
}

function makeSkid(course: Course): Skid {
  if (typeof document === 'undefined') return null;
  const m = course.track.main;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of [m, ...course.track.branches.map((b) => b.path)])
    for (let i = 0; i < p.n; i++) {
      x0 = Math.min(x0, p.xs[i] - p.half[i]);
      x1 = Math.max(x1, p.xs[i] + p.half[i]);
      y0 = Math.min(y0, p.ys[i] - p.half[i]);
      y1 = Math.max(y1, p.ys[i] + p.half[i]);
    }
  x0 = Math.floor(x0 - 8);
  y0 = Math.floor(y0 - 8);
  const w = Math.ceil(x1 + 8) - x0;
  const h = Math.ceil(y1 + 8) - y0;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d')!, x0, y0, w, h };
}

/** Start a race from the garage choices. The world network is built (once) on the first call. */
export function startSession(env: SessionEnv, setup: RaceSetup, seed: number): KartSession {
  const world = worldCourses();
  const fit = fitSetup(setup, env.profile);
  const course = courseById(world, fit.course)!;
  const fns = raceWorld(course.track, env.terrain, env.blocked);
  const trial = course.format === 'trial';
  const race = createRace({
    track: course.track,
    kart: fit.kart,
    cars: trial ? 1 : fit.cars,
    laps: fit.laps,
    seed,
    difficulty: fit.difficulty,
    assist: fit.assist,
    solid: fns.solid,
    surfaceAt: fns.surfaceAt,
    profile: env.profile,
    ghost: trial ? env.profile.ghosts[course.track.key] ?? null : null,
    name: 'YOU',
  });
  const s = menuSession(fit, env.reduced);
  s.race = race;
  s.course = course;
  s.fns = fns;
  s.skid = makeSkid(course);
  s.odo = race.racers.map(() => 0);
  s.ghostCar = fit.kart;
  const pose = newPose();
  samplePath(course.track.main, course.track.startS, 0, pose);
  const nx = -pose.ty;
  const ny = pose.tx;
  s.line = [pose.x - nx * pose.half, pose.y - ny * pose.half, pose.x + nx * pose.half, pose.y + ny * pose.half];
  s.outline = routePoints(course.track, 40);
  bakeKarts(race.racers.map((r) => r.kart));
  s.hud.stage = 'countdown';
  s.hud.courseName = course.name;
  s.hud.format = course.format;
  s.hud.kart = fit.kart;
  s.hud.laps = race.laps;
  s.hud.field = race.racers.length;
  s.hud.rows = race.racers.map((r) => ({ id: r.id, name: r.name, kart: r.kart, place: r.id + 1, gap: 0, player: r.player, finished: false }));
  s.hud.pos = new Float32Array(race.racers.length * 2);
  s.hud.count = race.racers.length;
  s.items = race.racers.map((r) => ({ y: 0, draw: (ctx, cx, cy) => drawKart(ctx, s, r, cx, cy) }));
  s.items.push({ y: 0, draw: (ctx, cx, cy) => drawGhost(ctx, s, cx, cy) });
  announce(s, 'Get ready.', 0);
  return s;
}

export const isRacing = (s: KartSession) => !!s.race && (s.race.phase === 'race' || s.race.phase === 'countdown');
export const playerCar = (s: KartSession) => (s.race ? player(s.race).car : null);

// ---------------------------------------------------------------- input mapping

export type KeyInput = { left: boolean; right: boolean; up: boolean; down: boolean; brakeKey: boolean; drift: boolean; reset: boolean };
export type TouchInput = { on: boolean; steer: number; gas: number; brake: number; drift: boolean; reset: boolean };

/**
 * Keyboard and touch -> kart input.
 *
 * Screen steering (default): the arrow keys / WASD say where you want to GO on the screen: Right heads the kart
 * toward the right of the screen, Left toward the left, Up and Down likewise, whichever way the nose points (the
 * camera never turns, so this is what "right" looks like). The kart steers toward that direction with its own
 * physics (same grip, same drift) and the throttle is on while a direction is held; Z, X or B brakes (and reverses
 * from a stop). Car steering is the classic scheme: Left/Right turn the wheel, Up is gas, Down brakes.
 * The touch pad is a steering wheel, so it always acts on the kart's own left and right.
 */
export function mapInput(s: KartSession, k: KeyInput, t: TouchInput, out: PlayerInput) {
  const pc = s.race ? player(s.race).car : null;
  let steer = 0;
  let gas = 0;
  let brake = 0;
  let analog = false;
  const ix = (k.right ? 1 : 0) - (k.left ? 1 : 0);
  const iy = (k.down ? 1 : 0) - (k.up ? 1 : 0);
  if (t.on && t.steer !== 0) {
    steer = t.steer;
    analog = Math.abs(t.steer) < 1;
  } else if (s.setup.steering === 'screen' && pc) {
    if (ix || iy) {
      const want = Math.atan2(iy, ix);
      let e = wrap(want - pc.h);
      // a head-on request: keep turning the way we already were so the sign never flickers
      if (Math.abs(e) > 2.7) e = Math.abs(e) * s.steerHold;
      else s.steerHold = e >= 0 ? 1 : -1;
      steer = Math.abs(e) < 0.03 ? 0 : clamp(e * 2.4, -1, 1);
      analog = true;
      gas = 1;
    }
  } else {
    steer = ix;
    gas = k.up ? 1 : 0;
    brake = k.down ? 1 : 0;
  }
  if (t.on) {
    gas = Math.max(gas, t.gas);
    brake = Math.max(brake, t.brake);
  }
  if (k.brakeKey) {
    brake = 1;
    gas = 0;
  }
  out.steer = steer;
  out.gas = gas;
  out.brake = brake;
  out.drift = k.drift || (t.on && t.drift);
  out.analog = analog;
  out.reset = k.reset || (t.on && t.reset);
}

// ---------------------------------------------------------------- announcements and banners

function announce(s: KartSession, text: string, now: number, force = true) {
  if (!force && now - s.lastAnnounce < 3.5) return;
  s.lastAnnounce = now;
  s.hud.announce = text;
  s.hud.announceId++;
}

function banner(s: KartSession, text: string, secs = 1.6) {
  s.hud.banner = text;
  s.hud.bannerT = secs;
}

// ---------------------------------------------------------------- step

const wheel = [0, 0, 0, 0];

function rearWheels(r: Racer, off: number, out: number[]) {
  const c = r.car;
  const fx = Math.cos(c.h);
  const fy = Math.sin(c.h);
  const bx = c.x - fx * 6;
  const by = c.y - fy * 6;
  out[0] = bx - fy * off;
  out[1] = by + fx * off;
  out[2] = bx + fy * off;
  out[3] = by - fx * off;
}

/** Advance one fixed step. Returns the race's events for this step (valid until the next step). */
export function stepSession(s: KartSession, dt: number, input: PlayerInput): readonly RaceEvent[] {
  const race = s.race;
  if (!race) return [];
  const events = stepRace(race, dt, input);
  const fx = s.fx;
  stepFx(fx, dt);
  if (s.hud.bannerT > 0) s.hud.bannerT -= dt;

  for (const r of race.racers) {
    const c = r.car;
    const sp = Math.hypot(c.vx, c.vy);
    const cosH = Math.cos(c.h);
    const sinH = Math.sin(c.h);
    rearWheels(r, 4.5, wheel);
    s.odo[r.id] += Math.abs(c.vf) * dt;
    const onRoad = c.surface === 'asphalt' || c.surface === 'cobble' || c.surface === 'wood' || c.surface === 'dirt';
    const sliding = onRoad && sp > 40 && (Math.abs(c.vl) > 26 || c.drifting !== 0 || (r.input.brake > 0.5 && c.vf > 70));
    if (sliding) {
      skidMark(s.skid, wheel[0], wheel[1], 0.28);
      skidMark(s.skid, wheel[2], wheel[3], 0.28);
    }
    if ((c.surface === 'grass' || c.surface === 'sand' || c.surface === 'dirt') && sp > 30 && fxRand(fx) < dt * (c.surface === 'sand' ? 70 : c.surface === 'dirt' ? 22 : 45)) {
      const k = fxRand(fx) < 0.5 ? 0 : 2;
      emit(fx, P.Dust, wheel[k] + (fxRand(fx) - 0.5) * 3, wheel[k + 1] + (fxRand(fx) - 0.5) * 3, -c.vx * 0.15 + (fxRand(fx) - 0.5) * 16, -c.vy * 0.15 + (fxRand(fx) - 0.5) * 16, 0.5 + fxRand(fx) * 0.3);
    }
    const tint = kartFxTint(r.kart);
    if (c.drifting !== 0) {
      if (c.tier === 0 && fxRand(fx) < dt * 22) emit(fx, P.Smoke, wheel[0], wheel[1], -c.vx * 0.1, -c.vy * 0.1 - 4, 0.45, tint);
      else if (c.tier > 0 && fxRand(fx) < dt * 80) {
        const k = fxRand(fx) < 0.5 ? 0 : 2;
        emit(fx, c.tier >= 2 ? P.SparkEmber : P.SparkTeal, wheel[k], wheel[k + 1], -cosH * 25 + (fxRand(fx) - 0.5) * 50, -sinH * 25 + (fxRand(fx) - 0.5) * 50 - 18, 0.28 + fxRand(fx) * 0.15);
      }
    }
    if (c.boost > 0 && fxRand(fx) < dt * 110) {
      emit(fx, P.Flame, c.x - cosH * 9 + (fxRand(fx) - 0.5) * 2, c.y - sinH * 9 + (fxRand(fx) - 0.5) * 2, -cosH * 55 + (fxRand(fx) - 0.5) * 12, -sinH * 55 + (fxRand(fx) - 0.5) * 12, 0.22, tint);
    }
  }

  const pl = player(race);
  for (const e of events) {
    if (e.type === 'wall') {
      const c = race.racers[e.id].car;
      for (let k = 0; k < 4; k++) emit(fx, P.SparkEmber, c.x, c.y, (fxRand(fx) - 0.5) * 90, (fxRand(fx) - 0.5) * 90 - 10, 0.25);
      if (e.id === 0 && !s.reduced) s.shake = Math.max(s.shake, Math.min(2, e.a / 60));
    } else if (e.type === 'coin') {
      const c = pl.car;
      for (let k = 0; k < 3; k++) emit(fx, P.Glint, c.x + (fxRand(fx) - 0.5) * 8, c.y - 6 + (fxRand(fx) - 0.5) * 4, 0, 0, 0.45);
    } else if (e.type === 'finish' && e.id === 0 && !s.confettiDone) {
      s.confettiDone = true;
      for (let k = 0; k < 90; k++) emit(fx, P.Confetti, fxRand(fx) * s.vw, -4 - fxRand(fx) * 40, (fxRand(fx) - 0.5) * 50, 20 + fxRand(fx) * 40, 2.6 + fxRand(fx) * 1.4, k);
    }
    narrate(s, race, e);
  }

  // camera: velocity look-ahead (0.35 s, max 48 px) damped, and a short shake that fades quickly
  const c = pl.car;
  let lx = c.vx * 0.35;
  let ly = c.vy * 0.35;
  const m = Math.hypot(lx, ly);
  if (m > 48) {
    lx = (lx / m) * 48;
    ly = (ly / m) * 48;
  }
  if (s.reduced) {
    lx *= 0.4;
    ly *= 0.4;
  }
  const k = 1 - Math.exp(-3 * dt);
  s.look.x += (lx - s.look.x) * k;
  s.look.y += (ly - s.look.y) * k;
  s.shake *= Math.exp(-14 * dt);
  if (s.shake < 0.05) s.shake = 0;
  return events;
}

function narrate(s: KartSession, race: Race, e: RaceEvent) {
  const pl = player(race);
  const total = race.racers.length;
  switch (e.type) {
    case 'lights':
      if (e.a === 1) announce(s, 'Lights are coming on.', race.clock);
      break;
    case 'go':
      s.hud.go = true;
      banner(s, 'GO!', 0.9);
      announce(s, 'Go!', race.clock);
      break;
    case 'start-boost':
      if (e.id === 0) {
        s.hud.goodStart = true;
        banner(s, 'GOOD START!', 1.2);
      }
      break;
    case 'lap':
      if (e.id === 0 && !pl.finished) {
        s.hud.lastLap = e.a;
        announce(s, `Lap ${Math.min(race.laps, pl.lap + 1)} of ${race.laps}. Position ${pl.place} of ${total}.`, race.time);
      }
      break;
    case 'final-lap':
      banner(s, 'FINAL LAP', 1.8);
      announce(s, 'Final lap.', race.time);
      break;
    case 'finish':
      if (e.id === 0) {
        banner(s, 'FINISH!', 3);
        announce(s, `Finished in position ${e.a} of ${total}.`, race.time);
      }
      break;
    case 'overtake':
      announce(s, `Position ${pl.place} of ${total}.`, race.time, false);
      break;
    case 'respawn':
      if (e.id === 0) banner(s, 'BACK ON TRACK', 1.1);
      break;
    default:
      break;
  }
}

// ---------------------------------------------------------------- HUD / results

/** Refresh the HUD snapshot from the race. Cheap enough for every frame; the overlay polls it at its own rate. */
export function fillHud(s: KartSession) {
  const race = s.race;
  const h = s.hud;
  if (!race) return;
  const pl = player(race);
  const c = pl.car;
  h.stage = race.phase;
  h.lights = race.lights;
  h.go = race.phase === 'race' && race.t < 0.8;
  h.laps = race.laps;
  h.lap = Math.min(race.laps, pl.lap + 1);
  h.place = pl.finished ? pl.place : pl.place;
  h.field = race.racers.length;
  h.time = Math.max(0, race.time);
  h.lapTime = Math.max(0, race.time - pl.lapStart);
  h.bestLap = Number.isFinite(pl.bestLap) ? pl.bestLap : 0;
  h.speed = Math.hypot(c.vx, c.vy);
  h.speedFrac = h.speed / pl.params.top;
  h.boost = c.boost > 0;
  h.tier = c.tier;
  h.charge = clamp(c.charge / DRIFT_TIERS[2], 0, 1);
  h.coins = pl.coins;
  h.wrongWay = pl.wrongWay && race.phase === 'race';
  if (race.phase === 'race' && race.t > 1.6) h.goodStart = false;
  h.nameAhead = '';
  h.nameBehind = '';
  h.gapAhead = 0;
  h.gapBehind = 0;
  const idx = race.order.indexOf(0);
  if (idx > 0) {
    const a = race.racers[race.order[idx - 1]];
    h.nameAhead = a.name;
    h.gapAhead = pl.gap;
  }
  if (idx >= 0 && idx < race.order.length - 1) {
    const b = race.racers[race.order[idx + 1]];
    h.nameBehind = b.name;
    h.gapBehind = b.gap;
  }
  for (let i = 0; i < race.order.length; i++) {
    const r = race.racers[race.order[i]];
    const row = h.rows[i];
    row.id = r.id;
    row.name = r.name;
    row.kart = r.kart;
    row.place = i + 1;
    row.gap = i === 0 ? 0 : r.gap;
    row.player = r.player;
    row.finished = r.finished;
  }
  for (let i = 0; i < race.racers.length; i++) {
    h.pos[i * 2] = race.racers[i].car.x;
    h.pos[i * 2 + 1] = race.racers[i].car.y;
  }
  if (s.ghost.on && race.phase === 'race') {
    const dx = s.ghost.x - c.x;
    const dy = s.ghost.y - c.y;
    const ahead = dx * Math.cos(c.h) + dy * Math.sin(c.h);
    h.ghostDelta = -ahead / Math.max(60, h.speed);
  } else h.ghostDelta = null;
  if (h.bannerT <= 0 && h.banner) h.banner = '';
  // keep a place change that nobody announced for a while audible
  if (race.phase === 'race' && pl.place !== s.lastAnnouncedPlace && race.time - s.lastAnnounce > 6 && !pl.finished) {
    s.lastAnnouncedPlace = pl.place;
    announce(s, `Position ${pl.place} of ${race.racers.length}.`, race.time, false);
  }
}

/** Results data once the race reached its results phase: commits to the profile (race.ts does it) and reads it back. */
export function buildResults(s: KartSession, profile: Profile): RaceResults | null {
  const race = s.race;
  const course = s.course;
  if (!race || !course) return null;
  const commit = finalize(race);
  const rows = results(race);
  const me = rows.find((r) => r.player)!;
  const rec = summarize(profile).routes.find((r) => r.key === course.track.key);
  const best = profile.best[course.track.key];
  const r: RaceResults = {
    rows,
    me,
    commit,
    course: course.name,
    format: course.format,
    laps: race.laps,
    newKarts: (commit?.unlocked ?? []).map((k) => ({ id: k.id, name: k.name })),
    learnedRaces: rec?.races ?? 0,
    learnedSections: commit?.learnedSections ?? 0,
    bestTime: best && best.time > 0 ? best.time : null,
    bestLap: best && best.lap > 0 ? best.lap : null,
    coins: me.coins,
  };
  s.results = r;
  return r;
}

// ---------------------------------------------------------------- drawing

let drawAlpha = 0;
let tmpA = 0;

function lerpAngle(a: number, b: number, t: number) {
  return a + wrap(b - a) * t;
}

function drawKart(ctx: CanvasRenderingContext2D, s: KartSession, r: Racer, cx: number, cy: number) {
  const c = r.car;
  const kx = r.prevX + (c.x - r.prevX) * drawAlpha;
  const ky = r.prevY + (c.y - r.prevY) * drawAlpha;
  const h = lerpAngle(r.prevH, c.h, drawAlpha);
  const a = kartSprite(r.id, h, c.steer, Math.floor(s.odo[r.id] / 3), r.kart);
  ctx.drawImage(a.sprite.canvas, s.snap(kx - a.ax - cx), s.snap(ky - a.ay - cy));
}

function drawGhost(ctx: CanvasRenderingContext2D, s: KartSession, cx: number, cy: number) {
  const g = s.ghost;
  if (!g.on) return;
  const a = kartSprite(0, g.h, 0, 0, s.ghostCar);
  ctx.globalAlpha = 0.45;
  ctx.drawImage(a.sprite.canvas, s.snap(g.x - a.ax - cx), s.snap(g.y - a.ay - cy));
  ctx.globalAlpha = 1;
}

/** The kart drawables for this frame (reused objects; the engine y-sorts them with the rest of the world). */
export function kartItems(s: KartSession, alpha: number, snap: (v: number) => number, out: Item[]) {
  const race = s.race;
  if (!race) return;
  drawAlpha = alpha;
  s.alpha = alpha;
  s.snap = snap;
  for (let i = 0; i < race.racers.length; i++) {
    const r = race.racers[i];
    s.items[i].y = r.prevY + (r.car.y - r.prevY) * alpha;
    out.push(s.items[i]);
  }
  if (race.track.format === 'trial') {
    s.ghost.on = ghostPose(race, s.tmp);
    if (s.ghost.on) {
      s.ghost.x = s.tmp.x;
      s.ghost.y = s.tmp.y;
      s.ghost.h = s.tmp.h;
      const it = s.items[race.racers.length];
      it.y = s.ghost.y;
      out.push(it);
    }
  } else s.ghost.on = false;
}

/** Skid marks, pads, coins, the start line and the next gate: decals over the ground, under everything else. */
export function drawKartGround(ctx: CanvasRenderingContext2D, s: KartSession, cx: number, cy: number, vw: number, vh: number, t: number) {
  const race = s.race;
  if (!race) return;
  drawSkid(ctx, s.skid, cx, cy, vw, vh);
  for (const p of race.pads) if (p.x > cx - 16 && p.x < cx + vw + 16 && p.y > cy - 16 && p.y < cy + vh + 16) drawPad(ctx, Math.round(p.x - cx), Math.round(p.y - cy), p.h, t, s.reduced);
  const pl = player(race);
  race.coins.forEach((k, i) => {
    if (pl.coinGot[i] || k.x < cx - 8 || k.x > cx + vw + 8 || k.y < cy - 12 || k.y > cy + vh + 8) return;
    drawCoin(ctx, Math.round(k.x - cx), Math.round(k.y - cy), t, s.reduced);
  });
  // start / finish line: a chequered strip across the road
  stripe(ctx, s.line, cx, cy, vw, vh, 0);
  // the next gate glows so the way on is always clear (the last gate is the finish)
  if (race.phase === 'race' && !pl.finished) {
    const g = race.track.gates[pl.nextGate];
    const last = pl.nextGate === race.track.gates.length - 1;
    if (g && !last) {
      for (let k = 0; k + 5 < g.segs.length; k += 6) stripe(ctx, [g.segs[k], g.segs[k + 1], g.segs[k + 2], g.segs[k + 3]], cx, cy, vw, vh, s.reduced ? 1 : 1 + (Math.floor(t * 4) & 1));
    }
  }
}

/** A dashed bar between two world points: kind 0 chequered, 1 gold, 2 pale gold (the gate blink). */
function stripe(ctx: CanvasRenderingContext2D, seg: number[], cx: number, cy: number, vw: number, vh: number, kind: number) {
  const [x1, y1, x2, y2] = seg;
  if (Math.max(x1, x2) < cx - 8 || Math.min(x1, x2) > cx + vw + 8 || Math.max(y1, y2) < cy - 8 || Math.min(y1, y2) > cy + vh + 8) return;
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 1) return;
  const n = Math.max(1, Math.floor(len / 3));
  ctx.globalAlpha = kind === 0 ? 0.9 : 0.75;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = Math.round(x1 + (x2 - x1) * u - cx);
    const y = Math.round(y1 + (y2 - y1) * u - cy);
    ctx.fillStyle = kind === 0 ? (i & 1 ? PAL.K : PAL.I) : kind === 1 ? PAL['5'] : PAL['6'];
    ctx.fillRect(x - 1, y - 1, 3, 3);
    if (kind === 0) {
      ctx.fillStyle = i & 1 ? PAL.I : PAL.K;
      ctx.fillRect(x - 1, y + 2, 3, 3);
    }
  }
  ctx.globalAlpha = 1;
}

/** Particles, confetti and (above 0.9 of top speed) speed lines, after the y-sorted world. */
export function drawKartFx(ctx: CanvasRenderingContext2D, s: KartSession, cx: number, cy: number, t: number) {
  const race = s.race;
  if (!race) return;
  drawFx(ctx, s.fx, cx, cy);
  const pr = player(race);
  const pl = pr.car;
  const sp = Math.hypot(pl.vx, pl.vy);
  const top = pr.params.top;
  if (!s.reduced && sp > top * 0.9 && race.phase !== 'results') {
    const x = pr.prevX + (pl.x - pr.prevX) * drawAlpha;
    const y = pr.prevY + (pl.y - pr.prevY) * drawAlpha;
    tmpA = Math.min(1, (sp - top * 0.9) / (top * 0.2));
    drawSpeedLines(ctx, Math.round(x - cx), Math.round(y - cy), pl.h, t, tmpA);
  }
}

/** Confetti in screen space once the player has finished. */
export function drawKartConfetti(ctx: CanvasRenderingContext2D, s: KartSession, vw: number, vh: number) {
  s.vw = vw;
  s.vh = vh;
  const race = s.race;
  if (race && (race.phase === 'finish' || race.phase === 'results') && !s.reduced) drawConfetti(ctx, s.fx);
}

/** Camera shake offset in whole logical pixels (0 under reduced motion). */
export function shakeOffset(s: KartSession, t: number) {
  if (s.reduced || s.shake < 0.5) return 0;
  return Math.round(s.shake) * (Math.floor(t * 40) % 2 ? 1 : -1);
}

// ---------------------------------------------------------------- audio helper

export type CarSoundRow = { id: number; rpm: number; throttle: number; drift: number; surface: 'asphalt' | 'cobble' | 'dirt' | 'grass' | 'sand' | 'wood'; dx: number; dy: number; player: boolean };

/** Fill (and size) a reusable list for audio.cars(): speed, throttle, slip and surface of every car, relative to the player. */
export function carSounds(s: KartSession, out: CarSoundRow[]) {
  const race = s.race;
  if (!race) {
    out.length = 0;
    return out;
  }
  const pl = player(race).car;
  for (let i = 0; i < race.racers.length; i++) {
    const r = race.racers[i];
    const c = r.car;
    const row = (out[i] ??= { id: 0, rpm: 0, throttle: 0, drift: 0, surface: 'asphalt', dx: 0, dy: 0, player: false });
    row.id = r.id;
    row.rpm = Math.hypot(c.vx, c.vy) / r.params.top;
    row.throttle = race.phase === 'countdown' ? clamp(r.input.gas, 0, 1) * 0.6 : r.input.gas;
    row.drift = clamp(Math.abs(c.slip) / 0.5, 0, 1) * (c.drifting !== 0 ? 1 : 0.5);
    row.surface = c.surface;
    row.dx = c.x - pl.x;
    row.dy = c.y - pl.y;
    row.player = r.player;
  }
  out.length = race.racers.length;
  return out;
}
