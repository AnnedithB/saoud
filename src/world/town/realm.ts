import { ROADS_NEW, spline, TILE, type PropPlacement } from './map';
import type { BuildingSpec } from '../art/buildings';
import type { Scenery } from './grown';

/**
 * The grown world, part two (iteration 8b): the districts that make the town feel lived in. Only data; the
 * engine reads it through grown.ts (SCENERY, HOUSES, GROWN_PROPS). Art kinds live in art/realm.ts and masonry.ts.
 *
 *  - Wizard Hill: a rune circle, rune stones, floating rocks, fireflies, crystals, the wyrm and a hidden rune door.
 *  - Castle Quarter: braziers at the gate.
 *  - Market street: covered stalls along the north-east road, festival lanterns across it.
 *  - Lantern Quarter: strings of lanterns, rune stones, braziers, a canal with plank footbridges (terrain in map.ts).
 *  - South shore: a second pier with sailboats.
 *  - Mills: the water mill on the east river with its weir, the windmill in the downs fields, scarecrows.
 *
 * Animated kinds get no collision of their own; solid ones are `block`s sized to the base.
 */

const t = (n: number) => Math.round(n * TILE);
const S = (kind: string, x: number, y: number, arg?: string): PropPlacement => ({ kind, x, y, arg, solid: true });
const F = (kind: string, x: number, y: number, arg?: string): PropPlacement => ({ kind, x, y, arg });
/** An animated prop with an invisible block of width `w` under it. */
const A = (kind: string, x: number, y: number, arg: string | undefined, w: number): PropPlacement[] => [F(kind, x, y, arg), S('block', x, y, String(w))];

// ---------------------------------------------------------------- the wyrm and the secrets

/** The wyrm circles above this ground point (world px); `rise` is the height of its circle above the ground. */
export const WYRM_CENTRE = { x: 1908, y: 224, rise: 66 };
/** The rune door in the east cliff of the wizard's hill, on the beach strip nobody has a reason to walk (its feet). */
export const RUNE_DOOR = { x: 1972, y: 216 };

// ---------------------------------------------------------------- market street

/** Ground y of the north edge of the market road at tile x (the road is the north-east road, 2 tiles wide). */
const marketRoad = (() => {
  const s = spline(ROADS_NEW[1].pts, false);
  return (tx: number) => {
    let best = s[0];
    for (const p of s) if (Math.abs(p[0] - tx) < Math.abs(best[0] - tx)) best = p;
    return best[1];
  };
})();
/** A point on the market street's road (world px), for its map entry. */
export const MARKET_AT = { x: t(104.4), y: t(marketRoad(104.4)) };
/** Feet y for a stall whose centre is at tile x: clear of the road's north edge along the whole 58 px front. */
const stallFeet = (tx: number) => {
  let top = Infinity;
  for (let dx = -1.9; dx <= 1.9; dx += 0.3) top = Math.min(top, marketRoad(tx + dx) - 1);
  return Math.round(t(top) - 10);
};
const STALLS: { x: number; arg: string }[] = [
  { x: 100, arg: '4,I,0' },
  { x: 104.75, arg: '9,I,1' },
  { x: 94.2, arg: 'U,I,2' },
];

// ---------------------------------------------------------------- data

export const REALM_HOUSES: (BuildingSpec & { x: number; y: number })[] = [
  // the water mill, on the west bank of the east river
  { x: 1860, y: 660, w: 64, roof: 'plank', wall: 'timber', chimney: true, sign: 'MILL', seed: 41, look: 'workshop' },
];

export const REALM_SCENERY: Scenery[] = [
  // Wizard Hill
  { kind: 'runeStone', x: 1764, y: 126, n: 6, solid: { hw: 8, d: 8 } },
  { kind: 'runeStone', x: 1900, y: 118, n: 7, solid: { hw: 8, d: 8 } },
  { kind: 'runeStone', x: 1906, y: 262, n: 8, solid: { hw: 8, d: 8 } },
  { kind: 'floatingRock', x: 1736, y: 92, n: 3 },
  { kind: 'floatingRock', x: 1932, y: 96, n: 4 },
  { kind: 'floatingRock', x: 1872, y: 52, n: 5 },
  // the weir on the east river, below the water mill
  { kind: 'waterfall', x: 1944, y: 596, n: 18 },
  // Lantern Quarter
  { kind: 'runeStone', x: 1900, y: 1250, n: 10, solid: { hw: 8, d: 8 } },
  { kind: 'runeStone', x: 1716, y: 1118, n: 11, solid: { hw: 8, d: 8 } },
];

export const REALM_PROPS: PropPlacement[] = [
  // ---- Wizard Hill: the rune circle before the tower, fireflies, crystals, a hidden rune door in the cliff.
  F('runeCircle', 1770, 246),
  ...A('crystal', 1730, 196, 'c', 10),
  ...A('crystal', 1930, 214, 'V', 10),
  ...A('crystal', 1796, 112, 'J', 10),
  ...A('crystal', 1700, 300, '6', 10),
  F('wisp', 1788, 168, '6'),
  F('wisp', 1884, 150, 'J'),
  F('wisp', 1742, 214, 'V'),
  F('wisp', 1920, 176, '6'),
  F('wisp', 1808, 128, 'c'),
  F('wisp', 1884, 278, '6'),
  F('wisp', 1714, 140, 'J'),
  F('wisp', 1950, 296, '6'),
  F('wisp', 1898, 336, 'V'),
  F('wisp', 1962, 262, 'J'),
  F('runeDoor', RUNE_DOOR.x, RUNE_DOOR.y),
  S('block', RUNE_DOOR.x, RUNE_DOOR.y, '22'),

  // ---- Castle Quarter: braziers either side of the gate's north mouth (south of the wall the railway's viaduct hides the ground).
  ...A('brazier', 1250, 346, undefined, 10),
  ...A('brazier', 1300, 346, undefined, 10),

  // ---- Market street: covered stalls on the north side, lantern strings across the road, goods on the south side.
  ...STALLS.map((s) => S('coveredStall', t(s.x), stallFeet(s.x), s.arg)),
  F('lanternString', t(102.4), t(marketRoad(102.4) + 2.1), '68'),
  S('barrel', t(100.2), t(marketRoad(100.2) + 2.6)),
  S('crateStack', t(103.6), t(marketRoad(103.6) + 2.8)),
  S('sacks', t(105.6), t(marketRoad(105.6) + 2.7)),

  // ---- Lantern Quarter: strings of lanterns across the gaps between the houses, braziers on the square.
  F('lanternString', 1726, 1146, '68'),
  F('lanternString', 1726, 1258, '68'),
  ...A('brazier', 1700, 1226, undefined, 10),
  ...A('brazier', 1772, 1226, undefined, 10),
  F('pennant', 1596, 1190, '5,3'),
  F('pennant', 1834, 1160, '9,5'),

  // ---- South shore: sailboats at the second pier, lamps at its head.
  F('sailboat', t(73), t(74.6), '4'),
  F('sailboat', t(81), t(75.2), '9'),
  F('sailboat', t(75.4), t(79), '5'),
  S('lamp', t(76) + 2, t(69.4)),
  S('lamp', t(78) - 2, t(69.4)),
  S('bollard', t(77) + 8, t(69.8)),

  // ---- Mills: the wheel in the stream, the windmill in the downs fields and the scarecrows that mind them.
  ...A('millWheel', 1906, 680, undefined, 24),
  S('barrel', 1884, 702),
  ...A('windmill', 1656, 842, undefined, 34),
  S('scarecrow', 1690, 786),
  S('scarecrow', 1606, 726),
  S('haystack', 1722, 846),
  S('haystack', 1590, 850),
];
