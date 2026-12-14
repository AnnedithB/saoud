'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { loadHero, whenIdle } from './cameo/hero-art';
import { NAV } from './data';
import { setMode } from './mode-store';

type Spy = { nav: string; world: string };

/** The pill's icon: the town's hero (just his head), swapped in once the art is ready. */
function PillIcon() {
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
      <span className="pf-world-pill-icon" aria-hidden="true" hidden={ready} />
      <canvas ref={ref} className="pf-world-pill-face" width={18} height={15} aria-hidden="true" hidden={!ready} />
    </>
  );
}

/**
 * Slim sticky header. On /portfolio it tracks the section in view (for the active link and for the
 * "Explore the world" pill, which drops you at the matching building). On a case study the pill
 * points at that project's building.
 */
export function SiteHeader({ name, worldHashes }: { name: string; worldHashes: readonly string[] }) {
  const pathname = usePathname();
  const onHome = pathname === '/portfolio';
  const caseSlug = pathname.startsWith('/portfolio/work/') ? pathname.split('/')[3] : null;
  const [spy, setSpy] = useState<Spy>({ nav: '', world: '' });
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuId = useId();
  const menuBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      setScrolled(window.scrollY > 8);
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
  }, [onHome]);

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

  const navLink = (id: string, label: string, mobile = false) => {
    const active = onHome && spy.nav === id;
    const props = {
      className: `pf-nav-link${active ? ' is-active' : ''}`,
      'aria-current': active ? ('location' as const) : undefined,
      onClick: () => setOpen(false),
    };
    const inner = (
      <>
        {label}
        {active && !mobile ? (
          <span className="pf-nav-underline" />
        ) : null}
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

  return (
    <header className={`pf-header${scrolled ? ' is-scrolled' : ''}`}>
      <div className="pf-header-inner">
        {onHome ? (
          <a href="#top" className="pf-brand">
            <span className="pf-brand-mark" aria-hidden="true" />
            {name}
          </a>
        ) : (
          <Link href="/portfolio" className="pf-brand">
            <span className="pf-brand-mark" aria-hidden="true" />
            {name}
          </Link>
        )}

        <nav aria-label="Sections" className="pf-nav">
          <ul>
            {NAV.map((n) => (
              <li key={n.id}>{navLink(n.id, n.label)}</li>
            ))}
          </ul>
        </nav>

        <div className="pf-header-actions">
          <Link href={worldHref} prefetch={false} className="pf-world-pill" data-rift="enter" onClick={() => setMode('world')}>
            <PillIcon />
            <span className="pf-world-pill-text">Explore the world</span>
            <span className="pf-world-pill-short">World</span>
          </Link>
          <button
            ref={menuBtn}
            type="button"
            className="pf-menu-btn"
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen((v) => !v)}
          >
            <span className="pf-menu-icon" data-open={open || undefined} aria-hidden="true">
              <span />
              <span />
            </span>
            <span>{open ? 'Close' : 'Menu'}</span>
          </button>
        </div>
      </div>
      <nav id={menuId} aria-label="Menu" className="pf-mobile-nav" hidden={!open}>
        <ul>
          {NAV.map((n, i) => (
            <li key={n.id}>
              <span className="pf-mobile-num" aria-hidden="true">
                {String(i + 2).padStart(2, '0')}
              </span>
              {navLink(n.id, n.label, true)}
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
