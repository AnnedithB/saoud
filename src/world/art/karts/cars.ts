/**
 * The ten garage karts as pure data: geometry, livery and effect tints. No DOM here.
 * The voxel builder (model.ts) turns a CarSpec into sprite-stacked slices.
 * Coordinates: u runs along the car (+u = nose), v across it. Palette chars come from src/world/px.ts.
 * No violet or magenta in any livery (the test enforces it by hue).
 */

export type WingKind = 'none' | 'high' | 'plate' | 'twin' | 'duck';
export type ExhaustKind = 'none' | 'twin' | 'single' | 'quad' | 'stack' | 'side';
export type CockpitKind = 'open' | 'hoop' | 'halo' | 'screen';
export type StripeKind = 'none' | 'centre' | 'twin' | 'side' | 'chevron' | 'band';
export type ExtraKind = 'none' | 'lantern' | 'pennant' | 'fin' | 'scoop' | 'hump' | 'bullbar' | 'crate' | 'mailbox';
export type LightKind = 'none' | 'single' | 'twin';

export type CarSpec = {
  id: string;
  /** body ramp: shadow, mid, lit */
  ramp: readonly [string, string, string];
  accent: string;
  /** helmet shell, helmet crown */
  helmet: readonly [string, string];
  suit: readonly [string, string]; // overalls: dark, light
  /** number plate: background, then two rows of three chars ('.' = background, other = ink) */
  plate: { u: number; bg: string; rows: readonly [string, string] };
  hub?: string;
  cover?: string;
  wingMark?: string;
  // geometry
  rear: number;
  half: number;
  /** the lit nose starts here; the main body runs to noseU + 1 */
  noseU: number;
  nose: ReadonlyArray<readonly [number, number, number]>;
  tall?: boolean;
  /** legacy shape only: the shadowed fender flares beside the lit nose */
  rim?: boolean;
  rw: { u0: number; u1: number; v0: number; w: number; h: number };
  fw: { u: number; v: number; len: 3 | 4 | 5; h: number };
  // details
  wing: WingKind;
  wingHalf?: number;
  fwing: number;
  exhaust: ExhaustKind;
  cockpit: CockpitKind;
  stripe: StripeKind;
  extra: ExtraKind;
  lights: LightKind;
  /** boost flame ramp, hot to cool (5 chars) */
  flame: readonly [string, string, string, string, string];
  /** drift-smoke colour */
  smoke: string;
  /** plate / chip colour for the HUD (palette char) */
  chip: string;
};

/** The original four race-day colours (and the original shape): used when no car id is given. */
export const LIVERIES = [
  { name: 'red', body: ['z', '3', '4'], helmet: ['M', 'I'] },
  { name: 'teal', body: ['T', 'U', 'V'], helmet: ['5', '6'] },
  { name: 'gold', body: ['A', '5', '6'], helmet: ['3', '4'] },
  { name: 'violet', body: ['%', 'X', 'Y'], helmet: ['M', 'I'] },
] as const satisfies readonly { name: string; body: readonly [string, string, string]; helmet: readonly [string, string] }[];

const BASE_FLAME = ['I', '6', '5', 'r', '4'] as const;

/** The classic racer. Lantern is this plus a stripe and a lantern; the legacy liveries are this with other colours. */
export const BASE: CarSpec = {
  id: 'base',
  ramp: ['z', '3', '4'],
  accent: 'I',
  helmet: ['M', 'I'],
  suit: ['9', '0'],
  plate: { u: 5, bg: 'M', rows: ['...', '.K.'] },
  rear: -7,
  half: 3,
  noseU: 3,
  nose: [[5, 6, 2], [7, 8, 1]],
  rw: { u0: -8, u1: -4, v0: 4, w: 3, h: 4 },
  fw: { u: 5, v: 5, len: 4, h: 3 },
  wing: 'high',
  fwing: 0,
  exhaust: 'twin',
  cockpit: 'open',
  stripe: 'none',
  extra: 'none',
  lights: 'single',
  flame: BASE_FLAME,
  smoke: 'm',
  chip: '4',
};

export const legacySpec = (livery: number): CarSpec => {
  const l = LIVERIES[((livery % LIVERIES.length) + LIVERIES.length) % LIVERIES.length];
  return { ...BASE, id: `legacy-${l.name}`, ramp: l.body, helmet: l.helmet, rim: true };
};

export const CARS: readonly CarSpec[] = [
  // Lantern: the all-rounder. Red and bone, centre stripe, a lantern on a post behind the driver.
  {
    ...BASE,
    id: 'lantern',
    stripe: 'centre',
    extra: 'lantern',
    hub: 'e',
    flame: ['I', '6', '5', 'r', '4'],
    smoke: 'm',
  },
  // Kingfisher: needle nose, narrow cigar body, open wheels, halo, a wide gold front wing and a tall rear wing.
  {
    ...BASE,
    id: 'kingfisher',
    ramp: ['b', 'B', 'c'],
    accent: '5',
    helmet: ['5', '6'],
    suit: ['b', 'B'],
    plate: { u: 4, bg: 'I', rows: ['...', 'K.K'] },
    half: 2,
    noseU: 2,
    nose: [[4, 6, 1], [7, 8, 0]],
    rw: { u0: -8, u1: -4, v0: 3, w: 4, h: 4 },
    fw: { u: 5, v: 5, len: 4, h: 3 },
    fwing: 4,
    wing: 'high',
    wingHalf: 5,
    wingMark: '5',
    exhaust: 'single',
    cockpit: 'halo',
    stripe: 'centre',
    lights: 'none',
    hub: '5',
    flame: ['W', 'S', 'C', 'c', 'B'],
    smoke: 'S',
    chip: 'B',
  },
  // Marigold: short stubby buggy on huge tyres, roll hoop, four pipes, a little hump of an engine.
  {
    ...BASE,
    id: 'marigold',
    ramp: ['A', '5', '6'],
    accent: 'o',
    helmet: ['o', 'r'],
    plate: { u: 4, bg: 'I', rows: ['...', 'K.K'] },
    noseU: 2,
    nose: [[4, 5, 2], [6, 6, 1]],
    rw: { u0: -8, u1: -3, v0: 4, w: 3, h: 5 },
    fw: { u: 4, v: 5, len: 4, h: 4 },
    wing: 'none',
    exhaust: 'quad',
    cockpit: 'hoop',
    stripe: 'twin',
    extra: 'hump',
    lights: 'twin',
    hub: 'o',
    cover: 'o',
    flame: ['I', '6', '5', '*', 'o'],
    smoke: 'x',
    chip: '5',
  },
  // Juniper: wide, low and blunt-nosed roadster with a windscreen, a duck-tail spoiler and side pipes.
  {
    ...BASE,
    id: 'juniper',
    ramp: ['f', 'F', 'j'],
    accent: 'J',
    helmet: ['i', 'I'],
    suit: ['d', 'D'],
    plate: { u: 5, bg: 'i', rows: ['K..', '.K.'] },
    nose: [[5, 6, 3], [7, 8, 2]],
    rw: { u0: -8, u1: -4, v0: 4, w: 3, h: 3 },
    fw: { u: 5, v: 5, len: 4, h: 3 },
    wing: 'duck',
    exhaust: 'side',
    cockpit: 'screen',
    stripe: 'twin',
    lights: 'twin',
    hub: 'i',
    wingMark: 'i',
    flame: ['I', 'J', 'h', 'G', 'F'],
    smoke: 'm',
    chip: 'F',
  },
  // Bramble: short, tall, heavy brick-orange wagon: fat tyres, a bull bar, chimney stacks and a crate on the back.
  {
    ...BASE,
    id: 'bramble',
    ramp: ['d', 'z', 'Z'],
    accent: 'e',
    helmet: ['A', 'e'],
    suit: ['d', 'D'],
    plate: { u: 6, bg: 'E', rows: ['...', 'K.K'] },
    half: 4,
    noseU: 4,
    nose: [[6, 7, 3]],
    tall: true,
    rw: { u0: -8, u1: -4, v0: 4, w: 3, h: 5 },
    fw: { u: 5, v: 5, len: 5, h: 4 },
    wing: 'none',
    exhaust: 'stack',
    cockpit: 'open',
    stripe: 'side',
    extra: 'crate',
    lights: 'twin',
    hub: 'e',
    flame: ['E', '6', 'r', '&', 'p'],
    smoke: 's',
    chip: 'z',
  },
  // Tidewater: a pointed shark nose, white twin-stripes, a double-decker wing, a dorsal fin and a wide front wing.
  {
    ...BASE,
    id: 'tidewater',
    ramp: ['T', 'U', 'V'],
    accent: 'W',
    helmet: ['W', 'C'],
    suit: ['T', 'U'],
    plate: { u: 5, bg: 'W', rows: ['.K.', 'K.K'] },
    nose: [[5, 6, 2], [7, 7, 1], [8, 8, 0]],
    fwing: 3,
    wing: 'twin',
    wingHalf: 5,
    wingMark: 'W',
    exhaust: 'single',
    cockpit: 'open',
    stripe: 'twin',
    extra: 'fin',
    lights: 'none',
    hub: 'C',
    flame: ['W', 'C', 'V', 'U', 'T'],
    smoke: 'C',
    chip: 'U',
  },
  // Copperhead: long flat wedge nose, forward front wheels, hood scoop, chrome stacks, a chevron.
  {
    ...BASE,
    id: 'copperhead',
    ramp: ['u', 'o', 'r'],
    accent: 'x',
    helmet: ['x', 'w'],
    suit: ['d', 'D'],
    plate: { u: 6, bg: 'x', rows: ['K.K', '...'] },
    nose: [[5, 6, 2], [7, 8, 2], [9, 9, 1]],
    rw: { u0: -8, u1: -4, v0: 4, w: 3, h: 3 },
    fw: { u: 6, v: 5, len: 4, h: 3 },
    wing: 'duck',
    wingMark: 'x',
    exhaust: 'stack',
    cockpit: 'open',
    stripe: 'chevron',
    extra: 'scoop',
    lights: 'twin',
    hub: 'x',
    flame: ['I', 'x', 'w', 'r', 'o'],
    smoke: 'w',
    chip: 'o',
  },
  // Nimbus: tiny, narrow, bone and cyan, small wheels, one pipe, a pennant on a whip.
  {
    ...BASE,
    id: 'nimbus',
    ramp: ['N', 'm', 'M'],
    accent: 'c',
    helmet: ['c', 'C'],
    suit: ['b', 'B'],
    plate: { u: 4, bg: 'I', rows: ['...', '.K.'] },
    rear: -6,
    half: 2,
    noseU: 2,
    nose: [[4, 5, 1], [6, 6, 0]],
    rw: { u0: -7, u1: -4, v0: 3, w: 3, h: 3 },
    fw: { u: 4, v: 4, len: 4, h: 3 },
    wing: 'none',
    exhaust: 'single',
    cockpit: 'open',
    stripe: 'centre',
    extra: 'pennant',
    lights: 'single',
    hub: 'c',
    flame: ['W', 'M', 'S', 'C', 'c'],
    smoke: 'M',
    chip: 'M',
  },
  // Night Mail: long charcoal wagon, twin gold stripes, red postal cap and a red post box on the back.
  {
    ...BASE,
    id: 'night-mail',
    ramp: ['k', 'n', 'N'],
    accent: '5',
    helmet: ['3', '4'],
    suit: ['n', 'N'],
    plate: { u: 6, bg: '5', rows: ['...', 'K.K'] },
    rear: -8,
    noseU: 4,
    nose: [[6, 7, 2], [8, 8, 1]],
    tall: true,
    rw: { u0: -8, u1: -4, v0: 4, w: 3, h: 4 },
    fw: { u: 6, v: 5, len: 4, h: 3 },
    wing: 'none',
    exhaust: 'twin',
    cockpit: 'open',
    stripe: 'twin',
    extra: 'mailbox',
    lights: 'twin',
    hub: '5',
    cover: 'k',
    flame: ['I', '6', '5', 'A', 'a'],
    smoke: 'N',
    chip: 'n',
  },
  // Old Master: varnished-wood cigar, tall skinny wheels, a roundel on the nose, aeroscreen, side pipes, gold band.
  {
    ...BASE,
    id: 'old-master',
    ramp: ['d', 'D', 'L'],
    accent: '5',
    helmet: ['l', 'L'],
    suit: ['i', 'I'],
    plate: { u: 5, bg: 'I', rows: ['.K.', 'K.K'] },
    half: 2,
    noseU: 3,
    nose: [[5, 7, 2], [8, 8, 1]],
    rw: { u0: -8, u1: -5, v0: 3, w: 3, h: 5 },
    fw: { u: 6, v: 5, len: 5, h: 4 },
    wing: 'none',
    exhaust: 'side',
    cockpit: 'screen',
    stripe: 'band',
    lights: 'none',
    hub: '5',
    cover: 'D',
    flame: ['I', 'E', '6', '5', 'A'],
    smoke: 'L',
    chip: 'D',
  },
];

export const CAR_IDS: readonly string[] = CARS.map((c) => c.id);

const byId = new Map(CARS.map((c, i) => [c.id, i] as const));

/** Index of a garage id in CARS (-1 if unknown). */
export const carIndex = (id: string) => byId.get(id) ?? -1;

/** The spec for a garage id; unknown ids fall back to the first car (Lantern). */
export const carSpec = (id: string): CarSpec => CARS[byId.get(id) ?? 0];

/** Particle tint for a car: 0 = the original look, 1..10 = the garage cars in order. */
export const carFxTint = (id?: string) => (id && byId.has(id) ? byId.get(id)! + 1 : 0);
