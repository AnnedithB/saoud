/**
 * The racing world: turns the town's road data into the route network, the five courses, and the solid / surface
 * callbacks a race needs. Pure (no DOM, no canvas), so the tests and the engine use exactly the same code.
 *
 *   const w = worldCourses();                         // cached: { net, courses[] }
 *   const course = courseById(w, 'grand');
 *   const { solid, surfaceAt, nearRoute } = raceWorld(course.track, terrain, blockedByThings);
 *
 * The network is built from whatever roads map.ts exports at run time: every exported array whose name starts with
 * ROADS (ROADS, ROADS_BASE, ROADS_NEW, ROADS_DISTRICT, ...) is read, duplicates are dropped. What this file owns are
 * the connectors: the paddock circuit and its two lanes, and the dirt shortcuts. Connectors are validated against the
 * terrain by world.test.ts, so a re-laid world fails a test instead of dropping karts into a river.
 */
import * as MapData from '../town/map';
import { KART_LOOP, TH, TILE, TW, type Road } from '../town/map';
import { buildNetwork, buildTrack, buildTracks, routeThrough, type Connector, type Network, type RoadInput } from './graph';
import { trackCorridor, type Format, type Track } from './track';
import type { Surface } from './vehicle';

// ---------------------------------------------------------------- roads and connectors

/** Every road list map.ts exports (ROADS and whatever the world grows later), each road once. */
export function worldRoadList(): RoadInput[] {
  const seen = new Set<object>();
  const out: RoadInput[] = [];
  for (const [name, value] of Object.entries(MapData)) {
    if (!/ROADS/.test(name) || !Array.isArray(value)) continue;
    for (const r of value as Road[]) {
      if (r && Array.isArray(r.pts) && !seen.has(r)) {
        seen.add(r);
        out.push(r);
      }
    }
  }
  return out;
}

const half = KART_LOOP.length >> 1;
/** The old kart circuit as two roads (a closed loop cannot be one open road). */
export const PADDOCK_ROADS: RoadInput[] = [
  { pts: KART_LOOP.slice(0, half + 1), w: 3 },
  { pts: [...KART_LOOP.slice(half), KART_LOOP[0]], w: 3 },
];

/** Lanes that join the paddock circuit to the library lane, and the dirt shortcuts. Tiles. */
export const CONNECTORS: Connector[] = [
  { pts: [[7, 51], [7, 52.8], [6.6, 54.4]], w: 2 },
  { pts: [[22.5, 46.6], [21.6, 50], [21, 53.6]], w: 2 },
  // meadow lane down to the harbour path: shorter than going round by the south road
  { pts: [[63.8, 58.6], [63.2, 62.6], [62, 66.8]], w: 2, shortcut: true },
  // a cut across the downs from the quarter's south-east lane to the lighthouse headland
  { pts: [[85, 47.8], [86, 53], [85.6, 60], [87, 69.6]], w: 2, shortcut: true },
  // the work street's back way down to the square: skips the loop round the studio
  { pts: [[44.3, 19.1], [45.6, 24], [47, 28], [48.5, 31]], w: 2, shortcut: true },
];

/** True when a world point is inside a connector lane (plus `pad` px): trees and props are not planted there, so the shortcut is clear. */
export function inConnectorLane(x: number, y: number, pad = 12): boolean {
  for (const c of CONNECTORS) {
    const reach = (c.w * TILE) / 2 + pad;
    for (let i = 0; i + 1 < c.pts.length; i++) {
      const ax = c.pts[i][0] * TILE;
      const ay = c.pts[i][1] * TILE;
      const bx = c.pts[i + 1][0] * TILE;
      const by = c.pts[i + 1][1] * TILE;
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - (ax + dx * t), y - (ay + dy * t)) < reach) return true;
    }
  }
  return false;
}

export type Course = {
  id: 'sprint' | 'circuit' | 'paddock' | 'grand' | 'trial';
  name: string;
  blurb: string;
  format: Format;
  track: Track;
  laps: number;
  /** default grid size (including the player) */
  cars: number;
  lengthPx: number;
  shortcuts: number;
};

export type RaceWorld = { net: Network; courses: Course[] };

const BLURB: Record<Course['id'], string> = {
  sprint: 'One run, point to point, across the town.',
  circuit: 'Three laps of the big loop. Learn the corners.',
  paddock: 'Three laps of the old kart circuit by the paddock.',
  grand: 'The whole map in one go, shortcuts and all.',
  trial: 'Alone against the clock, with your best lap as a ghost.',
};
const CARS: Record<Course['id'], number> = { sprint: 8, circuit: 8, paddock: 8, grand: 10, trial: 1 };

let cached: RaceWorld | null = null;

/** Build (once) the world network and its courses. */
export function worldCourses(): RaceWorld {
  if (cached) return cached;
  const net = buildNetwork([...worldRoadList(), ...PADDOCK_ROADS], { connectors: CONNECTORS });
  const courses: Course[] = [];
  // the four derived routes come from graph.ts; the paddock circuit is hand-made on its own small network
  const derived = Object.fromEntries(buildTracks(net).map((t) => [t.id, t])) as Partial<Record<'sprint' | 'circuit' | 'grand' | 'trial', Track>>;
  const add = (id: Course['id'], name: string, track: Track) => {
    courses.push({
      id,
      name,
      blurb: BLURB[id],
      format: track.format,
      track,
      laps: track.laps,
      cars: CARS[id],
      lengthPx: track.main.length * (track.closed ? track.laps : 1),
      shortcuts: track.branches.filter((b) => b.shortcut).length,
    });
  };
  for (const id of ['sprint', 'circuit'] as const) if (derived[id]) add(id, derived[id]!.name, derived[id]!);
  const paddock = paddockTrack();
  if (paddock) add('paddock', paddock.name, paddock);
  for (const id of ['grand', 'trial'] as const) if (derived[id]) add(id, derived[id]!.name, derived[id]!);
  cached = { net, courses };
  return cached;
}

/** Drop the cache (tests that change the data). */
export function resetWorldCourses() {
  cached = null;
}

export const courseById = (w: RaceWorld, id: string): Course | undefined => w.courses.find((c) => c.id === id);

function paddockTrack(): Track | null {
  const net = buildNetwork(PADDOCK_ROADS, { plazaGap: 0 });
  const legs = routeThrough(net, [[KART_LOOP[0][0], KART_LOOP[0][1]], [KART_LOOP[half][0], KART_LOOP[half][1]], [KART_LOOP[KART_LOOP.length - 1][0], KART_LOOP[KART_LOOP.length - 1][1]]], true);
  if (!legs) return null;
  return buildTrack(net, { id: 'paddock', name: 'Paddock Circuit', format: 'circuit', closed: true, laps: 5, legs });
}

// ---------------------------------------------------------------- terrain callbacks

const WATER = 3;
const CLIFF = 7;

/** Terrain tile under a world point (clamped). */
export function tileAt(terrain: Uint8Array, x: number, y: number): number {
  const tx = Math.max(0, Math.min(TW - 1, Math.floor(x / TILE)));
  const ty = Math.max(0, Math.min(TH - 1, Math.floor(y / TILE)));
  return terrain[ty * TW + tx];
}

/** Tile type -> surface. Water only ever sits under a road as a bridge deck, hence wood. */
const SURFACE: Record<number, Surface> = { 0: 'grass', 1: 'dirt', 2: 'sand', 3: 'wood', 4: 'cobble', 5: 'dirt', 6: 'wood', 7: 'dirt', 8: 'cobble', 9: 'asphalt' };

export const surfaceOfTile = (t: number): Surface => SURFACE[t] ?? 'grass';

export type RaceWorldFns = {
  solid: (x: number, y: number) => boolean;
  surfaceAt: (x: number, y: number) => Surface;
  /** within the drivable road plus its verge: villagers keep out of here during a race */
  nearRoute: (x: number, y: number) => boolean;
};

/**
 * Solid and surface callbacks for one track on the real terrain. Water, cliffs and the world edge are always solid.
 * `blocked` (the town's nav grid: buildings, trees, props) only counts off the road: the road itself is the track,
 * so a prop that sits inside it can never trap a kart (it is drive-through).
 */
export function raceWorld(track: Track, terrain: Uint8Array, blocked?: (x: number, y: number) => boolean): RaceWorldFns {
  const corridor = trackCorridor(track, 14);
  const W = TW * TILE;
  const H = TH * TILE;
  const onRoad = (x: number, y: number) => corridor.surfaceAt(x, y) === 'asphalt';
  return {
    solid: (x, y) => {
      if (x < 12 || y < 12 || x > W - 12 || y > H - 12) return true;
      // the road wins: water or a cliff inside the drivable width is a bridge or a bank, and a prop that stands in the
      // lane (a lamp, a sign) is drive-through, so nothing can ever trap a kart mid-lane
      if (onRoad(x, y)) return false;
      const t = tileAt(terrain, x, y);
      if (t === WATER || t === CLIFF) return true;
      return !!blocked && blocked(x, y);
    },
    // inside the drivable width the track IS the road: a verge of grass or sand there rides like packed dirt
    surfaceAt: (x, y) => {
      const surface = surfaceOfTile(tileAt(terrain, x, y));
      return (surface === 'grass' || surface === 'sand') && onRoad(x, y) ? 'dirt' : surface;
    },
    nearRoute: (x, y) => !corridor.solid(x, y),
  };
}

// ---------------------------------------------------------------- minimap

/** The route as a flat [x0, y0, x1, y1, ...] list of world px, about every `step` px, branches included after a NaN gap. */
export function routePoints(track: Track, step = 48): number[] {
  const out: number[] = [];
  const line = (p: Track['main']) => {
    const k = Math.max(1, Math.round(step / p.ds));
    for (let i = 0; i < p.n; i += k) out.push(p.xs[i], p.ys[i]);
    out.push(p.xs[p.n - 1], p.ys[p.n - 1]);
  };
  line(track.main);
  for (const b of track.branches) {
    out.push(NaN, NaN);
    line(b.path);
  }
  return out;
}
