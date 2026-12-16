import { STREAM_DOWN, STREAM_UP } from '@/world/town/map';
import { rng } from '@/world/px';

/**
 * The page as a physical wall. In the default 'courses' style it is cut into coursed masonry (running bond),
 * each block a real prism with stone side walls; the blocks nearest the click part first, sliding along their
 * course, and fall away. The older 'voronoi' style (shards mirrored across the town's river) is kept for tests.
 */

/** x, y, z(0 front / -1 back), distance to slab edge (px), normal x, normal y, kind (0 face, 1 wall), slab, signed distance to the river */
export const STRIDE = 9;
export const MAX_SLABS = 48;

export type Slab = { x: number; y: number; delay: number; drift: [number, number, number]; axis: [number, number, number]; spin: number };
export type Shatter = { verts: Float32Array; count: number; slabs: Slab[] };

type P = [number, number];

/** The river as x(y) across the viewport, centred near `cx`. */
export function riverAcross(W: number, H: number, cx: number) {
  const pts = [...STREAM_UP, ...STREAM_DOWN].sort((a, b) => a[1] - b[1]);
  const y0 = pts[0][1];
  const y1 = pts[pts.length - 1][1];
  const mid = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const k = Math.min(W * 0.02, H * 0.016); // css px per tile of sideways wander
  const centre = Math.max(W * 0.24, Math.min(W * 0.76, cx));
  return (y: number) => {
    const t = y0 + Math.max(0, Math.min(1, y / H)) * (y1 - y0);
    let i = 1;
    while (i < pts.length - 1 && pts[i][1] < t) i++;
    const a = pts[i - 1];
    const b = pts[i];
    const u = (t - a[1]) / Math.max(0.001, b[1] - a[1]);
    return centre + (a[0] + (b[0] - a[0]) * u - mid) * k;
  };
}

/** Keep the part of `poly` nearer to `a` than to `b`. */
function clip(poly: P[], a: P, b: P): P[] {
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const nx = b[0] - a[0];
  const ny = b[1] - a[1];
  const side = (p: P) => (p[0] - mx) * nx + (p[1] - my) * ny;
  const out: P[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const sp = side(p);
    const sq = side(q);
    if (sp <= 0) out.push(p);
    if (sp <= 0 !== sq <= 0) {
      const t = sp / (sp - sq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

function segDist(p: P, a: P, b: P) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}

/** Coursed ashlar: rows of varying height, blocks of varying length, joints staggered row to row. */
function courseCells(W: number, H: number, small: boolean, R: () => number): P[][] {
  const rows = small ? 9 : 7;
  let bw = small ? W / 2.3 : Math.max(180, W / 5.2);
  for (let attempt = 0; attempt < 8; attempt++) {
    const heights = Array.from({ length: rows }, () => 0.82 + R() * 0.36);
    const sum = heights.reduce((a, b) => a + b, 0);
    const cells: P[][] = [];
    let y = -3;
    heights.forEach((hh, j) => {
      const y1 = j === rows - 1 ? H + 3 : y + (hh / sum) * (H + 6);
      let x = -3 - R() * bw * (j % 2 ? 0.75 : 0.25);
      while (x < W + 3) {
        const w = bw * (0.72 + R() * 0.62);
        const x0 = Math.max(-3, x);
        const x1 = Math.min(W + 3, x + w);
        // a sliver at the edge joins the block before it rather than becoming a tiny stone
        if (x1 - x0 > bw * 0.2) cells.push([[x0, y], [x1, y], [x1, y1], [x0, y1]]);
        else if (cells.length) cells[cells.length - 1][1][0] = cells[cells.length - 1][2][0] = x1;
        x += w;
      }
      y = y1;
    });
    if (cells.length <= MAX_SLABS) return cells;
    bw *= 1.18;
  }
  return [[[-3, -3], [W + 3, -3], [W + 3, H + 3], [-3, H + 3]]];
}

export function buildShatter(W: number, H: number, click: { x: number; y: number }, small: boolean, style: 'courses' | 'voronoi' = 'courses'): Shatter {
  const R = rng(11);
  const courses = style === 'courses';
  // courses have no river: its distance is kept huge so the crease and its crack stay out of the picture
  const river = courses ? () => -1e4 : riverAcross(W, H, click.x);
  const seeds: P[] = [];
  const rows = small ? 6 : 7;
  for (let i = 0; !courses && i < rows; i++) {
    const y = ((i + 0.5) / rows) * H + (R() - 0.5) * (H / rows) * 0.5;
    const off = Math.min(W * 0.07, H * 0.075) * (0.8 + R() * 0.5);
    seeds.push([river(y) - off, y], [river(y) + off, y]);
  }
  const want = courses ? 0 : small ? 30 : 44;
  const gap = Math.sqrt((W * H) / want) * 0.7;
  for (let tries = 0; seeds.length < want && tries < 1500; tries++) {
    // half the loose seeds gather round the click, so the break starts fine there and is coarse at the edges
    const near = tries % 2 === 0;
    const p: P = near ? [click.x + (R() - 0.5) * W * 0.34, click.y + (R() - 0.5) * H * 0.4] : [R() * W, R() * H];
    if (p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H) continue;
    // fine shards close to the blow, broad plates far from it
    if (seeds.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < gap * (near ? 0.42 : 0.8 + R() * 0.9))) continue;
    seeds.push(p);
  }

  const verts: number[] = [];
  const slabs: Slab[] = [];
  const reach = Math.hypot(W, H);
  const maxSeg = small ? 40 : 30;
  const cells = courses ? courseCells(W, H, small, R) : null;
  const count = cells ? cells.length : Math.min(seeds.length, MAX_SLABS);
  for (let id = 0; id < count; id++) {
    let poly: P[];
    if (cells) poly = cells[id];
    else {
      const seed = seeds[id];
      poly = [[-3, -3], [W + 3, -3], [W + 3, H + 3], [-3, H + 3]];
      for (const other of seeds) if (other !== seed && poly.length) poly = clip(poly, seed, other);
    }
    if (poly.length < 3) continue;
    let cx = 0;
    let cy = 0;
    for (const p of poly) {
      cx += p[0] / poly.length;
      cy += p[1] / poly.length;
    }
    const rim: P[] = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / maxSeg));
      for (let s = 0; s < n; s++) rim.push([a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n]);
    });
    const RINGS = courses ? 2 : small ? 3 : 4;
    const ring = (k: number, i: number): P => {
      const p = rim[i % rim.length];
      return [cx + (p[0] - cx) * (k / RINGS), cy + (p[1] - cy) * (k / RINGS)];
    };
    const edge = (p: P) => poly.reduce((m, a, i) => Math.min(m, segDist(p, a, poly[(i + 1) % poly.length])), 1e9);
    const push = (p: P, z: number, e: number, nx: number, ny: number, kind: number) => verts.push(p[0], p[1], z, e, nx, ny, kind, id, p[0] - river(p[1]));
    // jagged break lines: a smooth warp of position, identical for both slabs that share a point
    const amp = courses ? 0 : Math.min(20, W * 0.014);
    const warp = (p: P): P => {
      const inset = amp * Math.max(0, Math.min(1, Math.min(p[0], W - p[0], p[1], H - p[1]) / 40));
      return [
        p[0] + inset * (Math.sin(p[1] * 0.047 + Math.sin(p[0] * 0.021) * 2.2) * 0.65 + Math.sin(p[1] * 0.131 + p[0] * 0.093) * 0.35),
        p[1] + inset * (Math.sin(p[0] * 0.041 + Math.sin(p[1] * 0.027) * 2.0) * 0.65 + Math.sin(p[0] * 0.119 - p[1] * 0.101) * 0.35),
      ];
    };
    const face = (p: P) => {
      const q = warp(p);
      verts.push(q[0], q[1], 0, edge(p), 0, 0, 0, id, p[0] - river(p[1]));
    };
    for (let i = 0; i < rim.length; i++) {
      face([cx, cy]);
      face(ring(1, i));
      face(ring(1, i + 1));
      for (let k = 1; k < RINGS; k++) {
        face(ring(k, i));
        face(ring(k + 1, i));
        face(ring(k + 1, i + 1));
        face(ring(k, i));
        face(ring(k + 1, i + 1));
        face(ring(k, i + 1));
      }
      const a = warp(rim[i]);
      const b = warp(rim[(i + 1) % rim.length]);
      let nx = b[1] - a[1];
      let ny = a[0] - b[0];
      const len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
      if (nx * ((a[0] + b[0]) / 2 - cx) + ny * ((a[1] + b[1]) / 2 - cy) < 0) {
        nx = -nx;
        ny = -ny;
      }
      for (const [p, z] of [[a, 0], [b, 0], [b, -1], [a, 0], [b, -1], [a, -1]] as [P, number][]) push(p, z, 0, nx, ny, 1);
    }
    // break order: outward from the click and from the river; flight: away from the river, toward the viewer
    const side = courses ? Math.sign(cx - click.x) || 1 : Math.sign(cx - river(cy)) || 1;
    const fromClick = Math.hypot(cx - click.x, cy - click.y) / reach;
    const fromRiver = Math.abs(cx - river(cy)) / W;
    const out = 0.55 + R() * 0.6;
    if (courses) {
      // the click's own course parts first, so a slot of light opens along it and widens up and down the wall
      const slot = Math.hypot(cx - click.x, (cy - click.y) * 1.7) / reach;
      slabs[id] = {
        x: cx,
        y: cy,
        delay: slot * 0.46 + R() * 0.06,
        drift: [side * W * (0.34 + R() * 0.5) + (cx - click.x) * 0.3, (R() - 0.1) * H * 0.55 + (cy - H / 2) * 0.22, H * (0.06 + R() * 0.26)],
        axis: [(R() - 0.5) * 0.3, 1, (R() - 0.5) * 0.24],
        spin: 0.12 + R() * 0.34,
      };
      continue;
    }
    slabs[id] = {
      x: cx,
      y: cy,
      delay: fromClick * 0.34 + fromRiver * 0.22 + R() * 0.07,
      drift: [side * W * 0.34 * out + (cx - W / 2) * 0.5, (cy - H / 2) * 0.55 + (R() - 0.4) * H * 0.2, (R() - 0.25) * H * 0.55],
      axis: [(R() - 0.5) * 0.9 + (cy > H / 2 ? -0.6 : 0.6), side * (0.7 + R() * 0.6), (R() - 0.5) * 0.8],
      spin: 0.7 + R() * 1.1,
    };
  }
  for (let i = 0; i < count; i++) slabs[i] ??= { x: 0, y: 0, delay: 0, drift: [0, 0, 0], axis: [0, 1, 0], spin: 0 };
  return { verts: new Float32Array(verts), count: verts.length / STRIDE, slabs };
}
