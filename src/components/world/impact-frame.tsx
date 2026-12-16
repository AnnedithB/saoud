'use client';

import { useEffect, useRef, useState } from 'react';
import { subscribeImpact, type ImpactEvent } from '@/world/impact';
import './impact-frame.css';

/** Full burst: about 0.6 s. Reduced motion: a calm, static caption plate for 1.2 s (fade only, see impact-frame.css). */
export const IMPACT_MS = 600;
export const IMPACT_CALM_MS = 1200;

/**
 * Brief cinematic impact frame (speed lines, a slash, a caption plate) on top of the town. Mounted once, no props:
 * game code calls emitImpact() from src/world/impact.ts. The visuals are aria-hidden and pointer-events:none; the
 * caption is also announced politely through a visually hidden live region.
 */
export function ImpactFrame() {
  const [ev, setEv] = useState<ImpactEvent | null>(null);
  const [calm, setCalm] = useState(false);
  const [live, setLive] = useState('');
  const hide = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const quiet = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const off = subscribeImpact((e) => {
      const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      clearTimeout(hide.current);
      clearTimeout(quiet.current);
      setCalm(reduced);
      setEv(e);
      setLive(e.caption);
      hide.current = setTimeout(() => setEv(null), reduced ? IMPACT_CALM_MS : IMPACT_MS);
      quiet.current = setTimeout(() => setLive(''), 2500);
    });
    return () => {
      off();
      clearTimeout(hide.current);
      clearTimeout(quiet.current);
    };
  }, []);

  return (
    <>
      <div className="impact-live" role="status" aria-live="polite" aria-atomic="true">
        {live}
      </div>
      {ev && (
        // key: a new event restarts every animation from the top
        <div key={ev.id} className="impact" data-kind={ev.kind} data-calm={calm ? '1' : undefined} aria-hidden="true">
          <div className="impact-flash" />
          <div className="impact-rays" />
          <div className="impact-slash" />
          <div className="impact-plate">
            <span>{ev.caption}</span>
          </div>
        </div>
      )}
    </>
  );
}
