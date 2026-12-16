/**
 * Procedural WebAudio for the town: kart engines, one-shot effects, ambience beds and the elevated train.
 * No audio files and no dependencies: everything is oscillators, one noise buffer, filters and envelopes.
 *
 * Nothing is created until enable() (call it from a click or key press). Until then every method is a cheap no-op,
 * so the game can call them unconditionally.
 *
 * Signal path: channel gains (engine / effects / ambience) -> master -> compressor -> soft clip -> output -> speakers.
 */

export type Channel = 'master' | 'engine' | 'effects' | 'ambience';
export type Surface = 'asphalt' | 'cobble' | 'dirt' | 'grass' | 'sand' | 'wood';
export type AmbienceKind = 'town' | 'wood' | 'harbour' | 'race';

export type SoundEvent =
  | 'lights' | 'go' | 'start-boost' | 'checkpoint' | 'lap' | 'final-lap' | 'finish' | 'podium'
  | 'coin' | 'boost' | 'drift-tier' | 'great-drift' | 'overtake' | 'wall' | 'bump' | 'respawn'
  | 'whistle' | 'arrive' | 'depart' | 'discovery' | 'splash' | 'ui';

export type PlayOptions = {
  /** -1 (left) .. +1 (right) */
  pan?: number;
  /** loudness scale, 0..1 */
  gain?: number;
  /** event detail: drift tier (1 | 2), lit lamp count, coin streak */
  value?: number;
};

export type CarSound = {
  id: number;
  /** road speed as a fraction of top speed, 0..1 (above 1 while boosting). Gears are invented here. */
  rpm: number;
  throttle: number;
  /** 0..1 how hard the tyres are sliding */
  drift: number;
  surface: Surface;
  /** offset from the listener in world pixels */
  dx: number;
  dy: number;
  player: boolean;
};

export type TrainState = { moving: number; dx: number; dy: number };

export type AudioSettings = Readonly<Record<Channel, number> & { muted: boolean; enabled: boolean }>;

export const STORAGE_KEY = 'town-audio-v1';
export const MAX_VOICES = 24;

const DEFAULTS: AudioSettings = Object.freeze({ master: 0.8, engine: 0.7, effects: 0.8, ambience: 0.6, muted: false, enabled: false });
const CHANNELS: Channel[] = ['master', 'engine', 'effects', 'ambience'];
const OPPONENTS = 3;
const MAX_SLOTS = 6;

/** Minimum seconds between two plays of the same event (physics can report a wall on every step). */
const COOLDOWN: Partial<Record<SoundEvent, number>> = { wall: 0.14, bump: 0.14, coin: 0.06, splash: 0.25, ui: 0.04, 'drift-tier': 0.1 };

// D major pentatonic, so every jingle belongs to the same town.
const D4 = 293.66, A4 = 440, D5 = 587.33, E5 = 659.26, Fs5 = 739.99, A5 = 880, B5 = 987.77, D6 = 1174.66, E6 = 1318.51;

const SURFACES: Record<Surface, { type: BiquadFilterType; freq: number; q: number; gain: number; tick: number; depth: number }> = {
  asphalt: { type: 'lowpass', freq: 520, q: 0.7, gain: 0.16, tick: 0, depth: 0 },
  cobble: { type: 'bandpass', freq: 900, q: 1, gain: 0.45, tick: 36, depth: 1 },
  dirt: { type: 'bandpass', freq: 620, q: 0.8, gain: 0.42, tick: 17, depth: 0.4 },
  grass: { type: 'highpass', freq: 2400, q: 0.5, gain: 0.08, tick: 0, depth: 0 },
  sand: { type: 'bandpass', freq: 1700, q: 0.5, gain: 0.2, tick: 0, depth: 0 },
  wood: { type: 'bandpass', freq: 320, q: 3, gain: 0.7, tick: 14, depth: 1 },
};

/** Upper road speed of each invented gear. */
const GEARS = [0.18, 0.36, 0.56, 0.76, 9];

type Bus = 'engine' | 'effects' | 'ambience';
type Voice = { kill: GainNode; src: AudioScheduledSourceNode; end: number; bed: boolean };
type Note = {
  freq: number;
  to?: number;
  at?: number;
  dur: number;
  peak: number;
  attack?: number;
  type?: OscillatorType;
};
type Hiss = { filter: BiquadFilterType; freq: number; to?: number; q?: number; at?: number; dur: number; peak: number; attack?: number };

/** A looping sound built from several nodes, so it can be faded and thrown away as one. */
type Loop = { out: GainNode; sources: AudioScheduledSourceNode[]; nodes: AudioNode[] };

type Slot = Loop & {
  id: number | null;
  releasedAt: number;
  pan: StereoPannerNode | null;
  saw: OscillatorNode;
  sq: OscillatorNode;
  lfo: OscillatorNode;
  tone: BiquadFilterNode;
  motor: GainNode;
  squeal: GainNode;
  surfFilter: BiquadFilterNode;
  surfGain: GainNode;
  tickLfo: OscillatorNode;
  tickDepth: GainNode;
  tickBase: GainNode;
  surface: Surface | null;
  gear: number;
  rev: number;
  shiftUntil: number;
  steady: number;
  last: number;
};

type Graph = {
  ctx: AudioContext;
  noise: AudioBuffer;
  buses: Record<Bus, GainNode>;
  master: GainNode;
  out: GainNode;
  voices: Voice[];
  slots: Slot[];
  bed: (Loop & { kind: AmbienceKind; nextAt: number }) | null;
  train: (Loop & { pan: StereoPannerNode | null; lfo: OscillatorNode; chuff: GainNode; rumble: GainNode; releasedAt: number | null }) | null;
  lastPlayed: Partial<Record<SoundEvent, number>>;
  carsAt: number;
  trainAt: number;
};

const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const unit = (v: unknown, fallback = 0) => clamp(num(v, fallback), 0, 1);
const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

function contextCtor(): typeof AudioContext | undefined {
  const g = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  return g.AudioContext ?? g.webkitAudioContext;
}

function defaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return globalThis.localStorage ?? null; // reading the property itself throws when storage is blocked
  } catch {
    return null;
  }
}

export function createAudio(storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  const store = storage ?? defaultStorage();
  const supported = !!contextCtor();
  const listeners = new Set<() => void>();
  const last = new WeakMap<AudioParam, number>();
  let settings = load();
  let g: Graph | null = null;
  let wantedBed: AmbienceKind | null = null;
  let generation = 0;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  // ---------------------------------------------------------------- settings

  function load(): AudioSettings {
    const next = { ...DEFAULTS };
    try {
      const raw: unknown = JSON.parse(store?.getItem(STORAGE_KEY) ?? 'null');
      if (raw && typeof raw === 'object') {
        const r = raw as Record<string, unknown>;
        for (const c of CHANNELS) next[c] = unit(r[c], DEFAULTS[c]);
        next.muted = r.muted === true;
      }
    } catch {
      /* corrupt data or blocked storage: keep the defaults */
    }
    return Object.freeze(next);
  }

  function commit(patch: Partial<AudioSettings>, persist: boolean) {
    settings = Object.freeze({ ...settings, ...patch });
    if (persist) {
      try {
        const { master, engine, effects, ambience, muted } = settings;
        store?.setItem(STORAGE_KEY, JSON.stringify({ master, engine, effects, ambience, muted }));
      } catch {
        /* quota or blocked storage */
      }
    }
    listeners.forEach((fn) => fn());
  }

  // Squared, so the sliders feel even to the ear.
  const level = (c: Channel) => (c === 'master' && settings.muted ? 0 : settings[c] * settings[c]);

  function applyLevels() {
    if (!g) return;
    glide(g.master.gain, level('master'));
    for (const c of ['engine', 'effects', 'ambience'] as const) glide(g.buses[c].gain, level(c));
  }

  // ---------------------------------------------------------------- graph helpers

  /** Every live parameter change goes through here: an exponential approach, never a step. */
  function glide(p: AudioParam, value: number, tc = 0.03) {
    if (!g) return;
    const prev = last.get(p);
    if (prev !== undefined && Math.abs(prev - value) < 1e-4) return;
    last.set(p, value);
    p.setTargetAtTime(value, g.ctx.currentTime, tc);
  }

  function gainNode(ctx: AudioContext, value: number) {
    const n = ctx.createGain();
    n.gain.value = value;
    return n;
  }

  function filterNode(ctx: AudioContext, type: BiquadFilterType, freq: number, q = 0.7) {
    const n = ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = freq;
    n.Q.value = q;
    return n;
  }

  function panNode(ctx: AudioContext, pan = 0): StereoPannerNode | null {
    if (typeof ctx.createStereoPanner !== 'function') return null;
    const n = ctx.createStereoPanner();
    n.pan.value = pan;
    return n;
  }

  function osc(ctx: AudioContext, type: OscillatorType, freq: number) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.start();
    return o;
  }

  function noiseLoop(graph: Graph) {
    const s = graph.ctx.createBufferSource();
    s.buffer = graph.noise;
    s.loop = true;
    s.start(0, Math.random() * 1.5); // different read positions, so layers do not correlate
    return s;
  }

  function chain(...nodes: AudioNode[]) {
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  }

  /** Fade a loop out and stop it once it is silent. */
  function retire(graph: Graph, loop: Loop, tc: number) {
    const t = graph.ctx.currentTime;
    last.delete(loop.out.gain);
    loop.out.gain.setTargetAtTime(0, t, tc);
    loop.sources.forEach((s) => s.stop(t + tc * 6));
    const first = loop.sources[0];
    if (first) first.onended = () => [...loop.sources, ...loop.nodes, loop.out].forEach((n) => n.disconnect());
  }

  // ---------------------------------------------------------------- voices (one-shots)

  function prune(graph: Graph) {
    const t = graph.ctx.currentTime;
    graph.voices = graph.voices.filter((v) => v.end > t);
  }

  function steal(graph: Graph) {
    // ambience detail goes first, then the oldest effect
    let i = graph.voices.findIndex((v) => v.bed);
    if (i < 0) i = 0;
    const [v] = graph.voices.splice(i, 1);
    const t = graph.ctx.currentTime;
    v.kill.gain.setTargetAtTime(0, t, 0.008);
    v.src.stop(t + 0.05);
  }

  /** source -> (filter) -> envelope -> kill switch -> (panner) -> destination */
  function voice(
    graph: Graph,
    src: AudioScheduledSourceNode,
    via: AudioNode | null,
    o: { at?: number; dur: number; peak: number; attack?: number },
    pan: number,
    dest: AudioNode,
    bed: boolean,
  ) {
    const { ctx } = graph;
    while (graph.voices.length >= MAX_VOICES) steal(graph);
    const start = ctx.currentTime + 0.005 + (o.at ?? 0);
    const attack = Math.max(0.005, o.attack ?? 0.008);
    const end = start + Math.max(o.dur, attack + 0.02);
    const env = gainNode(ctx, 0);
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(Math.max(0.0002, o.peak), start + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, end);
    const kill = gainNode(ctx, 1);
    const panner = pan ? panNode(ctx, pan) : null;
    const nodes: AudioNode[] = [src, ...(via ? [via] : []), env, kill, ...(panner ? [panner] : [])];
    chain(...nodes, dest);
    src.onended = () => nodes.forEach((n) => n.disconnect());
    src.stop(end + 0.02);
    graph.voices.push({ kill, src, end: end + 0.02, bed });
  }

  type Out = { pan: number; gain: number; dest: AudioNode; bed?: boolean };

  function note(graph: Graph, n: Note, out: Out) {
    const { ctx } = graph;
    const start = ctx.currentTime + 0.005 + (n.at ?? 0);
    const o = ctx.createOscillator();
    o.type = n.type ?? 'triangle';
    o.frequency.setValueAtTime(n.freq, start);
    if (n.to) o.frequency.exponentialRampToValueAtTime(n.to, start + n.dur);
    o.start(start);
    voice(graph, o, null, { ...n, peak: n.peak * out.gain }, out.pan, out.dest, !!out.bed);
  }

  function hiss(graph: Graph, h: Hiss, out: Out) {
    const { ctx } = graph;
    const start = ctx.currentTime + 0.005 + (h.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = graph.noise;
    src.loop = true;
    const f = filterNode(ctx, h.filter, h.freq, h.q ?? 0.8);
    f.frequency.setValueAtTime(h.freq, start);
    if (h.to) f.frequency.exponentialRampToValueAtTime(h.to, start + h.dur);
    src.start(start, Math.random() * 1.5);
    voice(graph, src, f, { ...h, peak: h.peak * out.gain }, out.pan, out.dest, !!out.bed);
  }

  // ---------------------------------------------------------------- events

  function sound(graph: Graph, ev: SoundEvent, value: number | undefined, out: Out) {
    const n = (x: Note) => note(graph, x, out);
    const h = (x: Hiss) => hiss(graph, x, out);
    /** a little run of notes, `step` seconds apart */
    const run = (freqs: number[], step: number, dur: number, peak: number, type: OscillatorType = 'triangle', at = 0) =>
      freqs.forEach((freq, i) => n({ freq, at: at + i * step, dur, peak, type }));

    switch (ev) {
      case 'lights':
        n({ freq: A4, dur: 0.18, peak: 0.16, type: 'square' });
        break;
      case 'go':
        n({ freq: A5, dur: 0.55, peak: 0.16, type: 'square' });
        n({ freq: D6, dur: 0.55, peak: 0.12 });
        break;
      case 'start-boost':
        h({ filter: 'bandpass', freq: 350, to: 3200, q: 1.2, dur: 0.7, peak: 0.6, attack: 0.08 });
        n({ freq: D4 / 2, to: D5, dur: 0.6, peak: 0.14, type: 'sawtooth', attack: 0.05 });
        run([A5, D6], 0.07, 0.25, 0.1, 'triangle', 0.3);
        break;
      case 'checkpoint':
        run([A5, D6], 0.07, 0.16, 0.14);
        break;
      case 'lap':
        run([D5, Fs5, A5], 0.09, 0.28, 0.17);
        break;
      case 'final-lap':
        run([B5, Fs5, B5, Fs5, B5], 0.11, 0.14, 0.11, 'square');
        break;
      case 'finish':
        run([D5, Fs5, A5], 0.12, 0.22, 0.16, 'square');
        n({ freq: D6, at: 0.36, dur: 0.8, peak: 0.16, type: 'square' });
        n({ freq: D4, at: 0.36, dur: 0.8, peak: 0.2 });
        break;
      case 'podium':
        run([A4, D5, Fs5, A5], 0.14, 0.25, 0.14);
        run([Fs5, A5], 0.14, 0.2, 0.12, 'triangle', 0.62);
        [D5, Fs5, A5, D6].forEach((freq) => n({ freq, at: 0.92, dur: 1.2, peak: 0.09 }));
        h({ filter: 'bandpass', freq: 1100, q: 0.6, at: 0.9, dur: 1.6, peak: 0.25, attack: 0.4 });
        break;
      case 'coin': {
        const up = 1 + clamp(num(value), 0, 8) * 0.03;
        n({ freq: B5 * up, dur: 0.07, peak: 0.09, type: 'square' });
        n({ freq: E6 * up, at: 0.055, dur: 0.22, peak: 0.09, type: 'square' });
        break;
      }
      case 'boost':
        h({ filter: 'bandpass', freq: 300, to: 2400, q: 1, dur: 0.5, peak: 0.55, attack: 0.04 });
        n({ freq: 110, to: 330, dur: 0.4, peak: 0.2, type: 'sine' });
        break;
      case 'drift-tier': {
        const big = num(value, 1) >= 2;
        n({ freq: big ? A5 : E5, to: big ? E6 : B5, dur: 0.14, peak: 0.13 });
        if (big) n({ freq: D6 * 2, at: 0.09, dur: 0.18, peak: 0.06, type: 'sine' });
        break;
      }
      case 'great-drift':
        run([Fs5, A5, B5, D6, E6], 0.045, 0.22, 0.11);
        h({ filter: 'highpass', freq: 5000, at: 0.1, dur: 0.4, peak: 0.08, attack: 0.05 });
        break;
      case 'overtake':
        h({ filter: 'bandpass', freq: 600, to: 2000, q: 2, dur: 0.22, peak: 0.3, attack: 0.08 });
        n({ freq: A4, to: E5, dur: 0.2, peak: 0.12, type: 'sine' });
        break;
      case 'wall':
        n({ freq: 120, to: 45, dur: 0.22, peak: 0.34, type: 'sine', attack: 0.005 });
        h({ filter: 'lowpass', freq: 1100, to: 200, dur: 0.2, peak: 0.7, attack: 0.005 });
        break;
      case 'bump':
        n({ freq: 230, to: 140, dur: 0.1, peak: 0.16, type: 'square', attack: 0.005 });
        h({ filter: 'bandpass', freq: 1300, q: 3, dur: 0.07, peak: 0.45, attack: 0.005 });
        break;
      case 'respawn':
        n({ freq: 220, to: 880, dur: 0.55, peak: 0.13, type: 'sine', attack: 0.3 });
        n({ freq: 331, to: 1320, dur: 0.55, peak: 0.07, attack: 0.35 });
        break;
      case 'whistle':
        [D5, Fs5, A5].forEach((freq) => n({ freq: freq * 0.97, to: freq, dur: 1.1, peak: 0.08, attack: 0.12 }));
        h({ filter: 'bandpass', freq: 1800, q: 1.5, dur: 1.1, peak: 0.18, attack: 0.1 });
        break;
      case 'arrive':
        [A5, Fs5, D5].forEach((freq, i) => n({ freq, at: i * 0.22, dur: 0.8, peak: 0.13, type: 'sine' }));
        break;
      case 'depart':
        [0, 0.18].forEach((at) => {
          n({ freq: B5, at, dur: 0.45, peak: 0.12, type: 'sine' });
          n({ freq: B5 * 2.76, at, dur: 0.14, peak: 0.04, type: 'sine' }); // bell partial
        });
        h({ filter: 'highpass', freq: 3000, at: 0.35, dur: 0.6, peak: 0.12, attack: 0.05 });
        break;
      case 'discovery':
        [D5, Fs5, B5, E6].forEach((freq, i) => n({ freq, at: i * 0.1, dur: 1, peak: 0.12, type: 'sine' }));
        break;
      case 'splash':
        h({ filter: 'lowpass', freq: 3600, to: 350, dur: 0.55, peak: 0.5, attack: 0.01 });
        [380, 520, 450].forEach((freq, i) => n({ freq, to: freq * 1.7, at: 0.14 + i * 0.09, dur: 0.07, peak: 0.07, type: 'sine' }));
        break;
      case 'ui':
        n({ freq: E5, dur: 0.06, peak: 0.09, type: 'sine' });
        break;
    }
  }

  // ---------------------------------------------------------------- kart engines

  function makeSlot(graph: Graph): Slot {
    const { ctx } = graph;
    const out = gainNode(ctx, 0);
    const pan = panNode(ctx);
    const saw = osc(ctx, 'sawtooth', 60);
    const sq = osc(ctx, 'square', 30);
    sq.detune.value = rand(-9, 9);
    const sqMix = gainNode(ctx, 0.45);
    const tone = filterNode(ctx, 'lowpass', 500, 2);
    const growl = gainNode(ctx, 0.75);
    const lfo = osc(ctx, 'sine', 30);
    const lfoDepth = gainNode(ctx, 0.25);
    const motor = gainNode(ctx, 0);
    chain(saw, tone);
    chain(sq, sqMix, tone);
    chain(tone, growl, motor, out);
    chain(lfo, lfoDepth);
    lfoDepth.connect(growl.gain);

    // tyre squeal: a narrow noise band with a wavering pitch
    const sqNoise = noiseLoop(graph);
    const band = filterNode(ctx, 'bandpass', 2500, 9);
    const wob = osc(ctx, 'sine', 11);
    const wobDepth = gainNode(ctx, 180);
    const squeal = gainNode(ctx, 0);
    chain(sqNoise, band, squeal, out);
    chain(wob, wobDepth);
    wobDepth.connect(band.frequency);

    // road noise, chopped into cobble / plank ticks when the surface calls for it
    const road = noiseLoop(graph);
    const surfFilter = filterNode(ctx, 'lowpass', 520);
    const tickBase = gainNode(ctx, 1);
    const tickLfo = osc(ctx, 'triangle', 10);
    const tickDepth = gainNode(ctx, 0);
    const surfGain = gainNode(ctx, 0);
    chain(road, surfFilter, tickBase, surfGain, out);
    chain(tickLfo, tickDepth);
    tickDepth.connect(tickBase.gain);

    if (pan) chain(out, pan, graph.buses.engine);
    else chain(out, graph.buses.engine);

    return {
      out,
      sources: [saw, sq, lfo, sqNoise, wob, road, tickLfo],
      nodes: [sqMix, tone, growl, lfoDepth, motor, band, wobDepth, squeal, surfFilter, tickBase, tickDepth, surfGain, ...(pan ? [pan] : [])],
      id: null,
      releasedAt: -Infinity,
      pan,
      saw,
      sq,
      lfo,
      tone,
      motor,
      squeal,
      surfFilter,
      surfGain,
      tickLfo,
      tickDepth,
      tickBase,
      surface: null,
      gear: 0,
      rev: 0.15,
      shiftUntil: 0,
      steady: 0,
      last: graph.ctx.currentTime,
    };
  }

  function driveSlot(graph: Graph, s: Slot, car: CarSound) {
    const t = graph.ctx.currentTime;
    const dt = clamp(t - s.last, 0, 0.1);
    s.last = t;
    const speed = clamp(num(car.rpm), 0, 1.3);
    const throttle = unit(car.throttle);

    // gearbox: shift on road speed, with a little hysteresis on the way down
    const before = s.gear;
    while (s.gear < GEARS.length - 1 && speed > GEARS[s.gear]) s.gear++;
    while (s.gear > 0 && speed < GEARS[s.gear - 1] - 0.04) s.gear--;
    if (s.gear > before) s.shiftUntil = t + 0.09;

    const lo = s.gear ? GEARS[s.gear - 1] : 0;
    const hi = s.gear === GEARS.length - 1 ? 1 : GEARS[s.gear];
    const frac = (speed - lo) / (hi - lo);
    let target = s.gear ? 0.42 + 0.53 * frac : 0.14 + 0.8 * frac;
    if (speed < 0.03) target = 0.14 + 0.62 * throttle; // revving on the start line
    target = clamp(target + 0.07 * throttle, 0.1, 1.2);
    s.steady = Math.abs(target - s.rev) < 0.04 ? s.steady + dt : 0;
    s.rev += (target - s.rev) * (1 - Math.exp(-(target > s.rev ? 14 : 8) * dt));

    const d = car.player ? 0 : Math.hypot(num(car.dx), num(car.dy));
    const near = 1 / (1 + (d / 140) ** 2);
    // a tiny hunting wobble so a held speed never turns into a test tone
    const wobble = 0.012 * Math.sin(t * 7.3 + num(car.id)) + 0.008 * Math.sin(t * 13.1);
    const rev = Math.max(0.1, s.rev + wobble);
    const f = (46 + 150 * rev) * (car.player ? 1 : 1 + ((num(car.id) * 7) % 5) * 0.022 - 0.03);
    glide(s.saw.frequency, f, 0.025);
    glide(s.sq.frequency, f / 2, 0.025);
    glide(s.lfo.frequency, f / 4, 0.03);
    glide(s.tone.frequency, 260 + rev * 900 + throttle * 1100, 0.04);

    const shifting = t < s.shiftUntil ? 0.35 : 1;
    const settle = s.steady > 1.5 ? 0.72 : 1; // duck a long held note
    glide(s.motor.gain, (0.055 + 0.05 * throttle + 0.035 * Math.min(1, rev)) * shifting * settle, 0.02);

    const hard = car.surface === 'asphalt' || car.surface === 'cobble' || car.surface === 'wood';
    glide(s.squeal.gain, unit(car.drift) * Math.min(1, speed * 1.6) * (hard ? 0.75 : 0.15), 0.05);

    const surf = SURFACES[car.surface] ?? SURFACES.asphalt;
    if (s.surface !== car.surface) {
      s.surface = car.surface;
      s.surfFilter.type = surf.type;
      glide(s.surfFilter.frequency, surf.freq, 0.02);
      glide(s.surfFilter.Q, surf.q, 0.02);
      glide(s.tickDepth.gain, surf.depth / 2, 0.02);
      glide(s.tickBase.gain, 1 - surf.depth / 2, 0.02);
    }
    if (surf.tick) glide(s.tickLfo.frequency, 2 + surf.tick * speed, 0.05);
    glide(s.surfGain.gain, surf.gain * Math.min(1, speed * 1.3), 0.06);

    glide(s.out.gain, near * (car.player ? 1 : 0.55), 0.05);
    if (s.pan) glide(s.pan.pan, car.player ? 0 : clamp(num(car.dx) / 320, -0.85, 0.85), 0.05);
  }

  function release(graph: Graph, s: Slot) {
    if (s.id === null) return;
    s.id = null;
    s.releasedAt = graph.ctx.currentTime;
    glide(s.out.gain, 0, 0.05);
  }

  function driveCars(graph: Graph, list: CarSound[]) {
    const t = graph.ctx.currentTime;
    graph.carsAt = t;
    const player = list.find((c) => c.player);
    const others = list
      .filter((c) => !c.player && Math.hypot(num(c.dx), num(c.dy)) < 520)
      .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))
      .slice(0, OPPONENTS);
    const heard = player ? [player, ...others] : others;
    for (const s of graph.slots) if (s.id !== null && !heard.some((c) => c.id === s.id)) release(graph, s);
    for (const car of heard) {
      let slot = graph.slots.find((s) => s.id === car.id);
      if (!slot) {
        // only reuse a slot that has had time to fade, so its pitch never swoops audibly
        slot = graph.slots.find((s) => s.id === null && t - s.releasedAt > 0.25);
        if (!slot && graph.slots.length < MAX_SLOTS) graph.slots.push((slot = makeSlot(graph)));
        if (!slot) continue;
        slot.id = car.id;
        slot.gear = 0;
        slot.steady = 0;
        slot.last = t;
      }
      driveSlot(graph, slot, car);
    }
  }

  // ---------------------------------------------------------------- ambience

  function makeBed(graph: Graph, kind: AmbienceKind) {
    const { ctx } = graph;
    const out = gainNode(ctx, 0);
    out.connect(graph.buses.ambience);
    const spec = {
      town: { type: 'bandpass' as const, freq: 420, q: 0.7, gain: 0.09, swell: 0.07, depth: 0.3 },
      wood: { type: 'highpass' as const, freq: 3200, q: 0.5, gain: 0.02, swell: 0.11, depth: 0.7 },
      harbour: { type: 'lowpass' as const, freq: 520, q: 0.6, gain: 0.42, swell: 0.13, depth: 0.8 },
      race: { type: 'bandpass' as const, freq: 900, q: 0.5, gain: 0.11, swell: 0.23, depth: 0.35 },
    }[kind];
    const src = noiseLoop(graph);
    const f = filterNode(ctx, spec.type, spec.freq, spec.q);
    const wave = gainNode(ctx, spec.gain);
    const lfo = osc(ctx, 'sine', spec.swell);
    const depth = gainNode(ctx, spec.gain * spec.depth);
    chain(src, f, wave, out);
    chain(lfo, depth);
    depth.connect(wave.gain);
    glide(out.gain, 1, 0.5);
    return { out, sources: [src, lfo], nodes: [f, wave, depth], kind, nextAt: ctx.currentTime + rand(1, 4) };
  }

  /** The occasional bird, gull, bell or cheer over the bed. */
  function detail(graph: Graph, bed: NonNullable<Graph['bed']>) {
    const out: Out = { pan: rand(-0.7, 0.7), gain: rand(0.5, 1), dest: bed.out, bed: true };
    const n = (x: Note) => note(graph, x, out);
    const chirp = (base: number, count: number) => {
      for (let i = 0; i < count; i++) n({ freq: base * rand(0.95, 1.05), to: base * rand(1.15, 1.45), at: i * 0.11, dur: 0.07, peak: 0.05, type: 'sine' });
    };
    const roll = Math.random();
    let wait = rand(3, 9);
    if (bed.kind === 'town') {
      if (roll < 0.12) [D5, D5 * 2.4].forEach((freq, i) => n({ freq, dur: 2.2, peak: i ? 0.012 : 0.05, type: 'sine' })); // far bell
      else if (roll < 0.25) [0, 0.3].forEach((at) => n({ freq: 2100, at, dur: 0.18, peak: 0.02 })); // anvil
      else chirp(rand(2600, 3400), 2);
    } else if (bed.kind === 'wood') {
      wait = rand(1.5, 5);
      if (roll < 0.14) [0, 0.42].forEach((at) => n({ freq: 390, to: 350, at, dur: 0.32, peak: 0.07, type: 'sine', attack: 0.07 })); // owl
      else chirp(rand(2200, 4200), 1 + Math.floor(rand(0, 4)));
    } else if (bed.kind === 'harbour') {
      wait = rand(4, 11);
      if (roll < 0.3) n({ freq: 150, to: 110, dur: 0.6, peak: 0.04, attack: 0.15 }); // mooring creak
      else [0, 0.45, 0.8].forEach((at) => n({ freq: 1500, to: 950, at, dur: 0.3, peak: 0.025, type: 'sawtooth', attack: 0.06 })); // gull
    } else {
      hiss(graph, { filter: 'bandpass', freq: rand(900, 1400), q: 0.7, dur: rand(1.2, 2.4), peak: 0.16, attack: 0.5 }, out); // cheer
    }
    bed.nextAt = graph.ctx.currentTime + wait;
  }

  function syncBed(graph: Graph) {
    if ((graph.bed?.kind ?? null) === wantedBed) return;
    if (graph.bed) retire(graph, graph.bed, 0.4);
    graph.bed = wantedBed ? makeBed(graph, wantedBed) : null;
  }

  // ---------------------------------------------------------------- train

  function driveTrain(graph: Graph, state: TrainState | null) {
    const { ctx } = graph;
    const t = ctx.currentTime;
    graph.trainAt = t;
    if (!state) {
      if (graph.train && graph.train.releasedAt === null) {
        graph.train.releasedAt = t;
        glide(graph.train.out.gain, 0, 0.3);
      }
      return;
    }
    if (!graph.train) {
      const out = gainNode(ctx, 0);
      const pan = panNode(ctx);
      const a = noiseLoop(graph);
      const low = filterNode(ctx, 'lowpass', 170);
      const rumble = gainNode(ctx, 0);
      const b = noiseLoop(graph);
      const mid = filterNode(ctx, 'bandpass', 700, 0.8);
      const shape = gainNode(ctx, 0.5);
      const lfo = osc(ctx, 'sawtooth', 2);
      const depth = gainNode(ctx, -0.5); // falling ramp: each cycle is a puff that dies away
      const chuff = gainNode(ctx, 0);
      chain(a, low, rumble, out);
      chain(b, mid, shape, chuff, out);
      chain(lfo, depth);
      depth.connect(shape.gain);
      if (pan) chain(out, pan, graph.buses.ambience);
      else chain(out, graph.buses.ambience);
      graph.train = { out, sources: [a, b, lfo], nodes: [low, rumble, mid, shape, depth, chuff, ...(pan ? [pan] : [])], pan, lfo, chuff, rumble, releasedAt: null };
    }
    const tr = graph.train;
    tr.releasedAt = null;
    const moving = unit(state.moving);
    const dx = num(state.dx);
    const near = 1 / (1 + (Math.hypot(dx, num(state.dy)) / 180) ** 2);
    glide(tr.lfo.frequency, 1.6 + moving * 6, 0.15);
    glide(tr.chuff.gain, moving > 0.02 ? 0.2 + moving * 0.3 : 0, 0.1);
    glide(tr.rumble.gain, moving * 1.1, 0.15);
    glide(tr.out.gain, near, 0.1);
    if (tr.pan) glide(tr.pan.pan, clamp(dx / 320, -0.9, 0.9), 0.1);
  }

  // ---------------------------------------------------------------- lifecycle

  function build(ctx: AudioContext): Graph {
    const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const master = gainNode(ctx, level('master'));
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 4;
    comp.ratio.value = 16;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    // last line of defence: linear up to 0.6, then bends so the output can never reach full scale
    const clip = ctx.createWaveShaper();
    const curve = new Float32Array(1025);
    for (let i = 0; i < curve.length; i++) {
      const x = i / 512 - 1;
      const a = Math.abs(x);
      curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35));
    }
    clip.curve = curve;
    const out = gainNode(ctx, 0);
    chain(master, comp, clip, out, ctx.destination);

    const bus = (c: Bus) => {
      const n = gainNode(ctx, level(c));
      n.connect(master);
      return n;
    };
    return {
      ctx,
      noise,
      buses: { engine: bus('engine'), effects: bus('effects'), ambience: bus('ambience') },
      master,
      out,
      voices: [],
      slots: [],
      bed: null,
      train: null,
      lastPlayed: {},
      carsAt: 0,
      trainAt: 0,
    };
  }

  const hidden = () => typeof document !== 'undefined' && document.hidden;

  function onVisibility() {
    const graph = g;
    if (!graph) return;
    clearTimeout(hideTimer);
    if (hidden()) {
      glide(graph.out.gain, 0, 0.012);
      hideTimer = setTimeout(() => {
        if (g === graph && hidden()) void graph.ctx.suspend().catch(() => {});
      }, 60);
    } else {
      void graph.ctx.resume().catch(() => {});
      glide(graph.out.gain, 0.9, 0.05);
    }
  }

  function teardown() {
    generation++;
    const graph = g;
    if (!graph) return;
    clearTimeout(hideTimer);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
    glide(graph.out.gain, 0, 0.012);
    g = null;
    const close = () => {
      if (graph.ctx.state !== 'closed') void graph.ctx.close().catch(() => {});
    };
    if (graph.ctx.state === 'running') setTimeout(close, 80);
    else close();
  }

  async function enable(): Promise<boolean> {
    const Ctor = contextCtor();
    if (!Ctor) return false;
    const mine = generation;
    try {
      if (!g) {
        g = build(new Ctor());
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
      }
      const graph = g;
      // resume() and a silent blip must both happen inside the gesture (iOS)
      const resumed = graph.ctx.resume();
      const blip = graph.ctx.createBufferSource();
      blip.buffer = graph.ctx.createBuffer(1, 1, graph.ctx.sampleRate);
      blip.connect(graph.ctx.destination);
      blip.start(0);
      await resumed;
      if (mine !== generation || g !== graph) return false; // disabled while waiting
      if (graph.ctx.state !== 'running') throw new Error('audio blocked');
      glide(graph.out.gain, 0.9, 0.05);
      syncBed(graph);
      if (!settings.enabled) commit({ enabled: true }, false);
      return true;
    } catch {
      if (mine === generation) disable();
      return false;
    }
  }

  function disable() {
    teardown();
    if (settings.enabled) commit({ enabled: false }, false);
  }

  /** The graph, only while sound is actually on. */
  const live = () => (g && settings.enabled ? g : null);

  return {
    supported,
    isEnabled: () => settings.enabled,
    enable,
    disable,
    /** The same object until something changes (safe for useSyncExternalStore). */
    getSettings: (): AudioSettings => settings,
    setVolume(channel: Channel, v: number) {
      if (!CHANNELS.includes(channel) || !Number.isFinite(v)) return;
      commit({ [channel]: clamp(v, 0, 1) }, true);
      applyLevels();
    },
    setMuted(muted: boolean) {
      commit({ muted: !!muted }, true);
      applyLevels();
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    play(ev: SoundEvent, opts: PlayOptions = {}) {
      const graph = live();
      if (!graph || settings.muted || hidden()) return;
      const t = graph.ctx.currentTime;
      if (t - (graph.lastPlayed[ev] ?? -Infinity) < (COOLDOWN[ev] ?? 0.1)) return;
      const gain = unit(opts.gain, 1);
      if (gain === 0) return;
      graph.lastPlayed[ev] = t;
      prune(graph);
      sound(graph, ev, opts.value, { pan: clamp(num(opts.pan), -1, 1), gain, dest: graph.buses.effects });
    },
    cars(list: CarSound[]) {
      const graph = live();
      if (graph) driveCars(graph, list);
    },
    ambience(kind: AmbienceKind | null) {
      wantedBed = kind;
      const graph = live();
      if (graph) syncBed(graph);
    },
    train(state: TrainState | null) {
      const graph = live();
      if (graph) driveTrain(graph, state);
    },
    /** Call once per frame. dt is unused today: all timing follows the audio clock. */
    update(dt: number) {
      void dt;
      const graph = live();
      if (!graph || hidden()) return;
      const t = graph.ctx.currentTime;
      prune(graph);
      // the caller stopped feeding cars or the train (race over, scene changed): let them go quiet
      if (t - graph.carsAt > 0.25) graph.slots.forEach((s) => release(graph, s));
      if (graph.slots.length && graph.slots.every((s) => s.id === null && t - s.releasedAt > 2)) {
        graph.slots.forEach((s) => retire(graph, s, 0.02));
        graph.slots = [];
      }
      if (graph.train) {
        if (t - graph.trainAt > 0.25) driveTrain(graph, null);
        if (graph.train.releasedAt !== null && t - graph.train.releasedAt > 2) {
          retire(graph, graph.train, 0.05);
          graph.train = null;
        }
      }
      if (graph.bed && !settings.muted && t >= graph.bed.nextAt && graph.voices.length < MAX_VOICES / 2) detail(graph, graph.bed);
    },
    /** One-shot voices currently sounding or scheduled (never above MAX_VOICES). */
    activeVoices: () => g?.voices.length ?? 0,
    /** Close everything and drop listeners. A later enable() starts afresh. */
    dispose() {
      teardown();
      settings = Object.freeze({ ...settings, enabled: false });
      wantedBed = null;
      listeners.clear();
    },
  };
}

export type TownAudio = ReturnType<typeof createAudio>;
