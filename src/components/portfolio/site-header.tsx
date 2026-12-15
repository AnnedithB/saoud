'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { loadHero, whenIdle } from './cameo/hero-art';
import { NAV, pad2 } from './data';
import { setMode } from './mode-store';

type Spy = { nav: string; world: string };

/** The button's icon: the town's hero (just his head), swapped in once the art is ready. */
function HeadIcon() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    whenIdle(() => {
      void loadHero().then((art) => {
        const c = ref.current;
        if (cancelled || !c) return;
        const g = c.getContext('2d');
        if (!g) return;
        // idle.down[0] is 20x30: the head and hair fill columns 1-18, rows 5-19.
        g.drawImage(art.idle.down[0].sprite.canvas, 1, 5, 18, 15, 0, 0, 18, 15);
        setReady(true);
      });
    }, 4000);
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <>
      <span className="hdr-house" aria-hidden="true" hidden={ready} />
      <canvas ref={ref} className="hdr-face" width={18} height={15} aria-hidden="true" hidden={!ready} />
    </>
  );
}

/**
 * Slim sticky header. On /portfolio it tracks the section in view (for the active link and for the
 * "Explore the world" button, which drops you at the matching building). On a case study the button
 * points at that project's building. The copper line along its foot is how far down the page you are.
 */
export function SiteHeader({ name, worldHashes }: { name: string; worldHashes: readonly string[] }) {
  const pathname = usePathname();
  const onHome = pathname === '/portfolio';
  const caseSlug = pathname.startsWith('/portfolio/work/') ? pathname.split('/')[3] : null;
  const [spy, setSpy] = useState<Spy>({ nav: '', world: '' });
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const menuBtn = useRef<HTMLButtonElement>(null);
  const progress = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      const span = document.documentElement.scrollHeight - window.innerHeight;
      if (progress.current) progress.current.style.transform = `scaleX(${span > 0 ? Math.min(1, window.scrollY / span) : 0})`;
      if (!onHome) return;
      const line = window.innerHeight * 0.32;
      let current: Spy = { nav: '', world: '' };
      document.querySelectorAll<HTMLElement>('[data-spy-world]').forEach((el) => {
        if (el.getBoundingClientRect().top <= line) {
          current = { nav: el.dataset.spyNav ?? '', world: el.dataset.spyWorld ?? '' };
        }
      });
      setSpy((prev) => (prev.nav === current.nav && prev.world === current.world ? prev : current));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    raf = requestAnimationFrame(measure);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [onHome, pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        menuBtn.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const target = caseSlug ?? (onHome ? spy.world : '');
  const worldHref = target && worldHashes.includes(target) ? `/world#${target}` : '/world';

  const navLink = (id: string, label: string, n: number) => {
    const active = onHome && spy.nav === id;
    const props = {
      className: `hdr-link${active ? ' is-active' : ''}`,
      'aria-current': active ? ('location' as const) : undefined,
      onClick: () => setOpen(false),
    };
    const inner = (
      <>
        <span className="hdr-num" aria-hidden="true">
          {pad2(n)}
        </span>
        {label}
      </>
    );
    return onHome ? (
      <a href={`#${id}`} {...props}>
        {inner}
      </a>
    ) : (
      <Link href={`/portfolio#${id}`} {...props}>
        {inner}
      </Link>
    );
  };

  const brand = (
    <>
      <span className="hdr-mark" aria-hidden="true" />
      {name}
    </>
  );

  return (
    <header className="pf-header">
      <div className="hdr-inner">
        {onHome ? (
          <a href="#top" className="hdr-brand">
            {brand}
          </a>
        ) : (
          <Link href="/portfolio" className="hdr-brand">
            {brand}
          </Link>
        )}

        <nav aria-label="Sections" className="hdr-nav">
          <ul>
            {NAV.map((n, i) => (
              <li key={n.id}>{navLink(n.id, n.label, i + 1)}</li>
            ))}
          </ul>
        </nav>

        <div className="hdr-actions">
          <Link href={worldHref} prefetch={false} className="btn btn-solid hdr-world" data-rift="enter" onClick={() => setMode('world')}>
            <HeadIcon />
            <span className="hdr-world-long">Explore the world</span>
            <span className="hdr-world-short">World</span>
          </Link>
          <button
            ref={menuBtn}
            type="button"
            className="btn pf-menu-btn"
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen((v) => !v)}
          >
            <span className="hdr-burger" aria-hidden="true">
              <span />
              <span />
            </span>
            <span className="hdr-menu-text">{open ? 'Close' : 'Menu'}</span>
          </button>
        </div>
      </div>
      <span ref={progress} className="hdr-progress" aria-hidden="true" />
      <nav id={menuId} aria-label="Menu" className="hdr-sheet" hidden={!open}>
        <ul className="pf-wrap">
          {NAV.map((n, i) => (
            <li key={n.id}>{navLink(n.id, n.label, i + 1)}</li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
