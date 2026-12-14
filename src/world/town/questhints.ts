import { LOCATIONS } from './map';
import { POIS } from './pois';
import { QUESTS, type QuestState } from './quests';

/**
 * Where each open quest objective points: an exact marker (places to visit, activities) or a search
 * area (hidden collectibles, so the hunt stays a hunt). Hints are worded from the target's position
 * relative to the town square, so they stay correct if the town is re-laid out.
 */

export type QuestHint = {
  key: string;
  quest: string;
  label: string;
  hint: string;
  x: number;
  y: number;
  /** search radius (world px) for hidden items; 0 = exact place */
  area: number;
};

const EVENT_POI: Record<string, string> = { fish: 'fishing', race: 'race', stone: 'stone' };

function square() {
  const p = LOCATIONS.find((l) => l.id === 'plaza');
  return p ? p.at : { x: 776, y: 620 };
}

export function compass(x: number, y: number): string {
  const c = square();
  const dx = x - c.x;
  const dy = y - c.y;
  if (Math.hypot(dx, dy) < 90) return 'right by the town square';
  const a = (Math.atan2(dy, dx) * 180) / Math.PI; // 0 = east, 90 = south
  const dirs = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  const i = Math.round(((a + 360) % 360) / 45) % 8;
  const far = Math.hypot(dx, dy) > 520 ? 'far ' : '';
  return `${far}${dirs[i]} of the town square`;
}

/** Deterministic offset so a search area never sits exactly on the hidden item. */
const jitter = (seed: string) => {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { dx: ((h % 41) - 20) * 0.9, dy: (((h >> 6) % 41) - 20) * 0.9 };
};

export function questHints(s: QuestState | null): QuestHint[] {
  if (!s) return [];
  const out: QuestHint[] = [];
  for (const q of QUESTS) {
    if (!s.accepted.includes(q.id)) continue;
    q.objectives.forEach((o, i) => {
      const key = `${q.id}:${i}`;
      if (s.done.includes(key)) return;
      // Sequential quest: only point at the roost once the egg has been found.
      if (q.id === 'egg' && i === 1 && !s.done.includes('egg:0')) return;
      let pos: { x: number; y: number } | null = null;
      let area = 0;
      let name = '';
      if (o.kind === 'visit') {
        const loc = LOCATIONS.find((l) => l.id === o.target);
        const poi = POIS.find((p) => p.id === o.target);
        pos = loc ? loc.at : poi ? { x: poi.x, y: poi.y } : null;
        name = loc?.label ?? poi?.label ?? '';
      } else if (o.kind === 'pickup') {
        const poi = POIS.find((p) => p.action.type === 'pickup' && p.action.item === o.item);
        if (poi) {
          const j = jitter(o.item);
          pos = { x: poi.x + j.dx, y: poi.y + j.dy };
          area = 46;
          name = poi.label.toLowerCase();
        }
      } else {
        const poi = POIS.find((p) => p.id === EVENT_POI[o.event]);
        pos = poi ? { x: poi.x, y: poi.y } : null;
        name = poi?.label ?? '';
      }
      if (!pos || (pos.x === 0 && pos.y === 0)) return;
      const where = compass(pos.x, pos.y);
      const hint = area ? `Search ${where}. The glowing ring on the map marks the area.` : `${name}: ${where}.`;
      out.push({ key, quest: q.title, label: o.label, hint, x: pos.x, y: pos.y, area });
    });
  }
  return out;
}

/** NPCs whose quest is still on offer (an "!" floats above them). */
export function questGiversOnOffer(s: QuestState | null): Set<string> {
  const out = new Set<string>();
  for (const q of QUESTS) if (!s || !s.accepted.includes(q.id)) out.add(q.giver);
  return out;
}
