import { describe, expect, it } from 'vitest';
import { buildNetwork, buildTracks } from './graph';
import { TEST_ROADS, TEST_SHORTCUT } from './fixtures';
import { createRace, ghostPose, poseOf, results, stepRace, STEP, player, type Race } from './race';
import { newInput, placeCar, type CarInput } from './vehicle';
import { simulate } from './sim';
import type { Track } from './track';

const net = buildNetwork(TEST_ROADS, { connectors: TEST_SHORTCUT });
const tracks = buildTracks(net);
const byId = (id: string): Track => tracks.find((t) => t.id === id)!;
const circuit = byId('circuit');

const input = (o: Partial<CarInput>): CarInput => ({ ...newInput(), ...o });

/** Step to green and a little beyond with the throttle released. */
function toGreen(race: Race) {
  while (race.phase === 'countdown') stepRace(race, 1 / 60, input({}));
}

describe('start sequence', () => {
  it('lights come on one by one, then go', () => {
    const race = createRace({ track: circuit, seed: 2 });
    const seen: string[] = [];
    while (race.phase === 'countdown') for (const e of stepRace(race, 1 / 60, input({}))) seen.push(e.type === 'lights' ? `l${e.a}` : e.type);
    expect(seen.slice(0, 4)).toEqual(['l1', 'l2', 'l3', 'go']);
  });

  it('a well-timed throttle gives the start boost; holding it from the start does not', () => {
    const run = (hold: boolean) => {
      const race = createRace({ track: circuit, seed: 2 });
      let boosted = false;
      while (race.phase === 'countdown') {
        const gas = hold ? 1 : race.clock >= race.greenAt - 0.3 ? 1 : 0;
        for (const e of stepRace(race, 1 / 60, input({ gas }))) if (e.type === 'start-boost' && e.id === 0) boosted = true;
      }
      for (let i = 0; i < 10; i++) for (const e of stepRace(race, 1 / 60, input({ gas: 1 }))) if (e.type === 'start-boost' && e.id === 0) boosted = true;
      return boosted;
    };
    expect(run(false)).toBe(true);
    expect(run(true)).toBe(false);
  });

  it('cars are held on the grid until green', () => {
    const race = createRace({ track: circuit, seed: 2 });
    for (let i = 0; i < 60; i++) stepRace(race, 1 / 60, input({ gas: 1 }));
    expect(player(race).car.vf).toBe(0);
    expect(race.phase).toBe('countdown');
  });
});

describe('field', () => {
  it('has 8 cars by default, up to 12, the player alone in a trial', () => {
    expect(createRace({ track: circuit }).racers.length).toBe(8);
    expect(createRace({ track: circuit, cars: 12 }).racers.length).toBe(12);
    expect(createRace({ track: circuit, cars: 40 }).racers.length).toBe(12);
    expect(createRace({ track: byId('trial') }).racers.length).toBe(1);
  });

  it('twelve cars finish the circuit and the results have a podium', () => {
    const sim = simulate({ track: circuit, cars: 12, bot: 'ace', seed: 5, maxSeconds: 200 });
    expect(sim.allFinished).toBe(true);
    const rows = sim.results;
    expect(rows.length).toBe(12);
    expect(rows.filter((r) => r.podium).map((r) => r.place)).toEqual([1, 2, 3]);
    for (let i = 1; i < rows.length; i++) expect(rows[i].time).toBeGreaterThanOrEqual(rows[i - 1].time);
    expect(new Set(rows.map((r) => r.id)).size).toBe(12);
  });

  it('live positions follow progress and gaps are non-negative', () => {
    const race = createRace({ track: circuit, seed: 4 });
    toGreen(race);
    for (let i = 0; i < 60 * 8; i++) stepRace(race, 1 / 60, input({ gas: 1 }));
    const o = race.order;
    for (let k = 1; k < o.length; k++) {
      expect(race.racers[o[k - 1]].progress).toBeGreaterThanOrEqual(race.racers[o[k]].progress - 1e-6);
      expect(race.racers[o[k]].gap).toBeGreaterThanOrEqual(0);
      expect(race.racers[o[k]].place).toBe(k + 1);
    }
    expect(race.racers[o[0]].gapLeader).toBe(0);
  });
});

describe('gates', () => {
  it('cannot be skipped: teleporting across the finish line without the gates scores nothing', () => {
    const race = createRace({ track: circuit, seed: 1, cars: 2 });
    toGreen(race);
    const pl = player(race);
    // put the kart just before the finish line, heading across it
    const last = circuit.gates[circuit.gates.length - 1];
    const tx = last.segs[4];
    const ty = last.segs[5];
    const mx = (last.segs[0] + last.segs[2]) / 2;
    const my = (last.segs[1] + last.segs[3]) / 2;
    pl.car.x = mx - tx * 3;
    pl.car.y = my - ty * 3;
    pl.car.h = Math.atan2(ty, tx);
    pl.car.vx = tx * 120;
    pl.car.vy = ty * 120;
    pl.car.vf = 120;
    for (let i = 0; i < 30; i++) stepRace(race, 1 / 60, input({ gas: 1 }));
    expect(pl.lap).toBe(0);
    expect(pl.nextGate).toBe(0);
    expect(pl.finished).toBe(false);
  });

  it('are passed in order by an honest lap, one checkpoint event per gate', () => {
    const sim = simulate({ track: circuit, cars: 2, bot: 'ace', seed: 5, maxSeconds: 120 });
    const pl = sim.race.racers[0];
    expect(pl.finished).toBe(true);
    expect(pl.gatesDone).toBe(circuit.gates.length * circuit.laps);
    expect(pl.lapTimes.length).toBe(circuit.laps);
    expect(sim.counts.checkpoint).toBeGreaterThanOrEqual(circuit.gates.length * circuit.laps - 1);
    expect(sim.counts['final-lap']).toBe(1);
  });

  it('a shortcut covers the gates it replaces and still scores them', () => {
    expect(circuit.branches.length).toBeGreaterThan(0);
    const via = simulate({ track: circuit, cars: 2, bot: 'shortcut', seed: 5, maxSeconds: 120 });
    const around = simulate({ track: circuit, cars: 2, bot: 'ace', seed: 5, maxSeconds: 120, botSeed: 3 });
    for (const s of [via, around]) {
      const pl = s.race.racers[0];
      expect(pl.finished).toBe(true);
      expect(pl.gatesDone).toBe(circuit.gates.length * circuit.laps);
    }
    expect(via.race.racers[0].finishTime).toBeLessThan(around.race.racers[0].finishTime + 1);
  });

  it('open routes finish on the last gate', () => {
    const sprint = byId('sprint');
    const sim = simulate({ track: sprint, cars: 3, bot: 'ace', seed: 2, maxSeconds: 60 });
    expect(sim.allFinished).toBe(true);
    expect(sim.race.racers[0].lap).toBe(1);
  });
});

describe('reset, wrong way', () => {
  it('reset puts the kart back on the road between the last and next gate and emits respawn', () => {
    const race = createRace({ track: circuit, seed: 1, cars: 2 });
    toGreen(race);
    for (let i = 0; i < 60 * 3; i++) stepRace(race, 1 / 60, input({ gas: 1 }));
    const pl = player(race);
    pl.car.x += 400;
    pl.car.y += 400; // into the wild (inside solid)
    let respawned = false;
    for (let i = 0; i < 20; i++) for (const e of stepRace(race, 1 / 60, input({ reset: i === 1 }))) if (e.type === 'respawn' && e.id === 0) respawned = true;
    expect(respawned).toBe(true);
    expect(pl.loc.dist).toBeLessThan(20);
    expect(Math.abs(pl.car.vf)).toBeLessThan(5);
  });

  it('driving the wrong way raises the flag', () => {
    const race = createRace({ track: circuit, seed: 1, cars: 2 });
    toGreen(race);
    const pl = player(race);
    for (let i = 0; i < 60 * 6 && !pl.wrongWay; i++) stepRace(race, 1 / 60, input({ gas: 1 }));
    pl.car.h += Math.PI;
    pl.car.vx = -pl.car.vx;
    pl.car.vy = -pl.car.vy;
    for (let i = 0; i < 60 * 2 && !pl.wrongWay; i++) stepRace(race, 1 / 60, input({ gas: 1 }));
    expect(pl.wrongWay).toBe(true);
  });
});

describe('frame rate', () => {
  it('the same driving at 30, 60 and 144 Hz takes the same path (compared at equal race time)', () => {
    const steer = (t: number) => Math.sin(t * 1.3) * 0.8;
    const run = (hz: number) => {
      const race = createRace({ track: circuit, seed: 9, cars: 3 });
      let guard = 0;
      while (race.time < 6 && guard++ < 100000) stepRace(race, 1 / hz, input({ gas: 1, steer: race.phase === 'countdown' ? 0 : steer(race.time) }));
      const p = player(race).car;
      return { x: p.x, y: p.y, h: p.h, t: race.time, o: race.order.join() };
    };
    const a = run(30);
    const b = run(60);
    const c = run(144);
    for (const q of [a, c]) {
      expect(Math.abs(q.t - b.t)).toBeLessThan(STEP * 4.5);
      expect(Math.hypot(q.x - b.x, q.y - b.y)).toBeLessThan(14);
      expect(Math.abs(q.h - b.h)).toBeLessThan(0.15);
    }
    expect(a.o).toBe(b.o);
  });

  it('interpolates between the last two substeps and caps the catch-up after a stall', () => {
    const race = createRace({ track: circuit, seed: 9, cars: 2 });
    toGreen(race);
    for (let i = 0; i < 120; i++) stepRace(race, 1 / 144, input({ gas: 1 }));
    const pl = player(race);
    const out = { x: 0, y: 0, h: 0 };
    poseOf(race, 0, out);
    const lo = Math.min(pl.prevX, pl.car.x) - 1e-9;
    const hi = Math.max(pl.prevX, pl.car.x) + 1e-9;
    expect(out.x).toBeGreaterThanOrEqual(lo);
    expect(out.x).toBeLessThanOrEqual(hi);
    const t0 = race.time;
    stepRace(race, 5, input({ gas: 1 })); // a five second hitch
    expect(race.time - t0).toBeLessThanOrEqual(12 * STEP + 1e-9);
  });
});

describe('events and finish', () => {
  it('a drifting race emits drift tiers and boosts; finish and results follow', () => {
    const sim = simulate({ track: circuit, cars: 4, bot: 'drifter', seed: 6, maxSeconds: 120 });
    expect(sim.counts['drift-tier'] ?? 0).toBeGreaterThan(0);
    expect(sim.counts.boost ?? 0).toBeGreaterThan(0);
    expect(sim.counts.lap ?? 0).toBeGreaterThanOrEqual(circuit.laps);
    expect(sim.counts.finish ?? 0).toBeGreaterThanOrEqual(1);
    expect(sim.race.phase).toBe('results');
  });

  it('a coin is collected once, with an event, and raises the top speed', () => {
    const race = createRace({ track: circuit, seed: 2 });
    toGreen(race);
    const pl = player(race);
    const k = race.coins[0];
    placeCar(pl.car, k.x, k.y, k.h);
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) for (const e of stepRace(race, 1 / 60, input({}))) seen.push(e.type);
    const n = seen.filter((t) => t === 'coin').length;
    expect(n).toBeGreaterThanOrEqual(1);
    expect(pl.coins).toBe(n);
    placeCar(pl.car, k.x, k.y, k.h); // sitting on the same coins again gives nothing more
    for (let i = 0; i < 3; i++) stepRace(race, 1 / 60, input({}));
    expect(pl.coins).toBe(n);
    expect(pl.car.topBonus).toBeGreaterThan(0);
  });

  it('every event carries a position and fits the pool', () => {
    const race = createRace({ track: circuit, seed: 3 });
    toGreen(race);
    for (let i = 0; i < 60 * 20; i++)
      for (const e of stepRace(race, 1 / 60, input({ gas: 1, steer: Math.sin(i / 40) }))) {
        expect(Number.isFinite(e.x)).toBe(true);
        expect(Number.isFinite(e.a)).toBe(true);
      }
    expect(race.events.length).toBeLessThanOrEqual(128);
  });

  it('results estimate times for cars still racing', () => {
    const race = createRace({ track: circuit, seed: 3 });
    toGreen(race);
    for (let i = 0; i < 60 * 10; i++) stepRace(race, 1 / 60, input({ gas: 1 }));
    const rows = results(race);
    expect(rows.every((r) => r.estimated)).toBe(true);
    expect(rows[0].gap).toBe(0);
  });
});

describe('time trial ghost', () => {
  it('records the best lap and replays it on the next one', () => {
    const trial = byId('trial');
    const sim = simulate({ track: trial, bot: 'ace', seed: 1, maxSeconds: 200 });
    const race = sim.race;
    expect(race.ghostBest).not.toBeNull();
    expect(race.ghostBest![0]).toBeLessThanOrEqual(race.racers[0].bestLap + 1e-6);
    // replay in a fresh race
    const again = createRace({ track: trial, ghost: race.ghostBest });
    toGreen(again);
    for (let i = 0; i < 120; i++) stepRace(again, 1 / 60, input({}));
    const g = { x: 0, y: 0, h: 0 };
    expect(ghostPose(again, g)).toBe(true);
    expect(Number.isFinite(g.x)).toBe(true);
  });
});
