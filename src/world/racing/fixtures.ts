/** A small synthetic town for tests: a rounded loop, a spur, and an optional chord across the loop (shortcut). */
import type { Connector, RoadInput } from './graph';

export const TEST_ROADS: RoadInput[] = [
  { pts: [[10, 10], [22, 9], [34, 10], [42, 13], [45, 22], [42, 31], [34, 34], [22, 35], [10, 34], [6, 27], [5.5, 22], [6, 17], [10, 10]], w: 3 },
  { pts: [[45, 22], [52, 22], [58, 25]], w: 2 },
];
export const TEST_SHORTCUT: Connector[] = [{ pts: [[34, 10], [29, 18], [31, 27], [34, 34]], w: 2, shortcut: true }];
