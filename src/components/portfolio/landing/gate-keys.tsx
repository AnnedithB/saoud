'use client';

import { useEffect } from 'react';

/** Arrow keys move between the two doors (Enter opens the focused one, as for any link). */
export function GateKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const doors = [...document.querySelectorAll<HTMLAnchorElement>('[data-gate] .v7-door')];
      if (doors.length < 2) return;
      const i = doors.indexOf(document.activeElement as HTMLAnchorElement);
      const next = e.key === 'ArrowRight' ? (i < 0 ? 1 : Math.min(1, i + 1)) : i < 0 ? 0 : Math.max(0, i - 1);
      e.preventDefault();
      doors[next].focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return null;
}
