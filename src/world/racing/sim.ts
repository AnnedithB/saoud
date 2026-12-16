/**
 * Headless race runner with scripted bots standing in for the human player. Used by the tests and by anyone who
 * wants to measure a track or the AI offline.
 */
import { createDriver, DEFAULT_STYLE, drive, refreshLine, type Driver, type Personality, type Style } from './driver';
import type { RaceEventType } from './events';
import { makeRng } from './rng';
import { createRace, driverView, stepRace, results, type Race, type RaceOptions, type ResultRow } from './race';
import { newInput } from './vehicle';

export type BotKind = 'ace' | 'late-braker' | 'drifter' | 'shortcut' | 'sloppy';

type BotSpec = { me: Personality; difficulty: number; style: Style };
const P = (aggression: number, risk: number, drift: number, shortcut: number, consistency: number): Personality => ({ aggression, risk, drift, shortcut, consistency });

export const BOTS: Readonly<Record<BotKind, BotSpec>> = {
  ace: { me: P(0.4, 0.6, 0.3, 0.3, 1), difficulty: 1, style: { ...DEFAULT_STYLE, brakeScale: 1.1, mistakeScale: 0 } },
  'late-braker': { me: P(0.5, 1, 0.1, 0.2, 1), difficulty: 1, style: { ...DEFAULT_STYLE, brakeScale: 1.3, lineBias: 4, mistakeScale: 0 } },
  drifter: { me: P(0.4, 0.7, 1, 0.2, 1), difficulty: 0.95, style: { ...DEFAULT_STYLE, drift: 1, brakeScale: 1.1, mistakeScale: 0 } },
  shortcut: { me: P(0.4, 0.6, 0.2, 1, 1), difficulty: 0.95, style: { ...DEFAULT_STYLE, shortcut: 1, brakeScale: 1.1, mistakeScale: 0 } },
  sloppy: { me: P(0.7, 0.3, 0.5, 0.5, 0), difficulty: 0.15, style: { pace: 0.8, brakeScale: 0.7, lineBias: 7, steerNoise: 0.45, mistakeScale: 4 } },
};

/** A scripted driver that plays the human's seat: it uses the same Driver controller and the same kart physics. */
export function makeBot(race: Race, kind: BotKind, seed = 1): Driver {
  const b = BOTS[kind];
  const d = createDriver(race.track, race.racers[0].params, b.me, b.difficulty, makeRng(seed), b.style);
  refreshLine(d, race.track);
  return d;
}

export type SimResult = {
  race: Race;
  results: ResultRow[];
  /** seconds simulated */
  seconds: number;
  /** all racers crossed the line */
  allFinished: boolean;
  /** reset-to-track events per racer */
  respawns: number[];
  /** wall impacts per racer */
  walls: number[];
  /** how many events of each type the race emitted */
  counts: Partial<Record<RaceEventType, number>>;
};

export type SimOptions = RaceOptions & { bot: BotKind; maxSeconds?: number; hz?: number; botSeed?: number };

/** Run a whole race with a bot in the player's seat. Stops when everybody finished or the time limit passes. */
export function simulate(o: SimOptions): SimResult {
  const race = createRace({ ...o, kart: o.kart ?? 'lantern' });
  const bot = makeBot(race, o.bot, o.botSeed ?? 7);
  const dt = 1 / (o.hz ?? 60);
  const input = newInput();
  const limit = o.maxSeconds ?? 600;
  const respawns = race.racers.map(() => 0);
  const walls = race.racers.map(() => 0);
  const counts: SimResult['counts'] = {};
  let seconds = 0;
  while (seconds < limit && !race.racers.every((r) => r.finished)) {
    drive(bot, driverView(race), 0, dt, input);
    for (const e of stepRace(race, dt, input)) {
      counts[e.type] = (counts[e.type] ?? 0) + 1;
      if (e.type === 'respawn') respawns[e.id]++;
      else if (e.type === 'wall') walls[e.id]++;
    }
    seconds += dt;
  }
  // let the player's finish run out so results and the profile commit happen
  for (let i = 0; i < 4 * 60 && race.phase === 'finish'; i++) {
    drive(bot, driverView(race), 0, dt, input);
    stepRace(race, dt, input);
  }
  return { race, results: results(race), seconds, allFinished: race.racers.every((r) => r.finished), respawns, walls, counts };
}

