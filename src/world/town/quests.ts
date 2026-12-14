import { experience, projects } from '@/content/profile';

/**
 * Optional quests. Data-driven; progress is stored locally. Rewards are cosmetic or informational
 * (true facts from src/content/profile.ts). Nothing here gates portfolio content.
 */

export type Objective =
  | { kind: 'visit'; target: string; label: string; reveal?: string } // location id
  | { kind: 'pickup'; item: string; label: string; reveal?: string }
  | { kind: 'event'; event: 'fish' | 'race' | 'stone'; label: string; reveal?: string };

export type Quest = {
  id: string;
  title: string;
  giver: string;
  intro: string;
  objectives: Objective[];
  done: string;
  reward?: 'dragon';
};

const job = (org: string) => experience.find((j) => j.org === org)!;
const proj = (slug: string) => projects.find((p) => p.slug === slug)!;

export const QUESTS: Quest[] = [
  {
    id: 'rounds',
    title: "The courier's rounds",
    giver: 'Courier',
    intro: 'Three letters, three workplaces on the work street, oldest first. Each stop tells you something about the work.',
    objectives: [
      { kind: 'visit', target: 'rubrixcode', label: 'Deliver to RubrixCode', reveal: `${job('RubrixCode').from} - ${job('RubrixCode').to}: ${job('RubrixCode').points[0]}` },
      { kind: 'visit', target: 'freelance', label: 'Deliver to the freelance studio', reveal: `${job('Freelance').from} - ${job('Freelance').to}: ${job('Freelance').points[1]}` },
      { kind: 'visit', target: 'switch', label: 'Deliver to Switch Communications', reveal: job('Switch Communications').points[1] },
    ],
    done: 'All three delivered. That is the whole career so far, in order.',
  },
  {
    id: 'blueprints',
    title: 'The blueprint hunt',
    giver: 'Gardener',
    intro: 'The wind scattered six blueprints around the project quarter, one near each building. Bring them back.',
    objectives: projects.map((p) => ({
      kind: 'pickup' as const,
      item: `blueprint-${p.slug}`,
      label: `Blueprint: ${p.name}`,
      reveal: `${p.name}: ${proj(p.slug).approach.split('. ')[0]}.`,
    })),
    done: 'Six projects, six blueprints. Each building in the quarter has the full story.',
  },
  {
    id: 'stone',
    title: "The Runner's Stone",
    giver: 'Scholar',
    intro: 'An old waystone stands in the ruins to the north-west. Travellers say it carries one line worth keeping.',
    objectives: [{ kind: 'event', event: 'stone', label: 'Read the inscription in the ruins' }],
    done: 'Keep running.',
  },
  {
    id: 'egg',
    title: "Ember's egg",
    giver: 'Ember the dragon',
    intro: 'Ember lost an egg somewhere in the enchanted wood. Find it and return to the roost.',
    objectives: [
      { kind: 'pickup', item: 'egg', label: 'Find the egg in the enchanted wood' },
      { kind: 'visit', target: 'roost', label: 'Return the egg to the roost' },
    ],
    done: 'The egg hatched! A little dragon now follows you around, and Ember will race you.',
    reward: 'dragon',
  },
  {
    id: 'angler',
    title: 'Gone fishing',
    giver: 'Fisher',
    intro: 'Catch a fish at the dock. Any fish.',
    objectives: [{ kind: 'event', event: 'fish', label: 'Catch a fish' }],
    done: 'A fine catch. Check your journal for the species you have found.',
  },
  {
    id: 'race',
    title: 'Meadow race',
    giver: 'Stable keeper',
    intro: 'One lap of the meadow track, through all four flags.',
    objectives: [{ kind: 'event', event: 'race', label: 'Finish a lap' }],
    done: 'You finished the lap. Your best time is in the journal.',
  },
];

export type QuestState = {
  accepted: string[];
  /** completed objective keys: `${questId}:${index}` */
  done: string[];
  items: string[];
  fish: Record<string, number>;
  bestRace: number | null;
  companion: boolean;
  discovered: string[];
  /** kart circuit: best 2-lap time (s) and number of wins */
  kartBest?: number | null;
  kartWins?: number;
  /** kart circuit: best single lap (s) and lantern coins collected in total */
  kartBestLap?: number | null;
  kartCoins?: number;
};

const KEY = 'town-progress-v1';

export function loadState(): QuestState {
  const empty: QuestState = { accepted: [], done: [], items: [], fish: {}, bestRace: null, companion: false, discovered: [] };
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...empty, ...JSON.parse(raw) } : empty;
  } catch {
    return empty;
  }
}

export function saveState(s: QuestState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: progress lasts for this visit only */
  }
}

export function questProgress(q: Quest, s: QuestState) {
  const n = q.objectives.filter((_, i) => s.done.includes(`${q.id}:${i}`)).length;
  return { n, total: q.objectives.length, complete: n === q.objectives.length };
}

/** Apply an event; returns messages to toast (objective reveals, completions). */
export function applyEvent(
  s: QuestState,
  ev: { visit?: string; pickup?: string; event?: 'fish' | 'race' | 'stone' },
): { state: QuestState; messages: string[] } {
  const messages: string[] = [];
  const next: QuestState = { ...s, done: [...s.done], items: [...s.items] };
  if (ev.pickup && !next.items.includes(ev.pickup)) next.items.push(ev.pickup);
  for (const q of QUESTS) {
    if (!next.accepted.includes(q.id)) continue;
    q.objectives.forEach((o, i) => {
      const key = `${q.id}:${i}`;
      if (next.done.includes(key)) return;
      // Sequential quests (egg): the return trip only counts once the egg is found.
      if (q.id === 'egg' && i === 1 && !next.done.includes('egg:0')) return;
      const hit =
        (o.kind === 'visit' && ev.visit === o.target) ||
        (o.kind === 'pickup' && (ev.pickup === o.item || next.items.includes(o.item))) ||
        (o.kind === 'event' && ev.event === o.event);
      if (!hit) return;
      next.done.push(key);
      messages.push(o.reveal ? `${o.label}. ${o.reveal}` : `${o.label}: done`);
    });
    const p = questProgress(q, next);
    if (p.complete && !s.done.includes(`${q.id}:${q.objectives.length - 1}`) && next.done.includes(`${q.id}:${q.objectives.length - 1}`)) {
      messages.push(`Quest complete: ${q.title}. ${q.done}`);
      if (q.reward === 'dragon') next.companion = true;
    }
  }
  return { state: next, messages };
}
