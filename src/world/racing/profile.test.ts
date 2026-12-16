import { describe, expect, it, vi } from 'vitest';

// simulated races are CPU heavy: allow for a busy machine
vi.setConfig({ testTimeout: 60_000 });
import { PAL } from '../px';
import { buildNetwork, buildTracks } from './graph';
import { TEST_ROADS, TEST_SHORTCUT } from './fixtures';
import { GARAGE, emptyCareer, isUnlocked, kartById, newlyUnlocked, paramsFor, unlockText, unlockedKarts } from './garage';
import { MAX_CHARS, PROFILE_VERSION, STORAGE_KEY, SEC, loadProfile, newProfile, sanitize, saveProfile, serialize, summarize, learnedFor, type KeyValueStorage, type Profile } from './profile';
import { simulate } from './sim';
import { sectionCount } from './track';

const net = buildNetwork(TEST_ROADS, { connectors: TEST_SHORTCUT });
const circuit = buildTracks(net).find((t) => t.id === 'circuit')!;

const memory = (): KeyValueStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};

function trained(): Profile {
  const p = newProfile();
  for (let i = 0; i < 3; i++) simulate({ track: circuit, bot: 'late-braker', profile: p, cars: 5, seed: 11 + i, difficulty: 0.15, maxSeconds: 300, botSeed: 5 + i });
  return p;
}

describe('profile persistence', () => {
  it('round-trips through an injected storage under the agreed key', () => {
    const p = trained();
    const store = memory();
    expect(saveProfile(store, p)).toBe(true);
    expect(store.data.has(STORAGE_KEY)).toBe(true);
    expect(STORAGE_KEY).toBe('town-racing-v1');
    const back = loadProfile(store);
    expect(back.v).toBe(PROFILE_VERSION);
    expect(back.career).toEqual(p.career);
    expect(Object.keys(back.routes)).toEqual(Object.keys(p.routes));
    const a = learnedFor(p, circuit)!;
    const b = learnedFor(back, circuit)!;
    expect(a).not.toBeNull();
    expect(b.w.length).toBe(a.w.length);
    for (let i = 0; i < a.w.length; i++) expect(Math.abs(a.w[i] - b.w[i])).toBeLessThan(0.01);
  });

  it('tolerates missing, corrupt and foreign data by starting fresh', () => {
    const fresh = newProfile();
    expect(loadProfile(null)).toEqual(fresh);
    expect(loadProfile(memory())).toEqual(fresh);
    for (const bad of ['{not json', '[]', 'null', '42', '"x"', '{"v":1,"routes":5,"ghosts":"no","career":[]}']) {
      const store = memory();
      store.setItem(STORAGE_KEY, bad);
      const p = loadProfile(store);
      expect(p.v).toBe(PROFILE_VERSION);
      expect(Object.keys(p.routes)).toEqual([]);
      expect(p.career.races).toBe(0);
    }
    const throwing: KeyValueStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadProfile(throwing)).toEqual(fresh);
    expect(saveProfile(throwing, fresh)).toBe(false);
    expect(saveProfile(null, fresh)).toBe(false);
  });

  it('a different version is discarded', () => {
    const store = memory();
    saveProfile(store, trained());
    const text = store.data.get(STORAGE_KEY)!.replace(`"v":${PROFILE_VERSION}`, `"v":${PROFILE_VERSION + 1}`);
    store.setItem(STORAGE_KEY, text);
    expect(loadProfile(store)).toEqual(newProfile());
  });

  it('clamps hostile numbers and drops malformed routes', () => {
    const p = trained();
    const key = circuit.key;
    const raw = JSON.parse(JSON.stringify(p)) as Profile;
    raw.career.coins = 1e30;
    raw.career.wins = -5;
    raw.routes[key].sec[3] = 1e12;
    raw.routes['broken'] = { stamp: 1, used: 1, base: [1, 2, 3], sec: [1], br: [] };
    const s = sanitize(raw);
    expect(s.career.coins).toBeLessThanOrEqual(1e7);
    expect(s.career.wins).toBe(0);
    expect(s.routes['broken']).toBeUndefined();
    expect(s.routes[key].sec.every((x) => Number.isFinite(x) && Math.abs(x) <= 1e4)).toBe(true);
    const nan = JSON.parse(JSON.stringify(p)) as Profile;
    nan.routes[key].sec[0] = null as unknown as number;
    expect(sanitize(nan).routes[key]).toBeUndefined();
  });

  it('stays under the size cap: ghosts go first, then the oldest routes', () => {
    const p = newProfile();
    const n = sectionCount(circuit);
    for (let i = 0; i < 12; i++) {
      p.routes['r' + i] = { stamp: i, used: 1, base: new Array<number>(2 * 900).fill(1.2345), sec: new Array<number>(SEC * 900).fill(3.14159), br: [] };
      p.ghosts['g' + i] = [60, ...new Array<number>(5400).fill(123.456)];
    }
    p.routes[circuit.key] = { stamp: 99, used: 4, base: new Array<number>(2 * n).fill(1), sec: new Array<number>(SEC * n).fill(1), br: new Array<number>(circuit.branches.length * 4).fill(0) };
    const text = serialize(p);
    expect(text.length).toBeLessThanOrEqual(MAX_CHARS);
    // the newest route survives, the oldest are the ones dropped
    const back = JSON.parse(text) as Profile;
    expect(back.routes[circuit.key]).toBeDefined();
    expect(back.routes['r0']).toBeUndefined();
    // a real profile with a ghost is untouched
    const real = trained();
    expect(serialize(real).length).toBeLessThan(MAX_CHARS);
  });
});

describe('profile summary', () => {
  it('reports what the debug panel needs and nothing else dynamic', () => {
    const p = trained();
    const s = summarize(p);
    expect(s.version).toBe(PROFILE_VERSION);
    expect(s.bytes).toBe(serialize(p).length);
    expect(s.career.races).toBe(3);
    expect(s.routes).toHaveLength(1);
    const r = s.routes[0];
    expect(r.key).toBe(circuit.key);
    expect(r.races).toBe(3);
    expect(r.sections).toBe(sectionCount(circuit));
    expect(r.learned).toBeGreaterThan(0);
    expect(r.meanWeight).toBeGreaterThan(0);
    expect(r.meanWeight).toBeLessThanOrEqual(1);
    expect(r.mistakeRate).toBeGreaterThanOrEqual(0);
    expect(r.branches.length).toBe(circuit.branches.length);
    expect(() => JSON.stringify(s)).not.toThrow();
    expect(summarize(newProfile()).routes).toEqual([]);
  });
});

describe('garage', () => {
  it('has ten distinct, balanced karts with legal silhouettes', () => {
    expect(GARAGE).toHaveLength(10);
    expect(new Set(GARAGE.map((g) => g.id)).size).toBe(10);
    expect(new Set(GARAGE.map((g) => g.name)).size).toBe(10);
    expect(new Set(GARAGE.map((g) => g.stats.speed + ',' + g.stats.accel + ',' + g.stats.braking + ',' + g.stats.grip + ',' + g.stats.drift + ',' + g.stats.weight)).size).toBe(10);
    const shapes = new Set(GARAGE.map((g) => g.silhouette));
    for (const s of shapes) expect(['formula', 'buggy', 'roadster', 'wagon', 'racer']).toContain(s);
    expect(shapes.size).toBe(5);
    for (const g of GARAGE) {
      const t = g.stats;
      expect(t.speed + t.accel + t.braking + t.grip + t.drift).toBe(30);
      for (const v of Object.values(t)) expect(v).toBeGreaterThanOrEqual(1);
      for (const v of Object.values(t)) expect(v).toBeLessThanOrEqual(10);
    }
  });

  it('liveries are real palette characters, never violet or magenta', () => {
    const hue = (hex: string) => {
      const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
      const r = (n >> 16) / 255;
      const g = ((n >> 8) & 255) / 255;
      const b = (n & 255) / 255;
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const d = mx - mn;
      if (d < 0.12) return -1; // grey
      let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
      return h < 0 ? h + 360 : h;
    };
    for (const g of GARAGE) {
      expect(g.livery).toHaveLength(2);
      for (const ch of g.livery) {
        expect(PAL[ch], `${g.id} uses unknown char ${ch}`).toBeDefined();
        const h = hue(PAL[ch]);
        const violet = h >= 255 && h <= 335;
        expect(violet, `${g.id} ${ch} ${PAL[ch]} hue ${h}`).toBe(false);
      }
    }
  });

  it('karts really differ in how they drive', () => {
    const tops = new Set(GARAGE.map((g) => Math.round(paramsFor(g.id).top)));
    expect(tops.size).toBeGreaterThanOrEqual(6);
    const fast = paramsFor('night-mail');
    const quick = paramsFor('nimbus');
    expect(fast.top).toBeGreaterThan(quick.top);
    expect(quick.accel).toBeGreaterThan(fast.accel);
    expect(kartById('nope').id).toBe(GARAGE[0].id);
  });

  it('unlock rules follow results', () => {
    const none = emptyCareer();
    const start = unlockedKarts(none);
    expect(start.length).toBeGreaterThanOrEqual(3);
    expect(start.length).toBeLessThan(GARAGE.length);
    expect(start.every((g) => g.unlock.type === 'start')).toBe(true);
    for (const g of GARAGE) expect(unlockText(g).length).toBeGreaterThan(0);
    const some = { races: 5, wins: 0, podiums: 2, coins: 0 };
    expect(isUnlocked(kartById('juniper'), some)).toBe(true);
    expect(isUnlocked(kartById('bramble'), some)).toBe(true);
    expect(isUnlocked(kartById('tidewater'), some)).toBe(true);
    expect(isUnlocked(kartById('night-mail'), some)).toBe(false);
    const everything = { races: 99, wins: 99, podiums: 99, coins: 999 };
    expect(unlockedKarts(everything)).toHaveLength(10);
    const fresh = newlyUnlocked(none, { ...none, races: 2 });
    expect(fresh.map((g) => g.id)).toEqual(['juniper']);
    expect(newlyUnlocked(everything, everything)).toEqual([]);
  });

  it('racing a season unlocks karts through the profile', () => {
    const p = newProfile();
    let unlocked = 0;
    for (let i = 0; i < 2; i++) {
      const sim = simulate({ track: circuit, bot: 'ace', profile: p, cars: 5, seed: 3 + i, difficulty: 0.15, maxSeconds: 300 });
      expect(sim.allFinished).toBe(true);
    }
    unlocked = unlockedKarts(p.career).length;
    expect(p.career.races).toBe(2);
    expect(unlocked).toBeGreaterThanOrEqual(4);
  });
});
