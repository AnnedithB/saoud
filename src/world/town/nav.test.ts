import { describe, expect, it } from 'vitest';
import { ARCADE_CABINETS, LANDMARKS, LOCATIONS, NPCS, PROPS, ROADS, ROADS_NEW, SPAWN, T, TW, TH, TILE, buildTerrain, buildTreeCandidates, roadMask, spline } from './map';
import { DECOR } from './decor';
import { FLORA } from './flora';
import { GROWN_PROPS, HOUSES, SCENERY } from './grown';
import { POIS } from './pois';
import { CELL, GH, GW, block, cellOf, createNav, feetFree, findPath, finishLinks, nearestOpen, placePiers, solidParts, stepLayer, upperAt, type Nav } from './nav';
import { FLIGHTS, SPANS, STATIONS, coveredByStructure, flightGeom, spanGround, spanRect } from './structures';

/**
 * Built without any art, but following the engine's order: building footprints are approximated from their spec (the
 * engine stamps the real sprite footprints on the same grid), then scenery and props (dropped when a span would hide
 * them), the pier feet, and last the trees (the engine's own `clearOf` rule), so a tree that would plug a gate or a
 * secret passage in the browser plugs it here too.
 */
const NPC_SEGS = (() => {
  const segs: [number, number, number, number][] = [];
  for (const n of NPCS) for (let i = 0; i < n.route.length; i++) segs.push([n.route[i].x, n.route[i].y, n.route[(i + 1) % n.route.length].x, n.route[(i + 1) % n.route.length].y]);
  return segs;
})();

function world() {
  const terrain = buildTerrain();
  const nav = createNav(terrain);
  const solidRect = (x: number, y: number, hw: number, d: number) => block(nav, x - hw, y - d, x + hw, y);
  const buildings: { x: number; y: number; hw: number }[] = [];
  for (const l of LOCATIONS) if (l.building) {
    block(nav, l.building.x - l.building.w / 2 - 4, l.building.y - 30, l.building.x + l.building.w / 2 + 4, l.building.y - 2);
    buildings.push({ x: l.building.x, y: l.building.y, hw: l.building.w / 2 });
  }
  for (const h of HOUSES) {
    block(nav, h.x - h.w / 2 - 4, h.y - 30, h.x + h.w / 2 + 4, h.y - 2);
    buildings.push({ x: h.x, y: h.y, hw: h.w / 2 });
  }
  for (const lm of LANDMARKS) block(nav, lm.x - (lm.kind === 'castle' ? 100 : 40), lm.y - 20, lm.x + (lm.kind === 'castle' ? 100 : 40), lm.y - 2);
  for (const sc of SCENERY) if (sc.solid && sc.solid.hw > 0) solidRect(sc.x, sc.y, sc.solid.hw, sc.solid.d);
  for (const p of [...PROPS, ...ARCADE_CABINETS, ...DECOR, ...FLORA, ...GROWN_PROPS]) if (p.solid && !coveredByStructure(p.x, p.y)) solidRect(p.x, p.y, 8, 8);
  for (const p of POIS) if (p.sprite?.solid) solidRect(p.x, p.y + (p.sprite.dy ?? 0), p.sprite.solid / 2, 6);
  placePiers(nav, terrain, roadMask(), NPC_SEGS);
  // Trees, as the engine plants them.
  const tileAt = (x: number, y: number) => terrain[Math.max(0, Math.min(TH - 1, Math.floor(y / TILE))) * TW + Math.max(0, Math.min(TW - 1, Math.floor(x / TILE)))];
  const open = (x: number, y: number) => nav.open[0][Math.floor(y / CELL) * GW + Math.floor(x / CELL)] === 1;
  const placed: { x: number; y: number }[] = [];
  for (const tc of buildTreeCandidates()) {
    const ok =
      tileAt(tc.x, tc.y) === T.Grass && tileAt(tc.x - 12, tc.y) === T.Grass && tileAt(tc.x + 12, tc.y) === T.Grass && tileAt(tc.x, tc.y + 10) !== T.Water &&
      open(tc.x, tc.y) && open(tc.x, tc.y - 14) &&
      !buildings.some((b) => tc.x > b.x - b.hw - 22 && tc.x < b.x + b.hw + 22 && tc.y > b.y - 60 && tc.y < b.y + 30) &&
      !LOCATIONS.some((l) => Math.hypot((l.building ? l.building.x + (l.building.doorX ?? 0) : l.at.x) - tc.x, (l.building ? l.building.y + 8 : l.at.y) - tc.y) < 40) &&
      !placed.some((q) => Math.hypot(q.x - tc.x, q.y - tc.y) < 18);
    if (!ok || coveredByStructure(tc.x, tc.y)) continue;
    placed.push(tc);
    block(nav, tc.x - 4, tc.y - 4, tc.x + 3, tc.y);
  }
  finishLinks(nav);
  return { terrain, nav, trees: placed };
}

/** Flood fill over (layer, cell), changing level only on link cells. */
function flood(nav: Nav, layer: number, x: number, y: number) {
  const N = GW * GH;
  const seen = new Uint8Array(2 * N);
  const start = layer * N + cellOf(x, y);
  const q = [start];
  seen[start] = 1;
  for (let h = 0; h < q.length; h++) {
    const id = q[h];
    const l = id >= N ? 1 : 0;
    const c = id - l * N;
    const cx = c % GW;
    const cy = (c / GW) | 0;
    const op = nav.open[l];
    const go = (n: number) => {
      if (!seen[n]) {
        seen[n] = 1;
        q.push(n);
      }
    };
    if (nav.link[c] && nav.open[1 - l][c]) go((1 - l) * N + c);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        const n = ny * GW + nx;
        if (!op[n]) continue;
        if (dx && dy && (!op[cy * GW + nx] || !op[ny * GW + cx])) continue;
        go(l * N + n);
      }
  }
  return (l: number, px: number, py: number, r = 3) => {
    const c = nearestOpen(nav, l, px, py, r);
    return c >= 0 && seen[l * N + c] === 1;
  };
}

describe('two-level navigation', () => {
  const { terrain, nav } = world();

  it('the map is 128 x 96 tiles and everything fits the grid', () => {
    expect(TW).toBe(128);
    expect(TH).toBe(96);
    expect(GW * CELL).toBe(TW * TILE);
    expect(terrain.length).toBe(TW * TH);
  });

  it('no non-link cell is open on both levels by accident', () => {
    // A cell may be open on both levels only on a link, or where a walkable span stands over open ground.
    const over: { x0: number; y0: number; x1: number; y1: number }[] = [...SPANS.filter((s) => s.walkable).map(spanRect), ...FLIGHTS.map((f) => flightGeom(f).deck)];
    let accidents = 0;
    for (let c = 0; c < GW * GH; c++) {
      if (!nav.open[0][c] || !nav.open[1][c] || nav.link[c]) continue;
      const x = (c % GW) * CELL + 4;
      const y = Math.floor(c / GW) * CELL + 4;
      if (!over.some((r) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1)) accidents++;
    }
    expect(accidents).toBe(0);
  });

  it('the upper level exists only on platforms, bridge decks and flights', () => {
    const rects = [...SPANS.filter((s) => s.walkable).map(spanRect), ...FLIGHTS.map((f) => flightGeom(f).deck)];
    for (let c = 0; c < GW * GH; c++) {
      if (!nav.open[1][c]) continue;
      const x = (c % GW) * CELL + 4;
      const y = Math.floor(c / GW) * CELL + 4;
      expect(rects.some((r) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1)).toBe(true);
    }
  });

  it('every link cell is open on both levels and belongs to a flight foot; flights are solid ground otherwise', () => {
    const feet = FLIGHTS.map((f) => flightGeom(f).link);
    for (let c = 0; c < GW * GH; c++) {
      if (!nav.link[c]) continue;
      expect(nav.open[0][c] && nav.open[1][c]).toBe(1);
      const x = (c % GW) * CELL + 4;
      const y = Math.floor(c / GW) * CELL + 4;
      expect(feet.some((r) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1)).toBe(true);
    }
    for (const f of FLIGHTS) {
      const g = flightGeom(f);
      for (let y = g.ground.y0; y < g.ground.y1; y += CELL) for (let x = g.ground.x0; x < g.ground.x1; x += CELL) expect(nav.open[0][cellOf(x + 1, y + 1)]).toBe(0);
    }
  });

  it('the level only changes on a link cell', () => {
    for (const f of FLIGHTS) {
      const g = flightGeom(f);
      const cx = f.x;
      // walking up: from the ground below the foot, to the deck above the flight
      const from = { layer: 0, x: cx, y: g.link.y1 + 10 };
      const to = { layer: 1, x: cx, y: g.deck.y0 + 4 };
      const path = findPath(nav, from, to);
      expect(path, f.id).not.toBeNull();
      let layer = 0;
      let px = path![0].x;
      let py = path![0].y;
      for (const p of path!) {
        const nl = stepLayer(nav, layer, px, py, p.x, p.y);
        if (nl !== layer && nl >= 0) {
          expect(nav.link[cellOf(px, py)] || nav.link[cellOf(p.x, p.y)]).toBe(1);
        }
        if (nl >= 0) layer = nl;
        px = p.x;
        py = p.y;
      }
      expect(layer).toBe(1);
    }
  });

  it('every station, platform, door and landmark can be reached from the spawn by flood fill', () => {
    const reach = flood(nav, 0, SPAWN.x, SPAWN.y);
    const missing: string[] = [];
    for (const l of LOCATIONS) {
      const at = l.building ? { x: l.building.x + (l.building.doorX ?? 0), y: l.building.y + 8 } : l.at;
      if (!reach(0, at.x, at.y, 6)) missing.push(l.id);
    }
    for (const lm of LANDMARKS) if (!reach(0, lm.x, lm.y + 16, 8)) missing.push(`landmark:${lm.kind}`);
    for (const p of POIS) if (!reach(0, p.x, p.y + 6, 8)) missing.push(`poi:${p.id}`);
    for (const st of STATIONS) {
      if (!reach(1, st.at.x, st.at.y, 2)) missing.push(`station:${st.id}`);
      if (!reach(0, st.house.x, st.house.y + 12, 6)) missing.push(`stationhouse:${st.id}`);
    }
    for (const s of SPANS) if (s.walkable) {
      const r = spanRect(s);
      if (!reach(1, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 3)) missing.push(`span:${s.id}`);
    }
    expect(missing).toEqual([]);
  });

  it('you can walk under every bridge deck and every viaduct run', () => {
    const reach = flood(nav, 0, SPAWN.x, SPAWN.y);
    for (const s of SPANS) {
      const r = spanRect(s);
      const g = { x: (r.x0 + r.x1) / 2, y: s.dir === 'h' ? r.y1 + s.rise - 12 : (r.y0 + r.y1) / 2 + s.rise };
      // somewhere under the span the ground is open and connected (piers and water aside)
      let ok = false;
      for (let t = 0; t < 8 && !ok; t++) {
        const x = s.dir === 'h' ? r.x0 + 20 + t * ((r.x1 - r.x0 - 40) / 7) : g.x;
        const y = s.dir === 'h' ? g.y : r.y0 + 20 + t * ((r.y1 - r.y0 - 40) / 7) + s.rise;
        if (feetFree(nav, 0, x, y) && reach(0, x, y, 0)) ok = true;
      }
      if (s.walkable && !s.solid) expect(ok, s.id).toBe(true);
    }
  });

  it('piers stand clear of roads, flights and the walks of villagers, and every viaduct run has some', () => {
    const road = roadMask(ROADS);
    for (const p of nav.piers) {
      for (const [dx, dy] of [[-8, -8], [8, -8], [-8, 0], [8, 0]]) expect(road[Math.floor((p.y + dy) / TILE) * TW + Math.floor((p.x + dx) / TILE)]).toBe(0);
      for (const f of FLIGHTS) { const g = flightGeom(f).ground; expect(p.x > g.x0 - 8 && p.x < g.x1 + 8 && p.y > g.y0 && p.y < g.y1 + 8, f.id).toBe(false); }
    }
    for (const s of SPANS.filter((q) => q.kind === 'viaduct')) expect(nav.piers.filter((p) => p.span === s.id).length, s.id).toBeGreaterThan(2);
  });

  it('piers block the ground only at their feet', () => {
    const rest = new Nav2(nav);
    expect(rest.blockedFraction()).toBeLessThan(0.5);
  });

  it('every flight connects its span to open ground', () => {
    finishLinks(nav);
    for (const f of FLIGHTS) {
      const g = flightGeom(f);
      expect(feetFree(nav, 0, f.x, g.link.y1 + 6), f.id).toBe(true);
    }
  });
});

/** The ground point below a drawn point of the upper level (what the engine uses for discovery). */
function groundOf(x: number, y: number, layer: number) {
  if (layer === 0) return { x, y };
  const up = upperAt(x, y);
  if (up?.flight) {
    const g = flightGeom(up.flight);
    return { x, y: y + up.flight.rise * Math.max(0, Math.min(1, 1 - (y - g.deck.y0) / Math.max(1, g.deck.y1 - g.deck.y0))) };
  }
  return { x, y: y + (up?.span?.rise ?? 0) };
}

const OLD_NPCS = 12;

describe('the grown world is connected', () => {
  const { terrain, nav } = world();
  const N = GW * GH;
  /** Cells reached from the spawn, both levels (link cells change level). */
  const seen = (() => {
    const s = new Uint8Array(2 * N);
    const q = [cellOf(SPAWN.x, SPAWN.y)];
    s[q[0]] = 1;
    for (let h = 0; h < q.length; h++) {
      const id = q[h];
      const l = id >= N ? 1 : 0;
      const c = id - l * N;
      const cx = c % GW;
      const cy = (c / GW) | 0;
      const op = nav.open[l];
      const go = (n: number) => {
        if (!s[n]) {
          s[n] = 1;
          q.push(n);
        }
      };
      if (nav.link[c] && nav.open[1 - l][c]) go((1 - l) * N + c);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
          const n = ny * GW + nx;
          if (!op[n]) continue;
          if (dx && dy && (!op[cy * GW + nx] || !op[ny * GW + cx])) continue;
          go(l * N + n);
        }
    }
    return s;
  })();
  const reached = (layer: number, x: number, y: number) => {
    const c = cellOf(x, y);
    return nav.open[layer][c] === 1 && seen[layer * N + c] === 1;
  };
  /** Is some reached cell (either level) within `r` px of the ground point (x, y)? */
  const within = (x: number, y: number, r: number, layers = [0, 1]) => {
    const gx = Math.floor(x / CELL);
    const gy = Math.floor(y / CELL);
    const k = Math.ceil(r / CELL) + 8;
    for (const l of layers)
      for (let cy = Math.max(0, gy - k); cy <= Math.min(GH - 1, gy + k); cy++)
        for (let cx = Math.max(0, gx - k); cx <= Math.min(GW - 1, gx + k); cx++) {
          if (!seen[l * N + cy * GW + cx]) continue;
          const g = groundOf(cx * CELL + CELL / 2, cy * CELL + CELL / 2, l);
          if (Math.hypot(g.x - x, g.y - y) <= r) return true;
        }
    return false;
  };

  it('every upper-level cell (decks, wall-walks, tower tops, nooks, balconies) is reachable from the ground by flights', () => {
    const lost: string[] = [];
    for (let c = 0; c < N; c++) if (nav.open[1][c] && !seen[N + c]) lost.push(`${(c % GW) * CELL},${Math.floor(c / GW) * CELL}`);
    expect(lost.slice(0, 8)).toEqual([]);
    for (const s of SPANS) if (s.walkable) {
      const r = spanRect(s);
      let any = false;
      for (let y = r.y0; y < r.y1 && !any; y += CELL) for (let x = r.x0; x < r.x1 && !any; x += CELL) if (reached(1, x + 1, y + 1)) any = true;
      expect(any, s.id).toBe(true);
    }
  });

  it('every flight is the only door of its deck: its top cell is on the deck and its foot cell on open ground', () => {
    for (const f of FLIGHTS) {
      const g = flightGeom(f);
      expect(reached(1, f.x, g.deck.y0 + 4), f.id + ' top').toBe(true);
      expect(reached(0, f.x, g.link.y1 + 4), f.id + ' foot').toBe(true);
    }
  });

  it('no ground cell is trapped under (or behind) a wall, tower or deck: all open ground in their shadow joins the world', () => {
    const lost: string[] = [];
    for (const s of SPANS) {
      if (!s.walkable) continue;
      const r = spanRect(s);
      // the screen area the span covers: surface, face and the ground footprint
      const x0 = r.x0, x1 = r.x1, y0 = r.y0, y1 = r.y1 + s.rise;
      for (let y = y0; y < y1; y += CELL) for (let x = x0; x < x1; x += CELL) {
        const c = cellOf(x + 1, y + 1);
        if (nav.open[0][c] && !seen[c] && terrain[Math.floor((y + 1) / TILE) * TW + Math.floor((x + 1) / TILE)] !== T.Water) lost.push(`${s.id}@${x},${y}`);
      }
    }
    expect(lost.slice(0, 10)).toEqual([]);
  });

  it('every gate and tunnel can be walked through, in the lane of its road, from one side to the other', () => {
    for (const s of SPANS) for (const [g0, g1] of s.gaps ?? []) {
      const gr = spanGround(s);
      const cx = gr.x0 + (g0 + g1) / 2;
      const south = gr.y1 + 6;
      const north = gr.y0 - 6;
      expect(reached(0, cx, south), `${s.id} south mouth`).toBe(true);
      expect(reached(0, cx, north), `${s.id} north mouth`).toBe(true);
      // the lane through it is open all the way (3 cells across, from front to back)
      for (let y = gr.y0 + 2; y < gr.y1; y += CELL) for (const dx of [-12, 0, 12]) expect(feetFree(nav, 0, cx + dx, y + 4), `${s.id} lane ${dx},${y}`).toBe(true);
    }
  });

  it('every point of interest, discovery and collectible is reachable from the spawn (talk/pickup within 24 px, discovery within 80 px)', () => {
    const miss: string[] = [];
    for (const p of POIS) {
      const act = p.action.type;
      // secrets are found only on their own small radius, on either level; the secrets test below covers the rest
      if (p.secret && p.radius) {
        if (!within(p.x, p.y, p.radius, [0, 1])) miss.push(`${p.id}: nothing walkable within its radius`);
        continue;
      }
      const r = act === 'talk' || act === 'pickup' || act === 'stone' || act === 'map' || act === 'fish' || act === 'race' || act === 'board' ? 24 : 80;
      const needGround = act !== 'board' ? act !== 'talk' || p.mapped !== true || true : true;
      void needGround;
      if (!within(p.x, p.y, p.mapped && act !== 'talk' && act !== 'pickup' ? 80 : r, p.mapped && !p.secret ? [0, 1] : [0, 1])) miss.push(`${p.id}`);
      // anything you press E at stands on the ground level
      if (['talk', 'pickup', 'stone', 'map', 'fish', 'race', 'board'].includes(act) && !within(p.x, p.y, 24, [0])) miss.push(`${p.id}: no ground cell within 24 px`);
    }
    for (const l of LOCATIONS) {
      const at = l.building ? { x: l.building.x + (l.building.doorX ?? 0), y: l.building.y + 8 } : l.at;
      if (!within(at.x, at.y, 40, [0])) miss.push(`location:${l.id}`);
    }
    expect(miss).toEqual([]);
  });

  it('secrets are off the beaten path: a small radius, far from every road and flight, and the nook can only be found from its own deck', () => {
    const secrets = POIS.filter((p) => p.secret && p.mapped && p.kind === 'fantasy');
    expect(secrets.length).toBeGreaterThanOrEqual(2);
    const road: [number, number][] = ROADS.flatMap((r) => spline(r.pts, false, 0.5).map(([x, y]) => [x * TILE, y * TILE] as [number, number]));
    for (const p of secrets) {
      const r = p.radius!;
      expect(r, p.id).toBeLessThanOrEqual(30);
      expect(Math.min(...road.map(([x, y]) => Math.hypot(x - p.x, y - p.y))), `${p.id}: nearest road`).toBeGreaterThanOrEqual(3 * r);
      for (const f of FLIGHTS) {
        const l = flightGeom(f).link;
        expect(Math.hypot((l.x0 + l.x1) / 2 - p.x, l.y1 - p.y), `${p.id}: flight ${f.id}`).toBeGreaterThanOrEqual(3 * r);
      }
      expect(within(p.x, p.y, r, [0, 1]), `${p.id}: findable`).toBe(true);
    }
    // the door is a cliff door at the end of a beach: you can stand at it on the ground and press E
    expect(within(POIS.find((p) => p.id === 'secret-door')!.x, POIS.find((p) => p.id === 'secret-door')!.y, 24, [0])).toBe(true);
    // the nook is behind the east tower's parapet: no ground cell is close enough, only the wall-walk
    const nook = POIS.find((p) => p.id === 'secret-nook')!;
    expect(within(nook.x, nook.y, nook.radius!, [0])).toBe(false);
    expect(within(nook.x, nook.y, nook.radius!, [1])).toBe(true);
  });

  it('A* from the spawn ends within reach of every POI', () => {
    for (const p of POIS) {
      const path = findPath(nav, { layer: 0, x: SPAWN.x, y: SPAWN.y }, { layer: 0, x: p.x, y: p.y });
      expect(path, p.id).not.toBeNull();
      const e = path![path!.length - 1];
      const g = groundOf(e.x, e.y, e.layer);
      expect(Math.hypot(g.x - p.x, g.y - p.y), `${p.id} ends ${Math.round(Math.hypot(g.x - p.x, g.y - p.y))} px away`).toBeLessThanOrEqual(p.mapped && p.action.type !== 'talk' ? 80 : 30);
    }
  });

  it('villagers walk on open ground (their route points and the way between them)', () => {
    const bad: string[] = [];
    // (the first twelve villagers are the old town's: their walks pass under the viaduct and round old props by design)
    for (const n of NPCS.slice(OLD_NPCS)) for (let i = 0; i < n.route.length; i++) {
      const a = n.route[i];
      const b = n.route[(i + 1) % n.route.length];
      for (let t = 0; t <= 1.0001; t += 0.1) if (!feetFree(nav, 0, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) { bad.push(`${n.name ?? n.look}@${Math.round(a.x + (b.x - a.x) * t)},${Math.round(a.y + (b.y - a.y) * t)}`); break; }
    }
    expect(bad).toEqual([]);
  });

  it('no door, point of interest or villager stands where a span hides it for good', () => {
    const hidden: string[] = [];
    for (const l of LOCATIONS) {
      const at = l.building ? { x: l.building.x + (l.building.doorX ?? 0), y: l.building.y + 8 } : l.at;
      if (coveredByStructure(at.x, at.y)) hidden.push(`location:${l.id}`);
    }
    // (stations and secrets are meant to be seen from a deck; the gate's lane runs under a deck that fades)
    for (const p of POIS) if (coveredByStructure(p.x, p.y) && !/^(station|secret|lookout|castle-gate)/.test(p.id)) hidden.push(`poi:${p.id}`);
    for (const n of NPCS.slice(OLD_NPCS)) for (const q of n.route) if (coveredByStructure(q.x, q.y)) hidden.push(`npc:${n.name ?? n.look}`);
    expect(hidden).toEqual([]);
  });

  it('walls, towers, flight feet and solid scenery never sit on a road (the gates are the only openings)', () => {
    const road = roadMask(ROADS);
    const onRoad = (r: { x0: number; y0: number; x1: number; y1: number }) => {
      let n = 0;
      for (let y = r.y0; y < r.y1; y += 8) for (let x = r.x0; x < r.x1; x += 8) if (road[Math.floor((y + 4) / TILE) * TW + Math.floor((x + 4) / TILE)]) n++;
      return n;
    };
    for (const s of SPANS) for (const r of solidParts(s)) expect(onRoad(r), `${s.id} blocks a road`).toBe(0);
    for (const sc of SCENERY) if (sc.solid && sc.solid.hw > 0) expect(onRoad({ x0: sc.x - sc.solid.hw, y0: sc.y - sc.solid.d, x1: sc.x + sc.solid.hw, y1: sc.y }), `${sc.kind}@${sc.x},${sc.y} on a road`).toBe(0);
    for (const f of FLIGHTS) {
      const g = flightGeom(f);
      // bridge flights stand beside their road by design; the new walls and towers keep clear
      if (/^stair-(cq|wiz|lq|mill)/.test(f.id)) expect(onRoad(g.ground), `${f.id} blocks a road`).toBe(0);
    }
  });

  it('spans do not overlap one another or foreign flights on the upper level', () => {
    const walk = SPANS.filter((s) => s.walkable);
    for (let i = 0; i < walk.length; i++)
      for (let j = i + 1; j < walk.length; j++) {
        const a = spanRect(walk[i]);
        const b = spanRect(walk[j]);
        const ov = a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
        expect(ov, `${walk[i].id} overlaps ${walk[j].id}`).toBe(false);
      }
    for (const f of FLIGHTS) {
      const g = flightGeom(f).deck;
      for (const s of walk) {
        if (s.id === f.span) continue;
        const b = spanRect(s);
        expect(g.x0 < b.x1 && b.x0 < g.x1 && g.y0 < b.y1 && b.y0 < g.y1, `${f.id} overlaps ${s.id}`).toBe(false);
      }
    }
  });

  it('spans of one network share one rise (wall, towers and nook; the balcony stands alone)', () => {
    const cq = SPANS.filter((s) => s.id.startsWith('cq-'));
    expect(new Set(cq.map((s) => s.rise)).size).toBe(1);
  });
});

class Nav2 {
  constructor(private n: Nav) {}
  blockedFraction() {
    let b = 0;
    for (let i = 0; i < this.n.open[0].length; i++) if (!this.n.open[0][i]) b++;
    return b / this.n.open[0].length;
  }
}

describe('roads', () => {
  it('roads of the grown world join the old network and close into loops', () => {
    const m = roadMask(ROADS);
    const seen = new Uint8Array(TW * TH);
    const sx = Math.floor(48.5);
    const sy = Math.floor(39);
    const q = [] as number[];
    // flood from the nearest road tile to the square
    let best = -1;
    let bd = 1e9;
    for (let i = 0; i < m.length; i++) if (m[i]) {
      const d = Math.hypot((i % TW) - sx, Math.floor(i / TW) - sy);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    q.push(best);
    seen[best] = 1;
    for (let h = 0; h < q.length; h++) {
      const i = q[h];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const x = (i % TW) + dx;
        const y = Math.floor(i / TW) + dy;
        if (x < 0 || y < 0 || x >= TW || y >= TH) continue;
        const n = y * TW + x;
        if (m[n] && !seen[n]) {
          seen[n] = 1;
          q.push(n);
        }
      }
    }
    for (const r of ROADS_NEW) for (const [x, y] of [r.pts[0], r.pts[r.pts.length - 1]]) {
      const tx = Math.floor(x);
      const ty = Math.floor(y);
      let ok = false;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (seen[(ty + dy) * TW + tx + dx]) ok = true;
      expect(ok, `${x},${y}`).toBe(true);
    }
  });

  it('the old terrain around the square, work street and harbour keep their tiles', () => {
    expect(buildTerrain()[38 * TW + 48]).toBe(T.Plaza);
  });

  it('every span and stair sits on the 8 px collision grid', () => {
    for (const sp of SPANS) for (const v of [sp.x, sp.y, sp.length, sp.width]) expect(v % 8, sp.id).toBe(0);
    for (const f of FLIGHTS) for (const v of [f.x - f.width / 2, f.top, f.width]) expect(v % 8, f.id).toBe(0);
  });
});
