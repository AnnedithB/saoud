import { setMode } from '@/components/portfolio/mode-store';

/**
 * Shared state for the rift transition between the portfolio and the world. A plain module store
 * (no React): the overlay in the root layout animates it, the town reports when it is ready, and
 * anything that must wait for the end of a transition (input lock, first-visit guide) subscribes
 * with onceIdle.
 */
export type RiftKind = 'enter' | 'exit';
export type RiftRequest = { kind: RiftKind; href: string; origin: { x: number; y: number } };

let active: RiftRequest | null = null;
let worldReady = false;
const subs = new Set<() => void>();
const idle = new Set<() => void>();

export const getActive = () => active;
export const isTransitioning = () => active !== null;

export function subscribe(cb: () => void) {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}

/** Start a transition. Returns false (and does nothing) if one is already running. */
export function begin(req: RiftRequest): boolean {
  if (active) return false;
  active = req;
  worldReady = false;
  setMode(req.kind === 'enter' ? 'world' : 'portfolio');
  subs.forEach((cb) => cb());
  return true;
}

/** Called by the overlay when the screen is clear again. */
export function finish() {
  active = null;
  subs.forEach((cb) => cb());
  const run = [...idle];
  idle.clear();
  run.forEach((cb) => cb());
}

/** The town calls this once its ground is baked and the first frame can be shown. */
export function markWorldReady() {
  worldReady = true;
  subs.forEach((cb) => cb());
}
export const isWorldReady = () => worldReady;

/** Run `cb` when no transition is running (immediately if none is). Returns a cancel function. */
export function onceIdle(cb: () => void) {
  if (!active) {
    cb();
    return () => {};
  }
  idle.add(cb);
  return () => {
    idle.delete(cb);
  };
}

/** What the live town canvas is showing right now, so a transition can land on it exactly. */
export type WorldView = { settled: boolean; canvas: HTMLCanvasElement; left: number; top: number; width: number; height: number; x0: number; y0: number; ppt: number };

let probe: (() => WorldView | null) | null = null;

/** The town registers this while it is mounted. Returns the unregister function. */
export function registerWorldProbe(fn: () => WorldView | null) {
  probe = fn;
  return () => {
    if (probe === fn) probe = null;
  };
}
export const probeWorld = () => probe?.() ?? null;
