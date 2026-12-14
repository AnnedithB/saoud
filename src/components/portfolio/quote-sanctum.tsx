'use client';

import { useEffect, useRef } from 'react';
import { SanctumAtmosphere } from '@/components/sanctum/sanctum-motes';
import { getActive, subscribe } from '@/components/rift/rift-store';

/**
 * "A line I keep" takes the whole screen.
 *
 * Nothing here captures scrolling: the page scrolls as usual and this only reads where the section
 * is. How much of the viewport it covers (0..1) drives everything:
 *   - `--sanct` on the section eases the composition in as it approaches (scene settles, light closes in);
 *   - past ~75% the section is "lit": the calligraphy is revealed, fireflies and light come up;
 *   - at ~97% (the section fills the screen) the chrome steps aside: `html[data-sanctum]` slides the
 *     sticky header away and hides the cameo.
 * Leaving reverses all of it (release at 88%, so a hair's movement never flickers it). Because the state
 * is derived from geometry on every scroll frame, nothing can get stuck; unmounting (navigating away) and
 * the rift both release it. A proximity scroll-snap on the page lets it settle flush without trapping.
 */
export function QuoteSanctum() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = rootRef.current?.closest<HTMLElement>('.pf-quote');
    if (!host) return;
    const html = document.documentElement;
    const header = document.querySelector<HTMLElement>('.pf-header');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let lit = false;
    let locked = false;
    let raf = 0;
    let lastProg = -1;

    const setLit = (v: boolean) => {
      if (v === lit) return;
      lit = v;
      if (v) host.setAttribute('data-lit', '');
      else host.removeAttribute('data-lit');
    };
    const setLocked = (v: boolean) => {
      if (v === locked) return;
      locked = v;
      if (v) html.setAttribute('data-sanctum', '');
      else html.removeAttribute('data-sanctum');
    };

    let started = false;
    const update = () => {
      raf = 0;
      if (!started) {
        // first read happens after the page has painted, never during hydration
        started = true;
        host.setAttribute('data-sanct-ready', '');
        html.classList.add('pf-snap');
      }
      const vh = window.innerHeight;
      const r = host.getBoundingClientRect();
      const den = Math.min(r.height, vh);
      const vis = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
      const p = den > 0 ? vis / den : 0;
      // chrome only steps aside while nothing else needs it: not while the rift runs, not while
      // keyboard focus is in the header
      const busy = getActive() !== null || (header?.matches(':focus-within') ?? false);
      setLit(lit ? p >= 0.55 : p >= 0.75);
      setLocked(!busy && (locked ? p >= 0.88 : p >= 0.97));
      const t = Math.min(1, Math.max(0, (p - 0.3) / 0.7));
      const prog = reduce.matches ? (lit ? 1 : 0) : t * t * (3 - 2 * t);
      if (Math.abs(prog - lastProg) > 0.002) {
        lastProg = prog;
        host.style.setProperty('--sanct', prog.toFixed(3));
      }
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    header?.addEventListener('focusin', schedule);
    header?.addEventListener('focusout', schedule);
    const off = subscribe(schedule);
    reduce.addEventListener('change', schedule);
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 200));
    idle(schedule);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      header?.removeEventListener('focusin', schedule);
      header?.removeEventListener('focusout', schedule);
      off();
      reduce.removeEventListener('change', schedule);
      html.removeAttribute('data-sanctum');
      html.classList.remove('pf-snap');
      host.removeAttribute('data-lit');
      host.removeAttribute('data-sanct-ready');
      host.style.removeProperty('--sanct');
    };
  }, []);

  const onward = () => {
    const next = document.querySelector('.pf-footer');
    next?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <div ref={rootRef} className="pf-sanct">
      <SanctumAtmosphere />
      <div className="pf-sanct-vignette" aria-hidden="true" />
      <button type="button" className="pf-sanct-onward pf-mono" onClick={onward}>
        Continue <span aria-hidden="true">↓</span>
      </button>
    </div>
  );
}
