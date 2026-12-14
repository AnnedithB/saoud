import { kartCentreline, RACE_LOOP, TILE } from './map';

/**
 * Points of interest beyond the portfolio locations: activities, fantasy landmarks, quest items.
 * One source for the world, the full map, the minimap and the quests.
 * Coordinates are world px (feet / interaction point). The world-layout agent repositions these
 * when the town is re-laid out; ids and actions are stable.
 */

export type PoiKind = 'map' | 'activity' | 'fantasy' | 'quest-item';

export type PoiAction =
  | { type: 'map' } // open the world map (the Wayfinder)
  | { type: 'fish' } // start fishing
  | { type: 'race' } // start the race
  | { type: 'stone' } // the Runner's Stone (Urdu quote panel)
  | { type: 'talk'; line: string; name: string } // flavour / hint
  | { type: 'pickup'; item: string }; // quest collectible

export type Poi = {
  id: string;
  label: string;
  kind: PoiKind;
  /** map icon */
  icon: 'wayfinder' | 'fish' | 'race' | 'stone' | 'dragon' | 'castle' | 'egg' | 'blueprint' | 'forest';
  x: number;
  y: number;
  prompt: string;
  action: PoiAction;
  /** hidden from the map until found (collectibles) */
  secret?: boolean;
  /** show on the map/minimap at all (collectibles are not mapped) */
  mapped?: boolean;
  /** what stands here (art/fantasy.ts kind); drawn y-sorted with a solid base of width `solid` */
  sprite?: { kind: string; arg?: string; dy?: number; solid?: number };
};

const t = (n: number) => Math.round(n * TILE);

/** Meadow race: [start/finish arch, ...checkpoint flags in order]. A dirt loop in the south-east meadow (map.ts RACE_LOOP). */
export const RACE_TRACK: readonly { x: number; y: number }[] = [RACE_LOOP[0], RACE_LOOP[2], RACE_LOOP[4], RACE_LOOP[6], RACE_LOOP[7]].map(([x, y]) => ({ x: t(x), y: t(y) }));

/** Kart circuit: the ordered centreline loop (world px, clockwise), first point on the start/finish line. */
export const KART_TRACK: { x: number; y: number }[] = (() => {
  const c = kartCentreline();
  const total = c[c.length - 1].s + Math.hypot(c[0].x - c[c.length - 1].x, c[0].y - c[c.length - 1].y);
  const n = 16;
  const out: { x: number; y: number }[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = (total * i) / n;
    while (j < c.length - 1 && c[j + 1].s <= s) j++;
    out.push({ x: Math.round(c[j].x), y: Math.round(c[j].y) });
  }
  return out;
})();

/** Where the float lands when fishing from the dock (open lake water in front of the dock end). */
export const FISHING_WATER = { x: t(43), y: t(55) + 4 };

export const POIS: Poi[] = [
  { id: 'wayfinder', label: 'The Wayfinder', kind: 'map', icon: 'wayfinder', x: t(52) + 4, y: t(41) + 4, prompt: 'READ THE MAP', action: { type: 'map' }, mapped: true, sprite: { kind: 'wayfinder', dy: -10, solid: 24 } },
  { id: 'fishing', label: 'Fishing dock', kind: 'activity', icon: 'fish', x: t(43), y: t(52) + 6, prompt: 'FISH', action: { type: 'fish' }, mapped: true },
  { id: 'race', label: 'Meadow race', kind: 'activity', icon: 'race', x: RACE_TRACK[0].x, y: RACE_TRACK[0].y, prompt: 'RACE', action: { type: 'race' }, mapped: true, sprite: { kind: 'raceArch', arg: 'START', dy: -2 } },
  { id: 'karts', label: 'Kart circuit', kind: 'activity', icon: 'race', x: t(14), y: t(51) + 2, prompt: 'KART RACE', action: { type: 'race' }, mapped: true, sprite: { kind: 'raceArch', arg: 'KARTS', dy: -2 } },
  { id: 'stone', label: "The Runner's Stone", kind: 'fantasy', icon: 'stone', x: t(13.5), y: t(12.4), prompt: 'READ', action: { type: 'stone' }, mapped: true, sprite: { kind: 'runnerStone', dy: -10, solid: 20 } },
  {
    id: 'roost',
    label: "Dragon's roost",
    kind: 'fantasy',
    icon: 'dragon',
    x: t(90.5),
    y: t(10.5),
    prompt: 'TALK',
    action: { type: 'talk', name: 'Ember the dragon', line: 'Hello, small knight. I lost an egg in the enchanted wood. If you find it, we can race together.' },
    mapped: true,
    sprite: { kind: 'dragonPerched', dy: -14, solid: 40 },
  },
  // Quest collectibles (not on the map).
  { id: 'egg', label: 'Dragon egg', kind: 'quest-item', icon: 'egg', x: t(6.5), y: t(10.4), prompt: 'PICK UP', action: { type: 'pickup', item: 'egg' }, secret: true },
  ...(['belle', 'justjobs', 'holiday-upsell', 'fileconverter', 'autest', 'prismix'] as const).map(
    (slug, i): Poi => ({
      id: `blueprint-${slug}`,
      label: 'Blueprint',
      kind: 'quest-item',
      icon: 'blueprint',
      x: [t(64.6), t(77.8), t(88.4), t(61.6), t(84.6), t(91.6)][i],
      y: [t(37.2), t(42.2), t(33.4), t(49.2), t(44.6), t(45.8)][i],
      prompt: 'PICK UP',
      action: { type: 'pickup', item: `blueprint-${slug}` },
      secret: true,
    }),
  ),
];
