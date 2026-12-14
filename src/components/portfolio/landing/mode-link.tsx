'use client';

import Link from 'next/link';
import { useEffect, type ReactNode } from 'react';
import { setMode, useMode, type Mode } from '../mode-store';

/** A link that remembers which mode the visitor picked. */
export function ModeLink({
  mode,
  href,
  className,
  children,
  ...rest
}: {
  mode: Mode;
  href: string;
  className?: string;
  children: ReactNode;
  'aria-describedby'?: string;
}) {
  return (
    <Link
      href={href}
      prefetch={mode === 'world' ? false : undefined}
      className={className}
      onClick={() => setMode(mode)}
      data-rift={mode === 'world' ? 'enter' : undefined}
      {...rest}
    >
      {children}
    </Link>
  );
}

/** "Continue in …" for returning visitors. Space is reserved, so nothing shifts when it appears. */
export function ContinueHint() {
  const mode = useMode();
  return (
    <p className="pf-continue" aria-live="polite">
      {mode ? (
        <>
          <span className="pf-continue-dot" aria-hidden="true" />
          Welcome back.{' '}
          <ModeLink mode={mode} href={mode === 'world' ? '/world' : '/portfolio'} className="pf-link">
            Continue in {mode === 'world' ? 'the world' : 'the portfolio'}
          </ModeLink>
          <span className="pf-continue-note"> or choose again below.</span>
        </>
      ) : null}
    </p>
  );
}

/** Marks the portfolio as the last-used mode when it is opened directly. */
export function RememberPortfolio() {
  useEffect(() => setMode('portfolio'), []);
  return null;
}

/** Paints the document (overscroll, scrollbar) in parchment while a portfolio-mode page is mounted. */
export function PaperDocument() {
  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute('data-pf', '');
    return () => html.removeAttribute('data-pf');
  }, []);
  return null;
}
