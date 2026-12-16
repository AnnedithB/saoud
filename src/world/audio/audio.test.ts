import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudio, MAX_VOICES, STORAGE_KEY, type CarSound, type SoundEvent } from '.';

class Param {
  value = 0;
  private check(...v: number[]) {
    if (!v.every(Number.isFinite)) throw new TypeError('non-finite AudioParam value');
    return this;
  }
  setValueAtTime(v: number, t: number) { return this.check(v, t); }
  linearRampToValueAtTime(v: number, t: number) { return this.check(v, t); }
  exponentialRampToValueAtTime(v: number, t: number) {
    if (v <= 0) throw new RangeError('exponential ramp to zero');
    return this.check(v, t);
  }
  setTargetAtTime(v: number, t: number, tc: number) {
    this.value = v;
    return this.check(v, t, tc);
  }
}

class Node {
  gain = new Param();
  frequency = new Param();
  detune = new Param();
  Q = new Param();
  pan = new Param();
  threshold = new Param();
  knee = new Param();
  ratio = new Param();
  attack = new Param();
  release = new Param();
  type = '';
  buffer: unknown = null;
  curve: unknown = null;
  loop = false;
  onended: (() => void) | null = null;
  connect() {}
  disconnect() {}
  start() {}
  stop() {}
}

class FakeContext {
  static made: FakeContext[] = [];
  currentTime = 0;
  sampleRate = 8000;
  state = 'suspended';
  destination = new Node();
  gains: Node[] = [];
  constructor() {
    FakeContext.made.push(this);
  }
  createGain() {
    const n = new Node();
    this.gains.push(n);
    return n;
  }
  createOscillator() { return new Node(); }
  createBufferSource() { return new Node(); }
  createBiquadFilter() { return new Node(); }
  createStereoPanner() { return new Node(); }
  createDynamicsCompressor() { return new Node(); }
  createWaveShaper() { return new Node(); }
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  async resume() { this.state = 'running'; }
  async suspend() { this.state = 'suspended'; }
  async close() { this.state = 'closed'; }
}

const memory = (initial?: string) => {
  const data = new Map<string, string>(initial === undefined ? [] : [[STORAGE_KEY, initial]]);
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

const car = (id: number, over: Partial<CarSound> = {}): CarSound => ({ id, rpm: 0.5, throttle: 1, drift: 0, surface: 'asphalt', dx: id * 30, dy: 0, player: id === 0, ...over });

const EVENTS: SoundEvent[] = ['lights', 'go', 'start-boost', 'checkpoint', 'lap', 'final-lap', 'finish', 'podium', 'coin', 'boost', 'drift-tier', 'great-drift', 'overtake', 'wall', 'bump', 'respawn', 'whistle', 'arrive', 'depart', 'discovery', 'splash', 'ui'];

beforeEach(() => {
  FakeContext.made = [];
  vi.useFakeTimers();
  vi.stubGlobal('AudioContext', FakeContext);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('createAudio', () => {
  it('is off by default and creates nothing before enable()', () => {
    const a = createAudio(memory());
    a.play('coin');
    a.cars([car(0)]);
    a.ambience('town');
    a.train({ moving: 1, dx: 0, dy: 0 });
    a.update(0.016);
    a.setVolume('engine', 0.2);
    a.setMuted(true);
    expect(a.supported).toBe(true);
    expect(a.isEnabled()).toBe(false);
    expect(FakeContext.made).toHaveLength(0);
  });

  it('reports unsupported without an AudioContext', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const a = createAudio(memory());
    expect(a.supported).toBe(false);
    await expect(a.enable()).resolves.toBe(false);
  });

  it('enables, disables and closes the context', async () => {
    const a = createAudio(memory());
    await expect(a.enable()).resolves.toBe(true);
    expect(a.isEnabled()).toBe(true);
    a.disable();
    expect(a.isEnabled()).toBe(false);
    vi.advanceTimersByTime(100);
    expect(FakeContext.made[0].state).toBe('closed');
    await a.enable();
    a.dispose();
    vi.advanceTimersByTime(100);
    expect(FakeContext.made.map((c) => c.state)).toEqual(['closed', 'closed']);
  });

  it('stays off if disabled while enable() is pending', async () => {
    const a = createAudio(memory());
    const pending = a.enable();
    a.disable();
    await expect(pending).resolves.toBe(false);
    expect(a.isEnabled()).toBe(false);
  });

  it('persists settings and restores them, without auto-enabling', () => {
    const store = memory();
    const a = createAudio(store);
    a.setVolume('master', 0.3);
    a.setVolume('ambience', 7);
    a.setVolume('effects', Number.NaN);
    a.setMuted(true);
    const b = createAudio(store);
    expect(b.getSettings()).toMatchObject({ master: 0.3, ambience: 1, effects: 0.8, muted: true, enabled: false });
    expect(JSON.parse(store.data.get(STORAGE_KEY)!)).not.toHaveProperty('enabled');
  });

  it('tolerates corrupt data', () => {
    for (const bad of ['{nope', 'null', '42', '"x"', '{"master":"loud","engine":null,"muted":"yes"}']) {
      expect(createAudio(memory(bad)).getSettings()).toMatchObject({ master: 0.8, engine: 0.7, muted: false });
    }
    expect(createAudio(memory('{"master":-3}')).getSettings().master).toBe(0);
  });

  it('tolerates blocked storage', () => {
    const boom = () => {
      throw new Error('SecurityError');
    };
    const a = createAudio({ getItem: boom, setItem: boom });
    expect(() => a.setVolume('master', 0.5)).not.toThrow();
    expect(a.getSettings().master).toBe(0.5);
  });

  it('keeps a stable settings snapshot and notifies subscribers', () => {
    const a = createAudio(memory());
    const first = a.getSettings();
    expect(a.getSettings()).toBe(first);
    const fn = vi.fn();
    const off = a.subscribe(fn);
    a.setMuted(true);
    expect(a.getSettings()).not.toBe(first);
    off();
    a.setMuted(false);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('plays every event and caps the voice count', async () => {
    const a = createAudio(memory());
    await a.enable();
    const ctx = FakeContext.made[0];
    for (const ev of EVENTS) {
      ctx.currentTime += 0.001;
      a.play(ev, { pan: -0.5, value: 2 });
      expect(a.activeVoices()).toBeGreaterThan(0);
      expect(a.activeVoices()).toBeLessThanOrEqual(MAX_VOICES);
    }
    expect(a.activeVoices()).toBe(MAX_VOICES);
    ctx.currentTime += 10;
    a.update(0.016);
    expect(a.activeVoices()).toBe(0);
  });

  it('does not retrigger an event on every frame', async () => {
    const a = createAudio(memory());
    await a.enable();
    a.play('wall');
    const once = a.activeVoices();
    a.play('wall');
    expect(a.activeVoices()).toBe(once);
  });

  it('mute silences the master gain and suppresses one-shots', async () => {
    const a = createAudio(memory());
    await a.enable();
    const ctx = FakeContext.made[0];
    const master = ctx.gains[0];
    expect(master.gain.value).toBeCloseTo(0.64);
    a.setMuted(true);
    expect(master.gain.value).toBe(0);
    a.play('go');
    expect(a.activeVoices()).toBe(0);
    a.setMuted(false);
    expect(master.gain.value).toBeCloseTo(0.64);
  });

  it('runs engines, ambience and train with a bounded node count, even on bad input', async () => {
    const a = createAudio(memory());
    await a.enable();
    const ctx = FakeContext.made[0];
    const field = Array.from({ length: 10 }, (_, i) => car(i));
    for (let i = 0; i < 300; i++) {
      ctx.currentTime += 1 / 60;
      a.cars(field.map((c) => ({ ...c, rpm: i / 250, drift: i % 2, surface: i % 2 ? 'cobble' : 'wood', dy: i === 7 ? Number.NaN : 0 })));
      a.ambience((['town', 'wood', 'harbour', 'race'] as const)[Math.floor(i / 80) % 4]);
      a.train({ moving: 0.5, dx: i, dy: 4 });
      a.update(1 / 60);
    }
    const nodes = ctx.gains.length;
    for (let i = 0; i < 60; i++) {
      ctx.currentTime += 1 / 60;
      a.cars(field);
    }
    expect(ctx.gains.length).toBe(nodes); // four engine slots are reused, not rebuilt
    a.cars([]);
    a.train(null);
    ctx.currentTime += 5;
    a.update(1 / 60);
    a.ambience(null);
  });

  it('suspends on a hidden tab and resumes', async () => {
    const doc = { hidden: false, handler: () => {}, addEventListener: (_: string, fn: () => void) => void (doc.handler = fn), removeEventListener: () => {} };
    vi.stubGlobal('document', doc);
    const a = createAudio(memory());
    await a.enable();
    doc.hidden = true;
    doc.handler();
    vi.advanceTimersByTime(100);
    expect(FakeContext.made[0].state).toBe('suspended');
    doc.hidden = false;
    doc.handler();
    expect(FakeContext.made[0].state).toBe('running');
  });
});
