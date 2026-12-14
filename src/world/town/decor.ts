import type { PropPlacement } from './map';

/**
 * Extra props placed around the town for density and character (art bible: no empty 6x6-tile ground region).
 * Kinds must exist in art/props.ts PROP_KINDS or art/fantasy.ts FANTASY_KINDS (or nature FLORA_KINDS).
 * Set `solid: true` for anything the player should not walk through (never on animated kinds: use a
 * `block` placement for their collision instead).
 * Kept clear: roads, the plaza walkway, bridges, stairs, the race loop, the kart circuit and ~24 px in
 * front of every door. Positions are anchor points (bottom centre of the prop) in world px; tile = 16.
 */
const t = (n: number) => Math.round(n * 16);
const S = (kind: string, x: number, y: number, arg?: string): PropPlacement => ({ kind, x, y, arg, solid: true });
const F = (kind: string, x: number, y: number, arg?: string): PropPlacement => ({ kind, x, y, arg });
/** An animated prop (wisp, crystal, enchanted tree...) with an invisible collision block of width `w` under it. */
const A = (kind: string, x: number, y: number, arg: string | undefined, w: number): PropPlacement[] => [F(kind, x, y, arg), S('block', x, y, String(w))];

export const DECOR: PropPlacement[] = [
  // ---- Town square: fountain basin collision, planters and barrels around the cobbles.
  S('block', t(48) + 8, t(38) + 8, '50'),
  S('block', t(48) + 8, t(38) - 2, '40'),
  S('planter', 664, 530, '4'),
  S('planter', 888, 530, 'P'),
  S('barrel', 652, 712),
  S('barrel', 662, 718),
  S('crate', 904, 714),
  S('sacks', 906, 690),
  S('banner', 734, 500, '4'),
  S('banner', 818, 500, '9'),
  S('banner', 734, 742, '5'),
  S('banner', 818, 742, 'U'),
  S('crateStack', 592, 520),
  S('barrel', 618, 528),
  S('planter', 600, 566, 'P'),

  // ---- Lively market spill-over west of the square (between the stream and the cobbles).
  S('stall', t(37.5), t(32.2), '5,I'),
  S('stall', t(40.2), t(29.4), 'P,I'),
  S('crateStack', t(35.6), t(31.6)),
  S('barrel', t(39.2), t(32.8)),
  S('sacks', t(42.6), t(29.6)),
  S('cart', t(36.2), t(34.6)),
  S('table', t(43.4), t(27.4), '4'),
  S('bench', t(41.6), t(26.6)),
  S('woodpile', t(37.4), t(24.4)),
  S('logPile', t(40.6), t(23.6)),
  F('stump', t(35.4), t(26.2)),
  S('haystack', t(35.2), t(28.4)),

  // ---- Allotments south-west of the square, by the dock path.
  F('crops', t(38.6), t(45.6)),
  F('crops', t(38.6), t(47)),
  F('crops', t(40.4), t(45.6), 'k'),
  F('crops', t(40.4), t(47), 'k'),
  S('scarecrow', t(41.6), t(48.6)),
  F('bucket', t(39.4), t(48.6)),

  // ---- A small park south-east of the square, towards the quarter.
  S('bench', t(57.4), t(45.2)),
  S('table', t(59.6), t(46.6), '5'),
  S('stoneLantern', t(56.2), t(47.8)),
  S('planter', t(58.4), t(48.6), 'Q'),
  S('well', t(57), t(31.6)),
  F('bucket', t(58.3), t(31.8)),

  // ---- Fishing dock on the lake; reeds and lily pads; a bench on the shore.
  F('dock', t(43), t(51) + 6),
  F('lilyPad', t(37), t(55.4), '1'),
  F('lilyPad', t(40.2), t(57.2), '2'),
  F('lilyPad', t(36.2), t(53.2), '0'),
  F('reeds', t(34.4), t(56.8), '2'),
  F('reeds', t(45), t(56.2), '1'),
  S('bench', t(46.4), t(53.8)),

  // ---- Work street: yards beside the offices; Switch's paved forecourt kept open in the middle.
  S('crateStack', t(49.4), t(24.8)),
  S('barrel', t(48.6), t(23.8)),
  S('barrel', t(49.3), t(23.4)),
  S('table', t(51.8), t(17.4), 'U'),
  S('bench', t(53.6), t(17.6)),
  S('woodpile', t(51.6), t(15.6)),
  S('planter', t(47.4), t(9.8), '5'),
  S('planter', t(59.6), t(12.2), '4'),
  S('bench', t(60.8), t(10.6)),
  S('pot', t(45.8), t(10.6), 'P'),
  // The hay corner between the work street and the castle hill.
  S('haystack', t(60.4), t(17.4)),
  S('cart', t(61.2), t(15)),
  S('scarecrow', t(59.4), t(14.2)),
  F('crops', t(57.8), t(15.6)),
  F('crops', t(57.8), t(17), 'k'),
  F('treasureChest', t(61.4), t(5.4)), // a small find behind the trees

  // ---- West village: cottage garden, doghouse, fields, pond corner, library.
  S('doghouse', t(8.4), t(34.8)),
  S('pot', t(16.2), t(35.2), 'Q'),
  F('bucket', t(9.8), t(35.8)),
  S('bench', t(22.6), t(34.4)),
  S('stoneLantern', t(27.6), t(29.2)),
  S('scarecrow', t(5.4), t(34.6)),
  F('crops', t(4), t(35.2)),
  F('crops', t(6.6), t(35.4), 'k'),
  S('haystack', t(9.6), t(29)),
  S('cart', t(2.6), t(24.6)),
  S('stoneLantern', t(11.2), t(45.4)),
  S('stoneLantern', t(21.2), t(45.2)),
  S('pot', t(12.4), t(45.6), 'P'),
  S('bench', t(7.2), t(44.6)),
  S('planter', t(3.6), t(46.2), 'q'),
  S('crateStack', t(27.6), t(47.2)),
  F('bucket', t(29), t(46.6)),
  S('barrel', t(28.4), t(40.4)),

  // ---- Enchanted wood: the ruins court (gate on the south, a gap to the west, a back way east).
  S('block', t(13.5) + 19, t(15.5), '18'), // ruins gate: right pillar
  S('ruinWall', t(9.3), t(15.6), '1'),
  S('ruinWall', t(17.3), t(15.6), '2'),
  S('ruinWall', t(13.5), t(7.8), '3'),
  S('ruinPillar', t(7.7), t(13.4), '1'),
  S('ruinPillar', t(8.6), t(9.2), '2'),
  S('ruinPillar', t(18.5), t(8.8), '3'),
  S('ruinPillar', t(19.6), t(11.6), '4'),
  S('mossRock', t(10.2), t(9.6), '1'),
  S('mossRock', t(16.9), t(9.8), '2'),
  S('mossRock', t(5.6), t(14.8), '3'),
  S('mossRock', t(21.4), t(10.8), '4'),
  S('mossRock', t(11), t(17.6), '5'),
  ...A('crystal', t(11.4), t(10.6), 'V', 12),
  ...A('crystal', t(16), t(10.4), 'Y', 12),
  F('glowShroom', t(9.8), t(14.4), 'V'),
  F('glowShroom', t(17.4), t(13.8), 'C'),
  F('wisp', t(12), t(11.4), 'V'),
  F('wisp', t(15.6), t(13.2), 'C'),
  // The egg's hollow: a fairy ring hidden west of the ruins.
  F('fairyRing', t(6.5), t(10.4) + 4),
  F('wisp', t(5.2), t(9.2), 'Y'),
  F('glowShroom', t(4.4), t(11.6), 'V'),
  // Deeper in the wood: enchanted trees, glowing mushrooms, crystals, wisps.
  ...A('enchantedTree', t(10.2), t(19.6), 'violet', 10),
  ...A('enchantedTree', t(17.4), t(20.4), 'teal', 10),
  ...A('enchantedTree', t(4.6), t(17.2), 'violet', 10),
  ...A('enchantedTree', t(24.6), t(11.8), 'teal', 10),
  ...A('enchantedTree', t(26.4), t(4.2), 'violet', 10),
  ...A('crystal', t(25.6), t(8.6), 'V', 12),
  ...A('crystal', t(3.2), t(6.4), 'C', 12),
  F('glowShroom', t(7.6), t(21.2), 'C'),
  F('glowShroom', t(20.6), t(18.6), 'V'),
  F('glowShroom', t(2.6), t(13.4), 'C'),
  F('glowShroom', t(23.4), t(14.2), 'Y'),
  F('wisp', t(22.4), t(4.4), 'C'),
  F('wisp', t(8.2), t(4.6), 'V'),
  F('wisp', t(19.6), t(9.8), 'Y'),
  F('signScroll', t(16.4), t(22.6)),
  F('treasureChest', t(25), t(2.8)),

  // ---- Castle hill: pennants either side of the stairs, lanterns on the terrace, view benches.
  F('pennant', t(72.2), t(19.9), '&,5'),
  F('pennant', t(77), t(19.9), 'U,5'),
  S('stoneLantern', t(70.6), t(19.6)),
  S('stoneLantern', t(78.6), t(19.6)),
  S('bench', t(67.6), t(19)),
  S('bench', t(81.4), t(18.8)),
  F('pennant', t(71.6), t(23.2), '&,5'),
  F('pennant', t(77.6), t(22.4), 'U,5'),

  // ---- The dragon's outcrop: moss rocks, crystals and an opened hoard.
  S('mossRock', t(88.2), t(8.2), '6'),
  S('mossRock', t(92.8), t(8.6), '7'),
  S('mossRock', t(93.2), t(11.4), '9'),
  ...A('crystal', t(89.6), t(7), 'V', 12),
  F('treasureChest', t(92.4), t(10.2), 'open'),

  // ---- North-east meadow and the inn garden.
  S('haystack', t(83.2), t(25.6)),
  S('bench', t(81.2), t(28.2)),
  S('table', t(88.6), t(32.4), '4'),
  S('table', t(90.8), t(34.2), '5'),
  S('bench', t(88.6), t(34.6)),
  S('barrel', t(87.6), t(30.4)),
  S('barrel', t(88.3), t(30.8)),

  // ---- Project quarter: Belle's boutique pots, the post yard, the warehouse yard, the lab, the build site.
  S('pot', t(63.6), t(37.8), 'P'),
  S('planter', t(65.6), t(35.4), 'q'),
  S('bench', t(67.4), t(34.6)),
  S('crateStack', t(76.6), t(42.4)),
  S('sacks', t(77.4), t(41.2)),
  S('barrel', t(70.2), t(40.4)),
  S('crateStack', t(60.4), t(47.8)),
  S('barrel', t(61), t(46.4)),
  S('sacks', t(68.2), t(46.6)),
  S('logPile', t(85.4), t(44.6)),
  S('woodpile', t(86), t(41.4)),

  // ---- Stable and the meadow race.
  S('haystack', t(53.4), t(55.4)),
  S('barrel', t(56.6), t(56.6)),
  F('bucket', t(57.3), t(57)),
  S('haystack', t(62.8), t(62.8)),
  S('haystack', t(86.2), t(60.4)),
  S('bench', t(70.2), t(64.6)),
  S('bench', t(78.6), t(64.6)),
  F('pennant', t(74.4), t(57.6), '&,5'),
  F('fence', t(64) + 4, t(65.2), '96'),
  F('fence', t(80) + 4, t(65.2), '80'),

  // ---- Workshop yard (south of the lake) and the builders' corner.
  S('logPile', t(52), t(62.6)),
  S('woodpile', t(51.8), t(63.8)),
  S('crateStack', t(39.6), t(64.6)),
  S('cart', t(54.4), t(61.4)),

  // ---- Quiet garden in the south-east corner.
  S('bench', t(88.6), t(57.8)),
  S('stoneLantern', t(90.6), t(60.4)),
  S('stoneLantern', t(86.4), t(56.2)),
  F('treasureChest', t(93), t(63.4)),

  // ---- Kart circuit: grandstand benches and banners, pit crates (the tyre walls and signs are painted by kart-art.ts).
  S('bench', t(18.8), t(51.2)),
  S('bench', t(21.2), t(51.2)),
  S('bench', t(23.6), t(51.2)),
  S('bench', t(20), t(50.2)),
  S('bench', t(22.4), t(50.2)),
  S('banner', t(17.4), t(50.4), '4'),
  S('banner', t(25.4), t(50.4), '9'),
  S('banner', t(27.6), t(51.4), '4'),
  F('pennant', t(9.8), t(51.2), '3,I'),
  F('pennant', t(29.8), t(52.2), '3,I'),
  S('crateStack', t(12.4), t(57.4)),
  S('crate', t(14.2), t(57.4)),
  S('table', t(23.4), t(57), '4'),
  S('barrel', t(25.4), t(57.2)),
  S('barrel', t(26.1), t(57.6)),
  S('haystack', t(9.6), t(60.6)),
  S('barrel', t(18.4), t(66.6)),
  S('barrel', t(19.2), t(67)),
  S('crateStack', t(23.6), t(65.4)),
  F('pennant', t(16.8), t(67.6), '3,I'),

  // ---- Harbour: beach clutter, bollards, buoys, a fish stall; lamps at the pier head (the pier stays clear).
  S('lamp', t(43.4), t(69.4)),
  S('lamp', t(47.6), t(69.4)),
  S('bollard', t(42.4), t(69.8)),
  S('bollard', t(48.6), t(69.8)),
  S('stall', t(52.6), t(69.2), '9,I'),
  S('crateStack', t(55.2), t(69.4)),
  S('barrel', t(56.6), t(69.6)),
  S('bench', t(60.4), t(69.2)),
  F('boat', t(70.4), t(69.6)),
  S('sacks', t(74.6), t(69.2)),
  S('bollard', t(78.4), t(69.6)),
  S('bench', t(92.4), t(73.2)),
  S('crateStack', t(31.4), t(68.6)),
  S('barrel', t(33), t(68.8)),
  F('buoy', t(40), t(73.6)),
  F('buoy', t(57.6), t(74.2)),
  F('buoy', t(79), t(74.2)),
  F('buoy', t(12), t(73.8)),
  F('pennant', t(45.5), t(77.6), '&,5'),
];
