import { drawText, PAL, rng } from '../px';
import { castShadow } from '../art/shade';
import type { CharacterSprites } from '../art/types';

/**
 * Interiors: warm, detailed rooms shown when entering key buildings (content opens over them).
 * Drawn procedurally into the full view; the room is centred and sized to the logical viewport.
 */

export type InteriorId = 'about' | 'education' | 'switch' | 'skills';
export const INTERIORS: readonly string[] = ['about', 'education', 'switch', 'skills'];

const CELLS = 188;
const APPROVED = (() => {
  const R = rng(1337);
  const s = new Set<number>();
  while (s.size < 15) s.add(Math.floor(R() * CELLS));
  return s;
})();

type F = (ch: string, x: number, y: number, w: number, h: number) => void;

function room(f: F, x: number, y: number, w: number, h: number, wall: [string, string, string], floor: [string, string, string]) {
  const wallH = Math.round(h * 0.42);
  // Back wall + wainscot + skirting.
  f('K', x - 2, y - 2, w + 4, h + 4);
  f(wall[1], x, y, w, wallH);
  f(wall[2], x, y, w, 2);
  for (let i = 0; i < w; i += 6) f(wall[0], x + i, y + 4, 1, wallH - 14);
  f('D', x, y + wallH - 12, w, 10);
  f('l', x, y + wallH - 12, w, 1);
  f('d', x, y + wallH - 2, w, 2);
  // Plank floor.
  f(floor[1], x, y + wallH, w, h - wallH);
  for (let yy = y + wallH + 5; yy < y + h; yy += 6) f(floor[0], x, yy, w, 1);
  for (let yy = y + wallH; yy < y + h; yy += 6) for (let xx = x + ((yy / 6) % 2 ? 10 : 24); xx < x + w; xx += 28) f(floor[0], xx, yy, 1, 6);
  for (let yy = y + wallH + 1; yy < y + h; yy += 6) f(floor[2], x, yy, w, 1);
  // Side walls in perspective (darker).
  f('K', x, y, 3, h);
  f('K', x + w - 3, y, 3, h);
  // Door mat at the bottom centre.
  f('z', x + Math.floor(w / 2) - 10, y + h - 7, 20, 5);
  f('Z', x + Math.floor(w / 2) - 9, y + h - 6, 18, 1);
  return wallH;
}

function windowAt(f: F, x: number, y: number, w: number, h: number) {
  f('K', x - 1, y - 1, w + 2, h + 2);
  f('D', x, y, w, h);
  f('S', x + 2, y + 2, w - 4, h - 4);
  f('C', x + 2, y + h - 6, w - 4, 4);
  f('M', x + 3, y + 3, 3, 2);
  f('D', x + Math.floor(w / 2), y, 1, h);
  f('D', x, y + Math.floor(h / 2), w, 1);
}

function shelf(f: F, x: number, y: number, w: number, h: number, seed: number) {
  const R = rng(seed);
  f('K', x - 1, y - 1, w + 2, h + 2);
  f('D', x, y, w, h);
  for (let yy = y + 2; yy < y + h - 3; yy += 9) {
    f('d', x + 1, yy + 7, w - 2, 1);
    for (let xx = x + 2; xx < x + w - 3; ) {
      const bw = 2 + Math.floor(R() * 3);
      const bh = 4 + Math.floor(R() * 3);
      f(['4', '9', 'U', '5', 'P', 'z', 'j'][Math.floor(R() * 7)], xx, yy + 7 - bh, bw, bh);
      xx += bw + (R() < 0.2 ? 2 : 0);
    }
  }
}

function plant(f: F, x: number, y: number) {
  f('K', x - 4, y - 5, 9, 6);
  f('z', x - 3, y - 4, 7, 4);
  f('F', x - 5, y - 14, 11, 9);
  f('j', x - 4, y - 14, 6, 4);
  f('J', x - 2, y - 13, 2, 1);
}

function desk(f: F, x: number, y: number, w: number, monitor: boolean, screen = 'c') {
  f('K', x - 1, y - 1, w + 2, 8);
  f('l', x, y, w, 6);
  f('L', x, y, w, 1);
  f('d', x + 1, y + 6, 2, 6);
  f('d', x + w - 3, y + 6, 2, 6);
  if (monitor) {
    f('K', x + 4, y - 12, 16, 11);
    f('n', x + 5, y - 11, 14, 9);
    f(screen, x + 6, y - 10, 12, 7);
    f('M', x + 7, y - 9, 4, 1);
    f('n', x + 11, y - 2, 2, 2);
  }
}

export function drawInterior(ctx: CanvasRenderingContext2D, id: InteriorId, W: number, H: number, t: number, reduced: boolean, player: CharacterSprites, label: string) {
  const f: F = (ch, x, y, w, h) => {
    ctx.fillStyle = PAL[ch];
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  };
  // Warm surround.
  f('k', 0, 0, W, H);
  const rw = Math.min(W - 16, 320);
  const rh = Math.min(H - 16, 200);
  const x = Math.floor((W - rw) / 2);
  const y = Math.floor((H - rh) / 2);
  const wall: [string, string, string] = id === 'switch' ? ['t', 'i', 'I'] : id === 'education' ? ['N', 'm', 'M'] : id === 'skills' ? ['D', 'l', 'L'] : ['o', 'r', 'x'];
  const floor: [string, string, string] = id === 'education' ? ['n', 'N', 'm'] : ['d', 'D', 'l'];
  const wallH = room(f, x, y, rw, rh, wall, floor);
  const cx = x + Math.floor(rw / 2);

  if (id === 'about') {
    windowAt(f, x + 20, y + 10, 30, 24);
    windowAt(f, x + rw - 50, y + 10, 30, 24);
    shelf(f, x + 64, y + 6, 40, wallH - 6, 3);
    // Bed with a quilt.
    f('K', x + 12, y + wallH + 6, 46, 30);
    f('I', x + 13, y + wallH + 7, 44, 8);
    f('P', x + 13, y + wallH + 15, 44, 20);
    for (let i = 0; i < 44; i += 6) f('q', x + 13 + i, y + wallH + 15, 3, 20);
    // Desk with laptop (where the backend work happens).
    desk(f, x + rw - 74, y + wallH + 12, 50, true, 'b');
    for (let k = 0; k < 4; k++) f('c', x + rw - 67, y + wallH + 4 + k * 2 - 12, 6 + ((k * 3) % 5), 1);
    plant(f, x + rw - 14, y + wallH + 40);
    plant(f, x + 112, y + wallH + 4);
    // Rug.
    f('z', cx - 30, y + wallH + 40, 60, 22);
    f('Z', cx - 28, y + wallH + 42, 56, 18);
    f('6', cx - 20, y + wallH + 50, 40, 2);
  } else if (id === 'education') {
    for (let i = 0; i < 4; i++) shelf(f, x + 10 + i * 40, y + 4, 34, wallH - 4, 10 + i);
    windowAt(f, x + rw - 60, y + 8, 40, 30);
    // Framed degree on the wall (no dates).
    f('K', x + rw - 60, y + wallH - 30, 44, 16);
    f('6', x + rw - 59, y + wallH - 29, 42, 14);
    f('I', x + rw - 57, y + wallH - 27, 38, 10);
    drawText(ctx, 'BS SE', x + rw - 50, y + wallH - 25, 'K');
    // Reading tables with lamps and open books.
    for (let i = 0; i < 2; i++) {
      const tx = x + 30 + i * 120;
      const ty = y + wallH + 22;
      f('K', tx - 1, ty - 1, 72, 12);
      f('l', tx, ty, 70, 10);
      f('L', tx, ty, 70, 1);
      f('I', tx + 10, ty + 2, 12, 6);
      f('i', tx + 16, ty + 2, 1, 6);
      f('5', tx + 50, ty - 6, 6, 4);
      f('6', tx + 51, ty - 5, 4, 2);
      f('n', tx + 52, ty - 2, 2, 3);
    }
    plant(f, x + 10, y + rh - 6);
  } else if (id === 'switch') {
    // The Parity Board on the back wall: 188 scenarios, 173 identical (green), 15 approved (amber), 0 unexpected.
    const bw = 16 * 9 + 6;
    const bh = 12 * 6 + 14;
    const bx = cx - Math.floor(bw / 2);
    const by = y + 6;
    f('K', bx - 2, by - 2, bw + 4, bh + 4);
    f('n', bx, by, bw, bh);
    f('k', bx + 2, by + 2, bw - 4, bh - 4);
    drawText(ctx, 'PARITY 188', bx + 4, by + 4, 'M');
    const reveal = reduced ? 1 : Math.min(1, (t % 14) / 6);
    const lit = Math.floor(reveal * CELLS);
    for (let i = 0; i < 16 * 12; i++) {
      const c = i % 16;
      const r = Math.floor(i / 16);
      const px = bx + 3 + c * 9;
      const py = by + 12 + r * 6;
      if (i >= CELLS) {
        f('k', px, py, 7, 4);
        continue;
      }
      const on = i < lit;
      f(on ? (APPROVED.has(i) ? '5' : 'U') : 'n', px, py, 7, 4);
      if (on) f(APPROVED.has(i) ? '6' : 'V', px, py, 7, 1);
    }
    // Legend lamps.
    f('U', bx + bw - 46, by + 4, 3, 3);
    f('5', bx + bw - 30, by + 4, 3, 3);
    f('4', bx + bw - 14, by + 4, 3, 3);
    windowAt(f, x + 12, y + 10, 28, 24);
    windowAt(f, x + rw - 40, y + 10, 28, 24);
    // Desks with monitors, a server rack.
    for (let i = 0; i < 3; i++) desk(f, x + 24 + i * 96, y + wallH + 26, 40, true, i === 1 ? 'U' : 'c');
    f('K', x + rw - 30, y + wallH - 30, 22, 52);
    f('n', x + rw - 29, y + wallH - 29, 20, 50);
    for (let r = 0; r < 8; r++) {
      f('k', x + rw - 27, y + wallH - 27 + r * 6, 16, 4);
      if (reduced || Math.floor(t * 3 + r) % 3) f(r % 2 ? 'U' : '5', x + rw - 25, y + wallH - 26 + r * 6, 2, 2);
    }
    plant(f, x + 12, y + rh - 8);
  } else if (id === 'skills') {
    windowAt(f, x + 14, y + 10, 30, 24);
    // Pegboard with tools.
    f('K', x + 56, y + 6, 120, wallH - 18);
    f('l', x + 57, y + 7, 118, wallH - 20);
    for (let i = 0; i < 9; i++) {
      const tx = x + 64 + i * 12;
      f('n', tx, y + 14, 2, 14 + (i % 3) * 4);
      f(['4', '5', 'U', '9'][i % 4], tx - 1, y + 12, 4, 3);
    }
    // Patch panel: each jack is a skill.
    const px = x + rw - 110;
    f('K', px - 1, y + 7, 92, wallH - 18);
    f('n', px, y + 8, 90, wallH - 20);
    for (let r = 0; r < 5; r++)
      for (let c = 0; c < 9; c++) {
        const on = reduced || Math.floor(t * 1.5 + r * 2 + c) % 6 !== 0;
        f('k', px + 4 + c * 10, y + 12 + r * 8, 5, 5);
        f(on ? (r % 2 ? 'U' : '5') : 'K', px + 5 + c * 10, y + 13 + r * 8, 3, 3);
      }
    // Workbench with parts.
    f('K', x + 30, y + wallH + 20, rw - 60, 12);
    f('l', x + 31, y + wallH + 21, rw - 62, 10);
    f('L', x + 31, y + wallH + 21, rw - 62, 1);
    for (let i = 0; i < 6; i++) f(['n', 'z', 'U', '5', '9', 'N'][i], x + 50 + i * 30, y + wallH + 15, 8, 6);
  }
  // Stand mid-floor, facing the back wall (the bottom of the room sits under the text box).
  const py = y + wallH + Math.min(30, Math.floor((rh - wallH) * 0.35));
  const px = id === 'about' ? cx - 40 : cx + 60;
  castShadow(ctx, px + 1, py, 6, 2, 0.28);
  const s = player.idle.up;
  ctx.drawImage(s.sprite.canvas, Math.round(px - s.ax), Math.round(py - s.ay));
  // Room name plate above the door.
  const lbl = label.toUpperCase().slice(0, 22);
  const lw = lbl.length * 4 + 6;
  f('K', x + 5, y + rh - 13, lw + 2, 9);
  f('l', x + 6, y + rh - 12, lw, 7);
  drawText(ctx, lbl, x + 9, y + rh - 11, 'K');
}
