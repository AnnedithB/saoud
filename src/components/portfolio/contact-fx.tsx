'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Contact: a lantern light that follows the pointer across the section. Pure decoration: it sets two
 * CSS variables and nothing else. Touch, reduced motion and no-hover devices keep the light where it
 * rests (set in CSS).
 */
export function ContactGlow({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !window.matchMedia('(hover: hover)').matches) return;
    let raf = 0;
    let tx = 0.5;
    let ty = 0.4;
    let x = tx;
    let y = ty;
    const tick = () => {
      x += (tx - x) * 0.12;
      y += (ty - y) * 0.12;
      el.style.setProperty('--mx', `${(x * 100).toFixed(2)}%`);
      el.style.setProperty('--my', `${(y * 100).toFixed(2)}%`);
      raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.001 ? requestAnimationFrame(tick) : 0;
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tx = (e.clientX - r.left) / r.width;
      ty = (e.clientY - r.top) / r.height;
      if (!raf) raf = requestAnimationFrame(tick);
    };
    el.addEventListener('pointermove', move);
    return () => {
      el.removeEventListener('pointermove', move);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

/** The time where I am: useful when planning a call, and the one live thing on the page. */
export function LocalTime({ zone, place }: { zone: string; place: string }) {
  const [t, setT] = useState('');
  useEffect(() => {
    const fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone });
    const tick = () => setT(fmt.format(new Date()));
    tick();
    const id = window.setInterval(tick, 20000);
    return () => window.clearInterval(id);
  }, [zone]);
  return (
    <p className="v7-time pf-mono">
      {place}
      <span aria-hidden="true"> · </span>
      <span className="v7-time-v" aria-live="off">{t || '     '}</span>
      {t ? <span> now</span> : null}
    </p>
  );
}
