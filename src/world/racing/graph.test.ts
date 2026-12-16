import { describe, expect, it } from 'vitest';
import { ROADS } from '../town/map';
import { buildNetwork, buildTrack, buildTracks, findRoutes, routeThrough } from './graph';
import { TEST_ROADS, TEST_SHORTCUT } from './fixtures';
import { crossesGate, trackCorridor } from './track';

describe('road network', () => {
  const net = buildNetwork(TEST_ROADS, { connectors: TEST_SHORTCUT });

  it('splits at junctions and keeps connectors as edges', () => {
    expect(net.nodes.filter((n) => n.edges.length >= 3).length).toBeGreaterThanOrEqual(3);
    expect(net.edges.some((e) => e.shortcut)).toBe(true);
  });

  it('widens every road to the playable minimum', () => {
    for (const e of net.edges) {
      expect(e.half).toBeGreaterThanOrEqual(22);
      expect(e.half).toBeLessThanOrEqual(28);
    }
  });

  it('produces the four routes with sane centrelines', () => {
    const routes = findRoutes(net);
    expect(routes.map((r) => r.format).sort()).toEqual(['circuit', 'grand', 'sprint', 'trial']);
    for (const t of buildTracks(net)) {
      expect(t.main.length).toBeGreaterThan(600);
      expect(t.gates.length).toBeGreaterThanOrEqual(3);
      let maxK = 0;
      for (let i = 0; i < t.main.n; i++) maxK = Math.max(maxK, Math.abs(t.main.kappa[i]));
      expect(maxK).toBeLessThan(1 / 12); // a hairpin where a shortcut leaves the road, never a spike
      for (let i = 0; i < t.main.n; i++) {
        expect(t.main.half[i]).toBeGreaterThanOrEqual(22);
        expect(Math.hypot(t.main.tx[i], t.main.ty[i])).toBeCloseTo(1, 5);
      }
    }
  });

  it('finds the shortcut as a branch that declares the gates it covers', () => {
    const circuit = buildTracks(net).find((t) => t.id === 'circuit')!;
    const sc = circuit.branches.find((b) => b.shortcut);
    expect(sc).toBeTruthy();
    const covered = circuit.gates.filter((g) => g.s > sc!.s0 + 30 && g.s < sc!.s1 - 30);
    expect(covered.length).toBeGreaterThanOrEqual(1);
    for (const g of covered) expect(g.segs.length).toBeGreaterThanOrEqual(12);
    void crossesGate;
  });

  it('builds a custom route through waypoints', () => {
    const legs = routeThrough(net, [[10, 10], [45, 22], [10, 34]], false);
    expect(legs).not.toBeNull();
    const t = buildTrack(net, { id: 'x', name: 'x', format: 'sprint', closed: false, laps: 1, legs: legs! });
    expect(t.closed).toBe(false);
  });

  it('corridor: road inside, grass on the verge, wall beyond', () => {
    const t = buildTracks(net)[1];
    const c = trackCorridor(t);
    const i = 40;
    expect(c.solid(t.main.xs[i], t.main.ys[i])).toBe(false);
    expect(c.surfaceAt(t.main.xs[i], t.main.ys[i])).toBe('asphalt');
    const nx = -t.main.ty[i];
    const ny = t.main.tx[i];
    expect(c.surfaceAt(t.main.xs[i] + nx * (t.main.half[i] + 6), t.main.ys[i] + ny * (t.main.half[i] + 6))).toBe('grass');
    expect(c.solid(t.main.xs[i] + nx * (t.main.half[i] + 40), t.main.ys[i] + ny * (t.main.half[i] + 40))).toBe(true);
  });

  it('the live map ROADS give routes without throwing', () => {
    const live = buildNetwork(ROADS);
    const tracks = buildTracks(live);
    expect(tracks.length).toBeGreaterThan(0);
    for (const t of tracks) expect(t.main.length).toBeGreaterThan(500);
  });
});
