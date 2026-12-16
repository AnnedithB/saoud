import { describe, expect, it } from 'vitest';
import { LANDMARKS, LOCATIONS, NPCS, TILE, buildTerrain, roadMask, spline } from '../town/map';
import { HOUSES, SCENERY } from '../town/grown';
import { POIS } from '../town/pois';
import { block, createNav, finishLinks, free, placePiers } from '../town/nav';
import { CONNECTORS, PADDOCK_ROADS, courseById, raceWorld, routePoints, surfaceOfTile, tileAt, worldCourses, worldRoadList } from './world';

const terrain = buildTerrain();

/**
 * The nav grid the engine ends up with, rebuilt without any art (same approach as nav.test.ts): building footprints
 * come from their spec, then scenery and the pier feet. Props and trees are left out on purpose: roads and connectors
 * are cut through scatter, and a prop standing in a lane is drive-through (see raceWorld). A connector that runs
 * through a house, a landmark, a scenery piece or a pier fails the test.
 */
const nav = (() => {
  const n = createNav(terrain);
  const solidRect = (x: number, y: number, hw: number, d: number) => block(n, x - hw, y - d, x + hw, y);
  const buildings: { x: number; y: number; hw: number }[] = [];
  for (const l of LOCATIONS) if (l.building) {
    block(n, l.building.x - l.building.w / 2 - 4, l.building.y - 30, l.building.x + l.building.w / 2 + 4, l.building.y - 2);
    buildings.push({ x: l.building.x, y: l.building.y, hw: l.building.w / 2 });
  }
  for (const h of HOUSES) {
    block(n, h.x - h.w / 2 - 4, h.y - 30, h.x + h.w / 2 + 4, h.y - 2);
    buildings.push({ x: h.x, y: h.y, hw: h.w / 2 });
  }
  for (const lm of LANDMARKS) block(n, lm.x - (lm.kind === 'castle' ? 100 : 40), lm.y - 20, lm.x + (lm.kind === 'castle' ? 100 : 40), lm.y - 2);
  for (const sc of SCENERY) if (sc.solid && sc.solid.hw > 0) solidRect(sc.x, sc.y, sc.solid.hw, sc.solid.d);
  for (const p of POIS) if (p.sprite?.solid) solidRect(p.x, p.y + (p.sprite.dy ?? 0), p.sprite.solid / 2, 6);
  const segs: [number, number, number, number][] = [];
  for (const m of NPCS) for (let i = 0; i < m.route.length; i++) segs.push([m.route[i].x, m.route[i].y, m.route[(i + 1) % m.route.length].x, m.route[(i + 1) % m.route.length].y]);
  placePiers(n, terrain, roadMask(), segs);
  finishLinks(n);
  return n;
})();
const blocked = (x: number, y: number) => !free(nav, 0, x, y);

describe('world network', () => {
  const w = worldCourses();

  it('reads every road list the map exports', () => {
    const roads = worldRoadList();
    expect(roads.length).toBeGreaterThanOrEqual(25);
    expect(new Set(roads).size).toBe(roads.length);
  });

  it('offers the five courses with sane geometry', () => {
    expect(w.courses.map((c) => c.id)).toEqual(['sprint', 'circuit', 'paddock', 'grand', 'trial']);
    for (const c of w.courses) {
      expect(c.track.gates.length).toBeGreaterThanOrEqual(3);
      expect(c.track.main.length).toBeGreaterThan(900);
      expect(c.lengthPx).toBeGreaterThan(1800);
    }
    expect(courseById(w, 'grand')!.track.main.length).toBeGreaterThan(5000);
    expect(courseById(w, 'trial')!.cars).toBe(1);
    // the grand tour reaches every corner of the map
    const g = courseById(w, 'grand')!.track.main;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < g.n; i++) {
      x0 = Math.min(x0, g.xs[i]); x1 = Math.max(x1, g.xs[i]); y0 = Math.min(y0, g.ys[i]); y1 = Math.max(y1, g.ys[i]);
    }
    expect(x1 - x0).toBeGreaterThan(1300);
    expect(y1 - y0).toBeGreaterThan(900);
  });

  it('has real shortcuts to learn on a closed course', () => {
    const shorts = w.courses.flatMap((c) => c.track.branches.filter((b) => b.shortcut).map(() => c.id));
    expect(shorts.length).toBeGreaterThanOrEqual(3);
    expect(courseById(w, 'trial')!.track.branches.some((b) => b.shortcut)).toBe(true);
    expect(courseById(w, 'grand')!.shortcuts).toBeGreaterThanOrEqual(2);
  });

  it('keeps every connector and the paddock circuit on dry ground', () => {
    for (const r of [...CONNECTORS, ...PADDOCK_ROADS]) {
      for (const [x, y] of spline(r.pts, false, 0.25)) {
        const t = tileAt(terrain, x * TILE, y * TILE);
        expect([3, 7], `tile ${t} at ${x.toFixed(1)},${y.toFixed(1)}`).not.toContain(t);
      }
    }
  });

  it('keeps every connector lane clear of buildings, landmarks, scenery and piers', () => {
    const bad: string[] = [];
    for (const [i, c] of CONNECTORS.entries()) {
      for (const [x, y] of spline(c.pts, false, 0.2)) {
        // the lane is 2 tiles wide: check the centre and both edges of the drivable width
        for (const o of [-14, 0, 14]) if (blocked(x * TILE + o, y * TILE)) bad.push(`connector ${i} at ${x.toFixed(1)},${y.toFixed(1)} offset ${o}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('never puts a wall in the lane of any course', () => {
    for (const c of w.courses) {
      const fns = raceWorld(c.track, terrain, blocked);
      const m = c.track.main;
      for (let i = 0; i < m.n; i++) {
        const nx = -m.ty[i], ny = m.tx[i], r = m.half[i] - 8;
        for (const o of [-1, 0, 1]) expect(fns.solid(m.xs[i] + nx * o * r, m.ys[i] + ny * o * r), `${c.id} sample ${i} offset ${o}`).toBe(false);
      }
      for (const b of c.track.branches) for (let i = 0; i < b.path.n; i++) expect(fns.solid(b.path.xs[i], b.path.ys[i]), `${c.id} branch`).toBe(false);
    }
  });

  it('walls off the water and the world edge, and maps surfaces', () => {
    const fns = raceWorld(courseById(w, 'circuit')!.track, terrain, blocked);
    expect(fns.solid(5, 5)).toBe(true);
    let water = -1;
    for (let i = 0; i < terrain.length && water < 0; i++) if (terrain[i] === 3) water = i;
    const wx = ((water % 128) + 0.5) * TILE, wy = (Math.floor(water / 128) + 0.5) * TILE;
    // far from any road, water is a wall
    expect(fns.nearRoute(wx, wy) || fns.solid(wx, wy)).toBe(true);
    expect(surfaceOfTile(4)).toBe('cobble');
    expect(surfaceOfTile(6)).toBe('wood');
    expect(surfaceOfTile(0)).toBe('grass');
  });

  it('draws a route minimap', () => {
    const pts = routePoints(courseById(w, 'grand')!.track);
    expect(pts.length).toBeGreaterThan(100);
    expect(pts.some(Number.isNaN)).toBe(true); // a gap between the main line and a branch
  });
});
