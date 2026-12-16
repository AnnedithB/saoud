import { describe, expect, it } from 'vitest';
import { buildTerrain } from '../town/map';
import { createNav, free } from '../town/nav';
import { simulate } from './sim';
import { raceWorld, worldCourses } from './world';

const terrain = buildTerrain();
const nav = createNav(terrain);
const blocked = (x: number, y: number) => !free(nav, 0, x, y);
const world = worldCourses();

describe('all formats on the real 128x96 network', () => {
  for (const c of world.courses) {
    it(`${c.id}: everybody finishes`, () => {
      const fns = raceWorld(c.track, terrain, blocked);
      const t0 = performance.now();
      const r = simulate({ track: c.track, bot: 'ace', cars: c.cars, seed: 3, difficulty: 0.6, solid: fns.solid, surfaceAt: fns.surfaceAt, maxSeconds: 420 });
      const ms = performance.now() - t0;
      const me = r.results.find((x) => x.player)!;
      console.log(`${c.id}: ${Math.round(c.track.main.length)} px x ${c.track.closed ? c.laps : 1} | sim ${r.seconds.toFixed(1)} s in ${ms.toFixed(0)} ms | you ${me.place}/${r.results.length} ${me.time.toFixed(1)} s | respawns ${r.respawns.join(',')} walls ${r.walls.join(',')}`);
      expect(r.allFinished).toBe(true);
      expect(r.respawns.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(c.cars * 2);
    }, 60_000);
  }
});
