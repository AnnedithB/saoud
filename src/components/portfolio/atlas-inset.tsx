import { projects } from '@/content/profile';
import { buildTerrain, LOCATIONS, raisedMask, T, TH, TILE, TW } from '@/world/town/map';
import { buildAtlas, type Atlas } from './contours';
import { pad2 } from './data';

/*
 * The town as a single copperplate engraving (server only, zero client JS). Coast, soundings, hills and
 * roads come from the real terrain (contours.ts); the ruled water and the hill hachures are cut from the
 * same grid here. Colour lives in CSS: hero.css for the plate, gate.css for the door.
 */

const COLS = 'ABCDEFGHIJ';
const PAD = 44;

/** Where each project's name sits beside its marker, so the crowded east quarter never collides. */
const LABEL: Record<string, { x: number; y: number; a: 'start' | 'middle' | 'end' }> = {
  belle: { x: 0, y: 58, a: 'middle' },
  justjobs: { x: 0, y: -34, a: 'middle' },
  'holiday-upsell': { x: -40, y: -34, a: 'middle' },
  fileconverter: { x: -32, y: 9, a: 'end' },
  autest: { x: 0, y: 58, a: 'middle' },
  prismix: { x: 0, y: -34, a: 'middle' },
};

/** A tile mask blurred twice (3x3) and sampled smoothly at any point, in path units (1/10 tile). */
function field(mask: Float32Array) {
  let a = mask;
  for (let pass = 0; pass < 2; pass++) {
    const b = new Float32Array(a.length);
    for (let y = 0; y < TH; y++)
      for (let x = 0; x < TW; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) s += a[Math.min(TH - 1, Math.max(0, y + dy)) * TW + Math.min(TW - 1, Math.max(0, x + dx))];
        b[y * TW + x] = s / 9;
      }
    a = b;
  }
  const at = (x: number, y: number) => a[y * TW + x];
  return (px: number, py: number) => {
    const fx = Math.min(TW - 1, Math.max(0, px / 10 - 0.5));
    const fy = Math.min(TH - 1, Math.max(0, py / 10 - 0.5));
    const x = Math.min(TW - 2, Math.floor(fx));
    const y = Math.min(TH - 2, Math.floor(fy));
    const u = fx - x;
    const v = fy - y;
    return (at(x, y) * (1 - u) + at(x + 1, y) * u) * (1 - v) + (at(x, y + 1) * (1 - u) + at(x + 1, y + 1) * u) * v;
  };
}

/** Horizontal ruled lines filling the water, stopping just short of the shore. */
function waterRules(): string {
  const terrain = buildTerrain();
  const mask = new Float32Array(TW * TH);
  for (let i = 0; i < mask.length; i++) {
    const x = i % TW;
    const y = Math.floor(i / TW);
    // the same reading of bridges and the pier as the contours
    const pier = y >= 68 && x >= 44 && x <= 46;
    mask[i] = terrain[i] === T.Water || (terrain[i] === T.Deck && !pier) ? 1 : 0;
  }
  const f = field(mask);
  let d = '';
  for (let y = 5; y < TH * 10; y += 9) {
    let from = -1;
    for (let x = 0; x <= TW * 10; x += 2) {
      if (f(x, y) >= 0.6) {
        if (from < 0) from = x;
      } else if (from >= 0) {
        if (x - from >= 6) d += `M${from} ${y}H${x - 2}`;
        from = -1;
      }
    }
    if (from >= 0) d += `M${from} ${y}H${TW * 10}`;
  }
  return d;
}

/** Hachures: short strokes running downhill off the raised ground, the engraver's way of drawing a slope. */
function hachures(): string {
  const raised = raisedMask();
  const mask = new Float32Array(TW * TH);
  for (let i = 0; i < mask.length; i++) mask[i] = raised[i];
  const f = field(mask);
  let d = '';
  for (let row = 0; row * 8 < TH * 10; row++) {
    const y = row * 8 + 4;
    for (let x = row % 2 ? 9 : 4; x < TW * 10; x += 10) {
      const h = f(x, y);
      if (h < 0.16 || h > 0.72) continue;
      const gx = f(x + 5, y) - f(x - 5, y);
      const gy = f(x, y + 5) - f(x, y - 5);
      const g = Math.hypot(gx, gy);
      if (g < 0.05) continue;
      const len = 5 + h * 7;
      d += `M${x} ${y}l${((-gx / g) * len).toFixed(1)} ${((-gy / g) * len).toFixed(1)}`;
    }
  }
  return d;
}

type Plate = Atlas & { rules: string; hatch: string; houses: { id: string; x: number; y: number }[] };

let cached: Plate | null = null;
/** Derived from the world's terrain once per build and shared by every use. */
function plate(): Plate {
  if (cached) return cached;
  const a = buildAtlas();
  // the town's other buildings, as plain engraved blocks for context
  const houses = LOCATIONS.flatMap((l) =>
    l.building && !a.markers.some((m) => m.slug === l.id)
      ? [{ id: l.id, x: Math.round((l.building.x / TILE) * 10), y: Math.round((l.building.y / TILE - 1.1) * 10) }]
      : [],
  );
  return (cached = { ...a, rules: waterRules(), hatch: hachures(), houses });
}

/** The terrain layers, shared by the hero plate and the gate door. `draw` lets CSS trace the main lines in. */
function Engraving({ a, draw }: { a: Plate; draw?: boolean }) {
  const len = draw ? 1 : undefined;
  return (
    <g aria-hidden="true">
      <path className="atl-rules" d={a.rules} />
      <path className="atl-hatch" d={a.hatch} />
      <path className="atl-sound" d={a.sound} />
      <path className="atl-shore" d={a.shore} pathLength={len} />
      <path className="atl-hill" d={a.hills} pathLength={len} />
      <path className="atl-summit" d={a.summit} />
      {/* a cased road: a wide copper line with the ground cut back out of its middle */}
      <path className="atl-road-edge" d={a.roads} />
      <path className="atl-road" d={a.roads} />
      <path className="atl-circuit" d={a.circuit} />
      <path className="atl-race" d={a.race} />
      {a.houses.map((h) => (
        <path key={h.id} className="atl-house" d={`M${h.x - 13} ${h.y - 6}l13-10 13 10v17h-26z`} />
      ))}
    </g>
  );
}

/** An eight-point compass rose, set in the empty quarter above the sea. */
function Rose({ x, y }: { x: number; y: number }) {
  return (
    <g className="atl-rose" transform={`translate(${x} ${y}) scale(0.85)`} aria-hidden="true">
      <circle r={40} />
      <circle r={34} />
      <path d="M0-56L8-8 56 0 8 8 0 56-8 8-56 0-8-8Z" />
      <path d="M-28-28L0-10 28-28 10 0 28 28 0 10-28 28-10 0Z" />
      <path className="atl-rose-fill" d="M0-56L8-8 0 0ZM56 0L8 8 0 0ZM0 56L-8 8 0 0ZM-56 0L-8-8 0 0Z" />
      <text y={-64} textAnchor="middle">
        N
      </text>
    </g>
  );
}

/**
 * The plan of the town: the six project buildings are numbered markers at their real positions and each
 * one links to its plate. The diamond at the town square is the way into the world (it is where the
 * visitor spawns), so the first thing on the page is also a door.
 */
export function AtlasPlate() {
  const a = plate();
  const byslug = new Map(a.markers.map((m) => [m.slug, m]));
  const ticks = (n: number) => Array.from({ length: Math.ceil(n / 200) }, (_, i) => i * 200);
  return (
    <figure className="atl-hero">
      <svg className="atl-svg" viewBox={`${-PAD} ${-PAD} ${a.w + PAD * 2} ${a.h + PAD * 2}`} role="group" aria-label="Plan of the town, with the six projects marked" focusable="false">
        {/* the neat line: a double rule with an alternating scale between, lettered like a survey sheet */}
        <g aria-hidden="true">
          <rect className="atl-neat" x={0} y={0} width={a.w} height={a.h} />
          <rect className="atl-neat atl-neat-outer" x={-10} y={-10} width={a.w + 20} height={a.h + 20} />
          <path
            className="atl-scale"
            d={[
              ...ticks(a.w).map((x) => `M${x} -10h${Math.min(100, a.w - x)}v10h-${Math.min(100, a.w - x)}zM${x} ${a.h}h${Math.min(100, a.w - x)}v10h-${Math.min(100, a.w - x)}z`),
              ...ticks(a.h).map((y) => `M-10 ${y}h10v${Math.min(100, a.h - y)}h-10zM${a.w} ${y}h10v${Math.min(100, a.h - y)}h-10z`),
            ].join('')}
          />
          <g className="atl-ref">
            {COLS.split('').map((c, i) => (
              <text key={c} x={i * 100 + 50} y={-19} textAnchor="middle">
                {c}
              </text>
            ))}
            {Array.from({ length: 8 }, (_, i) => (
              <text key={i} x={-28} y={i * 100 + 57} textAnchor="middle">
                {i + 1}
              </text>
            ))}
          </g>
        </g>
        <Engraving a={a} draw />
        <Rose x={896} y={602} />
        {projects.map((p, i) => {
          const m = byslug.get(p.slug);
          if (!m) return null;
          const at = LABEL[p.slug] ?? LABEL.belle;
          const name = p.name.split(':')[0];
          return (
            <a key={p.slug} href={`#${p.slug}`} className="atl-mk" aria-label={`${name}, plate ${pad2(i + 1)}`}>
              <g transform={`translate(${m.x} ${m.y})`}>
                <circle className="atl-mk-hit" r={36} />
                <circle className="atl-mk-ring" r={28} />
                <circle className="atl-mk-dot" r={20} />
                <text className="atl-mk-n" y={9} textAnchor="middle">
                  {i + 1}
                </text>
                <text className="atl-mk-name" x={at.x} y={at.y} textAnchor={at.a}>
                  {name}
                </text>
              </g>
            </a>
          );
        })}
        <a href="/world" data-rift="enter" className="atl-gate" aria-label="Step through into the Explore World, starting at the town square">
          <g transform={`translate(${a.square.x} ${a.square.y})`}>
            <circle className="atl-gate-hit" r={38} />
            <path className="atl-gate-frame" d="M0-32L32 0 0 32-32 0Z" />
            <path className="atl-gate-core" d="M0-20L20 0 0 20-20 0Z" />
            <text className="atl-gate-name" y={-46} textAnchor="middle">
              ENTER THE WORLD
            </text>
          </g>
        </a>
      </svg>
      <figcaption className="atl-cap pf-mono">Plan of the town, drawn from the Explore World. Each number is a project; the diamond is the door in.</figcaption>
    </figure>
  );
}

/** The plan drawn as a picture (no links), for use inside another link: the Classic door on the entry gate. */
export function AtlasDoor() {
  const a = plate();
  return (
    <svg className="atl-door" viewBox={`0 0 ${a.w} ${a.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <Engraving a={a} />
      {projects.map((p, i) => {
        const m = a.markers.find((k) => k.slug === p.slug);
        return m ? (
          <g key={p.slug} transform={`translate(${m.x} ${m.y})`}>
            <circle className="atl-mk-dot" r={23} />
            <text className="atl-mk-n" y={10} textAnchor="middle">
              {i + 1}
            </text>
          </g>
        ) : null;
      })}
    </svg>
  );
}
