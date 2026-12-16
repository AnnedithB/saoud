import { describe, expect, it } from 'vitest';
import { CYCLE, DWELL, RAIL_LENGTH, STOPS, arrivalTime, carsAt, railAt, trainAt, untilAt } from './rail';
import { STATIONS } from './structures';

describe('the enchanted railway', () => {
  it('is a deterministic function of time', () => {
    for (const t of [0, 3.3, 41, 100.7, 999]) expect(trainAt(t)).toEqual(trainAt(t));
    expect(trainAt(12.5).s).toBeCloseTo(trainAt(12.5 + CYCLE).s, 6);
  });

  it('has four stations and dwells at each', () => {
    expect(STATIONS).toHaveLength(4);
    STATIONS.forEach((_, i) => {
      const a = arrivalTime(i);
      expect(trainAt(a + 0.01).at).toBe(i);
      expect(trainAt(a + DWELL - 0.01).at).toBe(i);
      expect(trainAt(a + DWELL + 0.5).at).toBe(-1);
      expect(trainAt(a + DWELL / 2).s).toBeCloseTo(STOPS[i], 3);
      expect(untilAt(a + 1, i)).toBe(0);
    });
  });

  it('runs a closed loop without jumps and visits the stations in order', () => {
    let prev = railAt(0);
    for (let s = 2; s < RAIL_LENGTH; s += 2) {
      const p = railAt(s);
      expect(Math.hypot(p.x - prev.x, p.y - prev.y)).toBeLessThan(4);
      prev = p;
    }
    const end = railAt(RAIL_LENGTH - 0.01);
    const start = railAt(0);
    expect(Math.hypot(end.x - start.x, end.y - start.y)).toBeLessThan(4);
    for (let i = 0; i < STOPS.length - 1; i++) expect(STOPS[i + 1]).toBeGreaterThan(STOPS[i]);
  });

  it('never moves faster than a sensible top speed and never goes backwards', () => {
    let last = trainAt(0).s;
    for (let t = 0.1; t < CYCLE; t += 0.1) {
      const s = trainAt(t).s;
      const d = (s - last + RAIL_LENGTH) % RAIL_LENGTH;
      expect(d).toBeLessThan(20);
      last = s;
    }
    expect(carsAt(STOPS[0])).toHaveLength(4);
  });
});
