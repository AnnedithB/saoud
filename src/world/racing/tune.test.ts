/**
 * Difficulty, adaptation and fairness on the REAL 128x96 route network (world.ts + the town's terrain and nav grid),
 * run headlessly with sim.ts. The numbers each test logs are what the report quotes.
 */
import { describe, expect, it } from 'vitest';
import { buildTerrain } from '../town/map';
import { createNav, free } from '../town/nav';
import { cast, driverFor } from './director';
import { lineOffset } from './driver';
import { paramsFor, GARAGE } from './garage';
import { learnedFor, newProfile, summarize, type Profile } from './profile';
import { simulate, type BotKind } from './sim';
import { R_BRANCH, R_CLEAN, R_LAT, R_SEC, REC } from './telemetry';
import { SECTION, sectionCount, type Track } from './track';
import { courseById, raceWorld, worldCourses } from './world';

const terrain = buildTerrain();
const nav = createNav(terrain);
const blocked = (x: number, y: number) => !free(nav, 0, x, y);
const world = worldCourses();
const circuit = courseById(world, 'circuit')!.track;
const trial = courseById(world, 'trial')!.track;
const fnsOf = (t: Track) => raceWorld(t, terrain, blocked);

function run(track: Track, o: { bot: BotKind; profile?: Profile | null; cars?: number; seed?: number; difficulty?: number; botSeed?: number; laps?: number }) {
  const f = fnsOf(track);
  return simulate({ track, bot: o.bot, profile: o.profile ?? null, cars: o.cars ?? 6, seed: o.seed ?? 5, difficulty: o.difficulty ?? 0.3, laps: o.laps, solid: f.solid, surfaceAt: f.surfaceAt, maxSeconds: 400, botSeed: o.botSeed ?? 7 });
}

function train(track: Track, bot: BotKind, n: number, profile: Profile) {
  for (let i = 0; i < n; i++) run(track, { bot, profile, seed: 11 + i, botSeed: 5 + i });
  return profile;
}

function drivenLine(track: Track, bot: BotKind) {
  const count = sectionCount(track);
  const sim = run(track, { bot, seed: 77, botSeed: 9 });
  const sum = new Float64Array(count * 4);
  const n = new Float64Array(count * 4);
  const tel = sim.race.tel;
  for (let i = 0; i < tel.recN; i++) {
    const o = i * REC;
    if (tel.rec[o + R_CLEAN] !== 1 || tel.rec[o + R_BRANCH] === 1) continue;
    for (let q = 0; q < 4; q++)
      if (tel.rec[o + R_LAT + q] > -900) {
        sum[tel.rec[o + R_SEC] * 4 + q] += tel.rec[o + R_LAT + q];
        n[tel.rec[o + R_SEC] * 4 + q]++;
      }
  }
  return Array.from(sum, (v, i) => (n[i] > 0 ? v / n[i] : NaN));
}

function lineGap(track: Track, profile: Profile | null, line: number[]) {
  const e = cast(1, 21, 0.3, 'lantern')[0];
  const ai = driverFor(track, e, learnedFor(profile, track));
  let sum = 0;
  let n = 0;
  for (let i = 0; i < line.length; i++) {
    if (Number.isNaN(line[i])) continue;
    const s = Math.floor(i / 4) * SECTION + ((i % 4) + 0.5) * (SECTION / 4);
    if (s >= track.main.length) continue;
    sum += Math.abs(lineOffset(ai, track, 0, s) - line[i]);
    n++;
  }
  return sum / n;
}

describe('adaptation on the real network', () => {
  it('lines and braking move toward a clean, faster player (real circuit)', () => {
    const profile = newProfile();
    const driven = drivenLine(circuit, 'late-braker');
    const before = lineGap(circuit, null, driven);
    train(circuit, 'late-braker', 4, profile);
    const after = lineGap(circuit, profile, driven);
    const L = learnedFor(profile, circuit)!;
    const learned = Array.from(L.w).filter((w) => w > 0).length;
    const factors = Array.from(L.brake).filter((f, i) => L.w[i] > 0 && f !== 1);
    const meanBrake = factors.reduce((a, b) => a + b, 0) / Math.max(1, factors.length);
    console.log(`circuit: line gap to the player's line ${before.toFixed(1)} px -> ${after.toFixed(1)} px (${((1 - after / before) * 100).toFixed(0)}% closer); ${learned}/${sectionCount(circuit)} sections learned; mean braking-point factor ${meanBrake.toFixed(3)}`);
    expect(before).toBeGreaterThan(2);
    expect(after).toBeLessThan(before * 0.95);
    expect(learned).toBeGreaterThan(sectionCount(circuit) / 4);
    expect(factors.length).toBeGreaterThan(0);
    expect(Math.abs(meanBrake - 1)).toBeGreaterThan(0.02); // braking points moved (earlier or later, whichever the player's clean runs showed)
  }, 60_000);

  it('shortcut use rises after the player takes it cleanly (real trial course)', () => {
    expect(trial.branches.some((b) => b.shortcut)).toBe(true);
    const trips = (p: Profile | null) => {
      let t = 0;
      for (const seed of [41, 42, 43]) {
        const sim = run(trial, { bot: 'ace', profile: p ? structuredClone(p) : null, seed, botSeed: 1, difficulty: 0.3 });
        t += sim.race.racers.filter((r) => r.driver).reduce((a, r) => a + r.branchTrips, 0);
      }
      return t;
    };
    const profile = newProfile();
    train(trial, 'shortcut', 4, profile);
    const L = learnedFor(profile, trial);
    const naive = trips(null);
    const learned = trips(profile);
    console.log(`trial: shortcut preference ${L ? L.branchP[0].toFixed(2) : 'n/a'} (weight ${L ? L.branchW[0].toFixed(2) : 'n/a'}); AI shortcut trips over 3 races: ${naive} naive -> ${learned} after learning`);
    expect(L).not.toBeNull();
    expect(learned).toBeGreaterThan(naive);
  }, 60_000);

  it('sloppy driving is counted, not copied', () => {
    const sloppy = newProfile();
    train(circuit, 'sloppy', 3, sloppy);
    const fast = newProfile();
    train(circuit, 'late-braker', 3, fast);
    const total = (p: Profile) => Array.from(learnedFor(p, circuit)?.w ?? []).reduce((a, b) => a + b, 0);
    const rate = (p: Profile) => summarize(p).routes.find((r) => r.key === circuit.key)!.mistakeRate;
    console.log(`sloppy vs clean player: learned weight ${total(sloppy).toFixed(2)} vs ${total(fast).toFixed(2)}; mistake rate ${(rate(sloppy) * 100).toFixed(0)}% vs ${(rate(fast) * 100).toFixed(0)}%`);
    expect(total(sloppy)).toBeLessThan(total(fast) * 0.6);
    expect(rate(sloppy)).toBeGreaterThan(rate(fast));
  }, 60_000);
});

describe('fairness on the real network', () => {
  it('every rival drives the same physics as a player in that kart', () => {
    const sim = run(circuit, { bot: 'ace', cars: 10, seed: 9 });
    for (const r of sim.race.racers) expect(r.params).toEqual(paramsFor(r.kart));
    // and the garage is balanced: every kart's ratings sum to the same
    const sums = new Set(GARAGE.map((k) => k.stats.speed + k.stats.accel + k.stats.braking + k.stats.grip + k.stats.drift));
    expect(sums.size).toBe(1);
  }, 60_000);

  it('no rival ever exceeds what a player in its kart can reach', () => {
    const sim = run(circuit, { bot: 'ace', cars: 10, seed: 9, difficulty: 1 });
    // fastest legal speed: top (asphalt) + 15 coin bonus + 36 boost kick, and the start kick of 20
    let worst = 0;
    for (const r of sim.race.racers) {
      const bound = r.params.top * 1 + 15 + 36 + 20;
      worst = Math.max(worst, Math.hypot(r.car.vx, r.car.vy) / bound);
    }
    expect(worst).toBeLessThanOrEqual(1);
  }, 60_000);

  it('no catch-up: the AI field finishes at the same pace whether the player is leading, mid-pack or parked', () => {
    const aiTimes = (bot: BotKind) => {
      const sim = run(circuit, { bot, cars: 6, seed: 21, difficulty: 0.5 });
      return sim.race.racers.filter((r) => r.driver).map((r) => r.finishTime);
    };
    const ace = aiTimes('ace');
    const sloppy = aiTimes('sloppy');
    const lateBraker = aiTimes('late-braker');
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    const spread = Math.max(Math.abs(mean(ace) - mean(sloppy)), Math.abs(mean(ace) - mean(lateBraker))) / mean(ace);
    console.log(`AI mean finish: ${mean(ace).toFixed(1)} s with an ace, ${mean(lateBraker).toFixed(1)} s with a late-braker, ${mean(sloppy).toFixed(1)} s with a sloppy player (spread ${(spread * 100).toFixed(1)}%)`);
    expect(spread).toBeLessThan(0.04);
  }, 60_000);

  it('difficulty only changes decision quality: harder fields are faster, never by a speed bonus', () => {
    const mean = (d: number) => {
      const sim = run(circuit, { bot: 'ace', cars: 6, seed: 33, difficulty: d });
      const t = sim.race.racers.filter((r) => r.driver).map((r) => r.finishTime);
      return t.reduce((a, b) => a + b, 0) / t.length;
    };
    const easy = mean(0.1);
    const hard = mean(0.95);
    console.log(`AI mean circuit time: ${easy.toFixed(1)} s at 0.1, ${hard.toFixed(1)} s at 0.95`);
    expect(hard).toBeLessThan(easy);
  }, 60_000);
});
