'use client';

import { useEffect, useState } from 'react';

type Item = { id: string; no: string; label: string };

/**
 * Sticky numbered index of a field report. The links are plain in-page anchors (they work without
 * script); the client only marks the section currently in view with aria-current.
 */
export function CaseIndex({ items }: { items: readonly Item[] }) {
  const [active, setActive] = useState(items[0]?.id ?? '');

  useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      const line = window.innerHeight * 0.38;
      let cur = items[0]?.id ?? '';
      for (const it of items) {
        const el = document.getElementById(it.id);
        if (el && el.getBoundingClientRect().top <= line) cur = it.id;
      }
      // At the very bottom the last section wins even if it is short.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = items[items.length - 1]?.id ?? cur;
      setActive((p) => (p === cur ? p : cur));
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
  }, [items]);

  return (
    <nav aria-label="Field report sections" className="pf-case-index">
      <p className="pf-label pf-mono">Field report</p>
      <ol role="list">
        {items.map((it) => (
          <li key={it.id}>
            <a href={`#${it.id}`} aria-current={active === it.id ? 'location' : undefined}>
              <span className="pf-ci-no pf-mono">{it.no}</span>
              <span className="pf-ci-label">{it.label}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
