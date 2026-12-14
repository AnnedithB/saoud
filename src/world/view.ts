/**
 * View maths: logical (art) resolution and integer scale factor.
 * Landscape: logical height ~225 (far zoom) or ~150 (near zoom), as in the references (~420x240).
 * Portrait / narrow: scale from WIDTH (~200 / ~150 logical px wide) so the world never becomes a sliver.
 * The scale is always an integer in DEVICE pixels -> no sub-pixel blur, no mixed pixel sizes.
 */

export type View = {
  s: number; // device px per logical px
  W: number;
  H: number;
  S: number; // CSS px per logical px
  dpr: number;
  portrait: boolean;
};

export function computeView(cssW: number, cssH: number, rawDpr: number, zoom: 0 | 1 = 0): View {
  const dpr = Math.min(rawDpr || 1, 2);
  const vw = Math.max(1, Math.round(cssW * dpr));
  const vh = Math.max(1, Math.round(cssH * dpr));
  const portrait = cssW < cssH * 0.9 || cssW < 700;
  const s = portrait
    ? Math.max(1, Math.round(vw / (zoom ? 150 : 200)))
    : Math.max(1, Math.round(vh / (zoom ? 150 : 225)));
  return { s, W: Math.ceil(vw / s), H: Math.ceil(vh / s), S: s / dpr, dpr, portrait };
}
