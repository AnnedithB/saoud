/**
 * Shared "Atlas at Dusk" furniture (server components, no client JS). Everything is styled in
 * portfolio.css under .pf-root; sections choose their ground with .pf-night / .pf-paper / .pf-sunk.
 */

export const SHEETS = 7;

/** Italicises one accent word of a heading (Fraunces italic), leaving the plain text intact. */
export function Accent({ text, word }: { text: string; word: string }) {
  const i = text.indexOf(word);
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <em className="pf-it">{word}</em>
      {text.slice(i + word.length)}
    </>
  );
}

/**
 * Numbered sheet header: mono "Sheet 02 / 07 — About" with a rule that draws in, and a large ghost
 * numeral (CSS content, so it is never read out). Put it inside a <Reveal> with the section's h2.
 */
export function SheetHead({ no, label }: { no: number; label: string }) {
  const n = String(no).padStart(2, '0');
  return (
    <div className="pf-sheet" data-sheet={n}>
      <p className="pf-sheet-label pf-mono">
        <span>
          Sheet {n} / {String(SHEETS).padStart(2, '0')}
        </span>
        <span className="pf-rule" aria-hidden="true" />
        <span>{label}</span>
      </p>
    </div>
  );
}

// Contour joins: the top edge of a section is a hand-drawn terrain line, overlapping the section above.
const JOINS = [
  { fill: 'M0 14C8 10 14 15 22 11S36 4 46 8S60 15 70 10S88 2 100 7V20H0Z', line: 'M0 14C8 10 14 15 22 11S36 4 46 8S60 15 70 10S88 2 100 7' },
  { fill: 'M0 8C10 12 18 6 28 9S44 15 54 10S74 3 84 8S96 12 100 9V20H0Z', line: 'M0 8C10 12 18 6 28 9S44 15 54 10S74 3 84 8S96 12 100 9' },
  { fill: 'M0 10C12 5 20 12 32 9S50 2 60 7S78 14 88 9S97 6 100 8V20H0Z', line: 'M0 10C12 5 20 12 32 9S50 2 60 7S78 14 88 9S97 6 100 8' },
] as const;

/**
 * The contour edge. First child of a `.pf-sec`: it is positioned just above the section, filled with
 * the section's ground, so it works over any section above. Two echo lines make it read as a map contour.
 */
export function Join({ v = 0 }: { v?: 0 | 1 | 2 }) {
  const j = JOINS[v];
  return (
    <svg className="pf-join" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path className="pf-join-echo" d={j.line} transform="translate(0 -4.2)" vectorEffect="non-scaling-stroke" />
      <path className="pf-join-echo pf-join-echo-2" d={j.line} transform="translate(0 -2.1)" vectorEffect="non-scaling-stroke" />
      <path className="pf-join-fill" d={j.fill} />
      <path className="pf-join-line" d={j.line} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Dusk-dither horizon (hero): ordered-dither bands rising into plum and rose behind the land. */
export function Horizon() {
  return (
    <div className="pf-horizon" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}

/** Lantern glow made of concentric dither rings (contact). */
export function LanternGlow() {
  return (
    <div className="pf-glow-clip" aria-hidden="true">
      <div className="pf-glow">
        <i />
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
