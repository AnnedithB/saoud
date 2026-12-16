import { beforeAll, describe, expect, it } from 'vitest';
import { buildTerrain } from './map';
import { createNav, free } from './nav';
import { drive } from '../racing/driver';
import { driverView, STEP } from '../racing/race';
import { newProfile } from '../racing/profile';
import { makeBot } from '../racing/sim';
import { newInput } from '../racing/vehicle';
import { buildResults, carSounds, defaultSetup, fillHud, fitSetup, garageInfo, loadSetup, mapInput, menuSession, saveSetup, startSession, stepSession, type CarSoundRow, type KeyInput, type TouchInput } from './karts';

// the sprite bake needs a canvas; a stub is enough for the logic under test
beforeAll(() => {
  const ctx = { putImageData() {}, clearRect() {}, fillRect() {}, drawImage() {} };
  (globalThis as unknown as { document: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  (globalThis as unknown as { ImageData: unknown }).ImageData = class {};
});

const terrain = buildTerrain();
const nav = createNav(terrain);
const env = () => ({ terrain, blocked: (x: number, y: number) => !free(nav, 0, x, y), profile: newProfile(), reduced: false });
const noKeys = (): KeyInput => ({ left: false, right: false, up: false, down: false, brakeKey: false, drift: false, reset: false });
const noTouch = (): TouchInput => ({ on: false, steer: 0, gas: 0, brake: 0, drift: false, reset: false });

describe('input mapping', () => {
  const session = (heading: number, steering: 'screen' | 'car') => {
    const s = startSession(env(), { ...defaultSetup(), course: 'paddock', steering }, 1);
    s.race!.racers[0].car.h = heading;
    return s;
  };
  const press = (s: ReturnType<typeof session>, k: Partial<KeyInput>, t: Partial<TouchInput> = {}) => {
    const out = newInput();
    mapInput(s, { ...noKeys(), ...k }, { ...noTouch(), ...t }, out);
    return out;
  };

  it('screen steering: right moves the kart toward the right of the screen whichever way it points', () => {
    // heading up (-90 deg): turning right = clockwise
    expect(press(session(-Math.PI / 2, 'screen'), { right: true }).steer).toBeGreaterThan(0.5);
    expect(press(session(-Math.PI / 2, 'screen'), { left: true }).steer).toBeLessThan(-0.5);
    // heading down (+90 deg): the same key now turns anticlockwise, so the kart still moves right on the screen
    expect(press(session(Math.PI / 2, 'screen'), { right: true }).steer).toBeLessThan(-0.5);
    expect(press(session(Math.PI / 2, 'screen'), { left: true }).steer).toBeGreaterThan(0.5);
    // already heading right: no correction, gas on
    const r = press(session(0, 'screen'), { right: true });
    expect(Math.abs(r.steer)).toBeLessThan(0.05);
    expect(r.gas).toBe(1);
    // and with nothing pressed the kart coasts
    expect(press(session(0, 'screen'), {}).gas).toBe(0);
  });

  it('car steering is the classic wheel', () => {
    const s = session(Math.PI / 2, 'car');
    expect(press(s, { right: true }).steer).toBe(1);
    expect(press(s, { up: true }).gas).toBe(1);
    expect(press(s, { down: true }).brake).toBe(1);
  });

  it('touch works in both schemes and brake keys win over gas', () => {
    for (const mode of ['screen', 'car'] as const) {
      const s = session(Math.PI / 2, mode);
      const o = press(s, {}, { on: true, steer: 0.5, gas: 1, drift: true });
      expect(o.steer).toBe(0.5);
      expect(o.gas).toBe(1);
      expect(o.drift).toBe(true);
      expect(o.analog).toBe(true);
    }
    const s = session(0, 'screen');
    const o = press(s, { right: true, brakeKey: true });
    expect(o.brake).toBe(1);
    expect(o.gas).toBe(0);
  });
});

describe('setup', () => {
  it('survives corrupt storage and locked karts', () => {
    expect(loadSetup({ getItem: () => '{nope', setItem() {} })).toEqual(defaultSetup());
    const p = newProfile();
    expect(fitSetup({ ...defaultSetup(), kart: 'old-master' }, p).kart).toBe('lantern');
    expect(fitSetup({ ...defaultSetup(), course: 'trial', cars: 12 }, p).cars).toBe(1);
    expect(fitSetup({ ...defaultSetup(), course: 'sprint', laps: 5 }, p).laps).toBe(1);
    let saved = '';
    saveSetup({ getItem: () => saved, setItem: (_k, v) => (saved = v) }, { ...defaultSetup(), cars: 10 });
    expect(loadSetup({ getItem: () => saved, setItem() {} }).cars).toBe(10);
  });

  it('the garage lists five courses and ten karts, unlocks driven by the career', () => {
    const p = newProfile();
    const g = garageInfo(p, defaultSetup());
    expect(g.courses).toHaveLength(5);
    expect(g.karts).toHaveLength(10);
    expect(g.karts.filter((k) => k.unlocked).map((k) => k.id)).toEqual(['lantern', 'kingfisher', 'marigold']);
    p.career.races = 5;
    expect(garageInfo(p, defaultSetup()).karts.filter((k) => k.unlocked)).toHaveLength(5);
  });
});

describe('a whole race through the session', () => {
  it('runs to the results, fills the HUD and the sounds, and commits to the profile', () => {
    const e = env();
    const s = startSession(e, { ...defaultSetup(), course: 'paddock', cars: 10, laps: 2 }, 4);
    expect(s.race!.racers).toHaveLength(10);
    expect(new Set(s.race!.racers.map((r) => r.kart)).size).toBeGreaterThanOrEqual(6); // a field of different karts
    const bot = makeBot(s.race!, 'ace');
    const pin = newInput();
    const rows: CarSoundRow[] = [];
    const types = new Set<string>();
    let frames = 0;
    while (s.race!.phase !== 'results' && frames < 120 * 200) {
      drive(bot, driverView(s.race!), 0, STEP, pin);
      for (const ev of stepSession(s, STEP, pin)) types.add(ev.type);
      if (frames++ % 6 === 0) fillHud(s);
    }
    expect(s.race!.phase).toBe('results');
    for (const t of ['lights', 'go', 'lap', 'finish']) expect(types.has(t)).toBe(true);
    fillHud(s);
    expect(s.hud.laps).toBe(2);
    expect(s.hud.rows).toHaveLength(10);
    expect(s.hud.announceId).toBeGreaterThan(2);
    expect(carSounds(s, rows)).toHaveLength(10);
    expect(rows.filter((r) => r.player)).toHaveLength(1);
    const res = buildResults(s, e.profile)!;
    expect(res.rows).toHaveLength(10);
    expect(res.learnedRaces).toBe(1);
    expect(e.profile.career.races).toBe(1);
    expect(s.race!.committed).not.toBeNull();
  });

  it('the garage session has no race until one is chosen', () => {
    const s = menuSession(defaultSetup(), false);
    expect(s.race).toBeNull();
    expect(stepSession(s, STEP, newInput())).toEqual([]);
  });
});
