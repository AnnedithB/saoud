/**
 * Cinematic impact frames: a tiny event bus with rate limiting. Game code calls emitImpact(kind); the
 * <ImpactFrame /> overlay subscribes and shows a brief burst. Pure (no DOM, injectable clock) so it is unit tested.
 */

export type ImpactKind = 'station' | 'start' | 'drift' | 'overtake' | 'finish' | 'dragon';

export type ImpactEvent = { id: number; kind: ImpactKind; caption: string };
export type ImpactListener = (e: ImpactEvent) => void;

export const IMPACT_CAPTIONS: Readonly<Record<ImpactKind, string>> = {
  station: 'ALL ABOARD',
  start: 'LIGHTS OUT',
  drift: 'PERFECT DRIFT',
  overtake: 'OVERTAKE',
  finish: 'CHEQUERED FLAG',
  dragon: 'A DRAGON!',
};

/** Minimum time between two frames of the same kind (ms). */
export const IMPACT_COOLDOWN_MS: Readonly<Record<ImpactKind, number>> = {
  station: 9000,
  start: 12000,
  drift: 6000,
  overtake: 5000,
  finish: 12000,
  dragon: 10000,
};

/** Minimum time between any two frames (ms), so bursts never stack into a strobe. */
export const IMPACT_MIN_GAP_MS = 1600;

/** Race start and finish are once-per-race moments: they skip the global gap (their own cooldown still applies). */
const PRIORITY: ReadonlySet<ImpactKind> = new Set<ImpactKind>(['start', 'finish']);

export const MAX_CAPTION = 24;

/** Caption overrides are trimmed, collapsed and capped so a long string never overflows the plate. */
export function cleanCaption(raw: string | undefined, fallback: string): string {
  const s = (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_CAPTION).trim();
  return s || fallback;
}

export type ImpactBus = {
  emit(kind: ImpactKind, opts?: { caption?: string }): boolean;
  subscribe(fn: ImpactListener): () => void;
  /** forget cooldowns (new session, tests) */
  reset(): void;
};

export function createImpactBus(now: () => number = defaultNow): ImpactBus {
  const listeners = new Set<ImpactListener>();
  const lastByKind = new Map<ImpactKind, number>();
  let lastAny = -Infinity;
  let seq = 0;
  return {
    emit(kind, opts) {
      if (!(kind in IMPACT_CAPTIONS)) return false;
      const t = now();
      const last = lastByKind.get(kind);
      if (last !== undefined && t - last < IMPACT_COOLDOWN_MS[kind]) return false;
      if (!PRIORITY.has(kind) && t - lastAny < IMPACT_MIN_GAP_MS) return false;
      lastByKind.set(kind, t);
      lastAny = t;
      const e: ImpactEvent = { id: ++seq, kind, caption: cleanCaption(opts?.caption, IMPACT_CAPTIONS[kind]) };
      for (const fn of [...listeners]) fn(e);
      return true;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    reset() {
      lastByKind.clear();
      lastAny = -Infinity;
    },
  };
}

function defaultNow() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

const bus = createImpactBus();

/** Fire an impact frame. Returns false when it was swallowed by a cooldown. */
export const emitImpact = (kind: ImpactKind, opts?: { caption?: string }): boolean => bus.emit(kind, opts);

/** Listen for impact frames; returns the unsubscribe function. */
export const subscribeImpact = (fn: ImpactListener): (() => void) => bus.subscribe(fn);

/** Clear the shared bus's cooldowns (e.g. when a new race begins). */
export const resetImpact = () => bus.reset();
