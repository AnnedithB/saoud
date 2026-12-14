'use client';

import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';

/**
 * Text in a script face (Nastaliq / Amiri) whose font class is applied only once the element nears
 * the viewport, so the large Arabic-script font files never compete with the first paint.
 * Until then the browser's own Arabic face renders the same words.
 */
export function ScriptText({
  as: Tag = 'span',
  fontClass,
  className = '',
  lang,
  children,
}: {
  as?: 'span' | 'p';
  fontClass: string;
  className?: string;
  lang: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: '1200px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <Tag
      ref={ref as Ref<HTMLParagraphElement & HTMLSpanElement>}
      lang={lang}
      dir="rtl"
      className={`${className} ${near ? fontClass : ''}`}
    >
      {children}
    </Tag>
  );
}
