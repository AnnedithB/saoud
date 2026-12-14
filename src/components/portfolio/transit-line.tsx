import type { CSSProperties } from 'react';

/**
 * A project's stack drawn as a transit line: one station per item, in the order the content lists
 * them, joined by a single line. It is built only from `stack[]` (no invented relationships); the
 * ordered list itself is the text equivalent, so the diagram needs no extra description.
 * Horizontal with alternating labels on wide screens, vertical on narrow ones (all in CSS).
 * Server component: no client JS. Colours come from the surrounding ground's semantic variables.
 */
export function TransitLine({
  stack,
  size = 'sm',
  label = 'Stack, in the order listed',
}: {
  stack: readonly string[];
  size?: 'sm' | 'lg';
  label?: string;
}) {
  return (
    <ol
      role="list"
      className={`pf-transit pf-transit-${size}`}
      style={{ '--n': stack.length } as CSSProperties}
      aria-label={label}
    >
      {stack.map((s, i) => (
        <li key={s} className="pf-st" style={{ '--i': i } as CSSProperties}>
          <span className="pf-st-seg" aria-hidden="true" />
          <span className="pf-st-mark" aria-hidden="true" />
          <span className="pf-st-name pf-mono">{s}</span>
        </li>
      ))}
    </ol>
  );
}
