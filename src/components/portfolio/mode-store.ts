'use client';

import { useSyncExternalStore } from 'react';

/** Last chosen mode, shared with the world: localStorage "mode" = "portfolio" | "world". */
export type Mode = 'portfolio' | 'world';

const KEY = 'mode';
const EVENT = 'saoud:mode';

function read(): Mode | null {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === 'portfolio' || v === 'world' ? v : null;
  } catch {
    return null;
  }
}

function subscribe(cb: () => void) {
  window.addEventListener('storage', cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener(EVENT, cb);
  };
}

export function setMode(mode: Mode) {
  try {
    window.localStorage.setItem(KEY, mode);
  } catch {
    /* private mode / blocked storage: the choice simply isn't remembered */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useMode(): Mode | null {
  return useSyncExternalStore(subscribe, read, () => null);
}

function subscribeMotion(cb: () => void) {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

/** Reduced-motion preference without a hydration mismatch (false on the server). */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false,
  );
}
