import { T, TH, TILE, TW } from './map';
import { FLIGHTS, SPANS, flightGeom, pierSpots, spanById, spanGround, spanRect, type Flight, type Rect, type Span } from './structures';
import { astarLayers } from './astar';

/**
 * Two walkable levels. Layer 0 is the ground (terrain + solid things); layer 1 is everything raised: platforms,
 * bridge decks and the flights of stairs that reach them. The same 8 px cells serve both levels.
 *
 *  - A cell can be open on both levels only (a) under a deck, where the ground really is open and the deck is
 *    far above it, or (b) in a LINK cell: the two bottom rows of a flight, the one place where the level changes.
 *  - A flight is solid ground on layer 0 (except its link rows) and a corridor on layer 1.
 *  - Pure data and arithmetic: no DOM, so the unit tests run in node. The engine adds the real sprite
 *    footprints (`block`) before the piers are laid out.
 */

export const CELL = 8;
export const GW = (TW * TILE) / CELL;
export const GH = (TH * TILE) / CELL;
const N = GW * GH;

export type Nav = {
  /** open[0] ground, open[1] upper level (1 = walkable) */
  open: [Uint8Array, Uint8Array];
  /** 1 = this cell is a link between the levels */
  link: Uint8Array;
  /** 1 = a thing stands here on the ground (props, buildings, pier feet, flights) */
  solid: Uint8Array;
  /** pier feet laid out by `placePiers` (spans index -> list) */
  piers: { span: string; x: number; y: number }[];
};

const cellsOf = (r: Rect, inside: boolean) => {
  // inside: only cells that lie wholly in the rect; otherwise every cell it touches
  const x0 = inside ? Math.ceil(r.x0 / CELL) : Math.floor(r.x0 / CELL);
  const y0 = inside ? Math.ceil(r.y0 / CELL) : Math.floor(r.y0 / CELL);
  const x1 = inside ? Math.floor(r.x1 / CELL) - 1 : Math.ceil(r.x1 / CELL) - 1;
  const y1 = inside ? Math.floor(r.y1 / CELL) - 1 : Math.ceil(r.y1 / CELL) - 1;
  return { x0: Math.max(0, x0), y0: Math.max(0, y0), x1: Math.min(GW - 1, x1), y1: Math.min(GH - 1, y1) };
};

function fill(a: Uint8Array, r: Rect, v: number, inside: boolean) {
  const c = cellsOf(r, inside);
  for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) a[y * GW + x] = v;
}

/** The ground rects a solid span (wall, tower) fills: its footprint with the gate gaps cut out. */
export function solidParts(s: Span): Rect[] {
  if (!s.solid) return [];
  const g = spanGround(s);
  const horiz = s.dir === 'h';
  const a0 = horiz ? g.x0 : g.y0;
  const a1 = horiz ? g.x1 : g.y1;
  const cuts = [...(s.gaps ?? [])].sort((p, q) => p[0] - q[0]);
  const out: Rect[] = [];
  let at = a0;
  const piece = (from: number, to: number) => {
    if (to > from) out.push(horiz ? { x0: from, y0: g.y0, x1: to, y1: g.y1 } : { x0: g.x0, y0: from, x1: g.x1, y1: to });
  };
  for (const [c0, c1] of cuts) {
    piece(at, a0 + c0);
    at = a0 + c1;
  }
  piece(at, a1);
  return out;
}

/** The ground level from terrain, plus the upper level and links from the structure data. */
export function createNav(terrain: Uint8Array): Nav {
  const open0 = new Uint8Array(N).fill(1);
  const open1 = new Uint8Array(N);
  const link = new Uint8Array(N);
  const solid = new Uint8Array(N);
  for (let cy = 0; cy < GH; cy++)
    for (let cx = 0; cx < GW; cx++) {
      const t = terrain[Math.floor((cy * CELL) / TILE) * TW + Math.floor((cx * CELL) / TILE)];
      if (t === T.Water || t === T.Cliff) open0[cy * GW + cx] = 0;
      if (cx < 2 || cy < 2 || cx >= GW - 2 || cy >= GH - 2) open0[cy * GW + cx] = 0;
    }
  for (const s of SPANS) if (s.walkable) fill(open1, spanRect(s), 1, true);
  for (const s of SPANS) for (const h of s.holes ?? []) fill(open1, h, 0, false);
  const nav: Nav = { open: [open0, open1], link, solid, piers: [] };
  // Walls and towers are solid on the ground, except where a gate or tunnel runs under the deck.
  for (const s of SPANS) for (const r of solidParts(s)) {
    fill(open0, r, 0, false);
    fill(solid, r, 1, false);
  }
  for (const f of FLIGHTS) {
    const g = flightGeom(f);
    fill(open1, g.deck, 1, true);
    fill(open0, g.ground, 0, false);
    fill(solid, g.ground, 1, false);
  }
  finishLinks(nav);
  return nav;
}

/** Force the link rows open on both levels (called again after anything else was blocked). */
export function finishLinks(nav: Nav) {
  for (const f of FLIGHTS) {
    const g = flightGeom(f);
    fill(nav.open[0], g.link, 1, true);
    fill(nav.open[1], g.link, 1, true);
    fill(nav.link, g.link, 1, true);
    fill(nav.solid, g.link, 0, true);
  }
}

/** Block ground cells (things that stand on the ground). */
export function block(nav: Nav, x0: number, y0: number, x1: number, y1: number) {
  const r = { x0, y0, x1, y1 };
  fill(nav.open[0], r, 0, false);
  fill(nav.solid, r, 1, false);
}

/**
 * Lay the pier feet of every span out, skipping places where a pier would stand on a road, a cliff, stairs, a
 * flight, another thing, or the walk of a villager. Blocks the feet on the ground.
 */
export function placePiers(nav: Nav, terrain: Uint8Array, road: Uint8Array, npcSegs: [number, number, number, number][]) {
  nav.piers = [];
  const tileOf = (x: number, y: number) => Math.max(0, Math.min(TH - 1, Math.floor(y / TILE))) * TW + Math.max(0, Math.min(TW - 1, Math.floor(x / TILE)));
  const segDist = (x: number, y: number, [ax, ay, bx, by]: [number, number, number, number]) => {
    const dx = bx - ax;
    const dy = by - ay;
    const L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L));
    return Math.hypot(x - ax - dx * t, y - ay - dy * t);
  };
  for (const s of SPANS) {
    if (s.solid || s.piers === false) continue;
    for (const p of pierSpots(s)) {
      const foot: Rect = { x0: p.x - 8, y0: p.y - 8, x1: p.x + 8, y1: p.y };
      let bad = false;
      for (const [x, y] of [[foot.x0, foot.y0], [foot.x1, foot.y0], [foot.x0, foot.y1], [foot.x1, foot.y1], [p.x, p.y]]) {
        const i = tileOf(x, y);
        if (road[i] || terrain[i] === T.Cliff || terrain[i] === T.Stairs || terrain[i] === T.Track) bad = true;
      }
      const c = cellsOf(foot, false);
      for (let y = c.y0; y <= c.y1 && !bad; y++) for (let x = c.x0; x <= c.x1; x++) if (nav.solid[y * GW + x] || nav.link[y * GW + x]) bad = true;
      if (!bad) for (const sg of npcSegs) if (segDist(p.x, p.y - 4, sg) < 18) bad = true;
      // Nor in the way of anyone stepping off a flight.
      for (const f of FLIGHTS) {
        const l = flightGeom(f).link;
        if (foot.x1 > l.x0 && foot.x0 < l.x1 && foot.y1 > l.y0 && foot.y0 < l.y1 + 14) bad = true;
      }
      if (bad) continue;
      block(nav, foot.x0, foot.y0, foot.x1, foot.y1);
      nav.piers.push({ span: s.id, x: p.x, y: p.y });
    }
  }
  finishLinks(nav);
}

// ---------------------------------------------------------------- queries

export const cellOf = (x: number, y: number) => Math.floor(y / CELL) * GW + Math.floor(x / CELL);
export const free = (nav: Nav, layer: number, x: number, y: number) => {
  const cx = Math.floor(x / CELL);
  const cy = Math.floor(y / CELL);
  return cx >= 0 && cy >= 0 && cx < GW && cy < GH && nav.open[layer][cy * GW + cx] === 1;
};
/** The feet box (8 x 4 px) fits on this layer at (x, y). */
export const feetFree = (nav: Nav, layer: number, x: number, y: number) => free(nav, layer, x - 4, y - 3) && free(nav, layer, x + 3, y - 3) && free(nav, layer, x - 4, y) && free(nav, layer, x + 3, y);
const onLink = (nav: Nav, x: number, y: number) => {
  for (const [dx, dy] of [[-4, -3], [3, -3], [-4, 0], [3, 0]]) {
    const cx = Math.floor((x + dx) / CELL);
    const cy = Math.floor((y + dy) / CELL);
    if (cx >= 0 && cy >= 0 && cx < GW && cy < GH && nav.link[cy * GW + cx]) return true;
  }
  return false;
};

/**
 * One movement rule for keys, paths and nudges: the layer the feet end up on when moving (ox, oy) -> (nx, ny),
 * or -1 if the way is blocked. The level only changes on a link cell.
 */
export function stepLayer(nav: Nav, layer: number, ox: number, oy: number, nx: number, ny: number): number {
  if (feetFree(nav, layer, nx, ny)) return layer;
  const other = 1 - layer;
  if ((onLink(nav, ox, oy) || onLink(nav, nx, ny)) && feetFree(nav, other, nx, ny)) return other;
  return -1;
}

/** Nearest cell open on `layer` to a point (spiral), or -1. */
export function nearestOpen(nav: Nav, layer: number, x: number, y: number, radius = 6): number {
  const gx = Math.floor(x / CELL);
  const gy = Math.floor(y / CELL);
  let best = -1;
  let bd = Infinity;
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++) {
      const nx = gx + dx;
      const ny = gy + dy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH || !nav.open[layer][ny * GW + nx]) continue;
      const d = dx * dx + dy * dy + (dy < 0 ? 2 : 0); // prefer standing in front (south) of things
      if (d < bd) {
        bd = d;
        best = ny * GW + nx;
      }
    }
  return best;
}

/** Which upper-level piece (platform, bridge deck or flight) a screen point is on, if any. */
export function upperAt(x: number, y: number): { span?: Span; flight?: Flight } | null {
  for (const f of FLIGHTS) {
    const g = flightGeom(f);
    if (x >= g.deck.x0 && x < g.deck.x1 && y >= g.deck.y0 && y < g.deck.y1 + 4) return { flight: f, span: spanById(f.span) };
  }
  for (const s of SPANS) {
    if (!s.walkable) continue;
    const r = spanRect(s);
    if (x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1) return { span: s };
  }
  return null;
}

/**
 * A path between two (layer, point) pairs, as cell centres with their layer. The goal cell is moved to the
 * nearest open cell on the requested layer. Returns null when there is none.
 */
export function findPath(nav: Nav, from: { layer: number; x: number; y: number }, to: { layer: number; x: number; y: number }): { x: number; y: number; layer: number }[] | null {
  const start = from.layer * N + cellOf(from.x, from.y);
  let goalLayer = to.layer;
  let gc = nearestOpen(nav, goalLayer, to.x, to.y);
  if (gc < 0) {
    goalLayer = 1 - goalLayer;
    gc = nearestOpen(nav, goalLayer, to.x, to.y);
  }
  if (gc < 0) return null;
  const nodes = astarLayers(nav.open, nav.link, GW, GH, start, goalLayer * N + gc);
  if (!nodes) return null;
  return nodes.map((id) => {
    const layer = id >= N ? 1 : 0;
    const c = id - layer * N;
    return { x: (c % GW) * CELL + CELL / 2, y: Math.floor(c / GW) * CELL + CELL / 2 + 2, layer };
  });
}

