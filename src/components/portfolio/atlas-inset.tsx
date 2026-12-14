import { projects } from '@/content/profile';
import { buildAtlas, type Atlas } from './contours';
import { pad2 } from './data';

const COLS = 'ABCDEFGHIJ';
const PAD = 70;

/** Where each project's name sits beside its marker, so the crowded east quarter never collides. */
const LABEL: Record<string, { x: number; y: number; a: 'start' | 'middle' | 'end' }> = {
  belle: { x: 0, y: 58, a: 'middle' },
  justjobs: { x: 0, y: -34, a: 'middle' },
  'holiday-upsell': { x: -32, y: 9, a: 'end' },
  fileconverter: { x: -32, y: 9, a: 'end' },
  autest: { x: 0, y: 58, a: 'middle' },
  prismix: { x: 0, y: -34, a: 'middle' },
};

let cached: Atlas | null = null;
/** The atlas is derived from the world's terrain once per build and shared by every use. */
export const atlas = () => (cached ??= buildAtlas());

/**
 * The plan of the town (server component, zero client JS): coast, soundings, hills and roads come from
 * the real terrain data (see contours.ts); the six project buildings are numbered markers at their real
 * positions and each one links to its plate. The diamond at the town square is the way into the world
 * (it is where the visitor spawns), so the first thing on the page is also a door.
 */
export function AtlasPlate() {
  const a = atlas();
  const byslug = new Map(a.markers.map((m) => [m.slug, m]));
  return (
    <figure className="v7-atlas">
      <svg
        className="v7-atlas-svg"
        viewBox={`${-PAD} ${-PAD} ${a.w + PAD * 2} ${a.h + PAD * 2}`}
        role="group"
        aria-label="Plan of the town, with the six projects marked"
        focusable="false"
      >
        <g className="pf-at-grid" aria-hidden="true">
          {Array.from({ length: 9 }, (_, i) => (
            <line key={`v${i}`} x1={(i + 1) * 100} y1={0} x2={(i + 1) * 100} y2={a.h} />
          ))}
          {Array.from({ length: 7 }, (_, i) => (
            <line key={`h${i}`} x1={0} y1={(i + 1) * 100} x2={a.w} y2={(i + 1) * 100} />
          ))}
        </g>
        <rect className="pf-at-frame" x={0} y={0} width={a.w} height={a.h} aria-hidden="true" />
        <g className="pf-at-labels" aria-hidden="true">
          {COLS.split('').map((c, i) => (
            <text key={c} x={i * 100 + 50} y={-22} textAnchor="middle">
              {c}
            </text>
          ))}
          {Array.from({ length: 8 }, (_, i) => (
            <text key={i} x={-26} y={i * 100 + 58} textAnchor="middle">
              {i + 1}
            </text>
          ))}
        </g>
        <g aria-hidden="true">
          <path className="pf-at-sound" d={a.sound} pathLength={1} />
          <path className="pf-at-shore" d={a.shore} pathLength={1} />
          <path className="pf-at-summit" d={a.summit} pathLength={1} />
          <path className="pf-at-hills" d={a.hills} pathLength={1} />
          <path className="pf-at-roads" d={a.roads} />
          <path className="pf-at-circuit" d={a.circuit} pathLength={1} />
          <path className="pf-at-race" d={a.race} />
        </g>
        {projects.map((p, i) => {
          const m = byslug.get(p.slug);
          if (!m) return null;
          return (
            <a key={p.slug} href={`#${p.slug}`} className="v7-mk pf-mk" data-i={i + 1} aria-label={`${p.name.split(':')[0]}, plate ${pad2(i + 1)}`}>
              <g transform={`translate(${m.x} ${m.y})`}>
                <circle className="pf-mk-ring" r={30} />
                <circle className="pf-mk-dot" r={19} />
                <text className="v7-mk-n" y={8} textAnchor="middle">
                  {i + 1}
                </text>
                <text className="v7-mk-name" x={(LABEL[p.slug] ?? LABEL.belle).x} y={(LABEL[p.slug] ?? LABEL.belle).y} textAnchor={(LABEL[p.slug] ?? LABEL.belle).a}>
                  {p.name.split(':')[0]}
                </text>
              </g>
            </a>
          );
        })}
        <a href="/world" data-rift="enter" className="v7-gate" aria-label="Step through into the Explore World, starting at the town square">
          <g transform={`translate(${a.square.x} ${a.square.y})`}>
            <circle className="v7-gate-ring" r={34} />
            <path className="v7-gate-d" d="M0-22L22 0 0 22-22 0Z" />
            <path className="v7-gate-c" d="M0-8L8 0 0 8-8 0Z" />
            <text className="v7-gate-t" x={0} y={-46} textAnchor="middle">
              ENTER THE WORLD
            </text>
          </g>
        </a>
      </svg>
    </figure>
  );
}

/** Just the coast and hills as faint line work: a quiet, true backdrop for a section. */
export function AtlasGhost({ className = '' }: { className?: string }) {
  const a = atlas();
  return (
    <svg className={`v7-ghost ${className}`} viewBox={`0 0 ${a.w} ${a.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <path d={a.sound} />
      <path d={a.shore} />
      <path d={a.summit} />
      <path d={a.hills} />
      <path d={a.circuit} />
    </svg>
  );
}

/** The plan drawn as a picture (no links), for use inside another link: the Classic door on the entry gate. */
export function AtlasDoor() {
  const a = atlas();
  return (
    <svg className="v7-door-atlas" viewBox={`0 0 ${a.w} ${a.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <g className="pf-at-grid">
        {Array.from({ length: 9 }, (_, i) => (
          <line key={`v${i}`} x1={(i + 1) * 100} y1={0} x2={(i + 1) * 100} y2={a.h} />
        ))}
        {Array.from({ length: 7 }, (_, i) => (
          <line key={`h${i}`} x1={0} y1={(i + 1) * 100} x2={a.w} y2={(i + 1) * 100} />
        ))}
      </g>
      <path className="pf-at-sound" d={a.sound} />
      <path className="pf-at-shore" d={a.shore} />
      <path className="pf-at-summit" d={a.summit} />
      <path className="pf-at-hills" d={a.hills} />
      <path className="pf-at-roads" d={a.roads} />
      <path className="pf-at-circuit" d={a.circuit} />
      {projects.map((p, i) => {
        const m = a.markers.find((k) => k.slug === p.slug);
        return m ? (
          <g key={p.slug} transform={`translate(${m.x} ${m.y})`}>
            <circle className="pf-mk-dot" r={22} />
            <text className="v7-mk-n" y={9} textAnchor="middle">{i + 1}</text>
          </g>
        ) : null;
      })}
    </svg>
  );
}
