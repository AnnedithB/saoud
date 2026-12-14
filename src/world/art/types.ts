import type { Sprite } from '../px';

/** A sprite plus its anchor: the "foot" point that sits on the ground (used for placement and y-sorting). */
export type Anchored = { sprite: Sprite; ax: number; ay: number };

/** Frames played in a loop (sway, flicker, water...). */
export type Anim = { frames: readonly Anchored[]; fps: number };

export type Dir = 'down' | 'up' | 'left' | 'right';

export type CharacterSprites = {
  idle: Record<Dir, Anchored>;
  walk: Record<Dir, readonly Anchored[]>;
};

export const asAnim = (a: Anchored): Anim => ({ frames: [a], fps: 0 });

/** 8-direction facing (iteration 4: the player hero). */
export type Dir8 = Dir | 'downLeft' | 'downRight' | 'upLeft' | 'upRight';

/** The player hero (owner likeness, knight-inspired). Anchors at the feet. */
export type HeroSprites = {
  /** 2-frame breathing idle per 8 directions */
  idle: Record<Dir8, readonly Anchored[]>;
  /** 6-frame walk per 8 directions */
  walk: Record<Dir8, readonly Anchored[]>;
  /** reach / interact pose per 4 directions */
  interact: Record<Dir, Anchored>;
  /** fishing: cast frames (facing down) and the holding-the-rod pose */
  fish: { cast: readonly Anchored[]; hold: Anchored };
  /** rider pose per 4 directions (drawn on top of a mount; anchor = saddle point) */
  ride: Record<Dir, Anchored>;
  /** waving hello, facing the viewer: 2 frames (hand tilts out and back) */
  wave: readonly Anchored[];
};

/** A rideable mount: frames per 4 directions; anchor = feet; `saddle` = rider anchor offset from feet. */
export type MountSprites = { walk: Record<Dir, readonly Anchored[]>; saddle: Record<Dir, { x: number; y: number }> };
