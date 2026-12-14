import { rgb, rng, bayer } from '../px';
import { flowers, pebble, tuft } from '../art/nature';
import type { Anchored } from '../art/types';
import { buildTerrain, KART_HALF, KART_START, kartCentreline, raisedMask, T, TH, TILE, TW, WORLD_H, WORLD_W } from './map';
import { paintCircuit } from './kart-art';

/**
 * Ground baker: per-pixel terrain with organic (rounded, noise-jittered) edges, textured per terrain,
 * baked once into 256 px chunk canvases (bulk ImageData; yields between chunks).
 * Owner: terrain art agent (texture/colour rules), orchestrator (chunking/API).
 *
 * Look (docs/art-bible.md, ref 1): calm warm ochre earth in large soft tones; grass patches that sit
 * slightly raised (light lip on top, dark rim below, earth shadow under the rim); turquoise water that
 * deepens to blue with a crisp foam line.
 */

export const CS = 256;

function hash(x: number, y: number) {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf);
  const sy = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

export type Ground = {
  chunks: HTMLCanvasElement[];
  cols: number;
  rows: number;
  /** distance (tiles) from land for each tile (0 on land) */
  waterDist: Float32Array;
  terrainAtPx: (x: number, y: number) => number;
};

const isLand = (t: number) => t !== T.Water && t !== T.Deck;
const isGreen = (t: number) => t === T.Grass;

let preBaked: Promise<Ground> | null = null;
/**
 * Start the (deterministic, read-only) ground bake ahead of time, e.g. when the visitor hovers the
 * "Explore the world" link, so the rift has the town ready by the time it opens. The engine picks
 * the result up through `bakedGround`.
 */
export function preBakeGround(): Promise<Ground> {
  if (!preBaked) {
    preBaked = bakeGround(buildTerrain(), () => {}).catch((e) => {
      preBaked = null;
      throw e;
    });
  }
  return preBaked;
}
/** The pre-baked ground if one was started (and still valid); otherwise bake now. */
export function bakedGround(terrain: Uint8Array, onProgress: (p: number) => void): Promise<Ground> {
  if (preBaked) {
    const p = preBaked;
    return p.then((g) => {
      onProgress(1);
      return g;
    });
  }
  return bakeGround(terrain, onProgress);
}

export async function bakeGround(terrain: Uint8Array, onProgress: (p: number) => void): Promise<Ground> {
  const tileAt = (tx: number, ty: number) => terrain[Math.max(0, Math.min(TH - 1, ty)) * TW + Math.max(0, Math.min(TW - 1, tx))];

  // ---- Per-pixel terrain (once). Bilinear vote between the 4 nearest tile centres at a noise-jittered
  // position: corners come out rounded and edges wander organically. Decks and crop beds stay crisp.
  const PW = WORLD_W;
  const PH = WORLD_H;
  const tp = new Uint8Array(PW * PH);
  const votes = new Float32Array(10);
  // Kart circuit: the asphalt follows the smooth centreline (tiles only bound it). Per track tile, the
  // nearby centreline samples; per pixel, distance + arc length (for kerb stripes and the start line).
  const kart = kartCentreline();
  const kartNear: Map<number, number[]> = new Map();
  for (let ty = 0; ty < TH; ty++)
    for (let tx = 0; tx < TW; tx++) {
      if (tileAt(tx, ty) !== T.Track) continue;
      const cx = (tx + 0.5) * TILE;
      const cy = (ty + 0.5) * TILE;
      const list: number[] = [];
      kart.forEach((p, i) => {
        if (Math.abs(p.x - cx) < KART_HALF + 16 && Math.abs(p.y - cy) < KART_HALF + 16) list.push(i);
      });
      kartNear.set(ty * TW + tx, list);
    }
  /** Nearest centreline sample to a pixel: distance, arc length and signed offset across the track. */
  const kartAt = (x: number, y: number) => {
    let bd = 1e9;
    let bi = 0;
    for (const i of kartNear.get(((y / TILE) | 0) * TW + ((x / TILE) | 0)) ?? []) {
      const d = (kart[i].x - x - 0.5) ** 2 + (kart[i].y - y - 0.5) ** 2;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    const a = kart[bi];
    const b = kart[(bi + 1) % kart.length];
    const o = ((b.x - a.x) * (y + 0.5 - a.y) - (b.y - a.y) * (x + 0.5 - a.x)) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
    return { d: Math.sqrt(bd), s: a.s, o };
  };
  // Yield to the browser now and then: this pass is long, and the rift animation that covers the
  // screen while the town loads must keep getting frames.
  let sliceT = performance.now();
  const slice = async () => {
    if (performance.now() - sliceT < 16) return;
    await new Promise<void>((res) => {
      const bail = setTimeout(res, 40);
      requestAnimationFrame(() => {
        clearTimeout(bail);
        setTimeout(res, 0);
      });
    });
    sliceT = performance.now();
  };
  for (let y = 0; y < PH; y++) {
    if ((y & 15) === 0) await slice();
    for (let x = 0; x < PW; x++) {
      const near = tileAt((x / TILE) | 0, (y / TILE) | 0);
      if (near === T.Track) {
        tp[y * PW + x] = kartAt(x, y).d < KART_HALF ? T.Track : T.Grass;
        continue;
      }
      if (near === T.Deck || near === T.Soil || near === T.Stairs) {
        tp[y * PW + x] = near;
        continue;
      }
      const jx = x + (vnoise(x / 11, y / 11) - 0.5) * 10 + (vnoise(x / 4 + 70, y / 4) - 0.5) * 1.6;
      const jy = y + (vnoise(x / 13 + 40, y / 9 + 17) - 0.5) * 9;
      const fx = jx / TILE - 0.5;
      const fy = jy / TILE - 0.5;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const ax = fx - x0;
      const ay = fy - y0;
      votes.fill(0);
      const t00 = tileAt(x0, y0);
      const t10 = tileAt(x0 + 1, y0);
      const t01 = tileAt(x0, y0 + 1);
      const t11 = tileAt(x0 + 1, y0 + 1);
      votes[t00] += (1 - ax) * (1 - ay);
      votes[t10] += ax * (1 - ay);
      votes[t01] += (1 - ax) * ay;
      votes[t11] += ax * ay;
      votes[T.Deck] = 0;
      votes[T.Soil] = 0;
      votes[T.Stairs] = 0;
      votes[T.Track] = 0;
      votes[T.Cliff] *= 1.8; // rock rims stay continuous (no gaps from the edge jitter)
      let best = near;
      let bw = 0;
      for (let k = 0; k < votes.length; k++)
        if (votes[k] > bw) {
          bw = votes[k];
          best = k;
        }
      tp[y * PW + x] = best;
    }
  }
  const at = (x: number, y: number) => tp[Math.max(0, Math.min(PH - 1, y)) * PW + Math.max(0, Math.min(PW - 1, x))];
  const terrainAtPx = (x: number, y: number) => at(Math.floor(x), Math.floor(y));
  const raised = raisedMask();
  /** On top of a hill (not its cliff band): the upper level. Everything else counts as lower ground. */
  const raisedPx = (x: number, y: number) => {
    const tx = Math.max(0, Math.min(TW - 1, (x / TILE) | 0));
    const ty = Math.max(0, Math.min(TH - 1, (y / TILE) | 0));
    const t = terrain[ty * TW + tx];
    return raised[ty * TW + tx] === 1 && t !== T.Cliff && t !== T.Stairs;
  };

  // ---- Water depth: BFS distance from land on tiles.
  const waterDist = new Float32Array(TW * TH);
  const q: number[] = [];
  for (let i = 0; i < TW * TH; i++) {
    if (terrain[i] === T.Water) waterDist[i] = 1e9;
    else q.push(i);
  }
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    const x = i % TW;
    const y = (i / TW) | 0;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= TW || ny >= TH) continue;
      const j = ny * TW + nx;
      if (waterDist[j] > waterDist[i] + 1) {
        waterDist[j] = waterDist[i] + 1;
        q.push(j);
      }
    }
  }
  const depthAt = (x: number, y: number) => {
    const fx = x / TILE - 0.5;
    const fy = y / TILE - 0.5;
    const x0 = Math.max(0, Math.min(TW - 1, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(TH - 1, Math.floor(fy)));
    const x1 = Math.min(TW - 1, x0 + 1);
    const y1 = Math.min(TH - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    const d = (i: number) => Math.min(6, waterDist[i]);
    return d(y0 * TW + x0) * (1 - tx) * (1 - ty) + d(y0 * TW + x1) * tx * (1 - ty) + d(y1 * TW + x0) * (1 - tx) * ty + d(y1 * TW + x1) * tx * ty;
  };

  // Pixel distance (0..4) to the nearest land, for the shoreline bands.
  const shoreDist = (x: number, y: number) => {
    for (let r = 1; r <= 4; r++) {
      if (isLand(at(x - r, y)) || isLand(at(x + r, y)) || isLand(at(x, y - r)) || isLand(at(x, y + r))) return r;
      if (r <= 3 && (isLand(at(x - r, y - r)) || isLand(at(x + r, y - r)) || isLand(at(x - r, y + r)) || isLand(at(x + r, y + r)))) return r + 0.5;
    }
    return 9;
  };

  // ---- Colour rules. Each returns a palette char.
  const earth = (x: number, y: number): string => {
    // Shadow cast by a cliff face above.
    if (at(x, y - 1) === T.Cliff) return 'u';
    if (at(x, y - 2) === T.Cliff) return hash(x, y) < 0.7 ? 'u' : 'v';
    if (at(x, y - 3) === T.Cliff) return 'v';
    // A raised grass patch above: dark lip, then a soft shadow band.
    const up1 = at(x, y - 1);
    if (isGreen(up1)) return 'u';
    const up2 = at(x, y - 2);
    if (isGreen(up2)) return hash(x, y) < 0.7 ? 'v' : 'u';
    if (isGreen(at(x, y - 3)) && hash(x, y) < 0.35) return 'v';
    // Bank face down into water.
    const dn1 = at(x, y + 1);
    if (dn1 === T.Water) return 'u';
    if (at(x, y + 2) === T.Water) return 'v';
    const hs = hash(x, y);
    // Large calm tonal areas: mostly w, soft v patches with a slightly wavy edge.
    const low = vnoise(x / 52, y / 46) * 0.72 + vnoise(x / 13 + 100, y / 11 + 50) * 0.28;
    if (low < 0.255) {
      if (hs < 0.012) return 'u';
      return 'v';
    }
    // Sparse small light highlights (2x1 clusters), mostly on the bright side of the field.
    if (low > 0.5 && hash((x >> 1) + 911, y) < 0.003) return 'x';
    if (low > 0.62 && vnoise(x / 3.2 + 300, y / 3.2) > 0.86) return 'x';
    if (hs < 0.006) return 'u';
    if (hs > 0.985) return 'v';
    return 'w';
  };

  const grass = (x: number, y: number): string => {
    // Shadow cast by a cliff face above (cliff tops read as grass for the edge rules below).
    if (at(x, y) !== T.Cliff && at(x, y - 1) === T.Cliff && !raisedPx(x, y)) return 'g';
    if (at(x, y) !== T.Cliff && at(x, y - 2) === T.Cliff && !raisedPx(x, y) && hash(x, y) < 0.75) return 'g';
    const dn1 = at(x, y + 1);
    const dn2 = at(x, y + 2);
    const gr = (t: number) => t === T.Grass || t === T.Soil || t === T.Cliff;
    const raisedEdge = (t: number) => !gr(t);
    // Lower rim: 1 px solid, a 2nd px that comes and goes smoothly.
    if (raisedEdge(dn1)) return 'g';
    if (raisedEdge(dn2) && vnoise(x / 5 + 13, y / 5) > 0.45) return 'g';
    // Upper lip catches the light.
    const up1 = at(x, y - 1);
    if (!gr(up1)) return vnoise(x / 4 + 7, y / 4) > 0.62 ? 'H' : 'h';
    if (!gr(at(x, y - 2)) && vnoise(x / 6 + 3, y / 6 + 9) > 0.5) return 'h';
    // Sides: lit on the left, shaded on the right.
    if (!gr(at(x + 1, y))) return 'g';
    if (!gr(at(x - 1, y))) return 'h';
    // Small dark tuft strokes, one possible per 7x7 cell ("v" shape with a lit tip).
    const cx = Math.floor(x / 7);
    const cy = Math.floor(y / 7);
    const hc = hash(cx + 501, cy + 77);
    if (hc < 0.2) {
      const ox = cx * 7 + 1 + Math.floor(hash(cx, cy + 9) * 4);
      const oy = cy * 7 + 1 + Math.floor(hash(cx + 3, cy) * 4);
      const dx = x - ox;
      const dy = y - oy;
      if (dy === 1 && dx === 1) return 'g';
      if (dy === 0 && (dx === 0 || dx === 2)) return 'g';
      if (dy === -1 && (dx === 0 || dx === 2)) return 'h';
    }
    // Calm body with soft lighter areas (no single scattered pixels).
    const low = vnoise(x / 30 + 200, y / 26) * 0.75 + vnoise(x / 8, y / 8 + 300) * 0.25;
    if (low > (raisedPx(x, y) ? 0.66 : 0.79)) return 'h'; // hill tops catch a little more light
    if (low < 0.22) return hash(x, y) < 0.05 ? 'g' : 'G';
    return 'G';
  };

  const sand = (x: number, y: number): string => {
    if (at(x, y + 1) === T.Water) return 's';
    if (at(x, y + 2) === T.Water || at(x, y + 3) === T.Water) return hash(x, y) < 0.6 ? 's' : 't';
    if (isGreen(at(x, y - 1))) return 's';
    const low = vnoise(x / 34, y / 22 + 60) * 0.75 + vnoise(x / 9, y / 9) * 0.25;
    const hs = hash(x, y);
    if (hs < 0.012) return 's';
    if (low > 0.73) return hs > 0.97 ? 't' : 'y';
    return 't';
  };

  const plaza = (x: number, y: number): string => {
    // Curb: 1 px darker rim where the cobbles meet earth.
    if (at(x, y - 1) !== T.Plaza || at(x - 1, y) !== T.Plaza || at(x + 1, y) !== T.Plaza) return 'N';
    if (at(x, y + 1) !== T.Plaza) return 'n';
    const row = Math.floor(y / 5);
    const off = row % 2 ? 3 : 0;
    const cx = (x + off) % 7;
    const cy = y % 5;
    if (cx === 0 || cy === 0) return 'N';
    const tone = hash(Math.floor((x + off) / 7), row);
    if (cy === 1 && cx <= 2) return tone < 0.2 ? 'm' : 'M';
    if (cy === 4 && cx >= 5) return 'N';
    return tone < 0.2 ? 'N' : 'm';
  };

  const soil = (x: number, y: number): string => {
    if (at(x, y - 1) !== T.Soil) return 'l';
    if (at(x, y + 1) !== T.Soil || at(x + 1, y) !== T.Soil || at(x - 1, y) !== T.Soil) return 'd';
    const row = Math.floor(y / 5);
    const ry = y % 5;
    const sx = (x + row * 2) % 6;
    // Crop sprouts sitting on each ridge.
    if (ry === 1 && sx === 2) return 'J';
    if (ry === 2 && (sx === 1 || sx === 3)) return 'j';
    if (ry === 2 && sx === 2) return 'F';
    if (ry === 4) return 'd';
    if (ry === 0) return 'l';
    return hash(x, y) < 0.04 ? 'd' : 'D';
  };

  const deck = (x: number, y: number): string => {
    const up = at(x, y - 1);
    const dn = at(x, y + 1);
    if (up === T.Water || dn === T.Water) return 'K';
    if (at(x, y + 2) === T.Water) return 'd';
    if (x % 5 === 0) return 'd';
    if (x % 5 === 1) return 'L';
    return hash(x >> 2, y >> 3) < 0.1 ? 'D' : 'l';
  };

  const water = (x: number, y: number): string => {
    // North bank: a dark line right under the land edge (the bank's shadow), then shallows.
    // Beaches slope into the sea instead: they get the white foam line.
    const above = at(x, y - 1);
    if (isLand(above) && above !== T.Sand) return 'k';
    const sd = shoreDist(x, y);
    if (sd <= 1) return vnoise(x / 3 + 17, y / 3) > 0.5 ? 'W' : 'C';
    if (sd <= 1.5) return 'C';
    const d = depthAt(x, y) + (vnoise(x / 9, y / 9) - 0.5) * 0.5 + (sd < 9 ? (sd - 4) * 0.08 : 0);
    // Soft ordered dither only across depth transitions.
    const v = d + (bayer(x, y) - 0.5) * 0.24;
    if (sd <= 2.5) return 'C';
    if (v < 1.3) return 'c';
    if (v < 3.7) return 'B';
    return 'b';
  };

  // Cliff: the lower FACE px of a cliff band (above lower ground) are a stone face with a lit top edge and
  // a dark base; band sides facing lower ground get a narrow rock side; everything else is grass on top.
  const FACE = 17;
  const cliff = (x: number, y: number): string => {
    let d = 0;
    while (d < 40 && at(x, y + d + 1) === T.Cliff) d++;
    const lowBelow = !raisedPx(x, y + d + 1) && at(x, y + d + 1) !== T.Stairs;
    if (lowBelow && d < FACE) {
      if (d === 0) return 'k';
      if (d === 1) return hash(x, y) < 0.7 ? 'k' : 'n';
      if (d === 2) return 'n';
      if (d === FACE - 1) return 'M';
      if (d === FACE - 2) return hash(x, y) < 0.8 ? 'm' : 'M';
      // Rough rock: irregular 3-5 px courses of boulders, staggered joints, lit upper-left of each boulder,
      // darker toward the base.
      const k = FACE - 3 - d;
      const course = Math.floor(k / 4);
      const cy = k % 4;
      const bw = 6 + Math.floor(hash(course, x >> 3) * 5);
      const bx = (x + course * 5 + Math.floor(hash(course, 7) * 4)) % bw;
      if (cy === 3) return hash(x >> 1, course) < 0.7 ? 'n' : 'k';
      if (bx === 0) return hash(x, course) < 0.8 ? 'n' : 'k';
      const h = hash(x, y);
      if (h > 0.97 && d > FACE - 6) return 'j'; // moss
      if (cy === 0 && bx <= 3) return 'M';
      if (bx <= 2) return 'm';
      if (h < 0.06) return 'n';
      return d < 6 ? (h < 0.5 ? 'N' : 'n') : 'N';
    }
    if (lowBelow && d === FACE) return 'g';
    for (let k = 1; k <= 3; k++) {
      const l = at(x - k, y);
      if (l !== T.Cliff && l !== T.Stairs && !raisedPx(x - k, y)) return k === 1 ? 'K' : k === 2 ? 'M' : 'm';
      const r = at(x + k, y);
      if (r !== T.Cliff && r !== T.Stairs && !raisedPx(x + k, y)) return k === 1 ? 'K' : 'n';
    }
    return grass(x, y);
  };

  // Stone steps (crisp): 4 px steps with a lit nose and a shadowed riser, dark cheek walls either side.
  const stairs = (x: number, y: number): string => {
    if (at(x - 1, y) !== T.Stairs || at(x + 1, y) !== T.Stairs) return 'K';
    if (at(x - 2, y) !== T.Stairs) return 'N';
    if (at(x + 2, y) !== T.Stairs) return 'n';
    if (at(x, y + 1) !== T.Stairs) return 'k';
    const r = y % 4;
    if (r === 0) return 'M';
    if (r === 3) return 'n';
    return hash(x, y) < 0.08 ? 'N' : 'm';
  };

  // Kart asphalt: dark grey with a subtle speckle, red/white kerbs on both edges, chequered start line.
  const track = (x: number, y: number): string => {
    const k = kartAt(x, y);
    const d = k.d;
    if (Math.abs(x + 0.5 - KART_START.x) < 4 && Math.abs(y + 0.5 - KART_START.y) < KART_HALF - 3) return (Math.floor((x + 4 - KART_START.x) / 4) + Math.floor((y - KART_START.y + 64) / 4)) % 2 ? 'K' : 'I';
    if (d > KART_HALF - 3.2) return Math.floor((k.s + (k.o > 0 ? 0 : 3)) / 6) % 2 ? '3' : 'I';
    if (d > KART_HALF - 4.2) return 'k';
    const h = hash(x, y);
    if (h < 0.05) return 'N';
    if (h > 0.985) return 'k';
    return 'n';
  };

  const colour = (x: number, y: number): string => {
    switch (at(x, y)) {
      case T.Cliff:
        return cliff(x, y);
      case T.Stairs:
        return stairs(x, y);
      case T.Track:
        return track(x, y);
      case T.Grass:
        return grass(x, y);
      case T.Dirt:
        return earth(x, y);
      case T.Sand:
        return sand(x, y);
      case T.Plaza:
        return plaza(x, y);
      case T.Soil:
        return soil(x, y);
      case T.Deck:
        return deck(x, y);
      case T.Water:
      default:
        return water(x, y);
    }
  };

  // ---- Decals scattered over the ground (baked, static). Checked at the foot pixel, not just the tile.
  const R = rng(17);
  const decals: { a: Anchored; x: number; y: number }[] = [];
  const tufts = Array.from({ length: 6 }, (_, i) => tuft(i));
  const flowerSets = Array.from({ length: 8 }, (_, i) => flowers(i));
  const pebbles = Array.from({ length: 5 }, (_, i) => pebble(i));
  const footOk = (x: number, y: number, t: number, w: number) =>
    at(x, y) === t && at(x - w, y) === t && at(x + w, y) === t && at(x, y - 3) === t && at(x, y + 2) === t;
  for (let ty = 0; ty < TH; ty++)
    for (let tx = 0; tx < TW; tx++) {
      const t = terrain[ty * TW + tx];
      const r = R();
      const x = tx * TILE + Math.floor(R() * 12) + 2;
      const y = ty * TILE + Math.floor(R() * 12) + 2;
      if (t === T.Grass) {
        if (r < 0.13) {
          if (footOk(x, y, T.Grass, 3)) decals.push({ a: tufts[Math.floor(R() * tufts.length)], x, y });
        } else if (r < 0.185) {
          if (footOk(x, y, T.Grass, 6)) decals.push({ a: flowerSets[Math.floor(R() * flowerSets.length)], x, y });
        }
      } else if (t === T.Dirt && r < 0.04) {
        if (footOk(x, y, T.Dirt, 2)) decals.push({ a: pebbles[Math.floor(R() * pebbles.length)], x, y });
      } else if (t === T.Sand && r < 0.03) {
        if (footOk(x, y, T.Sand, 2)) decals.push({ a: pebbles[Math.floor(R() * pebbles.length)], x, y });
      }
    }

  // ---- Bake chunks.
  const pal: Record<string, [number, number, number]> = {};
  const P = (ch: string) => (pal[ch] ??= rgb(ch));
  const cols = Math.ceil(WORLD_W / CS);
  const rows = Math.ceil(WORLD_H / CS);
  const chunks: HTMLCanvasElement[] = [];
  for (let cy = 0; cy < rows; cy++)
    for (let cx = 0; cx < cols; cx++) {
      const c = document.createElement('canvas');
      c.width = CS;
      c.height = CS;
      const g = c.getContext('2d')!;
      const img = g.createImageData(CS, CS);
      for (let y = 0; y < CS; y++)
        for (let x = 0; x < CS; x++) {
          const wx = cx * CS + x;
          const wy = cy * CS + y;
          const [r, gg, b] = wx < WORLD_W && wy < WORLD_H ? P(colour(wx, wy)) : P('b');
          const o = (y * CS + x) * 4;
          img.data[o] = r;
          img.data[o + 1] = gg;
          img.data[o + 2] = b;
          img.data[o + 3] = 255;
        }
      g.putImageData(img, 0, 0);
      for (const d of decals) {
        const lx = d.x - d.a.ax - cx * CS;
        const ly = d.y - d.a.ay - cy * CS;
        if (lx > CS || ly > CS || lx + d.a.sprite.w < 0 || ly + d.a.sprite.h < 0) continue;
        g.drawImage(d.a.sprite.canvas, lx, ly);
      }
      chunks.push(c);
      onProgress(chunks.length / (cols * rows));
      await new Promise((r) => setTimeout(r, 0));
    }
  paintCircuit(chunks, cols, CS); // run-off, tyre walls, signs, sand trap, crowd (kart-art.ts)
  return { chunks, cols, rows, waterDist, terrainAtPx };
}
