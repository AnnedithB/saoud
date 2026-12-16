import { carriage, deckSpan, type Bend, floatingRock, gateArch, lantern, locomotive, parapet, rampartSpan, runeStone, shrine, stairs, stationHouse, viaductPier, wallSpan, waterfall, watchTower, wizardTower } from '../art/masonry';
import type { Anchored, Anim } from '../art/types';
import type { Scenery } from './grown';
import { CORNER_R } from './rail';
import { RAIL_CORNERS, spanRect, type Flight, type Span } from './structures';

/**
 * The one place where the engine meets the masonry kit (src/world/art/masonry.ts): deck, stair, pier, parapet,
 * train and scenery sprites for the structures described in structures.ts and grown.ts.
 */

/** The corners of the line that sit at the ends of a viaduct run: the deck is painted with the train's arc (see art/masonry.ts cornerChar). */
export function bendsOf(s: Span): Bend[] {
  if (s.style !== 'viaduct') return [];
  const r = spanRect(s);
  const half = s.width / 2;
  const out: Bend[] = [];
  const n = RAIL_CORNERS.length;
  for (let i = 0; i < n; i++) {
    const p0 = RAIL_CORNERS[(i + n - 1) % n];
    const p1 = RAIL_CORNERS[i];
    const p2 = RAIL_CORNERS[(i + 1) % n];
    const [x, y] = p1;
    const atEnd = s.dir === 'h' ? Math.abs(y - (r.y0 + r.y1) / 2) < 1 && (Math.abs(x - (r.x0 + half)) < 1 || Math.abs(x - (r.x1 - half)) < 1) : Math.abs(x - (r.x0 + r.x1) / 2) < 1 && (Math.abs(y - (r.y0 + half)) < 1 || Math.abs(y - (r.y1 - half)) < 1);
    if (!atEnd) continue;
    out.push({ px: x - r.x0, py: y - r.y0, d0: [Math.sign(x - p0[0]), Math.sign(y - p0[1])], d1: [Math.sign(p2[0] - x), Math.sign(p2[1] - y)], ox: r.x0, oy: r.y0, r: CORNER_R });
  }
  return out;
}

export const deckSprite = (s: Span): Anchored => (s.style === 'rampart' ? rampartSpan(s.length, s.width, s.rise, s.gaps, s.deco) : deckSpan(s.dir, s.length, s.width, s.style, bendsOf(s)));
export const flightSprite = (f: Flight): Anchored => stairs('up', f.rise, f.width);
export const pierSprite = (s: Span, seed: number): Anchored => viaductPier(s.rise - 8, seed);
export const parapetSprite = (length: number): Anchored => parapet('h', length);
export const carSprite = (heading: number, engine: boolean): Anchored => (engine ? locomotive(heading) : carriage(heading));

const frames4 = (make: (f: number) => Anchored, fps: number): Anim => ({ frames: [0, 1, 2, 3].map(make), fps });

/** A scenery piece as a sprite (or a looping animation) anchored at its foot. */
export function sceneryArt(s: Scenery): Anchored | Anim {
  switch (s.kind) {
    case 'watchTower':
      return watchTower(s.n);
    case 'wizardTower':
      return wizardTower(s.n);
    case 'waterfall':
      return frames4((f) => waterfall(s.n, f), 6);
    case 'runeStone':
      return frames4((f) => runeStone(s.n, f), 3);
    case 'floatingRock':
      return { frames: [0, 1, 2, 3].map((f) => floatingRock(s.n, f)), fps: 2 };
    case 'lantern':
      return { frames: [0, 1, 2, 3].map((f) => lantern(f + s.n)), fps: 4 };
    case 'shrine':
      return shrine(s.n);
    case 'gateArch':
      return gateArch(s.n);
    case 'wallSpan':
      return wallSpan('h', s.n, s.m ?? 24);
    case 'stationHouse':
      return stationHouse(s.name ?? 'Station', s.n);
  }
}
