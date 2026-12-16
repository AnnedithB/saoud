import { buildTerrain, buildTreeCandidates, LANDMARKS, LOCATIONS, raisedMask, T, TH, TILE, TW } from '@/world/town/map';
import { PAL, rgb, rng } from '@/world/px';

/**
 * Terrain for the rift, derived from the same grid the world is built from: a height field (4 samples per
 * tile) and a painted colour map. Built once, on the first hover of a rift link.
 */

export const HS = 4; // height samples per tile

function blur(src: Float32Array, w: number, h: number, passes: number): Float32Array {
  let a = src;
  for (let p = 0; p < passes; p++) {
    const b = new Float32Array(a.length);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = Math.min(w - 1, Math.max(0, x + dx));
            const yy = Math.min(h - 1, Math.max(0, y + dy));
            s += a[yy * w + xx];
          }
        b[y * w + x] = s / 9;
      }
    a = b;
  }
  return a;
}

/** Chamfer distance (tiles) from every cell to the nearest seed cell (cells whose mask class equals `seed`). */
function chamfer(mask: Float32Array, seed: number): Float32Array {
  const INF = 1e6;
  const d = new Float32Array(TW * TH);
  for (let i = 0; i < d.length; i++) d[i] = (mask[i] > 0.5 ? 1 : 0) === seed ? 0 : INF;
  const D = Math.SQRT2;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= TW || y >= TH ? INF : d[y * TW + x]);
  for (let y = 0; y < TH; y++)
    for (let x = 0; x < TW; x++) {
      const i = y * TW + x;
      d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D);
    }
  for (let y = TH - 1; y >= 0; y--)
    for (let x = TW - 1; x >= 0; x--) {
      const i = y * TW + x;
      d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D);
    }
  return d;
}


export type TerrainData = {
  heightW: number;
  heightH: number;
  /** RGBA float: R relief height (tiles), G water field (0..1) */
  height: Float32Array;
  /** the town painted from the same grid, 8 px per tile */
  world: HTMLCanvasElement;
};

export function buildTerrainData(heightCfg = { land: 1.5, hill: 3.4, sea: 1.6 }): TerrainData {
  const terrain = buildTerrain();
  const water = new Float32Array(TW * TH);
  for (let i = 0; i < water.length; i++) {
    const x = i % TW;
    const y = Math.floor(i / TW);
    const pier = y >= 68 && y < 80 && x >= 44 && x <= 46; // the harbour pier (the sound now lies between it and the south shore)
    water[i] = terrain[i] === T.Water || (terrain[i] === T.Deck && !pier) ? 1 : 0;
  }
  const raised = raisedMask();
  const hill = new Float32Array(TW * TH);
  for (let i = 0; i < hill.length; i++) hill[i] = raised[i];
  const wf2 = blur(water, TW, TH, 2);
  const hf2 = blur(hill, TW, TH, 2);
  const hf5 = blur(hill, TW, TH, 5);
  const dLand = chamfer(water, 1); // for land tiles: distance (tiles) to the nearest water
  const dSea = chamfer(water, 0); // for water tiles: distance to the nearest land
  const coarse = new Float32Array(TW * TH);
  for (let i = 0; i < coarse.length; i++) {
    // land climbs away from every shore (concentric to the coast, the lake and the stream); the sea deepens offshore
    const land = 0.1 + heightCfg.land * (1 - Math.exp(-((dLand[i] / 11) ** 1.6)));
    const sea = -0.22 - heightCfg.sea * (1 - Math.exp(-dSea[i] / 5));
    coarse[i] = (water[i] ? sea : land) + heightCfg.hill * hf2[i] + 1.1 * hf5[i];
  }
  // upsample (bilinear on tile centres) to HS samples per tile, then smooth
  const W = TW * HS;
  const H = TH * HS;
  const up = new Float32Array(W * H);
  const wup = new Float32Array(W * H);
  const cs = (arr: Float32Array, x: number, y: number) => arr[Math.min(TH - 1, Math.max(0, y)) * TW + Math.min(TW - 1, Math.max(0, x))];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const fx = (x + 0.5) / HS - 0.5;
      const fy = (y + 0.5) / HS - 0.5;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      const bil = (arr: Float32Array) =>
        (cs(arr, x0, y0) * (1 - tx) + cs(arr, x0 + 1, y0) * tx) * (1 - ty) + (cs(arr, x0, y0 + 1) * (1 - tx) + cs(arr, x0 + 1, y0 + 1) * tx) * ty;
      up[y * W + x] = bil(coarse);
      wup[y * W + x] = bil(wf2);
    }
  const hs = blur(up, W, H, 3);
  const height = new Float32Array(W * H * 4);
  let hMin = Infinity;
  let hMax = -Infinity;
  for (let i = 0; i < W * H; i++) {
    height[i * 4] = hs[i];
    height[i * 4 + 1] = wup[i];
    hMin = Math.min(hMin, hs[i]);
    hMax = Math.max(hMax, hs[i]);
  }

  // ---------------------------------------------------------------- colour: the town palette, painted from the same grid
  const world = document.createElement('canvas');
  const trees = buildTreeCandidates()
    .filter((t) => terrain[Math.min(TH - 1, Math.floor(t.y / TILE)) * TW + Math.min(TW - 1, Math.floor(t.x / TILE))] === T.Grass)
    .map((t) => ({ x: t.x, y: t.y, kind: t.kind as string }));
  const roofOf: Record<string, string> = { thatch: 'A', teal: 'U', slate: 'n', pink: 'x', violet: 'U', plank: 'D' };
  const buildings = LOCATIONS.flatMap((l) => {
    const b = l.building;
    if (!b) return [];
    return [{ x0: b.x - b.w / 2, y0: b.y - 44, x1: b.x + b.w / 2, y1: b.y - 4, roof: roofOf[b.roof as string] ?? 'z' }];
  }).concat(
    LANDMARKS.map((m) => {
      const w = m.kind === 'castle' ? 112 : m.kind === 'stable' ? 80 : 64;
      const h = m.kind === 'castle' ? 80 : 44;
      return { x0: m.x - w / 2, y0: m.y - h, x1: m.x + w / 2, y1: m.y - 4, roof: m.kind === 'castle' ? 'N' : m.kind === 'stable' ? 'A' : 'm' };
    }),
  );
  paintColour(world, terrain, trees, buildings);
  return { heightW: W, heightH: H, height, world };
}

export const CP = 8; // colour texels per tile

/**
 * Lab copy of src/world/town/worldmap.ts paintWorldMap, retuned toward the live ground's hues (ochre
 * dirt, cobbled square, brighter water) and at 8 px/tile, so the landing dissolve has less to change.
 */
function paintColour(
  canvas: HTMLCanvasElement,
  terrain: Uint8Array,
  trees: { x: number; y: number; kind: string }[],
  buildings: { x0: number; y0: number; x1: number; y1: number; roof: string }[],
) {
  const W = TW * CP;
  const H = TH * CP;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  const img = g.createImageData(W, H);
  const R = rng(5);
  const at = (tx: number, ty: number) => terrain[Math.max(0, Math.min(TH - 1, ty)) * TW + Math.max(0, Math.min(TW - 1, tx))];
  // low-frequency patches so big areas are not flat (the live ground has darker grass and earth blotches)
  const patch = (x: number, y: number) => Math.sin(x * 0.045 + Math.sin(y * 0.03) * 2) * Math.cos(y * 0.05 - x * 0.013) ;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const tx = Math.floor(x / CP);
      const ty = Math.floor(y / CP);
      const t = at(tx, ty);
      const n = R();
      const pz = patch(x, y);
      let ch = 'h';
      if (t === T.Water) {
        let coast = false;
        for (let dy = -1; dy <= 1 && !coast; dy++) for (let dx = -1; dx <= 1; dx++) if (at(tx + dx, ty + dy) !== T.Water && at(tx + dx, ty + dy) !== T.Deck) coast = true;
        ch = coast ? 'c' : 'B';
        if ((x + Math.floor(y / 4) * 3) % 13 === 0 && y % 4 === 0) ch = coast ? 'C' : 'c';
      } else if (t === T.Grass) ch = pz > 0.55 ? (n < 0.5 ? 'G' : 'h') : n < 0.06 ? 'G' : n > 0.985 ? 'H' : 'h';
      else if (t === T.Dirt) ch = pz > 0.5 && n < 0.5 ? 'v' : n < 0.07 ? 'v' : n > 0.97 ? 'x' : 'w';
      else if (t === T.Sand) ch = n < 0.1 ? 't' : 'y';
      else if (t === T.Plaza) {
        // cobbles: 4x2 bricks, alternate rows offset
        const row = Math.floor(y / 2);
        const bx = (x + (row % 2) * 2) % 4;
        ch = y % 2 === 1 || bx === 0 ? 'N' : n < 0.12 ? 'M' : 'm';
      } else if (t === T.Soil) ch = y % 3 === 0 ? 'D' : 'l';
      else if (t === T.Deck) ch = x % 4 === 0 ? 'D' : 'l';
      else if (t === T.Track) ch = n < 0.08 ? 'N' : 'n';
      else if (t === T.Cliff) ch = y % 3 === 0 ? 'a' : 'A';
      else if (t === T.Stairs) ch = y % 2 === 0 ? 'm' : 'N';
      const [r, gg, b] = rgb(ch);
      const o = (y * W + x) * 4;
      img.data[o] = r;
      img.data[o + 1] = gg;
      img.data[o + 2] = b;
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  g.fillStyle = PAL.b;
  for (let ty = 0; ty < TH; ty++)
    for (let tx = 0; tx < TW; tx++) {
      if (at(tx, ty) === T.Water || at(tx, ty) === T.Deck) continue;
      if (at(tx, ty + 1) === T.Water) g.fillRect(tx * CP, ty * CP + CP - 1, CP, 1);
    }
  // the square's own furniture (fallback stand-in only has these): fountain and the two market stalls
  {
    const fx = 48.5 * CP + CP / 2;
    const fy = 39 * CP;
    for (let y = -16; y <= 16; y++)
      for (let x = -16; x <= 16; x++) {
        const d = Math.hypot(x, y * 1.15);
        if (d > 15) continue;
        g.fillStyle = d > 12.5 ? PAL.n : d > 10.5 ? PAL.M : d < 3 ? PAL.m : (x + y) % 5 === 0 ? PAL.C : PAL.B;
        g.fillRect(fx + x, fy + y, 1, 1);
      }
    for (const [sx, roof] of [[43, '4'], [54, 'U']] as const) {
      const x0 = sx * CP - 10;
      const y0 = 43.5 * CP;
      g.fillStyle = PAL.K;
      g.fillRect(x0 - 1, y0 - 1, 22, 14);
      for (let i = 0; i < 20; i += 4) {
        g.fillStyle = PAL[roof];
        g.fillRect(x0 + i, y0, 2, 7);
        g.fillStyle = PAL.I;
        g.fillRect(x0 + i + 2, y0, 2, 7);
      }
      g.fillStyle = PAL.D;
      g.fillRect(x0, y0 + 7, 20, 5);
    }
  }
  const s = CP / TILE;
  for (const tr of trees) {
    const x = Math.round(tr.x * s);
    const y = Math.round(tr.y * s);
    g.fillStyle = PAL.f;
    g.fillRect(x - 5, y - 9, 11, 9);
    g.fillStyle = PAL[tr.kind === 'blossom' ? 'J' : tr.kind === 'conifer' ? 'F' : 'j'];
    g.fillRect(x - 4, y - 10, 9, 8);
    g.fillStyle = PAL[tr.kind === 'blossom' ? 'h' : 'J'];
    g.fillRect(x - 2, y - 10, 4, 2);
    g.fillStyle = PAL.d;
    g.fillRect(x - 1, y - 2, 2, 3);
  }
  for (const b of buildings) {
    const x0 = Math.round(b.x0 * s);
    const y0 = Math.round(b.y0 * s);
    const w = Math.max(6, Math.round((b.x1 - b.x0) * s));
    const h = Math.max(6, Math.round((b.y1 - b.y0) * s));
    g.fillStyle = PAL.K;
    g.fillRect(x0 - 1, y0 - 1, w + 2, h + 2);
    g.fillStyle = PAL[b.roof] ?? PAL.z;
    g.fillRect(x0, y0, w, h);
    g.fillStyle = PAL.i;
    g.fillRect(x0, y0 + h - 4, w, 4);
  }
}
