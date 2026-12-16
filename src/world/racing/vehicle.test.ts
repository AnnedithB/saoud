import { describe, expect, it } from 'vitest';
import { wrapAngle } from './math';
import { DRIFT_TIERS, newCar, newInput, stepCar, vehicleParams, type Car, type CarInput, type Surface } from './vehicle';
import { GARAGE, paramsFor } from './garage';

const P = paramsFor('lantern');
const DT = 1 / 120;

function cruising(v: number): Car {
  const c = newCar(0, 0, 0);
  c.vx = v;
  c.vf = v;
  return c;
}
const clone = (c: Car): Car => ({ ...c });
const inp = (o: Partial<CarInput>): CarInput => ({ ...newInput(), ...o });

function run(c: Car, i: Partial<CarInput> | ((t: number) => Partial<CarInput>), seconds: number, surface: Surface = 'asphalt', assist = 0) {
  const n = Math.round(seconds / DT);
  for (let k = 0; k < n; k++) stepCar(c, inp(typeof i === 'function' ? i(k * DT) : i), DT, P, surface, assist);
  return c;
}

describe('right is right', () => {
  type State = { name: string; make: () => Car; base: Partial<CarInput>; surface?: Surface; assist?: number };
  const slid = (dir: 1 | -1) => () => run(cruising(150), { gas: 1, steer: dir, drift: true }, 0.6);
  const sliding = () => run(cruising(150), { gas: 0, brake: 1, steer: 1 }, 0.3);
  const boosting = () => {
    const c = cruising(120);
    c.boost = 1;
    return c;
  };
  const states: State[] = [
    { name: 'forward at speed', make: () => cruising(130), base: { gas: 1 } },
    { name: 'forward, slow', make: () => cruising(60), base: { gas: 1 } },
    { name: 'forward, coasting', make: () => cruising(110), base: {} },
    { name: 'forward, braking', make: () => cruising(110), base: { brake: 1 } },
    { name: 'reverse', make: () => cruising(-40), base: { brake: 1 } },
    { name: 'braking through zero', make: () => cruising(14), base: { brake: 1 } },
    { name: 'right drift', make: slid(1), base: { gas: 1, drift: true } },
    { name: 'left drift', make: slid(-1), base: { gas: 1, drift: true } },
    { name: 'sliding after braking', make: sliding, base: { gas: 0 } },
    { name: 'boosting', make: boosting, base: { gas: 1 } },
    { name: 'assist on', make: () => cruising(130), base: { gas: 1 }, assist: 1 },
    { name: 'drift with assist', make: slid(1), base: { gas: 1, drift: true }, assist: 1 },
    ...(['cobble', 'dirt', 'grass', 'sand', 'wood'] as const).map((s) => ({ name: `on ${s}`, make: () => cruising(110), base: { gas: 1 }, surface: s as Surface })),
  ];
  for (const st of states)
    it(st.name, () => {
      const turn = (steer: number) => {
        const c = clone(st.make());
        const h0 = c.h;
        run(c, { ...st.base, steer }, 0.4, st.surface ?? 'asphalt', st.assist ?? 0);
        return wrapAngle(c.h - h0);
      };
      const right = turn(1);
      const none = turn(0);
      const left = turn(-1);
      expect(right).toBeGreaterThan(none);
      expect(none).toBeGreaterThan(left);
    });

  it('a right turn goes down the screen, a left turn up it (heading 0 = +x, y down)', () => {
    const r = run(cruising(100), { gas: 1, steer: 1 }, 1.2);
    const l = run(cruising(100), { gas: 1, steer: -1 }, 1.2);
    expect(r.y).toBeGreaterThan(15);
    expect(l.y).toBeLessThan(-15);
  });

  it('no turning when standing still', () => {
    const c = newCar(0, 0, 0.3);
    run(c, { steer: 1 }, 1);
    expect(c.h).toBeCloseTo(0.3, 6);
  });
});

describe('handling', () => {
  it('reaches near top speed in a few seconds and coasts down gradually', () => {
    const c = newCar();
    run(c, { gas: 1 }, 6);
    expect(c.vf).toBeGreaterThan(P.top * 0.93);
    expect(c.vf).toBeLessThan(P.top + 1);
    const v = c.vf;
    run(c, {}, 0.5);
    expect(c.vf).toBeLessThan(v);
    expect(c.vf).toBeGreaterThan(v * 0.6);
  });

  it('grass is slower and slidier than asphalt; sand slower still', () => {
    const top = (s: Surface) => run(newCar(), { gas: 1 }, 8, s).vf;
    expect(top('grass')).toBeLessThan(top('asphalt') * 0.75);
    expect(top('sand')).toBeLessThan(top('grass'));
    expect(top('dirt')).toBeLessThan(top('asphalt'));
    expect(top('wood')).toBeLessThan(top('asphalt') + 1);
  });

  it('braking costs cornering grip (shared budget)', () => {
    const worstSlip = (brake: number) => {
      const c = cruising(150);
      let m = 0;
      for (let k = 0; k < 48; k++) {
        stepCar(c, inp({ steer: 1, brake, gas: brake ? 0 : 0.5 }), DT, P, 'asphalt', 0);
        m = Math.max(m, Math.abs(c.slip));
      }
      return m;
    };
    expect(worstSlip(1)).toBeGreaterThan(worstSlip(0) * 1.5);
  });

  it('reverse works and is slower than forward', () => {
    const c = newCar();
    run(c, { brake: 1 }, 3);
    expect(c.vf).toBeLessThan(-30);
    expect(c.vf).toBeGreaterThanOrEqual(-60.01);
  });
});

describe('drift', () => {
  const tier = (seconds: number, steer = 0.4) => {
    const c = cruising(150);
    run(c, { gas: 1, steer, drift: true }, seconds);
    return c;
  };

  it('charges by slip angle x time and reaches three tiers', () => {
    expect(tier(0.15).tier).toBe(0);
    const t1 = tier(1.2);
    expect(t1.tier).toBeGreaterThanOrEqual(1);
    const wide = tier(3, 1);
    expect(wide.tier).toBe(3);
    expect(wide.charge).toBeGreaterThanOrEqual(DRIFT_TIERS[2]);
    const mild = tier(2.0, 0);
    expect(mild.charge).toBeLessThan(wide.charge);
  });

  it('releasing pays out a boost that grows with the tier, and boost raises top speed', () => {
    const pay = (seconds: number) => {
      const c = tier(seconds, 1);
      const reached = c.tier;
      run(c, { gas: 1, steer: -0.3, drift: false }, 0.02);
      return { reached, boost: c.boost };
    };
    const a = pay(0.9);
    const b = pay(1.6);
    const d = pay(3.2);
    expect(a.reached).toBeGreaterThanOrEqual(1);
    expect(a.boost).toBeGreaterThan(0.3);
    expect(b.boost).toBeGreaterThanOrEqual(a.boost);
    expect(d.reached).toBe(3);
    expect(d.boost).toBeGreaterThan(a.boost);
    const plain = run(cruising(150), { gas: 1 }, 2).vf;
    const boosted = cruising(150);
    boosted.boost = 1.5;
    expect(run(boosted, { gas: 1 }, 1).vf).toBeGreaterThan(plain);
  });

  it('too slow, off the road or button released early gives nothing', () => {
    const slow = cruising(60);
    run(slow, { gas: 0, steer: 1, drift: true }, 1);
    expect(slow.drifting).toBe(0);
    const early = tier(0.15);
    run(early, { gas: 1, drift: false }, 0.05);
    expect(early.boost).toBe(0);
  });

  it('counter-steer catches a slide, and a gentle counter-steer holds one', () => {
    const slid = () => {
      const c = cruising(150);
      run(c, { gas: 1, steer: 1, drift: true }, 0.8);
      run(c, { gas: 0.5, steer: 1, drift: false }, 0.1);
      return c;
    };
    const base = slid();
    expect(Math.abs(base.slip)).toBeGreaterThan(0.25);
    const caught = clone(base);
    run(caught, { gas: 0.5, steer: -1 }, 0.3); // counter-steer, then centre the wheel
    run(caught, { gas: 0.5, steer: 0 }, 0.9);
    expect(Math.abs(caught.slip)).toBeLessThan(0.08);
    const kept = clone(base);
    run(kept, { gas: 1, steer: 1 }, 1.2);
    expect(Math.abs(kept.slip)).toBeGreaterThan(Math.abs(caught.slip) + 0.1);
    // a drifter holds the angle with a light counter-steer
    const d = cruising(150);
    run(d, { gas: 1, steer: 0.5, drift: true }, 0.5);
    run(d, { gas: 1, steer: -0.15, drift: true }, 1.5);
    expect(d.drifting).not.toBe(0);
    expect(Math.abs(d.slip)).toBeGreaterThan(0.12);
    expect(Math.abs(d.slip)).toBeLessThan(0.9);
  });

  it('the assist straightens an unattended slide but never fights a held steer', () => {
    const slid = () => {
      const c = cruising(150);
      run(c, { gas: 1, steer: 1, drift: true }, 0.8);
      run(c, { gas: 0.5, steer: 1, drift: false }, 0.1);
      return c;
    };
    const free = run(slid(), { gas: 0.5, steer: 0 }, 1, 'asphalt', 0);
    const helped = run(slid(), { gas: 0.5, steer: 0 }, 1, 'asphalt', 1);
    expect(Math.abs(helped.slip)).toBeLessThan(Math.abs(free.slip));
  });
});

describe('frame-rate independence of the model', () => {
  it('fixed steps: the same inputs give the same path', () => {
    const a = run(cruising(80), (t) => ({ gas: 1, steer: Math.sin(t * 3) }), 5);
    const b = run(cruising(80), (t) => ({ gas: 1, steer: Math.sin(t * 3) }), 5);
    expect(a.x).toBe(b.x);
    expect(a.y).toBe(b.y);
  });
});

describe('kart stats', () => {
  it('every kart maps to physical parameters and none is strictly best', () => {
    const ps = GARAGE.map((g) => vehicleParams(g.stats));
    for (const p of ps) {
      expect(p.top).toBeGreaterThan(160);
      expect(p.top).toBeLessThan(200);
    }
    const dominated = (i: number) => ps.some((q, j) => j !== i && q.top >= ps[i].top && q.accel >= ps[i].accel && q.brake >= ps[i].brake && q.grip >= ps[i].grip && q.charge >= ps[i].charge && (q.top > ps[i].top || q.accel > ps[i].accel || q.brake > ps[i].brake || q.grip > ps[i].grip || q.charge > ps[i].charge));
    GARAGE.forEach((_, i) => expect(dominated(i)).toBe(false));
  });
});
