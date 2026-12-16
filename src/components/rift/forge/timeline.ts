/**
 * The choreography, as pure functions of one time value `te` (seconds on the enter timeline):
 *
 *   0.00  the plate takes the page: it re-grades to engraved copper and creases along the river
 *   0.25  the first fault runs down the river, then cracks spread from the click
 *   0.75  slabs hinge away; the strata show through, cut to the shapes of the town's valleys
 *   0.95  the fall: between three shelves, then over the stepped land
 *   1.55  colour returns from where you will stand
 *   2.20  the relief settles flat onto the live town, exactly
 *   2.56  impact: one warm ring and a 3 px kick. 3.00: the overlay is gone.
 *
 * Leaving runs the same world backwards on its own curve (see `exitTime`).
 */

export const ENTER_DUR = 3.0;
export const EXIT_DUR = 2.6;
/** Enter waits here (drifting) until the town can be landed on. */
export const ENTER_HOLD = 1.98;
/** Leaving waits here until the portfolio has been captured. */
export const EXIT_HOLD = 1.9;
const EXIT_FROM = 2.62;

const c01 = (v: number) => Math.max(0, Math.min(1, v));
export const ramp = (a: number, b: number, t: number) => {
  const u = c01((t - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const inOutCubic = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const inOutSine = (u: number) => -(Math.cos(Math.PI * u) - 1) / 2;

/** Real exit time -> position on the enter timeline. */
export const exitTime = (t: number) => EXIT_FROM * (1 - inOutSine(c01((t - 0.06) / (EXIT_DUR - 0.3))));

export function cameraAt(te: number, f: number, W: number, H: number) {
  const ground = -4 * f;
  const back = f * (1 + 0.05 * Math.sin(Math.PI * c01(te / 0.7)));
  const push = back - 0.14 * f * ramp(0.35, 0.98, te);
  const u = c01((te - 0.95) / 1.63);
  // accelerate off the plate, hang at full speed, brake hard onto the town
  const e = inOutCubic(u);
  const z = push + (ground + f - push) * e;
  const arc = Math.sin(Math.PI * u);
  return {
    x: W / 2 + Math.sin(u * 4.4) * arc * W * 0.075,
    y: H / 2 + arc * H * 0.07,
    z,
    ground,
    tilt: 0.36 * Math.pow(Math.sin(Math.PI * c01((te - 1.05) / 1.5)), 1.4),
    roll: 0.085 * Math.sin(u * Math.PI * 2) * (1 - u),
    pivot: Math.max(f, z - ground),
    fall: arc,
  };
}

export function lookAt(te: number) {
  // a wall does not crease: the blocks part along their courses instead
  const fold = 0;
  return {
    fold,
    grade: ramp(0.02, 0.4, te),
    crack: c01((te - 0.34) / 0.62),
    riverCrack: 0,
    rune: c01((te - 0.02) / 1.0),
    sparks: ramp(0.55, 0.9, te) * (1 - ramp(1.5, 2.1, te)),
    heat: 0.25 + 0.75 * ramp(0.42, 0.8, te) * (1 - ramp(1.15, 1.6, te)),
    gap: 0.02 * ramp(0.5, 0.86, te),
    relief: 1 - ramp(2.18, 2.56, te),
    bloom: te < 1.52 ? 0 : 100 * Math.pow(c01((te - 1.52) / 0.85), 1.5),
    drape: ramp(1.96, 2.36, te),
    fog: 1 - ramp(1.9, 2.45, te),
    vignette: 0.75 * ramp(0.2, 0.9, te) * (1 - ramp(2.0, 2.55, te)),
    speed: ramp(1.15, 1.5, te) * (1 - ramp(1.85, 2.25, te)),
    plate: te < 2.05,
    shelves: te < 2.4,
  };
}

/** How far slab `delay` has travelled at `te` (0 closed, 1 gone). */
export const slabProgress = (te: number, delay: number) => c01((te - 0.7 - delay) / 0.86);
