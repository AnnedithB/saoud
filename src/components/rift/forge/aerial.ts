import { building } from '@/world/art/buildings';
import { tree } from '@/world/art/nature';
import { preBakeGround, CS } from '@/world/town/ground';
import { buildTerrain, buildTreeCandidates, LOCATIONS, T, TH, TILE, TW } from '@/world/town/map';

/**
 * The town seen from straight above, built from its own art: the baked ground, the real building sprites
 * and the real trees, at one texel per art pixel. This is the land the fall ends on, so it already looks
 * like the place the live canvas then takes over. Baked in small slices, once.
 */
export async function buildAerial(): Promise<HTMLCanvasElement> {
  const rest = () => new Promise<void>((r) => setTimeout(r, 0));
  const ground = await preBakeGround();
  const c = document.createElement('canvas');
  c.width = TW * TILE;
  c.height = TH * TILE;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#2e83c6';
  g.fillRect(0, 0, c.width, c.height);
  for (let r = 0; r < ground.rows; r++) for (let col = 0; col < ground.cols; col++) g.drawImage(ground.chunks[r * ground.cols + col], col * CS, r * CS);

  // everything that stands on the ground, far to near
  const items: { y: number; draw: () => void }[] = [];
  const terrain = buildTerrain();
  const onGrass = (x: number, y: number) => terrain[Math.min(TH - 1, Math.floor(y / TILE)) * TW + Math.min(TW - 1, Math.floor(x / TILE))] === T.Grass;
  let k = 0;
  for (const t of buildTreeCandidates()) {
    if (!onGrass(t.x, t.y)) continue;
    const a = tree(t.kind, t.seed).frames[0];
    items.push({ y: t.y, draw: () => g.drawImage(a.sprite.canvas, Math.round(t.x - a.ax), Math.round(t.y - a.ay)) });
    if (++k % 60 === 0) await rest();
  }
  for (const l of LOCATIONS) {
    const spec = l.building;
    if (!spec) continue;
    // no violet anywhere in the passage: the violet-roofed studio is seen teal from the air
    const b = building({ ...spec, roof: (spec.roof as string) === 'violet' ? 'teal' : spec.roof });
    items.push({ y: spec.y, draw: () => g.drawImage(b.sprite.canvas, Math.round(spec.x - b.ax), Math.round(spec.y - b.ay)) });
    await rest();
  }
  items.sort((a, b) => a.y - b.y);
  for (const i of items) i.draw();
  return c;
}
