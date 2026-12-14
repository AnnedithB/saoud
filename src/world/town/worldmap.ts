import { PAL, rgb, rng } from '../px';
import { T, TH, TILE, TW } from './map';

/**
 * Illustrated world map (parchment): painted from the SAME terrain grid, buildings and trees as the
 * town, so the map, the minimap and the world never disagree. 4 px per tile.
 */
export const MAP_PX = 4;

export type MapData = {
  terrain: Uint8Array;
  buildings: { x0: number; y0: number; x1: number; y1: number; roof: string }[];
  trees: { x: number; y: number; kind: string }[];
};

export function paintWorldMap(canvas: HTMLCanvasElement, d: MapData) {
  const W = TW * MAP_PX;
  const H = TH * MAP_PX;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  const img = g.createImageData(W, H);
  const R = rng(5);
  const put = (x: number, y: number, ch: string) => {
    const [r, gg, b] = rgb(ch);
    const o = (y * W + x) * 4;
    img.data[o] = r;
    img.data[o + 1] = gg;
    img.data[o + 2] = b;
    img.data[o + 3] = 255;
  };
  const at = (tx: number, ty: number) => d.terrain[Math.max(0, Math.min(TH - 1, ty)) * TW + Math.max(0, Math.min(TW - 1, tx))];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const tx = Math.floor(x / MAP_PX);
      const ty = Math.floor(y / MAP_PX);
      const t = at(tx, ty);
      const n = R();
      let ch = 'i';
      if (t === T.Water) {
        // coast line: darker where land is next to the water
        const coast = at(tx - 1, ty) !== T.Water || at(tx + 1, ty) !== T.Water || at(tx, ty - 1) !== T.Water || at(tx, ty + 1) !== T.Water;
        ch = coast ? 'c' : 'B';
        if (!coast && (x + Math.floor(y / 3) * 2) % 9 === 0 && y % 3 === 0) ch = 'C'; // little wave marks
      } else if (t === T.Grass) ch = n < 0.12 ? 'G' : 'h';
      else if (t === T.Dirt) ch = n < 0.1 ? 'v' : 'x';
      else if (t === T.Sand) ch = 'y';
      else if (t === T.Plaza) ch = 'm';
      else if (t === T.Soil) ch = y % 3 === 0 ? 'D' : 'l';
      else if (t === T.Deck) ch = 'l';
      else if (t === T.Track) ch = (x + y) % 4 === 0 ? 'N' : 'n'; // kart circuit asphalt
      else if (t === T.Cliff) ch = y % 2 === 0 ? 'a' : 'A'; // rock face of the hills
      else if (t === T.Stairs) ch = y % 2 === 0 ? 'm' : 'N';
      put(x, y, ch);
    }
  g.putImageData(img, 0, 0);
  // Ink outline along coasts for an illustrated feel.
  g.fillStyle = PAL.b;
  for (let ty = 0; ty < TH; ty++)
    for (let tx = 0; tx < TW; tx++) {
      if (at(tx, ty) === T.Water || at(tx, ty) === T.Deck) continue;
      if (at(tx, ty + 1) === T.Water) g.fillRect(tx * MAP_PX, ty * MAP_PX + MAP_PX - 1, MAP_PX, 1);
      if (at(tx + 1, ty) === T.Water) g.fillRect(tx * MAP_PX + MAP_PX - 1, ty * MAP_PX, 1, MAP_PX);
      if (at(tx - 1, ty) === T.Water) g.fillRect(tx * MAP_PX, ty * MAP_PX, 1, MAP_PX);
    }
  // Forests as tree glyphs.
  for (const tr of d.trees) {
    const x = Math.round((tr.x / TILE) * MAP_PX);
    const y = Math.round((tr.y / TILE) * MAP_PX);
    g.fillStyle = PAL[tr.kind === 'blossom' ? 'P' : 'F'];
    g.fillRect(x - 2, y - 5, 5, 4);
    g.fillStyle = PAL[tr.kind === 'blossom' ? 'q' : 'j'];
    g.fillRect(x - 1, y - 5, 2, 1);
    g.fillStyle = PAL.d;
    g.fillRect(x, y - 1, 1, 2);
  }
  // Buildings as little roofs.
  for (const b of d.buildings) {
    const x0 = Math.round((b.x0 / TILE) * MAP_PX);
    const y0 = Math.round((b.y0 / TILE) * MAP_PX);
    const w = Math.max(4, Math.round(((b.x1 - b.x0) / TILE) * MAP_PX));
    const h = Math.max(4, Math.round(((b.y1 - b.y0) / TILE) * MAP_PX));
    g.fillStyle = PAL.K;
    g.fillRect(x0 - 1, y0 - 1, w + 2, h + 2);
    g.fillStyle = PAL[b.roof] ?? PAL.z;
    g.fillRect(x0, y0, w, h);
    g.fillStyle = PAL.i;
    g.fillRect(x0, y0 + h - 2, w, 2);
  }
  // Parchment vignette + frame.
  g.globalAlpha = 0.18;
  g.fillStyle = PAL.e;
  for (let i = 0; i < 6; i++) {
    g.fillRect(i, i, W - i * 2, 1);
    g.fillRect(i, H - 1 - i, W - i * 2, 1);
    g.fillRect(i, i, 1, H - i * 2);
    g.fillRect(W - 1 - i, i, 1, H - i * 2);
  }
  g.globalAlpha = 1;
  g.fillStyle = PAL.d;
  g.fillRect(0, 0, W, 2);
  g.fillRect(0, H - 2, W, 2);
  g.fillRect(0, 0, 2, H);
  g.fillRect(W - 2, 0, 2, H);
}
