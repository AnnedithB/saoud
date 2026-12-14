import { describe, expect, it } from 'vitest';
import { kartCentreline, KART_HALF } from './map';
import {
  aiDrive,
  buildTrack,
  headingIndex,
  MAX,
  newCar,
  newProj,
  newRacer,
  placeRacer,
  project,
  startRace,
  stepCar,
  stepRace,
  updateGates,
  type Car,
  type CarInput,
  type PlayerInput,
} from './kart-physics';

const track = buildTrack(kartCentreline(), KART_HALF);
const idle: CarInput = { steer: 0, gas: 0, brake: 0, drift: false };

/** A car cruising at forward speed v with heading 0 on open asphalt. */
function cruising(v: number): Car {
  const c = newCar(0, 0, 0);
  c.vx = v;
  c.vf = v;
  return c;
}

describe('steering sign', () => {
  it('RIGHT increases yaw (clockwise), LEFT decreases it, going forward', () => {
    const r = cruising(100);
    const l = cruising(100);
    for (let i = 0; i < 120; i++) {
      stepCar(r, { ...idle, steer: 1, gas: 1 }, 1 / 120, null);
      stepCar(l, { ...idle, steer: -1, gas: 1 }, 1 / 120, null);
    }
    expect(r.h).toBeGreaterThan(0.5);
    expect(l.h).toBeLessThan(-0.5);
    // and the car really goes right / left on screen (y down): heading 0 then clockwise = +y
    expect(r.y).toBeGreaterThan(10);
    expect(l.y).toBeLessThan(-10);
  });

  it('RIGHT still adds +yaw in reverse (never inverted)', () => {
    const r = cruising(-40);
    const l = cruising(-40);
    const rs: number[] = [];
    for (let i = 0; i < 120; i++) {
      const before = r.h;
      stepCar(r, { ...idle, steer: 1, brake: 1 }, 1 / 120, null);
      stepCar(l, { ...idle, steer: -1, brake: 1 }, 1 / 120, null);
      rs.push(r.h - before);
    }
    expect(r.vf).toBeLessThan(0);
    expect(r.h).toBeGreaterThan(0.3);
    expect(l.h).toBeLessThan(-0.3);
    expect(Math.min(...rs)).toBeGreaterThanOrEqual(0);
  });

  it('braking through zero never flips the steering direction', () => {
    const c = cruising(30);
    let crossed = false;
    for (let i = 0; i < 240; i++) {
      const before = c.h;
      stepCar(c, { ...idle, steer: 1, brake: 1 }, 1 / 120, null);
      expect(Math.atan2(Math.sin(c.h - before), Math.cos(c.h - before))).toBeGreaterThanOrEqual(0);
      if (c.vf < -1) crossed = true;
    }
    expect(crossed).toBe(true);
  });

  it('does not turn when standing still', () => {
    const c = newCar(0, 0, 0.3);
    for (let i = 0; i < 120; i++) {
      stepCar(c, { ...idle, steer: 1 }, 1 / 120, null);
      expect(c.yaw).toBe(0);
    }
    expect(c.h).toBeCloseTo(0.3, 9);
  });
});

describe('frame-rate independence', () => {
  it('1 s at 60 Hz and 120 Hz ends within 2 px', () => {
    const run = (hz: number) => {
      const c = newCar(0, 0, 0);
      c.vx = 60;
      c.vf = 60;
      const n = hz;
      for (let i = 0; i < n; i++) {
        const t = i / hz;
        // accelerate, turn right, then left
        stepCar(c, { ...idle, gas: 1, steer: t < 0.5 ? 1 : -1 }, 1 / hz, null);
      }
      return c;
    };
    const a = run(60);
    const b = run(120);
    const d = run(240);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(2);
    expect(Math.hypot(b.x - d.x, b.y - d.y)).toBeLessThan(2);
    expect(Math.hypot(a.x - d.x, a.y - d.y)).toBeLessThan(2);
  });
});

describe('asphalt edge', () => {
  it('crossing onto the grass never loses more than 3% speed in one step', () => {
    for (const hz of [60, 120]) {
      const p = newProj();
      void p;
      const c = newCar(track.xs[0], track.ys[0], 0);
      // start on the top straight, aim at the right-hand (south) edge
      c.x = track.xs[300];
      c.y = track.ys[300];
      const th = Math.atan2(track.ty[300], track.tx[300]);
      c.h = th + 0.5;
      c.vx = Math.cos(c.h) * 150;
      c.vy = Math.sin(c.h) * 150;
      c.vf = 150;
      let worst = 1;
      let crossed = false;
      for (let i = 0; i < hz * 2; i++) {
        const before = Math.hypot(c.vx, c.vy);
        stepCar(c, { ...idle, gas: 1 }, 1 / hz, track);
        if (c.wallContact) break; // the wall is a different (deliberate) event
        const after = Math.hypot(c.vx, c.vy);
        if (c.grass > 0.05) crossed = true;
        worst = Math.min(worst, after / before);
      }
      expect(crossed).toBe(true);
      expect(worst).toBeGreaterThan(0.97);
    }
  });

  it('the tyre wall holds the car in and bleeds the speed along its normal', () => {
    const c = newCar(track.xs[300], track.ys[300], 0);
    c.h = Math.atan2(track.ty[300], track.tx[300]) + Math.PI / 2; // straight at the wall
    c.vx = Math.cos(c.h) * 150;
    c.vy = Math.sin(c.h) * 150;
    const pr = newProj();
    let maxDist = 0;
    for (let i = 0; i < 360; i++) {
      stepCar(c, { ...idle, gas: 1 }, 1 / 120, track);
      project(track, c.x, c.y, -1, pr);
      maxDist = Math.max(maxDist, pr.dist);
    }
    expect(maxDist).toBeLessThanOrEqual(track.wall + 0.01);
  });
});

describe('laps and gates', () => {
  it('a centreline-following bot completes a lap, and the first line crossing does not count', () => {
    const race = startRace(track, 7, 2);
    const pl = race.racers[0];
    const pin: PlayerInput = { steer: 0, gas: 0, brake: 0, drift: false };
    let lapAt = -1;
    for (let i = 0; i < 120 * 90 && lapAt < 0; i++) {
      aiDrive(race, pl, 1 / 120);
      pin.steer = pl.input.steer;
      pin.gas = pl.input.gas;
      pin.brake = pl.input.brake;
      stepRace(race, 1 / 120, pin);
      if (pl.lap >= 1) lapAt = race.time;
    }
    expect(lapAt).toBeGreaterThan(5);
    expect(lapAt).toBeLessThan(40);
    expect(pl.lapTimes.length).toBe(1);
  });

  it('all four karts finish a 2-lap race on their own and nobody is stuck', () => {
    const race = startRace(track, 11, 2);
    // the "player" (id 0) also driven by the bot via the AI controller after we hand over input
    const pin: PlayerInput = { steer: 0, gas: 0, brake: 0, drift: false };
    let t = 0;
    while (t < 120 && race.racers.some((r) => r.done === null)) {
      aiDrive(race, race.racers[0], 1 / 120);
      const i = race.racers[0].input;
      pin.steer = i.steer;
      pin.gas = i.gas;
      pin.brake = i.brake;
      stepRace(race, 1 / 120, pin);
      t += 1 / 120;
    }
    for (const r of race.racers) expect(r.done).not.toBeNull();
  });

  it('cutting across the infield does not score a lap', () => {
    const L = track.L;
    const r = newRacer(0, true, 1, 0);
    placeRacer(r, track, L - 20, 0);
    const pr = newProj();
    const feed = (x: number, y: number) => {
      project(track, x, y, -1, pr);
      return updateGates(r, pr.s, L);
    };
    let laps = 0;
    // 1) from the grid across the line and along the top straight
    for (let s = L - 20; s < L + 150; s += 2) {
      const q = s % L;
      const i = Math.min(track.n - 1, Math.floor((q / L) * track.n));
      if (feed(track.xs[i], track.ys[i]) === 'lap') laps++;
    }
    expect(r.started).toBe(true);
    // 2) cut straight across the infield to the return straight (s ~ L*0.45), skipping the hairpin gates
    const a = { x: track.xs[Math.floor(0.14 * track.n)], y: track.ys[Math.floor(0.14 * track.n)] };
    const b = { x: track.xs[Math.floor(0.5 * track.n)], y: track.ys[Math.floor(0.5 * track.n)] };
    for (let u = 0; u <= 1; u += 0.01) if (feed(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u) === 'lap') laps++;
    // 3) carry on along the centreline all the way round and over the line
    for (let k = Math.floor(0.5 * track.n); k < track.n + 20; k++) {
      const i = k % track.n;
      if (feed(track.xs[i], track.ys[i]) === 'lap') laps++;
    }
    expect(laps).toBe(0);
    expect(r.lap).toBe(0);
  });

  it('an honest lap does score', () => {
    const L = track.L;
    const r = newRacer(0, true, 1, 0);
    placeRacer(r, track, L - 20, 0);
    let laps = 0;
    for (let s = L - 20; s < 2 * L + 40; s += 3) {
      const q = s % L;
      // gates read the arc length directly
      if (updateGates(r, q, L) === 'lap') laps++;
    }
    expect(laps).toBe(1);
  });
});

describe('sprites', () => {
  it('heading 0 chooses the sprite that faces +x, quarter turns map to quarter indexes', () => {
    expect(headingIndex(0)).toBe(0);
    expect(headingIndex(Math.PI / 2)).toBe(8);
    expect(headingIndex(Math.PI)).toBe(16);
    expect(headingIndex(-Math.PI / 2)).toBe(24);
    expect(headingIndex(Math.PI * 2)).toBe(0);
    expect(headingIndex(-0.01)).toBe(0);
  });
});

describe('handling feel (informational bounds)', () => {
  it('reaches near top speed on a straight within ~4 s and coasts down gradually', () => {
    const c = newCar(0, 0, 0);
    let t = 0;
    while (t < 4) {
      stepCar(c, { ...idle, gas: 1 }, 1 / 120, null);
      t += 1 / 120;
    }
    expect(c.vf).toBeGreaterThan(MAX * 0.9);
    expect(c.vf).toBeLessThanOrEqual(MAX + 0.5);
    const before = c.vf;
    for (let i = 0; i < 60; i++) stepCar(c, idle, 1 / 120, null);
    expect(c.vf).toBeLessThan(before);
    expect(c.vf).toBeGreaterThan(before * 0.6);
  });
});
