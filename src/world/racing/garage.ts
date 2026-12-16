/**
 * The garage: ten karts with balanced trade-offs (every kart's five ratings sum to 30; weight is a separate dial
 * that trades acceleration and agility for shove) and unlock rules driven by results.
 */
import { vehicleParams, type KartStats, type VehicleParams } from './vehicle';

export type Silhouette = 'formula' | 'buggy' | 'roadster' | 'wagon' | 'racer';

export type Unlock =
  | { type: 'start' }
  | { type: 'races'; n: number }
  | { type: 'podiums'; n: number }
  | { type: 'wins'; n: number }
  | { type: 'coins'; n: number };

export type Kart = {
  id: string;
  name: string;
  blurb: string;
  stats: KartStats;
  /** two PAL characters from src/world/px.ts: body, accent (no violet or magenta) */
  livery: readonly [string, string];
  silhouette: Silhouette;
  unlock: Unlock;
};

const k = (speed: number, accel: number, braking: number, grip: number, drift: number, weight: number): KartStats => ({ speed, accel, braking, grip, drift, weight });

export const GARAGE: readonly Kart[] = [
  { id: 'lantern', name: 'Lantern', blurb: 'Does everything fairly well.', stats: k(6, 6, 6, 6, 6, 5), livery: ['4', 'I'], silhouette: 'racer', unlock: { type: 'start' } },
  { id: 'kingfisher', name: 'Kingfisher', blurb: 'Long legs on the straights, nervous in the slow stuff.', stats: k(8, 5, 6, 7, 4, 4), livery: ['B', '5'], silhouette: 'formula', unlock: { type: 'start' } },
  { id: 'marigold', name: 'Marigold', blurb: 'Pops out of corners and loves to slide.', stats: k(4, 8, 6, 5, 7, 4), livery: ['5', 'o'], silhouette: 'buggy', unlock: { type: 'start' } },
  { id: 'juniper', name: 'Juniper', blurb: 'Glued to the road, never in a hurry.', stats: k(5, 6, 7, 8, 4, 5), livery: ['F', 'H'], silhouette: 'roadster', unlock: { type: 'races', n: 2 } },
  { id: 'bramble', name: 'Bramble', blurb: 'A heavy wagon that parks itself on the brakes.', stats: k(6, 4, 8, 7, 5, 9), livery: ['z', 'e'], silhouette: 'wagon', unlock: { type: 'races', n: 5 } },
  { id: 'tidewater', name: 'Tidewater', blurb: 'Drift boosts galore, average pace without them.', stats: k(7, 5, 4, 5, 9, 5), livery: ['U', 'W'], silhouette: 'racer', unlock: { type: 'podiums', n: 2 } },
  { id: 'copperhead', name: 'Copperhead', blurb: 'Fast and loose. Rewards a brave line.', stats: k(8, 4, 5, 6, 7, 7), livery: ['o', 'x'], silhouette: 'roadster', unlock: { type: 'podiums', n: 5 } },
  { id: 'nimbus', name: 'Nimbus', blurb: 'Light as a feather, gone in a flash, bounced around by everyone.', stats: k(4, 9, 7, 5, 5, 2), livery: ['M', 'c'], silhouette: 'buggy', unlock: { type: 'coins', n: 40 } },
  { id: 'night-mail', name: 'Night Mail', blurb: 'Top speed for days. Plan your braking early.', stats: k(9, 4, 6, 6, 5, 9), livery: ['9', '6'], silhouette: 'wagon', unlock: { type: 'wins', n: 3 } },
  { id: 'old-master', name: 'Old Master', blurb: 'Quick all round and featherweight, but grips less than it looks.', stats: k(7, 7, 5, 7, 4, 3), livery: ['!', '5'], silhouette: 'formula', unlock: { type: 'wins', n: 6 } },
];

export const kartById = (id: string): Kart => GARAGE.find((g) => g.id === id) ?? GARAGE[0];

/** Career numbers the unlock rules read (profile.ts keeps them). */
export type CareerStats = { races: number; wins: number; podiums: number; coins: number };
export const emptyCareer = (): CareerStats => ({ races: 0, wins: 0, podiums: 0, coins: 0 });

export function isUnlocked(kart: Kart, c: CareerStats): boolean {
  const u = kart.unlock;
  switch (u.type) {
    case 'start':
      return true;
    case 'races':
      return c.races >= u.n;
    case 'podiums':
      return c.podiums >= u.n;
    case 'wins':
      return c.wins >= u.n;
    case 'coins':
      return c.coins >= u.n;
  }
}

export const unlockedKarts = (c: CareerStats) => GARAGE.filter((g) => isUnlocked(g, c));

export function unlockText(kart: Kart): string {
  const u = kart.unlock;
  switch (u.type) {
    case 'start':
      return 'Ready to race';
    case 'races':
      return `Finish ${u.n} races`;
    case 'podiums':
      return `Reach the podium ${u.n} times`;
    case 'wins':
      return `Win ${u.n} races`;
    case 'coins':
      return `Collect ${u.n} lantern coins`;
  }
}

/** Karts that unlock between two career snapshots (for a "new kart" banner). */
export const newlyUnlocked = (before: CareerStats, after: CareerStats) => GARAGE.filter((g) => !isUnlocked(g, before) && isUnlocked(g, after));

/** The one place a kart turns into physics: players and AI both call this. */
export const paramsFor = (id: string): VehicleParams => vehicleParams(kartById(id).stats);
