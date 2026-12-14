import { bayer, rgb, rng, type Sprite } from '../px';

/**
 * Shading core for organic pixel art (art bible: light from the top-left, 3-4 tone ramps,
 * warm dark outlines, cloud-lobed foliage). Shapes are height fields; shading comes from their normals.
 */

export type Ramp = readonly string[]; // palette chars, darkest -> lightest

const L = (() => {
  const v = [-0.55, -0.65, 0.75];
  const n = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / n, v[1] / n, v[2] / n] as const;
})();

export type Field = {
  w: number;
  h: number;
  /** height >= 0 inside the shape, < 0 outside */
  height: (x: number, y: number) => number;
};

export type ShadeOpts = {
  ramp: Ramp;
  outline?: string;
  /** darker line where two lobes meet (cloud look) */
  crease?: string;
  /** 0..1 texture noise mixed into the light term */
  noise?: number;
  seed?: number;
  /** extra per-pixel override (texture, details); return a palette char or null */
  paint?: (x: number, y: number, level: number) => string | null;
  /** shift light bands: >0 brighter */
  bias?: number;
};

export function shadeField(f: Field, o: ShadeOpts): Sprite {
  const { w, h } = f;
  const H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = f.height(x, y);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && H[y * w + x] >= 0;
  const R = rng(o.seed ?? 1);
  const noise = new Float32Array(w * h);
  for (let i = 0; i < noise.length; i++) noise[i] = R() - 0.5;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const put = (x: number, y: number, ch: string) => {
    const [r, g, b] = rgb(ch);
    const i = (y * w + x) * 4;
    img.data[i] = r;
    img.data[i + 1] = g;
    img.data[i + 2] = b;
    img.data[i + 3] = 255;
  };
  const n = o.ramp.length;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      // Outline: any 4-neighbour outside.
      if (o.outline && (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1))) {
        put(x, y, o.outline);
        continue;
      }
      const hc = H[y * w + x];
      const hx = (inside(x + 1, y) ? H[y * w + x + 1] : 0) - (inside(x - 1, y) ? H[y * w + x - 1] : 0);
      const hy = (inside(x, y + 1) ? H[(y + 1) * w + x] : 0) - (inside(x, y - 1) ? H[(y - 1) * w + x] : 0);
      // Crease: a sudden drop in height between lobes reads as a dark seam.
      if (o.crease && (Math.abs(hx) > 3.2 || Math.abs(hy) > 3.2) && hc > 1.2) {
        put(x, y, o.crease);
        continue;
      }
      const nx = -hx * 0.5;
      const ny = -hy * 0.5;
      const nz = 1;
      const nl = Math.hypot(nx, ny, nz);
      let lit = (nx * L[0] + ny * L[1] + nz * L[2]) / nl; // ~0.2..1
      lit = (lit - 0.35) / 0.6 + (o.bias ?? 0) + noise[y * w + x] * (o.noise ?? 0);
      const t = Math.max(0, Math.min(0.999, lit)) * n;
      let idx = Math.floor(t);
      if (t - idx > bayer(x, y) && idx < n - 1 && t - idx > 0.55) idx++; // dither only near band edges
      const custom = o.paint?.(x, y, idx / Math.max(1, n - 1));
      put(x, y, custom ?? o.ramp[Math.max(0, Math.min(n - 1, idx))]);
    }
  }
  ctx.putImageData(img, 0, 0);
  return { canvas, w, h };
}

export type Lobe = { x: number; y: number; r: number; z?: number };

/** Union of domed circles: canopies, bushes, rocks, clouds. */
export function lobes(w: number, h: number, list: readonly Lobe[]): Field {
  return {
    w,
    h,
    height: (x, y) => {
      let best = -1;
      for (const l of list) {
        const d2 = (x + 0.5 - l.x) ** 2 + (y + 0.5 - l.y) ** 2;
        const r2 = l.r * l.r;
        if (d2 > r2) continue;
        const hgt = Math.sqrt(r2 - d2) * (l.z ?? 1);
        if (hgt > best) best = hgt;
      }
      return best;
    },
  };
}

/** Random cloud-lobed canopy of a given size (deterministic per seed). */
export function canopyLobes(w: number, h: number, seed: number, count = 9): Lobe[] {
  const R = rng(seed);
  const cx = w / 2;
  const cy = h / 2;
  const out: Lobe[] = [{ x: cx, y: cy, r: Math.min(w, h) * 0.34, z: 1.15 }];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + R() * 0.5;
    const rad = Math.min(w, h) * (0.16 + R() * 0.08);
    const dist = Math.min(w, h) * 0.5 - rad - 1;
    out.push({ x: cx + Math.cos(a) * dist * (w / Math.min(w, h)) * 0.95, y: cy + Math.sin(a) * dist * 0.92, r: rad, z: 0.9 + R() * 0.25 });
  }
  return out;
}

/** Soft cast shadow (translucent ellipse) drawn at runtime under objects. */
export function castShadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, alpha = 0.22) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#2b1d14';
  for (let y = -ry; y <= ry; y++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
    // Callers pass device-pixel-snapped positions (moving characters glide sub-art-pixel), so no rounding here.
    ctx.fillRect(cx - half, cy + y, half * 2, 1);
  }
  ctx.restore();
}
