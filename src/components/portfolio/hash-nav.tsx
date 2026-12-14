'use client';

import { useEffect } from 'react';

/** Fired on window when an in-page target is reached, so widgets (the timeline) can open it. */
export const GOTO_EVENT = 'pf:goto';

function reduced() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function go(id: string, smooth: boolean) {
  const el = document.getElementById(id);
  if (!el) return;
  window.dispatchEvent(new CustomEvent(GOTO_EVENT, { detail: id }));
  // Let an opening panel lay out before measuring.
  requestAnimationFrame(() => {
    el.scrollIntoView({ behavior: smooth && !reduced() ? 'smooth' : 'auto', block: 'start' });
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
    if (el.hasAttribute('data-noflash')) return;
    el.removeAttribute('data-flash');
    // Restart the highlight animation.
    void el.offsetWidth;
    el.setAttribute('data-flash', '');
    window.setTimeout(() => el.removeAttribute('data-flash'), 2200);
  });
}

/**
 * Smooth in-page navigation for /portfolio: hash links scroll gently (or jump, under reduced
 * motion), move focus to the target, and briefly highlight it. Arriving with a hash (e.g. from the
 * world at /portfolio#belle) does the same.
 */
export function HashNav() {
  useEffect(() => {
    const initial = decodeURIComponent(window.location.hash.slice(1));
    if (initial) {
      // The browser may already have jumped; settle on the target after hydration.
      window.setTimeout(() => go(initial, true), 60);
    }

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href*="#"]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank') return;
      const url = new URL(a.href, window.location.href);
      if (url.pathname !== window.location.pathname || url.origin !== window.location.origin) return;
      const id = decodeURIComponent(url.hash.slice(1));
      if (!id || !document.getElementById(id)) return;
      e.preventDefault();
      if (window.location.hash !== `#${id}`) history.pushState(null, '', `#${id}`);
      go(id, true);
    };
    const onPop = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (id) go(id, true);
    };
    document.addEventListener('click', onClick);
    window.addEventListener('popstate', onPop);
    return () => {
      document.removeEventListener('click', onClick);
      window.removeEventListener('popstate', onPop);
    };
  }, []);
  return null;
}
