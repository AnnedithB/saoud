import { kartCentreline, RACE_LOOP, TILE } from './map';
import { FLIGHTS, STATIONS, flightGeom } from './structures';
import { MARKET_AT, RUNE_DOOR, WYRM_CENTRE } from './realm';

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
  | { type: 'pickup'; item: string } // quest collectible
  | { type: 'board'; station: string }; // a platform of the enchanted railway (upper level)

export type Poi = {
  id: string;
  label: string;
  kind: PoiKind;
  /** map icon */
  icon: 'station' | 'wayfinder' | 'fish' | 'race' | 'stone' | 'dragon' | 'castle' | 'egg' | 'blueprint' | 'forest';
  x: number;
  y: number;
  prompt: string;
  action: PoiAction;
  /** hidden from the map until found (collectibles, secret places) */
  secret?: boolean;
  /** discovery radius in px (default 80); the secret places use a small one so only standing at them finds them */
  radius?: number;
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

/**
 * The wyrm: a small dragon that circles above the wizard's hill. `x, y` is the ground point under the centre of its
 * circle (also the discovery point), `rise` the height of its flight above it: it is drawn at (x, y - rise) give or
 * take its orbit (about 48 px across, 15 px deep). Game code that wants to fire an impact frame on it uses this.
 */
export const DRAGON = { id: 'wyrm', x: WYRM_CENTRE.x, y: WYRM_CENTRE.y, rise: WYRM_CENTRE.rise };

/** Where the float lands when fishing from the dock (open lake water in front of the dock end). */
export const FISHING_WATER = { x: t(43), y: t(55) + 4 };

/** Where the stairs of a station meet the ground (map markers and fast travel land here). */
const stairFoot = (stationId: string) => {
  const st = STATIONS.find((x) => x.id === stationId)!;
  const f = FLIGHTS.find((x) => x.span === st.platform)!;
  const g = flightGeom(f);
  return { x: f.x, y: g.link.y1 + 6 };
};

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
  {
    id: 'wyrm',
    label: 'The Sky Wyrm',
    kind: 'fantasy',
    icon: 'dragon',
    x: DRAGON.x,
    y: DRAGON.y,
    prompt: 'LOOK UP',
    action: { type: 'talk', name: 'The wyrm', line: 'A small teal dragon circles the wizard’s hill, round and round. It never lands, and it does not seem to mind being watched.' },
    mapped: true,
    sprite: { kind: 'wyrm' },
  },
  { id: 'rune-circle', label: 'The Rune Circle', kind: 'fantasy', icon: 'stone', x: 1770, y: 252, prompt: 'LOOK', action: { type: 'talk', name: 'Rune circle', line: 'Eight standing stones, lit in turn, round and round. The wizard says the ring keeps the hours. Nobody has checked.' }, mapped: true },
  { id: 'castle-gate', label: 'The Castle Quarter gate', kind: 'fantasy', icon: 'castle', x: 1252, y: 434, prompt: 'LOOK', action: { type: 'talk', name: 'The gate', line: 'The curtain wall runs between two watch towers. Walk straight through the gate, or climb the east tower’s stairs and walk the wall.' }, mapped: true },
  { id: 'market', label: 'The covered market', kind: 'fantasy', icon: 'forest', x: MARKET_AT.x, y: MARKET_AT.y, prompt: 'LOOK', action: { type: 'talk', name: 'Market street', line: 'Striped awnings, lanterns on strings, and a fruit stall that is always open. Nothing here is for sale, but the view is free.' }, mapped: true },
  { id: 'watermill', label: 'The water mill', kind: 'fantasy', icon: 'forest', x: 1858, y: 696, prompt: 'LOOK', action: { type: 'talk', name: 'The mill', line: 'The wheel turns all day on the east river. Listen: that is the weir, just downstream.' }, mapped: true },
  { id: 'windmill', label: 'The windmill', kind: 'fantasy', icon: 'forest', x: 1656, y: 872, prompt: 'LOOK', action: { type: 'talk', name: 'The windmill', line: 'The scarecrows keep the downs fields, and the windmill keeps the scarecrows company.' }, mapped: true },
  { id: 'sailboat-pier', label: 'The sailboat pier', kind: 'fantasy', icon: 'forest', x: 1248, y: 1176, prompt: 'LOOK', action: { type: 'talk', name: 'The pier', line: 'Three little boats are moored here. They are for looking at, not for borrowing.' }, mapped: true },
  // Hidden places: set `secret` so a map can hide them until they are found (the discovery itself is the reward).
  // Hidden places: `secret` so a map can hide them until they are found, `radius` so only standing there finds them
  // (the discovery itself is the reward).
  {
    id: 'secret-door',
    label: 'The hidden rune door',
    kind: 'fantasy',
    icon: 'stone',
    x: RUNE_DOOR.x + 8,
    y: RUNE_DOOR.y + 16,
    prompt: 'LISTEN',
    action: { type: 'talk', name: 'Rune door', line: 'Teal runes glow in the cliff, far from any path. The door hums when you stand near it, and stays shut.' },
    secret: true,
    radius: 28,
    mapped: true,
  },
  {
    id: 'secret-nook',
    label: 'The watchman’s nook',
    kind: 'fantasy',
    icon: 'castle',
    x: 1656,
    y: 428,
    prompt: 'LOOK',
    action: { type: 'talk', name: 'The nook', line: 'A small chest behind the east tower’s parapet. Whoever kept watch here left it shut, and left a good view.' },
    secret: true,
    radius: 10,
    mapped: true,
  },
  // The enchanted railway: one POI per station. The prompt appears on the platform (upper level) while the train stands in.
  ...STATIONS.map(
    (st): Poi => ({
      id: `station-${st.id}`,
      label: `${st.name} station`,
      kind: 'activity',
      icon: 'station',
      x: stairFoot(st.id).x,
      y: stairFoot(st.id).y,
      prompt: 'BOARD',
      action: { type: 'board', station: st.id },
      mapped: true,
    }),
  ),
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
