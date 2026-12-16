/**
 * Raised structures (iteration 8): stone bridges / walkways you can cross above and pass below, and the viaduct
 * of the enchanted railway with its station platforms. Pure data (no DOM, no art imports), shared by the
 * navigation grid (nav.ts), the railway (rail.ts), the engine and the tests.
 *
 * Projection. The camera looks at the town from the south and above, so a point that is `rise` px above the
 * ground at (x, y) is drawn at screen (x, y - rise). Everything on the upper level is therefore described in
 * SCREEN coordinates, and the rect of a span is exactly where its walkable surface is drawn: a character on a deck
 * has world coordinates equal to its drawn position. The ground that lies UNDER a span is the same rect moved down
 * by `rise`. Spans are drawn after everything on the ground whose y is smaller than the span's sort key (its south
 * edge + rise), and before characters standing on it.
 *
 * Every span and flight is aligned to the 8 px collision cell.
 */

export const RISE_VIADUCT = 44;
export const RISE_BRIDGE = 40;
export const TRACK_W = 24;
export const DECK_W = 32;

export type SpanKind = 'viaduct' | 'platform' | 'bridge';
/** 'rampart' is a solid wall or tower: a stone face right down to the ground (see Span.solid). */
export type DeckStyle = 'viaduct' | 'stone' | 'timber' | 'rampart';

/** Painted details on the surface of a deck (art only, see masonry.ts rampartSpan / deckSpan). */
export type SpanDeco = 'tower' | 'gate' | 'nook' | 'balcony';

export type Span = {
  id: string;
  kind: SpanKind;
  style: DeckStyle;
  dir: 'h' | 'v';
  /** top-left of the walkable surface (screen px) */
  x: number;
  y: number;
  /** extent along the span, and across it */
  length: number;
  width: number;
  rise: number;
  /** only platforms and bridges can be walked on */
  walkable: boolean;
  /**
   * A wall or tower: its ground footprint is solid (blocked on the ground layer) except inside `gaps`, it has no
   * piers, and its stone face reaches the ground. Gaps are the gates and tunnels: where the hero walks UNDER the deck.
   */
  solid?: boolean;
  /** passages through a solid span, as [from, to] offsets along its length (px, multiples of 8) */
  gaps?: readonly (readonly [number, number])[];
  /** no piers (balconies, towers, walls): default is piers every 48 px for everything that is not `solid` */
  piers?: boolean;
  deco?: SpanDeco;
  /** cells on the surface that cannot be walked on (a chest, a banner pole), absolute screen px */
  holes?: readonly Rect[];
};

/** A stone flight that comes down from the south edge of a span: the only way on or off the upper level. */
export type Flight = {
  id: string;
  span: string;
  /** centre x of the flight, and the y of its top (the span's south edge) */
  x: number;
  top: number;
  rise: number;
  width: number;
};

export type Rect = { x0: number; y0: number; x1: number; y1: number };

export const spanRect = (s: Span): Rect => ({ x0: s.x, y0: s.y, x1: s.x + (s.dir === 'h' ? s.length : s.width), y1: s.y + (s.dir === 'h' ? s.width : s.length) });
/** Ground under the span. */
export const spanGround = (s: Span): Rect => {
  const r = spanRect(s);
  return { x0: r.x0, y0: r.y0 + s.rise, x1: r.x1, y1: r.y1 + s.rise };
};
/** y-sort key: the span's south edge on the ground. */
export const spanKey = (s: Span) => spanRect(s).y1 + s.rise;

/** Stairs as the art draws them: `n` steps of 5 px tread, climbing `rise` px; the screen length is run + rise. */
export function flightGeom(f: Flight) {
  const n = Math.max(2, Math.round(f.rise / 4));
  const run = n * 5;
  const H = run + f.rise;
  const Hc = Math.floor(H / 8) * 8; // walkable length in whole cells
  const x0 = f.x - f.width / 2;
  const x1 = f.x + f.width / 2;
  return {
    n,
    run,
    H,
    /** the walkable rect, in screen px (upper level) */
    deck: { x0, y0: f.top, x1, y1: f.top + Hc } as Rect,
    /** the bottom two cells: the link between the levels */
    link: { x0, y0: f.top + Hc - 16, x1, y1: f.top + Hc } as Rect,
    /** the ground the flight stands on (blocked, except the link rows) */
    ground: { x0, y0: Math.ceil((f.top + f.rise) / 8) * 8, x1, y1: f.top + Hc - 16 } as Rect,
    /** y where the sprite's foot (art anchor) stands */
    footY: f.top + H,
  };
}

// ---------------------------------------------------------------- the railway

export const TOP_Y = 452;
export const EAST_Y = 964;
export const BOT_Y = 1316;
export const LEFT_X = 20;
export const RIGHT1_X = 1556;
export const RIGHT2_X = 1852;

/** Corners of the line (screen px, track centre), clockwise: east along the top, south, west along the bottom. */
export const RAIL_CORNERS: readonly (readonly [number, number])[] = [
  [LEFT_X, TOP_Y],
  [RIGHT1_X, TOP_Y],
  [RIGHT1_X, EAST_Y],
  [RIGHT2_X, EAST_Y],
  [RIGHT2_X, BOT_Y],
  [LEFT_X, BOT_Y],
];

const h = TRACK_W / 2;
const viaduct = (id: string, dir: 'h' | 'v', x: number, y: number, length: number): Span => ({ id, kind: 'viaduct', style: 'viaduct', dir, x, y, length, width: TRACK_W, rise: RISE_VIADUCT, walkable: false });
const platform = (id: string, dir: 'h' | 'v', x: number, y: number, length: number): Span => ({ id, kind: 'platform', style: 'stone', dir, x, y, length, width: DECK_W, rise: RISE_VIADUCT, walkable: true });
const bridge = (id: string, x: number, y: number, length: number): Span => ({ id, kind: 'bridge', style: 'stone', dir: 'h', x, y, length, width: DECK_W, rise: RISE_BRIDGE, walkable: true });

/** A solid wall or tower: a stone walk-way on top (reached by flights), a plain face to the ground, gates as `gaps`. */
const rampart = (id: string, x: number, y: number, length: number, width: number, extra: Partial<Span> = {}): Span => ({ id, kind: 'bridge', style: 'rampart', dir: 'h', x, y, length, width, rise: RISE_BRIDGE, walkable: true, solid: true, piers: false, ...extra });

export type Station = {
  id: string;
  name: string;
  platform: string;
  /** boarding point on the platform (screen px = upper-level world px) */
  at: { x: number; y: number };
  /** the point on the line (track centre) the train stops at */
  stop: { x: number; y: number };
  /** where the station house stands on the ground */
  house: { x: number; y: number };
};

const PLAT_LEN = 144;
const stationOf = (id: string, name: string, p: Span, fl: Flight, stop: { x: number; y: number }, house: { x: number; y: number }): Station => ({
  id,
  name,
  platform: p.id,
  at: p.dir === 'h' ? { x: p.x + p.length / 2, y: p.y + 16 } : { x: p.x + 16, y: p.y + p.length / 2 },
  stop,
  house,
});

const P1 = platform('plat-square', 'h', 584, TOP_Y + h, PLAT_LEN); // y 464..496
const P2 = platform('plat-castle', 'h', 1016, TOP_Y + h, PLAT_LEN);
const P3 = platform('plat-quarter', 'v', RIGHT1_X - h - DECK_W, 576, 144); // x 1512..1544, y 576..720
const P4 = platform('plat-lantern', 'h', 1560, BOT_Y + h, PLAT_LEN);

const flightOf = (id: string, p: Span, x: number): Flight => {
  const r = spanRect(p);
  return { id, span: p.id, x, top: r.y1, rise: p.rise, width: DECK_W };
};
const F1 = flightOf('stair-square', P1, 656);
const F2 = flightOf('stair-castle', P2, 1088);
const F3 = flightOf('stair-quarter', P3, RIGHT1_X - h - DECK_W / 2);
const F4 = flightOf('stair-lantern', P4, 1632);

export const STATIONS: Station[] = [
  stationOf('square', 'Town Square', P1, F1, { x: 656, y: TOP_Y }, { x: 596, y: 566 }),
  stationOf('castle', 'Castle Foot', P2, F2, { x: 1088, y: TOP_Y }, { x: 1124, y: 616 }),
  stationOf('quarter', 'Project Quarter', P3, F3, { x: RIGHT1_X, y: 648 }, { x: 1446, y: 874 }),
  stationOf('lantern', 'Lantern Quarter', P4, F4, { x: 1632, y: BOT_Y }, { x: 1550, y: 1456 }),
];

// ---------------------------------------------------------------- bridges over roads

/**
 * Four stone walkways, each carrying a road underneath, with a flight at either end (see BRIDGE_NOTES).
 * Decks sit 40 px up; the ground under them stays open (only the pier feet and the flights block).
 */
export const B1 = bridge('bridge-wizard', 1704, 320, 192); // over the road at the foot of the wizard's hill
export const B2 = bridge('bridge-downs', 1704, 440, 192); // over the link road of the downs
export const B3 = bridge('bridge-lantern', 1688, 896, 176); // over the road into the Lantern Quarter
export const B4 = bridge('bridge-mill', 1728, 744, 160); // over the downs road south of the shrine (and the mill lane's loop)

// ---------------------------------------------------------------- the Castle Quarter

/**
 * A curtain wall south of the castle hill with a gate where the south lane comes in, and a watch tower at either end.
 * Wall, gate, towers and nook are one walk-way at one height. The only flight is at the east tower (see FLIGHTS). The
 * ground footprint of the wall is y 416..448.
 */
export const CQ_WALL = rampart('cq-wall', 1184, 376, 424, 32, { gaps: [[32, 104]] });
export const CQ_TOWER_W = rampart('cq-tower-w', 1144, 376, 40, 32, { deco: 'tower' });
export const CQ_TOWER_E = rampart('cq-tower-e', 1608, 376, 40, 32, { deco: 'tower' });
/** The east tower's lookout nook: a stub of floor behind the east parapet, reached from the tower top only. */
export const CQ_NOOK = rampart('cq-nook', 1648, 376, 32, 24, { deco: 'nook', holes: [{ x0: 1664, y0: 376, x1: 1680, y1: 392 }] });

// ---------------------------------------------------------------- the Lantern Quarter's gate wall

/** The district wall with the gate the road into the quarter runs through. Ground footprint y 1072..1096; one flight at its west end. */
export const LQ_WALL = rampart('lq-wall', 1568, 1032, 264, 24, { gaps: [[176, 232]] });

// ---------------------------------------------------------------- the Wizard's Hill

/** A timber balcony on the wizard's tower, 48 px up, reached by a long flight from the hilltop. */
export const WIZ_BALCONY: Span = { id: 'wiz-balcony', kind: 'platform', style: 'timber', dir: 'h', x: 1800, y: 136, length: 64, width: 32, rise: 48, walkable: true, piers: false, deco: 'balcony' };

export const SPANS: Span[] = [
  // the line (not walkable)
  viaduct('line-top', 'h', LEFT_X - h, TOP_Y - h, RIGHT1_X + h - (LEFT_X - h)),
  viaduct('line-right', 'v', RIGHT1_X - h, TOP_Y - h, EAST_Y + h - (TOP_Y - h)),
  viaduct('line-east', 'h', RIGHT1_X - h, EAST_Y - h, RIGHT2_X + h - (RIGHT1_X - h)),
  viaduct('line-right2', 'v', RIGHT2_X - h, EAST_Y - h, BOT_Y + h - (EAST_Y - h)),
  viaduct('line-bottom', 'h', LEFT_X - h, BOT_Y - h, RIGHT2_X + h - (LEFT_X - h)),
  viaduct('line-left', 'v', LEFT_X - h, TOP_Y - h, BOT_Y + h - (TOP_Y - h)),
  P1,
  P2,
  P3,
  P4,
  B1,
  B2,
  B3,
  B4,
  CQ_WALL,
  CQ_TOWER_W,
  CQ_TOWER_E,
  CQ_NOOK,
  LQ_WALL,
  WIZ_BALCONY,
];

export const FLIGHTS: Flight[] = [
  F1,
  F2,
  F3,
  F4,
  // bridges: one flight at each end, both coming down the south face
  { id: 'stair-wizard-w', span: B1.id, x: 1728, top: 352, rise: RISE_BRIDGE, width: DECK_W },
  { id: 'stair-wizard-e', span: B1.id, x: 1872, top: 352, rise: RISE_BRIDGE, width: DECK_W },
  { id: 'stair-downs-w', span: B2.id, x: 1728, top: 472, rise: RISE_BRIDGE, width: DECK_W },
  { id: 'stair-downs-e', span: B2.id, x: 1872, top: 472, rise: RISE_BRIDGE, width: DECK_W },
  { id: 'stair-lantern-w', span: B3.id, x: 1712, top: 928, rise: RISE_BRIDGE, width: DECK_W },
  { id: 'stair-lantern-e', span: B3.id, x: 1840, top: 928, rise: RISE_BRIDGE, width: DECK_W },
  { id: 'stair-mill-w', span: B4.id, x: 1752, top: 776, rise: RISE_BRIDGE, width: DECK_W },
  { id: 'stair-mill-e', span: B4.id, x: 1872, top: 776, rise: RISE_BRIDGE, width: DECK_W },
  // the castle quarter: one flight at the east tower. It stands east of the viaduct's corner on purpose: further west the
  // viaduct's deck would be drawn over the stairs.
  { id: 'stair-cq-e', span: CQ_TOWER_E.id, x: 1632, top: 408, rise: RISE_BRIDGE, width: DECK_W },
  // the Lantern Quarter's gate wall, at its west end (the east end is hemmed in by the houses and the viaduct)
  { id: 'stair-lq-w', span: LQ_WALL.id, x: 1600, top: 1056, rise: RISE_BRIDGE, width: DECK_W },
  // the wizard's balcony
  { id: 'stair-wiz', span: WIZ_BALCONY.id, x: 1832, top: 168, rise: 48, width: DECK_W },
];

export const spanById = (id: string) => SPANS.find((s) => s.id === id)!;

/** Pier candidates under a span: every 48 px along it (the arch rhythm of the deck art), at the span's ground edge. */
export function pierSpots(s: Span): { x: number; y: number }[] {
  const r = spanRect(s);
  const out: { x: number; y: number }[] = [];
  if (s.dir === 'h') {
    for (let x = r.x0 + 48; x < r.x1 - 8; x += 48) out.push({ x, y: r.y1 + s.rise });
  } else {
    const cx = (r.x0 + r.x1) / 2;
    for (let y = r.y0 + 48; y < r.y1 - 8; y += 48) out.push({ x: cx, y: y + s.rise });
  }
  return out;
}

/** Areas that must stay free of props, trees and flora: the ground at the foot of every flight. */
export function clearZones(): Rect[] {
  const out: Rect[] = [];
  for (const f of FLIGHTS) {
    const g = flightGeom(f);
    out.push({ x0: g.deck.x0 - 12, y0: g.ground.y0 - 4, x1: g.deck.x1 + 12, y1: g.deck.y1 + 24 });
  }
  for (const st of STATIONS) out.push({ x0: st.house.x - 44, y0: st.house.y - 14, x1: st.house.x + 44, y1: st.house.y + 8 });
  return out;
}

const FACE = 18;
/** A thing standing on the ground at (x, y) that a span would hide for good (it is drawn behind the deck), or that blocks a flight. */
export function coveredByStructure(x: number, y: number): boolean {
  for (const s of SPANS) {
    const r = spanRect(s);
    if (x >= r.x0 - 2 && x < r.x1 + 2 && y >= r.y0 && y <= r.y1 + (s.solid ? s.rise : FACE) && y < spanKey(s)) return true;
  }
  for (const z of clearZones()) if (x >= z.x0 && x < z.x1 && y >= z.y0 && y < z.y1) return true;
  return false;
}
