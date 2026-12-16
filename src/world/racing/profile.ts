/**
 * The player's racing profile: career numbers, best times, ghosts, and what the AI may learn from them.
 *
 * Adaptation rule (commitRace): a player traversal of a section is copied only when it is CLEAN (no wall, grass,
 * reset or spin) AND FASTER than the AI's own clean baseline for that section (normalised to a reference kart) AND
 * not much slower than a choice already learned. Mistakes only raise the mistake counter; sloppy driving never
 * moves a learned value. The AI then blends its own line / braking / drift / side / branch choices toward the
 * learned ones, weighted by personality (director.ts).
 *
 * Persistence: versioned JSON under STORAGE_KEY, size capped, tolerant of corrupt data. Storage is injected.
 */
import { emptyCareer, newlyUnlocked, type CareerStats, type Kart, GARAGE } from './garage';
import { BR, R_BRAKE, R_BRANCH, R_CLEAN, R_DRIFT, R_GRIPF, R_LAT, R_SEC, R_SIDE, R_TIME, REC, type Telemetry } from './telemetry';
import { clamp, lerp } from './math';
import { sectionCount, type Track } from './track';
import type { Learned } from './driver';

export const STORAGE_KEY = 'town-racing-v1';
export const PROFILE_VERSION = 1;
export const MAX_CHARS = 90_000;
const MAX_ROUTES = 12;
const MAX_GHOST = 6000;
/** A traversal must beat the AI baseline by this factor (4%) before it is copied: the baseline itself is noisy. */
export const FASTER = 0.96;

export type KeyValueStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

/** Per-section learned row (stride SEC): weight, time, 4 lateral samples, braking point, drift rate, side, tries, mistakes, grip use. */
export const SEC = 12;
const W = 0;
const TIME = 1;
const LAT = 2; // 4 values
const BRAKE = 6;
const DRIFT = 7;
const SIDE = 8;
const TRIES = 9;
const MIST = 10;
const GF = 11;
/** Per-branch row (stride BRW): weight, preference, own time, AI main time. */
export const BRW = 4;

export type RouteProfile = {
  stamp: number;
  used: number;
  /** [normalised time, braking distance] per section: the AI's own clean baseline */
  base: number[];
  sec: number[];
  br: number[];
};

export type Profile = {
  v: number;
  stamp: number;
  kart: string;
  career: CareerStats;
  best: Record<string, { time: number; lap: number }>;
  routes: Record<string, RouteProfile>;
  /** [lapTime, x, y, h*100, x, y, h*100, ...] at 10 Hz */
  ghosts: Record<string, number[]>;
};

export const newProfile = (): Profile => ({ v: PROFILE_VERSION, stamp: 0, kart: GARAGE[0].id, career: emptyCareer(), best: {}, routes: {}, ghosts: {} });

// ---------------------------------------------------------------- persistence

const finite = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const numbers = (v: unknown, stride: number, maxLen: number): number[] | null => {
  if (!Array.isArray(v) || v.length > maxLen || v.length % stride !== 0) return null;
  for (const x of v) if (typeof x !== 'number' || !Number.isFinite(x)) return null;
  return v as number[];
};

/** Validate and clamp anything that came out of storage; never throws. */
export function sanitize(raw: unknown): Profile {
  const out = newProfile();
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Record<string, unknown>;
  if (r.v !== PROFILE_VERSION) return out;
  out.stamp = finite(r.stamp, 0, 1e9, 0);
  if (typeof r.kart === 'string' && GARAGE.some((g) => g.id === r.kart)) out.kart = r.kart;
  const c = (r.career ?? {}) as Record<string, unknown>;
  out.career = { races: finite(c.races, 0, 1e6, 0), wins: finite(c.wins, 0, 1e6, 0), podiums: finite(c.podiums, 0, 1e6, 0), coins: finite(c.coins, 0, 1e7, 0) };
  if (typeof r.best === 'object' && r.best) {
    for (const [k, v] of Object.entries(r.best as Record<string, unknown>).slice(0, 40)) {
      const b = v as Record<string, unknown> | null;
      if (b && typeof b.time === 'number' && b.time > 0 && Number.isFinite(b.time)) out.best[k] = { time: b.time, lap: finite(b.lap, 0, 1e5, 0) };
    }
  }
  if (typeof r.routes === 'object' && r.routes) {
    for (const [k, v] of Object.entries(r.routes as Record<string, unknown>).slice(0, MAX_ROUTES)) {
      const q = v as Record<string, unknown> | null;
      if (!q) continue;
      const base = numbers(q.base, 2, 4000);
      const sec = numbers(q.sec, SEC, 4000 * SEC);
      const br = numbers(q.br, BRW, 64);
      if (!base || !sec || !br || sec.length / SEC !== base.length / 2) continue;
      out.routes[k] = {
        stamp: finite(q.stamp, 0, 1e9, 0),
        used: finite(q.used, 0, 1e6, 0),
        base: base.map((x) => clamp(x, 0, 1e4)),
        sec: sec.map((x, i) => (i % SEC === W ? clamp(x, 0, 1) : clamp(x, -1000, 1e4))),
        br: br.map((x) => clamp(x, 0, 1e4)),
      };
    }
  }
  if (typeof r.ghosts === 'object' && r.ghosts) {
    for (const [k, v] of Object.entries(r.ghosts as Record<string, unknown>).slice(0, 6)) {
      const g = numbers(v, 1, MAX_GHOST);
      if (g && g.length >= 7 && (g.length - 1) % 3 === 0) out.ghosts[k] = g;
    }
  }
  return out;
}

export function loadProfile(storage: KeyValueStorage | null | undefined): Profile {
  try {
    const text = storage?.getItem(STORAGE_KEY);
    if (!text) return newProfile();
    return sanitize(JSON.parse(text));
  } catch {
    return newProfile();
  }
}

const round = (_k: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);

/** JSON under MAX_CHARS: ghosts go first, then the least recently raced routes. */
export function serialize(p: Profile): string {
  const copy: Profile = { ...p, routes: { ...p.routes }, ghosts: { ...p.ghosts } };
  let text = JSON.stringify(copy, round);
  for (const k of Object.keys(copy.ghosts)) {
    if (text.length <= MAX_CHARS) break;
    delete copy.ghosts[k];
    text = JSON.stringify(copy, round);
  }
  const oldest = Object.keys(copy.routes).sort((a, b) => copy.routes[a].stamp - copy.routes[b].stamp);
  for (const k of oldest) {
    if (text.length <= MAX_CHARS) break;
    delete copy.routes[k];
    text = JSON.stringify(copy, round);
  }
  return text;
}

export function saveProfile(storage: KeyValueStorage | null | undefined, p: Profile): boolean {
  try {
    storage?.setItem(STORAGE_KEY, serialize(p));
    return !!storage;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- learning

function routeOf(p: Profile, t: Track): RouteProfile {
  const count = sectionCount(t);
  let r = p.routes[t.key];
  if (!r || r.base.length !== count * 2 || r.br.length !== t.branches.length * BRW) {
    r = { stamp: p.stamp, used: 0, base: new Array<number>(count * 2).fill(0), sec: new Array<number>(count * SEC).fill(0), br: new Array<number>(t.branches.length * BRW).fill(0) };
    p.routes[t.key] = r;
    const keys = Object.keys(p.routes);
    if (keys.length > MAX_ROUTES) {
      keys.sort((a, b) => p.routes[a].stamp - p.routes[b].stamp);
      delete p.routes[keys[0]];
    }
  }
  return r;
}

export type RaceSummary = { place: number; racers: number; coins: number; time: number; bestLap: number | null; kart: string };
export type CommitResult = { record: boolean; lapRecord: boolean; unlocked: Kart[]; learnedSections: number };

/** Fold a finished race into the profile: baselines, learned choices, career, bests. */
export function commitRace(p: Profile, t: Track, tel: Telemetry, sum: RaceSummary, ghost?: number[] | null): CommitResult {
  p.stamp++;
  const rp = routeOf(p, t);
  rp.stamp = p.stamp;
  rp.used++;
  // the AI's baseline first, so the player is always judged against this race's field as well as past ones
  for (let s = 0; s < tel.count; s++) {
    if (tel.baseN[s] > 0) {
      const time = tel.baseTime[s] / tel.baseN[s];
      rp.base[s * 2] = rp.base[s * 2] > 0 ? lerp(rp.base[s * 2], time, 0.5) : time;
    }
    if (tel.baseBrakeN[s] > 0) {
      const b = tel.baseBrake[s] / tel.baseBrakeN[s];
      rp.base[s * 2 + 1] = rp.base[s * 2 + 1] > 0 ? lerp(rp.base[s * 2 + 1], b, 0.5) : b;
    }
  }
  let learned = 0;
  for (let i = 0; i < tel.recN; i++) {
    const o = i * REC;
    const sec = tel.rec[o + R_SEC];
    const row = sec * SEC;
    rp.sec[row + TRIES]++;
    if (tel.rec[o + R_BRANCH] === 1) continue; // a different road: its time says nothing about this section's line
    if (tel.rec[o + R_CLEAN] === 2) continue; // traffic: the line and the time were not the driver's own
    if (tel.rec[o + R_CLEAN] !== 1) {
      rp.sec[row + MIST]++;
      continue;
    }
    const base = rp.base[sec * 2];
    const time = tel.rec[o + R_TIME];
    const w = rp.sec[row + W];
    if (base <= 0 || time >= base * FASTER) continue;
    if (w > 0 && time > rp.sec[row + TIME] * 1.05) continue;
    const a = w === 0 ? 1 : 0.4;
    rp.sec[row + TIME] = w === 0 ? time : lerp(rp.sec[row + TIME], time, a);
    for (let q = 0; q < 4; q++) {
      const lat = tel.rec[o + R_LAT + q];
      if (lat > -900) rp.sec[row + LAT + q] = w === 0 ? lat : lerp(rp.sec[row + LAT + q], lat, a);
    }
    rp.sec[row + BRAKE] = w === 0 ? tel.rec[o + R_BRAKE] : lerp(rp.sec[row + BRAKE], tel.rec[o + R_BRAKE], a);
    rp.sec[row + GF] = w === 0 ? tel.rec[o + R_GRIPF] : lerp(rp.sec[row + GF], tel.rec[o + R_GRIPF], a);
    rp.sec[row + DRIFT] = w === 0 ? tel.rec[o + R_DRIFT] : lerp(rp.sec[row + DRIFT], tel.rec[o + R_DRIFT], a);
    if (tel.rec[o + R_SIDE] !== 0) rp.sec[row + SIDE] = lerp(rp.sec[row + SIDE], tel.rec[o + R_SIDE], 0.5);
    rp.sec[row + W] = Math.min(0.9, w + 0.3);
    learned++;
  }
  // branch choices: used it cleanly and beat the AI's main-line time, or stayed on the main line cleanly and
  // beat the AI's time through the branch
  for (let k = 0; k < t.branches.length; k++) {
    if (tel.brMainN[k] > 0) rp.br[k * BRW + 3] = lerp(rp.br[k * BRW + 3] || tel.brMain[k] / tel.brMainN[k], tel.brMain[k] / tel.brMainN[k], 0.5);
    if (tel.brOwnN[k] > 0) rp.br[k * BRW + 2] = lerp(rp.br[k * BRW + 2] || tel.brOwn[k] / tel.brOwnN[k], tel.brOwn[k] / tel.brOwnN[k], 0.5);
  }
  for (let i = 0; i < tel.brRecN; i++) {
    const o = i * BR;
    const k = tel.brRec[o];
    const used = tel.brRec[o + 1] === 1;
    const time = tel.brRec[o + 2];
    if (tel.brRec[o + 3] !== 1) continue;
    const row = k * BRW;
    const vsMain = rp.br[row + 3];
    const vsOwn = rp.br[row + 2];
    if (used && vsMain > 0 && time < vsMain * FASTER) {
      rp.br[row + 1] = lerp(rp.br[row + 1] || 0.5, 1, 0.5);
      rp.br[row] = Math.min(0.9, rp.br[row] + 0.3);
    } else if (!used && vsOwn > 0 && time < vsOwn * FASTER) {
      rp.br[row + 1] = lerp(rp.br[row + 1] || 0.5, 0, 0.5);
      rp.br[row] = Math.min(0.9, rp.br[row] + 0.3);
    }
  }

  // career, bests
  const before = { ...p.career };
  p.career.races++;
  if (sum.racers > 1 && sum.place === 1) p.career.wins++;
  if (sum.racers > 1 && sum.place <= 3) p.career.podiums++;
  p.career.coins += sum.coins;
  let record = false;
  let lapRecord = false;
  const b = p.best[t.key];
  if (sum.time > 0 && (!b || sum.time < b.time)) {
    record = true;
    p.best[t.key] = { time: sum.time, lap: b?.lap ?? 0 };
  }
  if (sum.bestLap !== null) {
    const cur = p.best[t.key];
    if (!cur) p.best[t.key] = { time: 0, lap: sum.bestLap };
    else if (cur.lap === 0 || sum.bestLap < cur.lap) {
      cur.lap = sum.bestLap;
      lapRecord = true;
    }
  }
  if (ghost && ghost.length >= 7 && ghost.length <= MAX_GHOST && (!p.ghosts[t.key] || ghost[0] < p.ghosts[t.key][0])) p.ghosts[t.key] = ghost;
  return { record, lapRecord, unlocked: newlyUnlocked(before, p.career), learnedSections: learned };
}

/** What the director hands to a driver: the profile's lessons for this track, or null when there are none. */
export function learnedFor(p: Profile | null | undefined, t: Track): Learned | null {
  const rp = p?.routes[t.key];
  const count = sectionCount(t);
  if (!rp || rp.base.length !== count * 2 || rp.br.length !== t.branches.length * BRW) return null;
  const L: Learned = {
    w: new Float32Array(count),
    lat: new Float32Array(count * 4),
    brake: new Float32Array(count).fill(1),
    gf: new Float32Array(count),
    drift: new Float32Array(count),
    side: new Float32Array(count),
    branchW: new Float32Array(t.branches.length),
    branchP: new Float32Array(t.branches.length).fill(0.5),
  };
  for (let s = 0; s < count; s++) {
    const row = s * SEC;
    L.w[s] = rp.sec[row + W];
    for (let q = 0; q < 4; q++) L.lat[s * 4 + q] = rp.sec[row + LAT + q];
    const b0 = rp.base[s * 2 + 1];
    const mine = rp.sec[row + BRAKE];
    if (L.w[s] > 0 && b0 > 0) L.brake[s] = mine > 0 ? clamp(b0 / mine, 0.85, 1.3) : 1.12;
    L.gf[s] = rp.sec[row + GF];
    L.drift[s] = rp.sec[row + DRIFT];
    L.side[s] = rp.sec[row + SIDE];
  }
  for (let k = 0; k < t.branches.length; k++) {
    L.branchW[k] = rp.br[k * BRW];
    L.branchP[k] = rp.br[k * BRW + 1] || 0.5;
  }
  return L;
}

// ---------------------------------------------------------------- inspection (?racedebug)

export type ProfileSummary = {
  version: number;
  bytes: number;
  career: CareerStats;
  kart: string;
  routes: { key: string; races: number; sections: number; learned: number; meanWeight: number; mistakeRate: number; branches: { k: number; weight: number; preference: number }[] }[];
  best: Record<string, { time: number; lap: number }>;
  ghosts: string[];
};

export function summarize(p: Profile): ProfileSummary {
  return {
    version: p.v,
    bytes: serialize(p).length,
    career: p.career,
    kart: p.kart,
    best: p.best,
    ghosts: Object.keys(p.ghosts),
    routes: Object.entries(p.routes).map(([key, r]) => {
      const n = r.sec.length / SEC;
      let learned = 0;
      let wsum = 0;
      let tries = 0;
      let mist = 0;
      for (let s = 0; s < n; s++) {
        const w = r.sec[s * SEC + W];
        if (w > 0) learned++;
        wsum += w;
        tries += r.sec[s * SEC + TRIES];
        mist += r.sec[s * SEC + MIST];
      }
      const branches: { k: number; weight: number; preference: number }[] = [];
      for (let k = 0; k < r.br.length / BRW; k++) branches.push({ k, weight: r.br[k * BRW], preference: r.br[k * BRW + 1] });
      return { key, races: r.used, sections: n, learned, meanWeight: n ? wsum / n : 0, mistakeRate: tries ? mist / tries : 0, branches };
    }),
  };
}
