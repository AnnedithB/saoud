import type { BuildingSpec } from '../art/buildings';
import { TILE, type PropPlacement } from './map';
import { STATIONS } from './structures';
import { REALM_HOUSES, REALM_PROPS, REALM_SCENERY } from './realm';

/**
 * The grown world (iteration 8): the Lantern Quarter, the east downs, the wizard's hill and the south shore.
 * Only data. Decorative buildings carry no portfolio content; scenery kinds map to src/world/art/masonry.ts.
 */

const t = (n: number) => Math.round(n * TILE);

/** Houses of the Lantern Quarter (no door action: they are scenery with collision). */
export const HOUSES: (BuildingSpec & { x: number; y: number })[] = [
  { x: 1656, y: 1152, w: 72, roof: 'thatch', wall: 'cream', chimney: true, sign: 'BAKERY', seed: 31, look: 'home' },
  { x: 1796, y: 1150, w: 56, roof: 'terracotta', wall: 'plaster', sign: 'LAMPS', seed: 33, look: 'office' },
  { x: 1648, y: 1264, w: 64, roof: 'teal', wall: 'stone', sign: 'FERRY', seed: 35, look: 'library' },
  { x: 1800, y: 1262, w: 56, roof: 'plank', wall: 'timber', chimney: true, seed: 37, look: 'studio' },
  ...REALM_HOUSES,
];

export type Scenery = {
  kind: 'watchTower' | 'wizardTower' | 'waterfall' | 'runeStone' | 'floatingRock' | 'lantern' | 'shrine' | 'gateArch' | 'wallSpan' | 'stationHouse';
  x: number;
  y: number;
  /** kind-specific number: seed, opening width, wall length, fall height */
  n: number;
  /** wall height / station name */
  m?: number;
  name?: string;
  /** collision base (world px): half width, depth; none = walk-through */
  solid?: { hw: number; d: number };
};

export const SCENERY: Scenery[] = [
  { kind: 'wizardTower', x: t(114.5), y: t(11.4), n: 3, solid: { hw: 22, d: 12 } },
  { kind: 'waterfall', x: t(119.6), y: t(21.8), n: 40, solid: { hw: 12, d: 8 } },
  { kind: 'runeStone', x: t(100.4), y: t(35.6), n: 5, solid: { hw: 8, d: 8 } },
  { kind: 'shrine', x: 1700, y: 822, n: 2, solid: { hw: 8, d: 6 } },
  { kind: 'watchTower', x: t(119.2), y: t(52), n: 4, solid: { hw: 20, d: 12 } },
  { kind: 'floatingRock', x: t(101.8), y: t(8.6), n: 2 },
  // (the district gate and its wall are the rampart `lq-wall` in structures.ts)
  // lanterns around the district plaza and along the platforms' stairs
  { kind: 'lantern', x: 1676, y: 1200, n: 0 },
  { kind: 'lantern', x: 1796, y: 1200, n: 1 },
  { kind: 'lantern', x: 1676, y: 1238, n: 2 },
  { kind: 'lantern', x: 1796, y: 1238, n: 3 },
  { kind: 'lantern', x: 1686, y: 1112, n: 1 },
  ...REALM_SCENERY,
  ...STATIONS.map((s, i): Scenery => ({ kind: 'stationHouse', x: s.house.x, y: s.house.y, n: 11 + i, name: s.name, solid: { hw: 38, d: 10 } })),
];

/** Props placed by hand in the grown world (kinds from art/props.ts, fantasy.ts, nature.ts). */
export const GROWN_PROPS: PropPlacement[] = [
  { kind: 'well', x: 1736, y: 1218, solid: true },
  { kind: 'bench', x: 1700, y: 1180, solid: true },
  { kind: 'bench', x: 1774, y: 1180, solid: true },
  { kind: 'planter', x: 1702, y: 1250, arg: 'P', solid: true },
  { kind: 'planter', x: 1772, y: 1250, arg: '4', solid: true },
  { kind: 'stall', x: 1850 - 40, y: 1206, arg: 'U,I', solid: true },
  { kind: 'barrel', x: 1626, y: 1186, solid: true },
  { kind: 'crateStack', x: 1618, y: 1216, solid: true },
  { kind: 'signpost', x: 1822, y: 1112, arg: 'DISTRICT', solid: true },
  { kind: 'signpost', x: 1488, y: 690, arg: 'DOWNS', solid: true },
  { kind: 'haystack', x: 1690, y: 690, solid: true },
  { kind: 'scarecrow', x: 1640, y: 740, solid: true },
  { kind: 'haystack', x: 1930, y: 520, solid: true },
  { kind: 'cart', x: 330, y: 1424, solid: true },
  { kind: 'scarecrow', x: 800, y: 1440, solid: true },
  { kind: 'haystack', x: 1260, y: 1436, solid: true },
  { kind: 'bench', x: 1560, y: 1300, solid: true },
  ...REALM_PROPS,
];
