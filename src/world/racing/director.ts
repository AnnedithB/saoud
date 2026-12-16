/**
 * The director casts the field: names, karts, personalities and decision quality for each AI driver, and hands
 * them whatever the profile has learned. Nothing here touches the physics: a driver gets the very same
 * VehicleParams as the player would for that kart (garage.paramsFor).
 */
import { createDriver, DEFAULT_STYLE, refreshLine, type Driver, type Learned, type Personality, type Style } from './driver';
import { GARAGE, paramsFor } from './garage';
import { makeRng } from './rng';
import type { Track } from './track';

type Archetype = { name: string; me: Personality };
const A = (name: string, aggression: number, risk: number, drift: number, shortcut: number, consistency: number): Archetype => ({ name, me: { aggression, risk, drift, shortcut, consistency } });

/** Distinct characters: the metronome, the hothead, the drifter, the explorer, the nervous one, ... */
export const ARCHETYPES: readonly Archetype[] = [
  A('Pip', 0.35, 0.4, 0.3, 0.3, 0.85),
  A('Rook', 0.85, 0.8, 0.4, 0.4, 0.5),
  A('Sage', 0.2, 0.25, 0.15, 0.2, 0.95),
  A('Wren', 0.5, 0.55, 0.9, 0.35, 0.6),
  A('Moss', 0.3, 0.3, 0.2, 0.85, 0.7),
  A('Ember', 0.9, 0.9, 0.6, 0.6, 0.35),
  A('Finch', 0.45, 0.5, 0.5, 0.5, 0.75),
  A('Birch', 0.15, 0.2, 0.1, 0.1, 0.9),
  A('Cinder', 0.7, 0.75, 0.7, 0.7, 0.45),
  A('Dusk', 0.55, 0.45, 0.35, 0.25, 0.8),
  A('Fable', 0.4, 0.65, 0.8, 0.55, 0.55),
  A('Quill', 0.6, 0.35, 0.25, 0.45, 0.65),
];

export type Entry = { name: string; kart: string; me: Personality; difficulty: number; seed: number; style: Style };

/**
 * `count` AI entries. Karts are drawn from the whole garage (AI are not gated by the player's unlocks), never the
 * player's own twice in a row. `difficulty` 0..1 sets decision quality; each driver varies a little around it.
 */
export function cast(count: number, seed: number, difficulty: number, playerKart: string): Entry[] {
  const rand = makeRng(seed ^ 0x9e3779b9);
  const out: Entry[] = [];
  const order = ARCHETYPES.map((a, i) => ({ a, k: rand() + i * 0 })).sort((x, y) => x.k - y.k);
  const karts = GARAGE.filter((g) => g.id !== playerKart);
  for (let i = 0; i < count; i++) {
    const { a } = order[i % order.length];
    const j = (v: number) => Math.min(1, Math.max(0, v + (rand() - 0.5) * 0.12));
    out.push({
      name: a.name,
      kart: karts[(i + Math.floor(rand() * karts.length)) % karts.length].id,
      me: { aggression: j(a.me.aggression), risk: j(a.me.risk), drift: j(a.me.drift), shortcut: j(a.me.shortcut), consistency: j(a.me.consistency) },
      difficulty: Math.min(1, Math.max(0, difficulty + (rand() - 0.5) * 0.14)),
      seed: Math.floor(rand() * 1e9),
      style: DEFAULT_STYLE,
    });
  }
  return out;
}

export function driverFor(track: Track, e: Entry, learned: Learned | null): Driver {
  const d = createDriver(track, paramsFor(e.kart), e.me, e.difficulty, makeRng(e.seed), e.style);
  d.learned = learned;
  refreshLine(d, track);
  return d;
}

/** The effective racing-line offset (px, + = right of travel) a driver would use at main-line arc length s. */
export { lineOffset as lineAt } from './driver';
