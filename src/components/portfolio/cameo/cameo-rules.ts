/**
 * The rules behind the hero's cameo in the portfolio: what he says, when he may appear, and where.
 * Pure functions (no DOM) so the behaviour is easy to reason about and to test.
 */

export type Rand = () => number;
export type Rect = { left: number; top: number; right: number; bottom: number };

/* ----------------------------------------------------------------- lines */

/** Short and natural; never pushy. */
export const GENERAL_LINES = [
  'Curious about the other side?',
  'There’s a whole world waiting to be explored.',
  'Want to see this portfolio from a different perspective?',
  'Psst… there’s a dragon somewhere.',
  'Fancy a little adventure?',
] as const;

/** A few contextual lines by the section in view. No claims about the work, only about the town. */
export const SECTION_LINES: Record<string, readonly string[]> = {
  about: ['The cottage in town is open, if you fancy a look.'],
  experience: ['The work street in town runs in order, oldest first.'],
  projects: ['The project quarter has a little cobbled square. Just saying.'],
  skills: ['There’s a room for all of this in town.'],
};

/** Pick a line not used yet this visit (contextual about half the time when one exists). */
export function pickLine(section: string | null, used: readonly string[], rand: Rand): string {
  const ctx = (section && SECTION_LINES[section]) || [];
  const freshCtx = ctx.filter((l) => !used.includes(l));
  if (freshCtx.length && rand() < 0.5) return freshCtx[Math.floor(rand() * freshCtx.length)];
  const fresh = GENERAL_LINES.filter((l) => !used.includes(l));
  const pool: readonly string[] = fresh.length ? fresh : GENERAL_LINES;
  return pool[Math.floor(rand() * pool.length)];
}

/* ---------------------------------------------------------------- timing */

export type Timing = {
  /** ms of visible, idle time before the first appearance */
  first: readonly [number, number];
  /** ms after the first appearance ends */
  second: readonly [number, number];
  /** ms after later appearances end */
  next: readonly [number, number];
  /** proactive appearances per visit */
  max: number;
};

export const TIMING: Timing = { first: [10_000, 15_000], second: [35_000, 45_000], next: [55_000, 65_000], max: 3 };
/** `?cameo=fast`: for checking the behaviour without waiting a minute. */
export const FAST_TIMING: Timing = { first: [1_200, 1_600], second: [3_000, 3_600], next: [4_000, 4_600], max: 3 };

/** Delay before appearance number `shown` (0 = the first). */
export function delayFor(shown: number, rand: Rand, t: Timing = TIMING): number {
  const [a, b] = shown === 0 ? t.first : shown === 1 ? t.second : t.next;
  return a + rand() * (b - a);
}

/** How many proactive appearances this visitor gets: one if they have already explored the world. */
export function quotaFor(t: Timing, returningExplorer: boolean) {
  return returningExplorer ? 1 : t.max;
}

/* ------------------------------------------------------------- placement */

export const intersects = (a: Rect, b: Rect, pad = 0) =>
  a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad;

export type Layout = {
  vw: number;
  /** top and bottom of the band he walks and stands in (viewport px) */
  top: number;
  bottom: number;
  spriteW: number;
  bubbleW: number;
  margin: number;
  offsets: readonly number[];
};

export type Placement = {
  side: 'left' | 'right';
  /** left edge of the sprite when standing */
  standX: number;
  /** left edge of the bubble */
  bubbleX: number;
  /** everything he occupies while out, from the screen edge to the far end of the bubble */
  footprint: Rect;
};

/**
 * Every spot (side + distance from the edge) where the whole footprint, his walk in and the bubble,
 * keeps clear of text, buttons and links. Shuffled, so the choice varies.
 */
export function findPlacements(layout: Layout, protectedRects: readonly Rect[], rand: Rand, standOnly = false): Placement[] {
  const { vw, top, bottom, spriteW, bubbleW, margin, offsets } = layout;
  const out: Placement[] = [];
  for (const side of ['left', 'right'] as const) {
    for (const off of offsets) {
      const standX = side === 'left' ? margin + off : vw - margin - off - spriteW;
      const bubbleX = side === 'left' ? standX + spriteW + 8 : standX - 8 - bubbleW;
      const footprint: Rect =
        side === 'left'
          ? { left: 0, right: bubbleX + bubbleW, top, bottom }
          : { left: bubbleX, right: vw, top, bottom };
      if (bubbleX < 8 || bubbleX + bubbleW > vw - 8) continue;
      // `standOnly`: the walk in only crosses the screen briefly, so just where he stands must be clear.
      const area: Rect = standOnly ? { ...footprint, left: Math.min(standX, bubbleX), right: Math.max(standX + spriteW, bubbleX + bubbleW) } : footprint;
      if (protectedRects.some((r) => intersects(area, r, 8))) continue;
      out.push({ side, standX, bubbleX, footprint });
    }
  }
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
