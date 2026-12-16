export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Angle in (-PI, PI]. */
export const wrapAngle = (a: number) => (a > -Math.PI && a <= Math.PI ? a : Math.atan2(Math.sin(a), Math.cos(a)));
