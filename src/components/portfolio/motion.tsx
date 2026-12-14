'use client';

import { inView } from 'motion';
import { useEffect, useRef, type ReactNode } from 'react';

type Pending = { el: HTMLElement; delay: number; arm: () => void };
let queue: Pending[] = [];
let scheduled = false;

/**
 * All reveals mount in the same commit. Reading a rect then writing an attribute per block would
 * force a fresh layout for each one (21 layouts at load), so the reads are batched ahead of the writes.
 */
function flush() {
  scheduled = false;
  const batch = queue;
  queue = [];
  const fold = window.innerHeight * 0.92;
  const below = batch.filter((p) => p.el.isConnected && p.el.getBoundingClientRect().top >= fold);
  for (const p of below) p.arm();
}

/**
 * The surveyor's reveal: type rises 12px and fades in, and any `.pf-rule` inside draws along its
 * length (all in CSS, keyed off `data-pending`; see portfolio.css).
 * Progressive: the server HTML is fully visible; only blocks that start below the fold are marked
 * pending (after hydration) and released as they scroll into view. Reduced motion: nothing is touched.
 */
export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    const item: Pending = {
      el,
      delay,
      arm: () => {
        if (cancelled) return;
        el.style.setProperty('--d', `${delay}s`);
        el.setAttribute('data-pending', '');
        stop = inView(
          el,
          () => {
            el.removeAttribute('data-pending');
          },
          { margin: '0px 0px -8% 0px' },
        );
      },
    };
    queue.push(item);
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(flush);
    }
    return () => {
      cancelled = true;
      queue = queue.filter((q) => q !== item);
      stop?.();
      el.removeAttribute('data-pending');
      el.style.removeProperty('--d');
    };
  }, [delay]);

  return (
    <div ref={ref} className={`pf-reveal${className ? ` ${className}` : ''}`}>
      {children}
    </div>
  );
}
