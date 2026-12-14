import type { HeroSprites } from '@/world/art/types';

/** The same hero the town uses, built once and shared (header icon and the cameo). Loaded lazily. */
let art: Promise<HeroSprites> | null = null;

export function loadHero(): Promise<HeroSprites> {
  art ??= import('@/world/art/characters').then((m) => m.hero());
  return art;
}

/** Call `fn` once the page has loaded and the main thread is idle: never competes with first paint. */
export function whenIdle(fn: () => void, timeout = 3000) {
  const go = () => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(fn, { timeout });
    else setTimeout(fn, 600);
  };
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
}
