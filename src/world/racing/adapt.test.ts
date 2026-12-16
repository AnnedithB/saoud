import { describe, expect, it, vi } from 'vitest';

// simulated races are CPU heavy: allow for a busy machine
vi.setConfig({ testTimeout: 60_000 });
import { buildNetwork, buildTracks } from './graph';
import { TEST_ROADS, TEST_SHORTCUT } from './fixtures';
import { cast, driverFor } from './director';
import { lineOffset } from './driver';
import { newProfile, learnedFor, commitRace, summarize, type Profile } from './profile';
import { simulate, type BotKind } from './sim';
import { newTelemetry, R_BRAKE, R_BRANCH, R_CLEAN, R_DRIFT, R_GRIPF, R_LAT, R_SEC, R_SIDE, R_TIME, REC } from './telemetry';
import { sectionCount, SECTION } from './track';

const net = buildNetwork(TEST_ROADS, { connectors: TEST_SHORTCUT });
const circuit = buildTracks(net).find((t) => t.id === 'circuit')!;
const COUNT = sectionCount(circuit);

/** Races `n` times with `bot` in the player's seat, the profile carrying over from race to race. */
function train(bot: BotKind, n: number, profile: Profile, track = circuit) {
  for (let i = 0; i < n; i++) simulate({ track, bot, profile, cars: 5, seed: 11 + i, difficulty: 0.15, maxSeconds: 300, botSeed: 5 + i });
  return profile;
}

/** The line a bot actually drove: mean lateral position per section quarter over its clean traversals of one race. */
function drivenLine(bot: BotKind) {
  const sim = simulate({ track: circuit, bot, cars: 5, seed: 77, difficulty: 0.15, maxSeconds: 300, botSeed: 9 });
  const sum = new Float64Array(COUNT * 4);
  const n = new Float64Array(COUNT * 4);
  const tel = sim.race.tel;
  for (let i = 0; i < tel.recN; i++) {
    const o = i * REC;
    if (tel.rec[o + R_CLEAN] !== 1 || tel.rec[o + R_BRANCH] === 1) continue; // free air only
    for (let q = 0; q < 4; q++)
      if (tel.rec[o + R_LAT + q] > -900) {
        sum[tel.rec[o + R_SEC] * 4 + q] += tel.rec[o + R_LAT + q];
        n[tel.rec[o + R_SEC] * 4 + q]++;
      }
  }
  return Array.from(sum, (v, i) => (n[i] > 0 ? v / n[i] : NaN));
}

/** Mean distance (px) between an AI driver's racing line and a driven line, over the quarters that exist. */
function lineGap(profile: Profile | null, line: number[]) {
  const e = cast(1, 21, 0.15, 'lantern')[0];
  const ai = driverFor(circuit, e, learnedFor(profile, circuit));
  let sum = 0;
  let n = 0;
  for (let i = 0; i < line.length; i++) {
    if (Number.isNaN(line[i])) continue;
    const s = Math.floor(i / 4) * SECTION + ((i % 4) + 0.5) * (SECTION / 4);
    if (s >= circuit.main.length) continue;
    sum += Math.abs(lineOffset(ai, circuit, 0, s) - line[i]);
    n++;
  }
  return sum / n;
}

describe('adaptation: unit rules', () => {
  const rec = (tel: ReturnType<typeof newTelemetry>, sec: number, time: number, clean: boolean, lat: number) => {
    const o = tel.recN * REC;
    tel.rec[o + R_SEC] = sec;
    tel.rec[o + R_TIME] = time;
    tel.rec[o + R_CLEAN] = clean ? 1 : 0;
    for (let q = 0; q < 4; q++) tel.rec[o + R_LAT + q] = lat;
    tel.rec[o + R_BRAKE] = 40;
    tel.rec[o + R_DRIFT] = 0.3;
    tel.rec[o + R_GRIPF] = 0.8;
    tel.rec[o + R_SIDE] = 1;
    tel.recN++;
  };
  const sum = { place: 1, racers: 8, coins: 0, time: 30, bestLap: 10, kart: 'lantern' };
  const fresh = () => {
    const tel = newTelemetry(circuit, [170, 170], [400, 400], 0);
    for (let s = 0; s < COUNT; s++) {
      tel.baseTime[s] = 5;
      tel.baseN[s] = 1;
      tel.baseBrake[s] = 60;
      tel.baseBrakeN[s] = 1;
    }
    return tel;
  };
  const weights = (p: Profile) => Array.from(learnedFor(p, circuit)?.w ?? []);

  it('copies a clean, faster traversal', () => {
    const p = newProfile();
    const tel = fresh();
    rec(tel, 2, 4.5, true, 9);
    commitRace(p, circuit, tel, sum);
    const L = learnedFor(p, circuit)!;
    expect(L.w[2]).toBeGreaterThan(0);
    expect(L.lat[2 * 4]).toBeCloseTo(9, 3);
    expect(L.brake[2]).toBeGreaterThan(1); // brakes later than the AI did
    expect(L.drift[2]).toBeCloseTo(0.3, 3);
  });

  it('ignores a fast traversal that was not clean', () => {
    const p = newProfile();
    const tel = fresh();
    rec(tel, 2, 3, false, 9);
    commitRace(p, circuit, tel, sum);
    expect(weights(p).every((w) => w === 0)).toBe(true);
    expect(summarize(p).routes[0].mistakeRate).toBeGreaterThan(0);
  });

  it('ignores a clean traversal that is not faster than the AI', () => {
    const p = newProfile();
    const tel = fresh();
    rec(tel, 2, 5.5, true, 9);
    commitRace(p, circuit, tel, sum);
    expect(weights(p).every((w) => w === 0)).toBe(true);
  });

  it('a later, sloppier traversal does not move what was learned', () => {
    const p = newProfile();
    const t1 = fresh();
    rec(t1, 2, 4.5, true, 9);
    commitRace(p, circuit, t1, sum);
    const before = Array.from(learnedFor(p, circuit)!.lat);
    const t2 = fresh();
    rec(t2, 2, 4.4, false, -20);
    rec(t2, 2, 6, true, -20);
    commitRace(p, circuit, t2, sum);
    expect(Array.from(learnedFor(p, circuit)!.lat)).toEqual(before);
  });

  it('learned values are scaled by personality: a steadier driver trusts the lesson more', () => {
    const p = newProfile();
    const tel = fresh();
    rec(tel, 2, 4.5, true, 12);
    commitRace(p, circuit, tel, sum);
    const L = learnedFor(p, circuit);
    const e = cast(1, 2, 0.5, 'lantern')[0];
    const steady = driverFor(circuit, { ...e, me: { ...e.me, consistency: 1, risk: 1 } }, L);
    const flighty = driverFor(circuit, { ...e, me: { ...e.me, consistency: 0, risk: 0 } }, L);
    const s = 2 * SECTION + 40;
    const own = lineOffset(driverFor(circuit, e, null), circuit, 0, s);
    expect(Math.abs(lineOffset(steady, circuit, 0, s) - 12)).toBeLessThan(Math.abs(lineOffset(flighty, circuit, 0, s) - 12));
    expect(Math.abs(own - 12)).toBeGreaterThan(Math.abs(lineOffset(steady, circuit, 0, s) - 12));
  });
});

describe('adaptation after simulated races', () => {
  it('the AI line and braking move toward a clean, faster player and the cost in pace stays bounded', () => {
    const profile = newProfile();
    const driven = drivenLine('late-braker');
    const before = lineGap(null, driven);
    expect(before).toBeGreaterThan(3);
    train('late-braker', 5, profile);
    const after = lineGap(profile, driven);
    expect(after).toBeLessThan(before * 0.93);
    const L = learnedFor(profile, circuit)!;
    expect(Array.from(L.w).filter((w) => w > 0).length).toBeGreaterThan(COUNT / 3);
    const factors = Array.from(L.brake).filter((f, i) => L.w[i] > 0 && f !== 1);
    expect(factors.length).toBeGreaterThan(0);
    expect(factors.reduce((a, b) => a + b, 0) / factors.length).toBeGreaterThan(1);
    expect(summarize(profile).routes[0].learned).toBeGreaterThan(0);

    const field = (p: Profile | null) => {
      let total = 0;
      for (const seed of [31, 32]) {
        const sim = simulate({ track: circuit, bot: 'ace', cars: 5, profile: p ? structuredClone(p) : null, seed, difficulty: 0.15, maxSeconds: 300 });
        total += sim.race.racers.filter((r) => r.driver).reduce((a, r) => a + r.finishTime, 0);
      }
      return total;
    };
    // known limit: a tighter, player-driven line at the AI's own conservative speed limits is a little
    // slower for a low-difficulty field; the cost must stay small
    expect(field(profile)).toBeLessThan(field(null) * 1.1);
  });

  it('does not copy sloppy driving: far less is learned, and mistakes are counted, not copied', () => {
    const fast = newProfile();
    train('late-braker', 5, fast);
    const sloppy = newProfile();
    train('sloppy', 5, sloppy);
    const total = (p: Profile) => Array.from(learnedFor(p, circuit)?.w ?? []).reduce((a, b) => a + b, 0);
    expect(total(sloppy)).toBeLessThan(total(fast) * 0.5);
    const rate = (p: Profile) => summarize(p).routes[0].mistakeRate;
    expect(rate(sloppy)).toBeGreaterThan(rate(fast));
    // and the sloppy player's own wide line is not what the AI learns
    const driven = drivenLine('sloppy');
    expect(lineGap(sloppy, driven)).toBeGreaterThan(lineGap(fast, driven) * 0.7);
  });

  it('a shortcut that is clean and faster becomes the AI favourite', () => {
    const field = (p: Profile | null) => {
      let trips = 0;
      for (const seed of [41, 42, 43]) {
        const sim = simulate({ track: circuit, bot: 'ace', cars: 5, profile: p ? structuredClone(p) : null, seed, difficulty: 0.15, maxSeconds: 300, botSeed: 1 });
        const ai = sim.race.racers.filter((r) => r.driver);
        trips += ai.reduce((a, r) => a + r.branchTrips, 0);
      }
      return { trips };
    };
    const profile = newProfile();
    train('shortcut', 4, profile);
    const L = learnedFor(profile, circuit)!;
    expect(L.branchW[0]).toBeGreaterThan(0.3);
    expect(L.branchP[0]).toBeGreaterThan(0.7);
    const learned = field(profile);
    const naive = field(null);
    expect(learned.trips).toBeGreaterThan(naive.trips);
  });

  it('a sloppy shortcut run teaches nothing about the shortcut', () => {
    const profile = newProfile();
    train('sloppy', 4, profile);
    const L = learnedFor(profile, circuit);
    expect(L ? L.branchW[0] : 0).toBeLessThan(0.1);
  });
});
