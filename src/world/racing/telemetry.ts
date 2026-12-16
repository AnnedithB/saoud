/**
 * Telemetry: per track section (SECTION px of the main line), what each driver did. The player's traversals become
 * records that profile.ts may learn from; the AI's clean traversals form the baseline the player is judged against.
 *
 * Per player record: lateral line (4 samples), braking point (px before the apex), drift rate, overtake side,
 * a clean flag (no wall, no grass, no reset, no spin) and the section time normalised to a reference kart.
 * Branch choices are recorded per branch: used or not, span time, clean.
 */
import type { Car, CarInput } from './vehicle';
import { mainS, sectionCount, SECTION, type Loc, type Track } from './track';

export const REC = 13;
export const R_SEC = 0;
export const R_TIME = 1;
export const R_CLEAN = 2; // 1 clean, 0 mistake, 2 clean but in traffic
export const R_LAT = 3; // 4 values; -999 when not sampled
export const R_BRAKE = 7;
export const R_DRIFT = 8;
export const R_SIDE = 9;
export const R_ENTRY = 10;
export const R_BRANCH = 11; // 1 when the section was driven on a branch (no line learned)
export const R_GRIPF = 12; // peak lateral acceleration as a fraction of the grip budget
export const BR = 4; // branch record: [branch, used, time, clean]
const UNSET = -999;
const REF_TOP = 170;

type Tracker = {
  norm: number;
  grip: number;
  gripF: number;
  sec: number;
  enterT: number;
  enterV: number;
  full: boolean;
  dirty: boolean;
  traffic: boolean;
  onBranch: boolean;
  latSum: Float64Array;
  latN: Float64Array;
  braking: boolean;
  brakeAt: number;
  brakeDist: number;
  driftSteps: number;
  steps: number;
  side: number;
  prevS: number;
  brT0: Float64Array;
  brUsed: Uint8Array;
  brDirty: Uint8Array;
};

export type Telemetry = {
  count: number;
  player: number;
  apex: Float64Array;
  corner: Uint8Array;
  trackers: Tracker[];
  baseTime: Float64Array;
  baseN: Float64Array;
  baseBrake: Float64Array;
  baseBrakeN: Float64Array;
  brMain: Float64Array;
  brMainN: Float64Array;
  brOwn: Float64Array;
  brOwnN: Float64Array;
  rec: Float32Array;
  recN: number;
  brRec: Float32Array;
  brRecN: number;
};

export function newTelemetry(t: Track, tops: readonly number[], grips: readonly number[], player: number): Telemetry {
  const count = sectionCount(t);
  const apex = new Float64Array(count);
  const corner = new Uint8Array(count);
  for (let s = 0; s < count; s++) {
    let best = -1;
    let at = s * SECTION;
    for (let a = s * SECTION; a < Math.min(t.main.length, (s + 1) * SECTION); a += t.main.ds) {
      const k = Math.abs(t.main.kappa[Math.min(t.main.n - 1, Math.floor(a / t.main.ds))]);
      if (k > best) {
        best = k;
        at = a;
      }
    }
    apex[s] = at;
    corner[s] = best > 1 / 170 ? 1 : 0;
  }
  const nb = t.branches.length;
  return {
    count,
    player,
    apex,
    corner,
    trackers: tops.map((top, i) => ({
      norm: top / REF_TOP,
      grip: grips[i] ?? 400,
      gripF: 0,
      sec: -1,
      enterT: 0,
      enterV: 0,
      full: false,
      dirty: false,
      traffic: false,
      onBranch: false,
      latSum: new Float64Array(4),
      latN: new Float64Array(4),
      braking: false,
      brakeAt: -1e9,
      brakeDist: 0,
      driftSteps: 0,
      steps: 0,
      side: 0,
      prevS: 0,
      brT0: new Float64Array(nb).fill(-1),
      brUsed: new Uint8Array(nb),
      brDirty: new Uint8Array(nb),
    })),
    baseTime: new Float64Array(count),
    baseN: new Float64Array(count),
    baseBrake: new Float64Array(count),
    baseBrakeN: new Float64Array(count),
    brMain: new Float64Array(nb),
    brMainN: new Float64Array(nb),
    brOwn: new Float64Array(nb),
    brOwnN: new Float64Array(nb),
    rec: new Float32Array((count * (t.laps + 2) + 8) * REC),
    recN: 0,
    brRec: new Float32Array((nb * (t.laps + 2) + 4) * BR),
    brRecN: 0,
  };
}

/** The racer broke the clean-driving rule: wall, grass, reset, spin. */
export function markDirty(tel: Telemetry, i: number) {
  const tr = tel.trackers[i];
  tr.dirty = true;
  tr.brDirty.fill(1);
}

/** Another kart was close: the section is not a free-air sample (neither learned from nor held against anyone). */
export function markTraffic(tel: Telemetry, i: number) {
  tel.trackers[i].traffic = true;
}

/** The racer was put somewhere else: the section in progress is void. */
export function markJump(tel: Telemetry, i: number) {
  const tr = tel.trackers[i];
  tr.sec = -1;
  tr.full = false;
  tr.brT0.fill(-1);
  markDirty(tel, i);
}

export function recordPass(tel: Telemetry, i: number, side: number) {
  tel.trackers[i].side = side;
}

function complete(tel: Telemetry, i: number, tr: Tracker, time: number) {
  const dt = (time - tr.enterT) * tr.norm;
  const clean = !tr.dirty;
  const sec = tr.sec;
  const brake = tel.corner[sec] ? tr.brakeDist : 0;
  if (i !== tel.player) {
    if (clean && tr.full && !tr.onBranch && !tr.traffic) {
      tel.baseTime[sec] += dt;
      tel.baseN[sec]++;
      if (tel.corner[sec] && brake > 0) {
        tel.baseBrake[sec] += brake;
        tel.baseBrakeN[sec]++;
      }
    }
    return;
  }
  if (!tr.full || (tel.recN + 1) * REC > tel.rec.length) return;
  const o = tel.recN * REC;
  tel.rec[o + R_SEC] = sec;
  tel.rec[o + R_TIME] = dt;
  tel.rec[o + R_CLEAN] = clean ? (tr.traffic ? 2 : 1) : 0;
  for (let q = 0; q < 4; q++) tel.rec[o + R_LAT + q] = tr.latN[q] > 0 ? tr.latSum[q] / tr.latN[q] : UNSET;
  tel.rec[o + R_BRAKE] = brake;
  tel.rec[o + R_DRIFT] = tr.steps > 0 ? tr.driftSteps / tr.steps : 0;
  tel.rec[o + R_SIDE] = tr.side;
  tel.rec[o + R_ENTRY] = tr.enterV;
  tel.rec[o + R_BRANCH] = tr.onBranch ? 1 : 0;
  tel.rec[o + R_GRIPF] = tr.gripF;
  tel.recN++;
}

/** Call once per simulation step per racer, after the car and its Loc have been updated. */
export function recordStep(tel: Telemetry, t: Track, i: number, loc: Loc, car: Car, inp: CarInput, time: number, half: number) {
  const tr = tel.trackers[i];
  const s = mainS(t, loc.path, loc.s);
  const sec = Math.min(tel.count - 1, Math.floor(s / SECTION));
  if (car.hit > 0 || car.wallContact || car.surface === 'grass' || car.surface === 'sand' || Math.abs(car.slip) > 1 || loc.dist > half + 1) tr.dirty = true;
  if (car.hit > 0 || car.wallContact || loc.dist > half + 1) tr.brDirty.fill(1);

  if (sec !== tr.sec) {
    if (tr.sec >= 0 && sec === (tr.sec + 1) % tel.count) {
      complete(tel, i, tr, time);
      tr.full = tr.enterV >= 0 ? car.vf >= 60 : false;
    } else tr.full = false;
    tr.sec = sec;
    tr.enterT = time;
    tr.enterV = car.vf;
    tr.dirty = false;
    tr.traffic = false;
    tr.onBranch = false;
    tr.latSum.fill(0);
    tr.latN.fill(0);
    tr.driftSteps = 0;
    tr.steps = 0;
    tr.side = 0;
    tr.gripF = 0;
    tr.brakeDist = 0;
  }
  if (loc.path > 0) tr.onBranch = true;
  else {
    const q = Math.min(3, Math.floor(((s - sec * SECTION) / SECTION) * 4));
    tr.latSum[q] += loc.d;
    tr.latN[q]++;
  }
  tr.steps++;
  if (car.vf > 60) tr.gripF = Math.max(tr.gripF, Math.abs(car.r * car.vf) / (tr.grip * car.gripK));
  if (car.drifting !== 0) tr.driftSteps++;

  // braking point: where the brake went down, measured back from the next corner's apex
  const braking = inp.brake > 0.3 && car.vf > 60;
  if (braking && !tr.braking) tr.brakeAt = s;
  tr.braking = braking;
  const apex = tel.apex[sec];
  if (tr.prevS < apex && s >= apex && s - tr.prevS < 40) {
    if (apex - tr.brakeAt > 0 && apex - tr.brakeAt < 280) tr.brakeDist = apex - tr.brakeAt;
    tr.brakeAt = -1e9;
  }

  // branches
  for (let k = 0; k < t.branches.length; k++) {
    const b = t.branches[k];
    if (tr.prevS < b.s0 && s >= b.s0 && s - tr.prevS < 40) {
      tr.brT0[k] = time;
      tr.brUsed[k] = 0;
      tr.brDirty[k] = 0;
    }
    if (tr.brT0[k] >= 0 && loc.path === k + 1) tr.brUsed[k] = 1;
    if (tr.brT0[k] >= 0 && tr.prevS < b.s1 && s >= b.s1 && s - tr.prevS < 40) {
      const dt = (time - tr.brT0[k]) * tr.norm;
      const clean = tr.brDirty[k] === 0;
      if (i !== tel.player) {
        if (clean && tr.brUsed[k]) {
          tel.brOwn[k] += dt;
          tel.brOwnN[k]++;
        } else if (clean) {
          tel.brMain[k] += dt;
          tel.brMainN[k]++;
        }
      } else if (tel.brRecN * BR + BR <= tel.brRec.length) {
        const o = tel.brRecN * BR;
        tel.brRec[o] = k;
        tel.brRec[o + 1] = tr.brUsed[k];
        tel.brRec[o + 2] = dt;
        tel.brRec[o + 3] = clean ? 1 : 0;
        tel.brRecN++;
      }
      tr.brT0[k] = -1;
    }
  }
  tr.prevS = s;
}
