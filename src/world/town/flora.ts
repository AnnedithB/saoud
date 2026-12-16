import { rng } from '../px';
import { DECOR } from './decor';
import { buildTerrain, ROADS_BASE, LANDMARKS, LOCATIONS, NPCS, POND, PROPS, ARCADE_CABINETS, roadMask, spline, STREAM_DOWN, STREAM_UP, T, TH, TILE, TW, type PropPlacement } from './map';
import { POIS } from './pois';

/**
 * Hand-placed and rule-scattered flora (bushes, hedges, flower beds, rocks, stepping stones, reeds,
 * lily pads, tall grass) for density and garden detail (art bible: no empty 6x6-tile region in town).
 * Owner: terrain & nature art agent. Kinds must exist in art/nature.ts FLORA_KINDS.
 *
 * Safety rules: nothing solid on roads, paths, the plaza, bridges, stairs, the race loop, the kart circuit,
 * NPC routes or within 32 px of a door; only bushes, rocks and hedges are solid.
 * Geometry (roads, stream, pond) comes from map.ts so the two never drift apart.
 */

const px = (t: number) => t * TILE;

const PLAZA = { x: px(48.5), y: px(38.5), r: px(7) };
const PONDPX = { x: px(POND.x), y: px(POND.y), rx: px(POND.rx), ry: px(POND.ry) };

/** Open areas: only soft, walk-through flora here (no solids), so they stay open and readable. */
const OPEN: { x: number; y: number; rx: number; ry: number }[] = [
  { x: px(17.5), y: px(59.5), rx: px(17.5), ry: px(9) }, // kart circuit
  { x: px(74.5), y: px(58.6), rx: px(11.5), ry: px(5) }, // race meadow
  { x: px(13.5), y: px(12.5), rx: px(6.5), ry: px(4.6) }, // ruins court
  { x: px(74.5), y: px(20), rx: px(8), ry: px(3.5) }, // castle terrace
  { x: px(90.3), y: px(9.4), rx: px(3.5), ry: px(3) }, // roost
];

function buildFlora(): PropPlacement[] {
  const terrain = buildTerrain();
  const tileAt = (x: number, y: number) => terrain[Math.max(0, Math.min(TH - 1, Math.floor(y / TILE))) * TW + Math.max(0, Math.min(TW - 1, Math.floor(x / TILE)))];
  // The original pass only knows the original roads, so every old placement keeps its place and its random draws;
  // the pass over the grown world (below) uses all roads.
  let road = roadMask(ROADS_BASE);
  const onRoad = (x: number, y: number) => {
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    return tx >= 0 && ty >= 0 && tx < TW && ty < TH && road[ty * TW + tx] === 1;
  };
  const near = (x: number, y: number, m: number, kinds: number[]) => {
    for (let dy = -m; dy <= m; dy += 8) for (let dx = -m; dx <= m; dx += 8) if (kinds.includes(tileAt(x + dx, y + dy))) return true;
    return false;
  };

  const buildings = LOCATIONS.filter((l) => l.building).map((l) => {
    const b = l.building!;
    return { x: b.x, y: b.y, w: b.w, h: 100, door: { x: b.x + (b.doorX ?? 0), y: b.y + 6 } };
  });
  // Landmarks: castle, stable, ruins gate (footprint + the area in front of their doors).
  const LM: Record<string, { hw: number; h: number }> = { castle: { hw: 112, h: 120 }, stable: { hw: 46, h: 66 }, ruinsGate: { hw: 40, h: 40 } };
  const marks = LANDMARKS.map((l) => ({ x: l.x, y: l.y, ...(LM[l.kind] ?? { hw: 40, h: 60 }) }));
  const points = [
    ...PROPS.map((p) => ({ x: p.x, y: p.y })),
    ...ARCADE_CABINETS.map((p) => ({ x: p.x, y: p.y })),
    ...DECOR.map((p) => ({ x: p.x, y: p.y })),
    ...LOCATIONS.filter((l) => !l.building).map((l) => l.at),
  ];
  const poiPts = POIS.map((p) => ({ x: p.x, y: p.y }));
  // Long props (fences) are anchored at their left end and run `arg` px to the right.
  const fences: [number, number, number, number][] = [...PROPS, ...DECOR].filter((p) => p.kind === 'fence').map((p) => [p.x - 4, p.y, p.x + Number(p.arg ?? 64), p.y]);
  const segs: [number, number, number, number][] = [];
  for (const n of NPCS)
    for (let i = 0; i < n.route.length; i++) {
      const a = n.route[i];
      const b = n.route[(i + 1) % n.route.length];
      segs.push([a.x, a.y, b.x, b.y]);
    }
  const segDist = (x: number, y: number, [ax, ay, bx, by]: [number, number, number, number]) => {
    const dx = bx - ax;
    const dy = by - ay;
    const L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L));
    return Math.hypot(x - ax - dx * t, y - ay - dy * t);
  };

  const out: PropPlacement[] = [];
  const add = (kind: string, x: number, y: number, arg?: string, solid = false) => {
    out.push({ kind, x: Math.round(x), y: Math.round(y), arg, solid: solid || undefined });
  };

  /** Footprint check for a placement of half-width `hw` (px) at foot (x, y). */
  const clear = (x: number, y: number, hw: number, solid: boolean, spacing: number, allowWater = false) => {
    for (const [ox, oy] of [
      [0, 0],
      [-hw, 0],
      [hw, 0],
      [0, -6],
      [-hw, -6],
      [hw, -6],
      [0, 4],
    ]) {
      const t = tileAt(x + ox, y + oy);
      if (!allowWater && t === T.Water) return false;
      if (t === T.Deck || t === T.Plaza || t === T.Cliff || t === T.Stairs || t === T.Track) return false;
      if (onRoad(x + ox, y + oy)) return false;
    }
    if (solid && (onRoad(x - hw - 6, y) || onRoad(x + hw + 6, y) || onRoad(x, y + 8) || onRoad(x, y - 12) || onRoad(x - hw - 3, y - 9) || onRoad(x + hw + 3, y - 9))) return false;
    if (solid && near(x, y, 16, [T.Stairs, T.Track])) return false;
    if (solid && OPEN.some((z) => Math.hypot((x - z.x) / z.rx, (y - z.y) / z.ry) < 1)) return false;
    if (Math.hypot(x - PLAZA.x, y - PLAZA.y) < PLAZA.r + 10) return false;
    if (near(x, y, 24, [T.Deck])) return false;
    for (const b of buildings) {
      if (x > b.x - b.w / 2 - 6 - hw && x < b.x + b.w / 2 + 6 + hw && y > b.y - b.h && y < b.y + 6) return false;
      if (Math.hypot(x - b.door.x, y - b.door.y) < (solid ? 36 : 18)) return false;
      // Keep a walkable lane straight down from every door.
      if (solid && Math.abs(x - b.door.x) < 14 + hw && y > b.y && y < b.y + 56) return false;
    }
    for (const m of marks) {
      if (x > m.x - m.hw - hw && x < m.x + m.hw + hw && y > m.y - m.h && y < m.y + 8) return false;
      if (solid && Math.abs(x - m.x) < 30 + hw && y >= m.y && y < m.y + 44) return false;
    }
    for (const p of points) if (Math.hypot(x - p.x, y - p.y) < (solid ? 26 : 16)) return false;
    for (const p of poiPts) if (Math.hypot(x - p.x, y - p.y) < (solid ? 40 : 22)) return false;
    for (const f of fences) if (segDist(x, y, f) < 12 + hw) return false;
    if (solid) for (const s of segs) if (segDist(x, y, s) < 14 + hw) return false;
    for (const q of out) if (Math.hypot(x - q.x, (y - q.y) * 1.4) < spacing) return false;
    return true;
  };

  // ---- 1. Village pond: a rim of rounded grey stones, reeds on the sides, lily pads on the water.
  {
    const R = rng(301);
    const n = 18;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.15;
      const s = Math.sin(a);
      const x = PONDPX.x + Math.cos(a) * (PONDPX.rx - 3);
      const y = PONDPX.y + s * (PONDPX.ry - 3) + (s > 0 ? 6 : 4);
      if (i === 5 || i === 13) continue; // small gaps for reeds
      add(i % 3 === 0 ? 'rockBig' : 'rock', x, y, String(Math.floor(R() * 6)), true);
    }
    add('reeds', PONDPX.x + Math.cos((5 / n) * Math.PI * 2 + 0.15) * (PONDPX.rx - 4), PONDPX.y + Math.sin((5 / n) * Math.PI * 2 + 0.15) * (PONDPX.ry - 4) + 4, '1');
    add('reeds', PONDPX.x + Math.cos((13 / n) * Math.PI * 2 + 0.15) * (PONDPX.rx - 4), PONDPX.y + Math.sin((13 / n) * Math.PI * 2 + 0.15) * (PONDPX.ry - 4) + 4, '2');
    add('lilyPad', PONDPX.x - 12, PONDPX.y + 2, '2');
    add('lilyPad', PONDPX.x + 10, PONDPX.y - 6, '0');
    add('lilyPad', PONDPX.x + 18, PONDPX.y + 8, '1');
  }

  // ---- 2. Plaza edge: alternating flower beds and short hedges just outside the cobbles.
  {
    const n = 22;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.07;
      const r = PLAZA.r + 18;
      const x = PLAZA.x + Math.cos(a) * r;
      const y = PLAZA.y + Math.sin(a) * r * 0.98 + 6;
      const kind = ['flowerBed', 'bushFlower', 'hedge', 'bush', 'bushFlower', 'hedge'][i % 6];
      const solid = kind !== 'flowerBed';
      const hw = kind === 'hedge' ? 14 : kind === 'flowerBed' ? 12 : 9;
      if (!clear(x, y, hw, solid, 20)) continue;
      add(kind, x, y, kind === 'hedge' ? `28,${i}` : kind === 'flowerBed' ? `24,${i}` : `${i},${i % 3 ? '4Q' : 'Q5'}`, solid);
    }
  }

  // ---- 3. Stepping stones from each door down to the road; garden beds and bushes beside the walls.
  for (const b of buildings) {
    let y = b.y + 13;
    let k = 0;
    while (y < b.y + 60 && !onRoad(b.door.x, y + 2) && tileAt(b.door.x, y) !== T.Water && tileAt(b.door.x, y) !== T.Plaza) {
      add('stepStone', b.door.x + (k % 2 ? 2 : -2), y, String(k + b.x));
      y += 10;
      k++;
    }
    for (const side of [-1, 1]) {
      const x = b.x + side * (b.w / 2 + 12);
      const yy = b.y - 4;
      const kind = (b.x / TILE + side) % 3 === 0 ? 'bushFlower' : 'bush';
      if (clear(x, yy, 9, true, 18)) add(kind, x, yy, kind === 'bush' ? String(Math.abs(b.x + side) % 7) : `${b.x % 5},${side > 0 ? '4Q' : 'P6'}`, true);
    }
  }

  // ---- 4. Stream banks: occasional rocks and reeds.
  {
    const R = rng(77);
    for (const pts of [STREAM_UP, STREAM_DOWN]) {
      const s = spline(pts, false);
      for (let i = 6; i < s.length; i += 14) {
        const [cx, cy] = s[i];
        const side = R() < 0.5 ? -1 : 1;
        const x = px(cx) + side * px(2.3);
        const y = px(cy) + Math.floor(R() * 8);
        const kind = R() < 0.5 ? 'rock' : 'reeds';
        if (clear(x, y, 6, kind === 'rock', 22)) add(kind, x, y, String(Math.floor(R() * 6)), kind === 'rock');
      }
    }
  }

  // ---- 5. Density filler: every 4x4-tile cell of the town gets something.
  {
    const R = rng(911);
    // Grass: mostly non-solid (so trees still find room); earth yards: gardens, bushes, short hedges.
    const grassKinds = ['tallGrass', 'flowers', 'bushFlower', 'tallGrass', 'flowers', 'bush', 'tallGrass', 'rock', 'flowers', 'bushFlower'];
    const earthKinds = ['bush', 'flowerBed', 'bushFlower', 'hedge', 'bush', 'rock', 'bushFlower', 'flowerBed', 'bush'];
    const softKinds = ['tallGrass', 'flowers', 'tallGrass', 'flowers', 'flowerBed'];
    for (let cy = 2; cy < 70; cy += 4)
      for (let cx = 2; cx < 94; cx += 4) {
        const x0 = px(cx);
        const y0 = px(cy);
        if (out.some((q) => q.x >= x0 && q.x < x0 + px(4) && q.y >= y0 && q.y < y0 + px(4))) continue;
        const want = 1 + (R() < 0.4 ? 1 : 0);
        let placed = 0;
        for (let tries = 0; tries < 18 && placed < want; tries++) {
          const x = x0 + 6 + Math.floor(R() * (px(4) - 12));
          const y = y0 + 8 + Math.floor(R() * (px(4) - 12));
          const t = tileAt(x, y);
          if (t !== T.Grass && t !== T.Dirt && t !== T.Sand) continue;
          const open = OPEN.some((z) => Math.hypot((x - z.x) / z.rx, (y - z.y) / z.ry) < 1);
          const list = open ? softKinds : t === T.Grass ? grassKinds : t === T.Sand ? ['rock', 'rock', 'tallGrass'] : earthKinds;
          const kind = list[Math.floor(R() * list.length)];
          const solid = kind === 'bush' || kind === 'bushFlower' || kind === 'bushBlossom' || kind === 'rock' || kind === 'rockBig' || kind === 'hedge';
          const hw = kind === 'flowerBed' || kind === 'hedge' ? 13 : kind === 'rockBig' ? 9 : 7;
          if (!clear(x, y, hw, solid, solid ? 28 : 18)) continue;
          const seed = Math.floor(R() * 12);
          const arg =
            kind === 'flowerBed'
              ? `${20 + 4 * (seed % 3)},${seed}`
              : kind === 'hedge'
                ? `${24 + 4 * (seed % 2)},${seed}`
                : kind === 'bushFlower'
                  ? `${seed},${['4Q', 'Q5', 'P6', '0M'][seed % 4]}`
                  : kind === 'flowers'
                    ? String(seed % 6)
                    : String(seed);
          add(kind, x, y, arg, solid);
          placed++;
        }
      }
  }
  // ---- 6. The grown world (east and south): the same density rule, with its own random stream and all roads.
  {
    road = roadMask();
    const R = rng(1911);
    const grassKinds = ['tallGrass', 'flowers', 'bushFlower', 'tallGrass', 'flowers', 'bush', 'tallGrass', 'rock', 'flowers', 'bushFlower'];
    const earthKinds = ['bush', 'flowerBed', 'bushFlower', 'hedge', 'bush', 'rock', 'bushFlower', 'flowerBed', 'bush'];
    for (let cy = 2; cy < TH - 2; cy += 4)
      for (let cx = 2; cx < TW - 2; cx += 4) {
        if (cx < 94 && cy < 70) continue; // the original map is done
        const x0 = px(cx);
        const y0 = px(cy);
        if (out.some((q) => q.x >= x0 && q.x < x0 + px(4) && q.y >= y0 && q.y < y0 + px(4))) continue;
        const want = 1 + (R() < 0.4 ? 1 : 0);
        let placed = 0;
        for (let tries = 0; tries < 18 && placed < want; tries++) {
          const x = x0 + 6 + Math.floor(R() * (px(4) - 12));
          const y = y0 + 8 + Math.floor(R() * (px(4) - 12));
          const t = tileAt(x, y);
          if (t !== T.Grass && t !== T.Dirt && t !== T.Sand) continue;
          const list = t === T.Grass ? grassKinds : t === T.Sand ? ['rock', 'rock', 'tallGrass'] : earthKinds;
          const kind = list[Math.floor(R() * list.length)];
          const solid = kind === 'bush' || kind === 'bushFlower' || kind === 'rock' || kind === 'hedge';
          const hw = kind === 'flowerBed' || kind === 'hedge' ? 13 : 7;
          if (!clear(x, y, hw, solid, solid ? 28 : 18)) continue;
          const seed = Math.floor(R() * 12);
          const arg = kind === 'flowerBed' ? `${20 + 4 * (seed % 3)},${seed}` : kind === 'hedge' ? `${24 + 4 * (seed % 2)},${seed}` : kind === 'bushFlower' ? `${seed},${['4Q', 'Q5', 'P6', '0M'][seed % 4]}` : kind === 'flowers' ? String(seed % 6) : String(seed);
          add(kind, x, y, arg, solid);
          placed++;
        }
      }
  }
  return out;
}

export const FLORA: PropPlacement[] = buildFlora();
