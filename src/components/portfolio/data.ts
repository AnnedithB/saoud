import { experience, projects, site, type Job } from '@/content/profile';
import { LOCATIONS } from '@/world/town/map';
import type { BuildingSpec } from '@/world/art/buildings';

/** Stable anchor ids for roles (the world links to /portfolio#<id>). */
const ROLE_IDS: Record<string, string> = {
  'Switch Communications': 'switch',
  Freelance: 'freelance',
  RubrixCode: 'rubrixcode',
};

export function roleId(job: Job): string {
  return ROLE_IDS[job.org] ?? job.org.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

/** Building spec for a location id (project slug == location id), without its world position. */
export function buildingFor(id: string): { spec: BuildingSpec; label: string; hash: string } | null {
  const loc = LOCATIONS.find((l) => l.id === id);
  if (!loc || !loc.building) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { x, y, ...spec } = loc.building;
  return { spec, label: loc.label, hash: loc.hash };
}

/** Every hash the world understands (used by the "Explore the world" pill). */
export const WORLD_HASHES: readonly string[] = [...LOCATIONS.map((l) => l.hash), 'stone'];

/**
 * Verified numbers, parsed from the Switch bullet so the page can never drift from the content.
 * Returns null if the wording changes (the strip then simply omits the figure).
 */
export function parityFigures() {
  for (const job of experience) {
    for (const p of job.points) {
      const m = p.match(/(\d+) automated tests and (\d+) parity scenarios: (\d+) identical, (\d+) approved differences, (\d+) unexpected/);
      if (m) {
        const [tests, scenarios, identical, approved, unexpected] = m.slice(1).map(Number);
        return { tests, scenarios, identical, approved, unexpected, org: job.org };
      }
    }
  }
  return null;
}

export function mailto(subject?: string) {
  return subject ? `mailto:${site.email}?subject=${encodeURIComponent(subject)}` : `mailto:${site.email}`;
}

export const pad2 = (n: number) => String(n).padStart(2, '0');

export function projectNeighbours(slug: string) {
  const i = projects.findIndex((p) => p.slug === slug);
  const n = projects.length;
  return {
    index: i,
    prev: projects[(i - 1 + n) % n],
    next: projects[(i + 1) % n],
  };
}

/** Header sections, in page order. */
export const NAV = [
  { id: 'about', label: 'About' },
  { id: 'experience', label: 'Experience' },
  { id: 'projects', label: 'Projects' },
  { id: 'skills', label: 'Skills' },
  { id: 'contact', label: 'Contact' },
] as const;
