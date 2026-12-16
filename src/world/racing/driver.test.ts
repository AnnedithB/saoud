import { describe, expect, it } from 'vitest';
import { ROADS } from '../town/map';
import { buildNetwork, buildTracks } from './graph';
import { TEST_ROADS, TEST_SHORTCUT } from './fixtures';
import { cast } from './director';
import { drive, racingLine } from './driver';
import { GARAGE, kartById, paramsFor } from './garage';
import { createRace, driverView, stepRace, player } from './race';
import { simulate } from './sim';
import { newInput, vehicleParams, BOOST_ADD } from './vehicle';
import type { Track } from './track';

const net = buildNetwork(TEST_ROADS, { connectors: TEST_SHORTCUT });
const tracks = buildTracks(net);
const circuit = tracks.find((t) => t.id === 'circuit')!;

describe('AI finishes every route', () => {
  for (const t of tracks)
    it(`${t.id}: all cars finish, nobody is stuck`, () => {
      const sim = simulate({ track: t, bot: 'ace', seed: 3, maxSeconds: 300 });
      expect(sim.allFinished).toBe(true);
      expect(Math.max(...sim.respawns)).toBeLessThanOrEqual(1);
    });

  it('on several seeds and a full field', () => {
    for (const seed of [1, 2, 3, 4]) {
      const sim = simulate({ track: circuit, cars: 12, bot: 'ace', seed, maxSeconds: 300 });
      expect(sim.allFinished).toBe(true);
      expect(sim.respawns.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(3);
    }
  });

  it('on the live map roads (smoke): routes build and the field finishes', () => {
    const live = buildTracks(buildNetwork(ROADS));
    expect(live.length).toBeGreaterThan(0);
    for (const t of live) {
      const sim = simulate({ track: t, cars: 6, bot: 'ace', seed: 2, maxSeconds: 400 });
      expect(sim.allFinished).toBe(true);
    }
  });

  it('a sloppy driver in the player seat also finishes, with more trouble than a clean one', () => {
    let clean = 0;
    let sloppy = 0;
    for (const seed of [1, 2]) {
      const a = simulate({ track: circuit, cars: 4, bot: 'ace', seed, maxSeconds: 300 });
      const b = simulate({ track: circuit, cars: 4, bot: 'sloppy', seed, maxSeconds: 300 });
      expect(b.allFinished).toBe(true);
      clean += a.walls[0] + a.respawns[0] * 3;
      sloppy += b.walls[0] + b.respawns[0] * 3;
    }
    expect(sloppy).toBeGreaterThan(clean);
  });
});

describe('AI uses the player physics exactly', () => {
  it('parameters equal vehicleParams(kart.stats) for every racer, before and after a race', () => {
    const entries = cast(7, 4, 0.8, 'lantern').map((e) => ({ ...e, kart: 'lantern' }));
    const race = createRace({ track: circuit, kart: 'lantern', seed: 4, entries });
    const want = vehicleParams(kartById('lantern').stats);
    for (const r of race.racers) {
      expect(r.params).toEqual(want);
      if (r.driver) expect(r.driver.p).toEqual(want);
    }
    const sim = simulate({ track: circuit, kart: 'lantern', seed: 4, entries, bot: 'ace', maxSeconds: 300 });
    for (const r of sim.race.racers) expect(r.params).toEqual(want);
  });

  it('every kart in the garage is available to the AI with its own unmodified parameters', () => {
    const race = createRace({ track: circuit, seed: 8, cars: 8 });
    for (const r of race.racers) {
      expect(r.params).toEqual(paramsFor(r.kart));
      if (r.driver) expect(r.driver.p).toEqual(r.params);
    }
    expect(GARAGE.length).toBe(10);
  });

  it('difficulty only changes decisions: parameters equal, but a better driver is faster', () => {
    const field = (difficulty: number) => {
      const entries = cast(5, 6, difficulty, 'lantern').map((e) => ({ ...e, kart: 'lantern', difficulty }));
      const sim = simulate({ track: circuit, kart: 'lantern', seed: 6, entries, bot: 'ace', maxSeconds: 300 });
      for (const r of sim.race.racers) expect(r.params).toEqual(vehicleParams(kartById('lantern').stats));
      return sim.race.racers.filter((r) => r.driver).reduce((a, r) => a + r.finishTime, 0) / 5;
    };
    expect(field(1)).toBeLessThan(field(0.05));
  });

  it('no rubber-banding: the AI target speed does not depend on where the player is', () => {
    const race = createRace({ track: circuit, seed: 7, cars: 3 });
    while (race.phase === 'countdown') stepRace(race, 1 / 60, newInput());
    for (let i = 0; i < 60 * 6; i++) stepRace(race, 1 / 60, { ...newInput(), gas: 1 });
    const ai = race.racers[1];
    const pl = player(race);
    // put the player well away from the AI in either direction, ask the driver for a decision with dt = 0
    const read = (dx: number) => {
      const x = pl.car.x;
      pl.car.x += dx;
      drive(ai.driver!, driverView(race), 1, 0, ai.input);
      const v = ai.driver!.target;
      pl.car.x = x;
      return v;
    };
    const a = read(900);
    const b = read(-900);
    const c = read(1500);
    expect(a).toBeCloseTo(b, 6);
    expect(a).toBeCloseTo(c, 6);
    // and no AI ever beats its kart's physical top speed plus the same boosts the player can get
    const sim = simulate({ track: circuit, seed: 3, bot: 'ace', maxSeconds: 200 });
    for (const r of sim.race.racers) expect(Math.hypot(r.car.vx, r.car.vy)).toBeLessThan(r.params.top + BOOST_ADD + 15 + 70);
  });
});

describe('racing line and speed', () => {
  it('the line runs to the inside at the apex of a corner', () => {
    const line = racingLine(circuit.main);
    let score = 0;
    let n = 0;
    for (let i = 0; i < circuit.main.n; i++) {
      const k = circuit.main.kappa[i];
      if (Math.abs(k) > 1 / 120) {
        score += line.off[i] * Math.sign(k);
        n++;
      }
    }
    expect(n).toBeGreaterThan(5);
    expect(score / n).toBeGreaterThan(2);
  });

  it('brakes before corners: speed on the straights is well above speed through the tightest corner', () => {
    const sim = simulate({ track: circuit, cars: 2, bot: 'ace', seed: 3, maxSeconds: 100 });
    expect(sim.allFinished).toBe(true);
    const race = createRace({ track: circuit, cars: 2, seed: 3 });
    let fast = 0;
    let slow = Infinity;
    while (race.phase === 'countdown') stepRace(race, 1 / 60, newInput());
    const ai = race.racers[1];
    for (let i = 0; i < 60 * 25; i++) {
      stepRace(race, 1 / 60, newInput());
      if (i > 120) {
        fast = Math.max(fast, ai.car.vf);
        slow = Math.min(slow, ai.car.vf);
      }
    }
    expect(fast).toBeGreaterThan(slow * 1.4);
  });
});

describe('overtaking', () => {
  it('a faster kart gets past a slow one without trouble', () => {
    const base = cast(1, 3, 0.9, 'lantern')[0];
    const slow = { ...base, name: 'Slow', style: { pace: 0.5, brakeScale: 1, lineBias: 0, steerNoise: 0, mistakeScale: 0 } };
    const sim = simulate({ track: circuit, kart: 'lantern', cars: 2, entries: [slow], seed: 3, bot: 'ace', maxSeconds: 300 });
    expect(sim.allFinished).toBe(true);
    expect(sim.race.racers[0].finishTime).toBeLessThan(sim.race.racers[1].finishTime);
    expect(Math.max(...sim.respawns)).toBeLessThanOrEqual(1);
  });
});

describe('routes are consistent', () => {
  it('every track has ordered gates ending at the finish', () => {
    for (const t of tracks as Track[]) {
      for (let i = 1; i < t.gates.length; i++) expect(t.gates[i].s).toBeGreaterThan(t.gates[i - 1].s);
      for (const g of t.gates) expect(g.segs.length % 6).toBe(0);
    }
  });
});
