/**
 * Client-only helpers to present town sprites outside the world: crop to the opaque box, add a
 * little patch of ground, and blit at an integer number of device pixels per art pixel.
 */
import { PAL, rng } from '@/world/px';
import { castShadow } from '@/world/art/shade';
import type { Building } from '@/world/art/buildings';

export type Box = { x0: number; y0: number; x1: number; y1: number };

/** Opaque bounding box of a canvas (x1/y1 exclusive). */
export function opaqueBox(c: HTMLCanvasElement): Box {
  const ctx = c.getContext('2d')!;
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      if (data[(y * c.width + x) * 4 + 3] > 0) {
        if (x < x0) x0 = x;
        if (x >= x1) x1 = x + 1;
        if (y < y0) y0 = y;
        if (y >= y1) y1 = y + 1;
      }
    }
  }
  if (x1 <= x0) return { x0: 0, y0: 0, x1: c.width, y1: c.height };
  return { x0, y0, x1, y1 };
}

function px(ctx: CanvasRenderingContext2D, ch: string, x: number, y: number, w = 1, h = 1) {
  ctx.fillStyle = PAL[ch];
  ctx.fillRect(x, y, w, h);
}

/**
 * A building standing on a small rounded island of grass with stepping stones to its door and a
 * soft cast shadow (light from the top-left). Returns a new canvas in art pixels.
 */
export function buildingScene(b: Building, seed = 1): HTMLCanvasElement {
  const box = opaqueBox(b.sprite.canvas);
  const m = 12; // side margin for the island
  const below = 12; // ground rows under the wall base
  const baseY = b.ay - box.y0; // wall base row inside the crop
  const w = box.x1 - box.x0 + m * 2;
  const h = Math.max(box.y1 - box.y0, baseY + below);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const r = rng(seed * 7919 + 13);

  // Grass island: rounded ends, light top rim, dark lower rim, a few tufts.
  const top = baseY - 6;
  const rows = h - top;
  for (let row = 0; row < rows; row++) {
    const t = row / Math.max(1, rows - 1);
    const inset = Math.round(Math.pow(Math.abs(t - 0.45) * 2, 2.2) * 9) + (row === 0 ? 3 : 0);
    const y = top + row;
    const x0 = inset, x1 = w - inset;
    const ch = row === 0 ? 'h' : row >= rows - 2 ? 'g' : 'G';
    px(ctx, ch, x0, y, x1 - x0, 1);
    if (row > 0 && row < rows - 2) {
      px(ctx, 'g', x0, y); // outline-ish edge
      px(ctx, 'g', x1 - 1, y);
      for (let x = x0 + 2; x < x1 - 2; x++) {
        const n = r();
        if (n < 0.05) px(ctx, 'h', x, y);
        else if (n < 0.075) px(ctx, 'g', x, y);
        else if (n > 0.995) px(ctx, row % 2 ? 'Q' : '6', x, y);
      }
    }
  }

  // Shadow falls down-right of the wall base.
  const cx = b.ax - box.x0 + m;
  castShadow(ctx, cx + 6, baseY + 2, Math.round((box.x1 - box.x0) * 0.42), 3, 0.24);

  // Building.
  ctx.drawImage(b.sprite.canvas, box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0, m, 0, box.x1 - box.x0, box.y1 - box.y0);

  // Stepping stones from the door.
  const dx = cx + b.door.x;
  for (let i = 0; i < 2; i++) {
    const sy = baseY + 3 + i * 4;
    const sx = dx - 2 + (i % 2 ? 2 : -1);
    if (sy + 2 >= h - 1) break;
    px(ctx, 'N', sx, sy, 5, 2);
    px(ctx, 'm', sx + 1, sy, 3, 1);
    px(ctx, 'n', sx + 1, sy + 2, 4, 1);
  }
  return c;
}

/**
 * Draw `src` into `dst` at the largest integer device-pixel scale that fits `availW` x `availH`
 * CSS pixels (capped at `maxCss` art-pixel size in CSS px). Sets the CSS size so it stays crisp.
 */
export function blitInteger(
  dst: HTMLCanvasElement,
  src: HTMLCanvasElement,
  availW: number,
  availH: number,
  maxCss = 6,
) {
  const dpr = window.devicePixelRatio || 1;
  const fit = Math.floor(Math.min((availW * dpr) / src.width, (availH * dpr) / src.height));
  const k = Math.max(1, Math.min(fit, Math.floor(maxCss * dpr)));
  dst.width = src.width * k;
  dst.height = src.height * k;
  dst.style.width = `${dst.width / dpr}px`;
  dst.style.height = `${dst.height / dpr}px`;
  const ctx = dst.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, dst.width, dst.height);
  ctx.drawImage(src, 0, 0, dst.width, dst.height);
}
