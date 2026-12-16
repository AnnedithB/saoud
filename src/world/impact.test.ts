import { describe, expect, it } from 'vitest';
import {
  IMPACT_CAPTIONS,
  IMPACT_COOLDOWN_MS,
  IMPACT_MIN_GAP_MS,
  MAX_CAPTION,
  cleanCaption,
  createImpactBus,
  emitImpact,
  resetImpact,
  subscribeImpact,
  type ImpactEvent,
  type ImpactKind,
} from './impact';

const KINDS = Object.keys(IMPACT_CAPTIONS) as ImpactKind[];

function setup() {
  let t = 100000;
  const bus = createImpactBus(() => t);
  const seen: ImpactEvent[] = [];
  bus.subscribe((e) => seen.push(e));
  return { bus, seen, tick: (ms: number) => (t += ms) };
}

describe('impact bus', () => {
  it('delivers the default caption and increasing ids', () => {
    const { bus, seen, tick } = setup();
    expect(bus.emit('station')).toBe(true);
    tick(IMPACT_MIN_GAP_MS);
    expect(bus.emit('drift')).toBe(true);
    expect(seen.map((e) => [e.kind, e.caption])).toEqual([
      ['station', 'ALL ABOARD'],
      ['drift', 'PERFECT DRIFT'],
    ]);
    expect(seen[1].id).toBeGreaterThan(seen[0].id);
  });

  it('has a sensible caption and a 4-12 s cooldown for every kind', () => {
    for (const k of KINDS) {
      expect(IMPACT_CAPTIONS[k].length).toBeGreaterThan(3);
      expect(IMPACT_COOLDOWN_MS[k]).toBeGreaterThanOrEqual(4000);
      expect(IMPACT_COOLDOWN_MS[k]).toBeLessThanOrEqual(12000);
    }
  });

  it('applies a per-kind cooldown', () => {
    const { bus, seen, tick } = setup();
    expect(bus.emit('drift')).toBe(true);
    tick(IMPACT_COOLDOWN_MS.drift - 1);
    expect(bus.emit('drift')).toBe(false);
    tick(1);
    expect(bus.emit('drift')).toBe(true);
    expect(seen).toHaveLength(2);
  });

  it('a swallowed emit does not extend the cooldown', () => {
    const { bus, tick } = setup();
    bus.emit('overtake');
    tick(IMPACT_COOLDOWN_MS.overtake - 100);
    expect(bus.emit('overtake')).toBe(false);
    tick(100);
    expect(bus.emit('overtake')).toBe(true);
  });

  it('applies a global minimum gap between different kinds', () => {
    const { bus, seen, tick } = setup();
    expect(bus.emit('station')).toBe(true);
    tick(IMPACT_MIN_GAP_MS - 1);
    expect(bus.emit('dragon')).toBe(false);
    tick(1);
    expect(bus.emit('dragon')).toBe(true);
    expect(seen.map((e) => e.kind)).toEqual(['station', 'dragon']);
  });

  it('a gap-blocked kind is not put on cooldown', () => {
    const { bus, tick } = setup();
    bus.emit('station');
    expect(bus.emit('drift')).toBe(false);
    tick(IMPACT_MIN_GAP_MS);
    expect(bus.emit('drift')).toBe(true);
  });

  it('start and finish skip the global gap but keep their own cooldown', () => {
    const { bus, tick } = setup();
    expect(bus.emit('drift')).toBe(true);
    expect(bus.emit('start')).toBe(true);
    expect(bus.emit('finish')).toBe(true);
    expect(bus.emit('start')).toBe(false);
    tick(IMPACT_COOLDOWN_MS.start);
    expect(bus.emit('start')).toBe(true);
  });

  it('caption override is cleaned and capped; blank falls back', () => {
    const { bus, seen, tick } = setup();
    bus.emit('station', { caption: '  Welcome   aboard the very long line  ' });
    tick(IMPACT_MIN_GAP_MS);
    bus.emit('overtake', { caption: '   ' });
    expect(seen[0].caption.length).toBeLessThanOrEqual(MAX_CAPTION);
    expect(seen[0].caption).toBe('Welcome aboard the very');
    expect(seen[1].caption).toBe('OVERTAKE');
    expect(cleanCaption(undefined, 'X')).toBe('X');
  });

  it('unsubscribe stops delivery and listeners may unsubscribe while emitting', () => {
    const { bus, seen, tick } = setup();
    const extra: string[] = [];
    const off = bus.subscribe((e) => extra.push(e.kind));
    bus.emit('station');
    off();
    tick(IMPACT_MIN_GAP_MS);
    bus.emit('drift');
    expect(extra).toEqual(['station']);
    expect(seen).toHaveLength(2);
    let off2 = () => {};
    off2 = bus.subscribe(() => off2());
    tick(IMPACT_MIN_GAP_MS);
    expect(() => bus.emit('dragon')).not.toThrow();
  });

  it('rejects unknown kinds and reset() clears cooldowns', () => {
    const { bus, tick } = setup();
    expect(bus.emit('nope' as ImpactKind)).toBe(false);
    bus.emit('station');
    tick(10);
    bus.reset();
    expect(bus.emit('station')).toBe(true);
  });

  it('module-level emit/subscribe work against the shared bus', () => {
    resetImpact();
    const got: ImpactKind[] = [];
    const off = subscribeImpact((e) => got.push(e.kind));
    expect(emitImpact('finish', { caption: 'Winner' })).toBe(true);
    expect(emitImpact('finish')).toBe(false);
    off();
    resetImpact();
    expect(got).toEqual(['finish']);
  });
});
