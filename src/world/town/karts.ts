import { drawText, PAL, textWidth } from '../px';
import {
  LAPS,
  MAX,
  GO_SHOW,
  placeOf,
  startRace,
  stepRace,
  timeScale as raceTimeScale,
  type PlayerInput,
  type Race,
  type Racer,
  type Track,
} from './kart-physics';
import { P, bakeKarts, circuitTrack, clearSkid, drawCoin, drawConfetti, drawPad, drawSkid, drawSpeedLines, emit, fxRand, kartSprite, newFx, newSkid, skidMark, stepFx, drawFx, type Fx, type Skid } from './kart-art';

/**
 * Kart racing at the south-west circuit: the player against three AI karts, 2 laps.
 * The vehicle model, gates, AI and standings are in kart-physics.ts (pure, tested); this file wires them to the
 * world: render interpolation, effects, camera look-ahead and the pixel HUD / results panel.
 */

export { LAPS };
export const ordinal = (n: number) => `${n}${n === 1 ? 'ST' : n === 2 ? 'ND' : n === 3 ? 'RD' : 'TH'}`;

const COLORS: [string, string][] = [
  ['4', 'M'], // player: red with a white helmet (matches the hero's cape)
  ['U', '6'],
  ['5', 'k'],
  ['X', 'i'],
];

export const kartTrack = (): Track => circuitTrack();

export type KartResult = { place: number; time: number; bestLap: number | null; coins: number; record: boolean; lapRecord: boolean };

type Item = { y: number; draw: (ctx: CanvasRenderingContext2D, cx: number, cy: number, t: number) => void };

export type KartState = {
  race: Race;
  fx: Fx;
  skid: Skid;
  /** previous-step snapshot (render interpolation) */
  px: number[];
  py: number[];
  ph: number[];
  /** smoothed camera look-ahead (px) */
  look: { x: number; y: number };
  shake: number;
  items: Item[];
  snap: (v: number) => number;
  reduced: boolean;
  result: KartResult | null;
  confettiDone: boolean;
  /** screen-space size of the last drawn frame (confetti emitter) */
  vw: number;
  vh: number;
  sparkAcc: number;
  /** distance rolled by each kart (wheel animation) */
  odo: number[];
  lastLights: number;
};

export function startKarts(seed = 1, reduced = false): KartState {
  const track = kartTrack();
  const race = startRace(track, seed, LAPS);
  const s: KartState = {
    race,
    fx: newFx(),
    skid: newSkid(track),
    px: race.racers.map((r) => r.car.x),
    py: race.racers.map((r) => r.car.y),
    ph: race.racers.map((r) => r.car.h),
    look: { x: 0, y: 0 },
    shake: 0,
    items: [],
    snap: (v) => v,
    reduced,
    result: null,
    confettiDone: false,
    vw: 360,
    vh: 225,
    sparkAcc: 0,
    odo: [0, 0, 0, 0],
    lastLights: 0,
  };
  clearSkid(s.skid);
  bakeKarts();
  s.items = race.racers.map((r) => ({
    y: 0,
    draw: (ctx, cx, cy) => drawKart(ctx, s, r, cx, cy),
  }));
  return s;
}

export const placeOfPlayer = (s: KartState) => placeOf(s.race);
export const isFinished = (s: KartState) => s.race.phase === 'finish' || s.race.phase === 'results';
export const timeScale = (s: KartState) => raceTimeScale(s.race);

function rearWheels(r: Racer, off: number, out: number[]) {
  const c = r.car;
  const fx = Math.cos(c.h);
  const fy = Math.sin(c.h);
  const bx = c.x - fx * 6;
  const by = c.y - fy * 6;
  out[0] = bx - fy * off;
  out[1] = by + fx * off;
  out[2] = bx + fy * off;
  out[3] = by - fx * off;
}
const wheel = [0, 0, 0, 0];

/** Advance one fixed step. Returns the race's event list for this step (valid until the next step). */
export function stepKarts(s: KartState, dt: number, input: PlayerInput) {
  const race = s.race;
  for (let i = 0; i < race.racers.length; i++) {
    const c = race.racers[i].car;
    s.px[i] = c.x;
    s.py[i] = c.y;
    s.ph[i] = c.h;
  }
  stepRace(race, dt, input);
  const sdt = dt * timeScale(s);
  for (const r of race.racers) s.odo[r.id] += Math.abs(r.car.vf) * sdt;
  const fx = s.fx;
  stepFx(fx, dt);

  // ---- effects per kart
  for (const r of race.racers) {
    const c = r.car;
    const sp = Math.hypot(c.vx, c.vy);
    const cosH = Math.cos(c.h);
    const sinH = Math.sin(c.h);
    rearWheels(r, 4.5, wheel);
    const inp = r.input;
    // skid marks: sliding sideways, drifting or braking hard on asphalt
    const sliding = c.grass < 0.3 && sp > 40 && (Math.abs(c.vl) > 26 || c.drifting !== 0 || (inp.brake > 0.5 && c.vf > 70));
    if (sliding) {
      skidMark(s.skid, wheel[0], wheel[1], 0.32);
      skidMark(s.skid, wheel[2], wheel[3], 0.32);
    }
    // dust off the asphalt (ochre)
    if (c.grass > 0.3 && sp > 30 && fxRand(fx) < sdt * (c.sand ? 70 : 45)) {
      const k = fxRand(fx) < 0.5 ? 0 : 2;
      emit(fx, P.Dust, wheel[k] + (fxRand(fx) - 0.5) * 3, wheel[k + 1] + (fxRand(fx) - 0.5) * 3, -c.vx * 0.15 + (fxRand(fx) - 0.5) * 16, -c.vy * 0.15 + (fxRand(fx) - 0.5) * 16, 0.5 + fxRand(fx) * 0.3);
    }
    // drift smoke + charge sparks at the rear wheels
    if (c.drifting !== 0) {
      if (c.driftLevel === 0 && fxRand(fx) < sdt * 22) emit(fx, P.Smoke, wheel[0], wheel[1], -c.vx * 0.1, -c.vy * 0.1 - 4, 0.45);
      else if (c.driftLevel > 0 && fxRand(fx) < sdt * 80) {
        const k = fxRand(fx) < 0.5 ? 0 : 2;
        emit(fx, c.driftLevel === 2 ? P.SparkEmber : P.SparkTeal, wheel[k], wheel[k + 1], -cosH * 25 + (fxRand(fx) - 0.5) * 50, -sinH * 25 + (fxRand(fx) - 0.5) * 50 - 18, 0.28 + fxRand(fx) * 0.15);
      }
    }
    // boost flame from the exhaust
    if (c.boostT > 0 && fxRand(fx) < sdt * 110) {
      emit(fx, P.Flame, c.x - cosH * 9 + (fxRand(fx) - 0.5) * 2, c.y - sinH * 9 + (fxRand(fx) - 0.5) * 2, -cosH * 55 + (fxRand(fx) - 0.5) * 12, -sinH * 55 + (fxRand(fx) - 0.5) * 12, 0.22);
    }
  }
  // ---- events
  const pl = race.racers[0];
  for (const e of race.events) {
    if (e.type === 'wall') {
      const c = race.racers[e.id].car;
      for (let k = 0; k < 4; k++) emit(fx, P.SparkEmber, c.x, c.y, (fxRand(fx) - 0.5) * 90, (fxRand(fx) - 0.5) * 90 - 10, 0.25);
      if (e.id === 0 && !s.reduced) s.shake = Math.max(s.shake, Math.min(2, (e.a ?? 0) / 60));
    } else if (e.type === 'coin') {
      const c = pl.car;
      for (let k = 0; k < 3; k++) emit(fx, P.Glint, c.x + (fxRand(fx) - 0.5) * 8, c.y - 6 + (fxRand(fx) - 0.5) * 4, 0, 0, 0.45);
    } else if (e.type === 'finish' && e.id === 0 && !s.confettiDone) {
      s.confettiDone = true;
      for (let k = 0; k < 90; k++) emit(fx, P.Confetti, fxRand(fx) * s.vw, -4 - fxRand(fx) * 40, (fxRand(fx) - 0.5) * 50, 20 + fxRand(fx) * 40, 2.6 + fxRand(fx) * 1.4, k);
    }
  }
  // ---- camera: velocity look-ahead (0.35 s, max 48 px) damped, and a short shake that fades quickly
  const c = pl.car;
  let lx = c.vx * 0.35;
  let ly = c.vy * 0.35;
  const m = Math.hypot(lx, ly);
  if (m > 48) {
    lx = (lx / m) * 48;
    ly = (ly / m) * 48;
  }
  const k = 1 - Math.exp(-3 * dt);
  s.look.x += (lx - s.look.x) * k;
  s.look.y += (ly - s.look.y) * k;
  s.shake *= Math.exp(-14 * dt);
  if (s.shake < 0.05) s.shake = 0;
  return race.events;
}

/** Camera shake offset in whole logical pixels (0 under reduced motion). */
export function shakeOffset(s: KartState, t: number) {
  if (s.reduced || s.shake < 0.5) return 0;
  return Math.round(s.shake) * (Math.floor(t * 40) % 2 ? 1 : -1);
}

export function kartResult(s: KartState, prevBest: number | null, prevBestLap: number | null): KartResult {
  const p = s.race.racers[0];
  const time = p.done ?? s.race.time;
  const r: KartResult = {
    place: p.place || placeOf(s.race),
    time,
    bestLap: p.bestLap,
    coins: p.coins,
    record: prevBest == null || time < prevBest,
    lapRecord: p.bestLap !== null && (prevBestLap == null || p.bestLap < prevBestLap),
  };
  s.result = r;
  return r;
}

// ---------------------------------------------------------------- world drawing

function lerpAngle(a: number, b: number, t: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

let drawAlpha = 0;

function drawKart(ctx: CanvasRenderingContext2D, s: KartState, r: Racer, cx: number, cy: number) {
  const i = r.id;
  const c = r.car;
  const kx = s.px[i] + (c.x - s.px[i]) * drawAlpha;
  const ky = s.py[i] + (c.y - s.py[i]) * drawAlpha;
  const h = lerpAngle(s.ph[i], c.h, drawAlpha);
  const snap = s.snap;
  const a = kartSprite(i, h, c.steer, Math.floor(s.odo[i] / 3));
  ctx.drawImage(a.sprite.canvas, snap(kx - a.ax - cx), snap(ky - a.ay - cy));
}

/** The kart drawables for this frame (reused objects; the engine y-sorts them with the rest of the world). */
export function kartItems(s: KartState, alpha: number, snap: (v: number) => number, out: Item[]) {
  drawAlpha = alpha;
  s.snap = snap;
  for (let i = 0; i < s.items.length; i++) {
    const r = s.race.racers[i];
    s.items[i].y = s.py[i] + (r.car.y - s.py[i]) * alpha;
    out.push(s.items[i]);
  }
}

/** Skid marks: a decal over the asphalt, under everything else. */
export function drawKartGround(ctx: CanvasRenderingContext2D, s: KartState, cx: number, cy: number, vw: number, vh: number, t: number) {
  drawSkid(ctx, s.skid, cx, cy, vw, vh);
  for (const p of s.race.pads) if (p.x > cx - 16 && p.x < cx + vw + 16 && p.y > cy - 16 && p.y < cy + vh + 16) drawPad(ctx, Math.round(p.x - cx), Math.round(p.y - cy), p.h, t, s.reduced);
  const got = s.race.coinGot;
  s.race.coins.forEach((k, i) => {
    if (got[i] || k.x < cx - 8 || k.x > cx + vw + 8 || k.y < cy - 12 || k.y > cy + vh + 8) return;
    drawCoin(ctx, Math.round(k.x - cx), Math.round(k.y - cy), t, s.reduced);
  });
}

/** Particles and (above 0.9 of top speed) speed lines, after the y-sorted world. */
export function drawKartFx(ctx: CanvasRenderingContext2D, s: KartState, cx: number, cy: number, t: number) {
  drawFx(ctx, s.fx, cx, cy);
  const pl = s.race.racers[0].car;
  const sp = Math.hypot(pl.vx, pl.vy);
  if (!s.reduced && sp > MAX * 0.9 && s.race.phase !== 'results') {
    const x = s.px[0] + (pl.x - s.px[0]) * drawAlpha;
    const y = s.py[0] + (pl.y - s.py[0]) * drawAlpha;
    drawSpeedLines(ctx, Math.round(x - cx), Math.round(y - cy), pl.h, t, Math.min(1, (sp - MAX * 0.9) / (MAX * 0.2)));
  }
}

// ---------------------------------------------------------------- UI (screen space)

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill = 'i') {
  ctx.fillStyle = PAL.K;
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = PAL.D;
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = PAL[fill];
  ctx.fillRect(x, y, w, h);
}
const centered = (ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, ch: string) =>
  drawText(ctx, text, Math.round(cx - textWidth(text.toUpperCase()) / 2), y, ch);
export const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** Results buttons in logical px (also used by the engine for taps and clicks). */
export function kartButtons(W: number, H: number) {
  const w = 58;
  const h = 13;
  const y = Math.round(H / 2 + 38);
  const gap = 6;
  const x0 = Math.round(W / 2 - w - gap / 2);
  return { again: { x: x0, y, w, h }, leave: { x: x0 + w + gap, y, w, h } };
}

function button(ctx: CanvasRenderingContext2D, b: { x: number; y: number; w: number; h: number }, label: string, hot: boolean) {
  panel(ctx, b.x, b.y, b.w, b.h, hot ? '6' : 'I');
  centered(ctx, label, b.x + b.w / 2, b.y + 4, 'K');
}

function lights(ctx: CanvasRenderingContext2D, W: number, y: number, lit: number, green: boolean) {
  const w = 38;
  const x = Math.round(W / 2 - w / 2);
  panel(ctx, x, y, w, 13, 'k');
  for (let i = 0; i < 3; i++) {
    const on = green || i < lit;
    const lx = x + 4 + i * 11;
    ctx.fillStyle = PAL.K;
    ctx.fillRect(lx - 1, y + 2, 9, 9);
    ctx.fillStyle = on ? (green ? PAL.U : PAL['4']) : PAL.d;
    ctx.fillRect(lx, y + 3, 7, 7);
    if (on) {
      ctx.fillStyle = green ? PAL.V : PAL.r;
      ctx.fillRect(lx + 1, y + 4, 2, 2);
    }
  }
}

function flag(ctx: CanvasRenderingContext2D, W: number, t: number) {
  const sq = 5;
  for (let col = 0; col * sq < W + sq; col++)
    for (let row = 0; row < 2; row++) {
      const wave = Math.round(Math.sin(t * 6 + col * 0.5) * 1.5);
      ctx.fillStyle = (col + row) % 2 ? PAL.K : PAL.I;
      ctx.fillRect(col * sq, row * sq + wave, sq, sq);
    }
  ctx.fillStyle = PAL.K;
  ctx.fillRect(0, 2 * sq + 1, W, 1);
}

/** Art pixels the race panels are pushed down so the page's HUD buttons do not cover them. */
const HUD_TOP = 13;

export function drawKartUI(ctx: CanvasRenderingContext2D, s: KartState, W: number, H: number, t: number, bestRecord: number | null) {
  s.vw = W;
  s.vh = H;
  const race = s.race;
  const pl = race.racers[0];
  const phase = race.phase;
  // Narrow (portrait) screens: the race panel drops below the coin and standings panels.
  const dy = W < 280 ? 36 : 0;
  if (phase === 'finish' || phase === 'results') flag(ctx, W, t); // under the panels
  // The page's own HUD buttons (map, journal, portfolio) and the place chip sit over the top edge of
  // the canvas, so the race panels start below them.
  ctx.save();
  ctx.translate(0, HUD_TOP);
  if (phase === 'countdown') {
    lights(ctx, W, 24 + dy, race.lights, false);
    centered(ctx, race.lights === 0 ? 'GET READY' : 'HOLD ON...', W / 2, 42 + dy, 'K');
  } else if (phase === 'race' && race.t < GO_SHOW) {
    lights(ctx, W, 24 + dy, 3, true);
    panel(ctx, Math.round(W / 2 - 17), 40 + dy, 34, 12, '3');
    centered(ctx, 'GO!', W / 2, 44 + dy, 'I');
  }
  // ---- race panel
  const pw = 128;
  const px = Math.round((W - pw) / 2);
  const ry = 5 + dy;
  panel(ctx, px, ry, pw, 15);
  const lap = Math.min(race.laps, pl.lap + 1);
  const pos = ordinal(placeOf(race));
  drawText(ctx, `LAP ${lap}/${race.laps}`, px + 4, ry + 3, 'K');
  drawText(ctx, `${pos}/4`, px + pw - 4 - textWidth(`${pos}/4`), ry + 3, '3');
  drawText(ctx, clock(Math.max(0, race.time)), px + 4, ry + 9, 'D');
  if (pl.bestLap !== null) {
    const bl = `BEST ${clock(pl.bestLap)}`;
    drawText(ctx, bl, px + pw - 4 - textWidth(bl), ry + 9, 'D');
  }
  // ---- standings (right) and coins (left)
  const rx = W - 52;
  panel(ctx, rx, 5, 46, 4 + race.standings.length * 7);
  race.standings.forEach((id, i) => {
    const y = 8 + i * 7;
    ctx.fillStyle = PAL.K;
    ctx.fillRect(rx + 3, y, 5, 5);
    ctx.fillStyle = PAL[COLORS[id][0]];
    ctx.fillRect(rx + 4, y + 1, 3, 3);
    drawText(ctx, `${i + 1} ${race.racers[id].name}`, rx + 11, y, id === 0 ? '3' : 'K');
  });
  panel(ctx, 6, 5, 34, 11);
  ctx.fillStyle = PAL.K;
  ctx.fillRect(9, 8, 6, 6);
  ctx.fillStyle = PAL['5'];
  ctx.fillRect(10, 9, 4, 4);
  ctx.fillStyle = PAL['6'];
  ctx.fillRect(10, 9, 2, 2);
  drawText(ctx, String(pl.coins).padStart(2, '0'), 19, 8, 'K');
  if (pl.wrongWay && phase === 'race' && Math.floor(t * 3) % 2 === 0) {
    panel(ctx, Math.round(W / 2 - 25), 24 + dy, 50, 11, '3');
    centered(ctx, 'WRONG WAY', W / 2, 27 + dy, 'I');
  }
  if (pl.startBoosted && phase === 'race' && race.t > GO_SHOW - 0.3 && race.t < 1.6) centered(ctx, 'GOOD START!', W / 2, 44 + dy, 'I');
  // ---- finish: flag, confetti, results
  if (phase === 'finish') {
    panel(ctx, Math.round(W / 2 - 28), 24 + dy, 56, 12, '6');
    centered(ctx, 'FINISH!', W / 2, 28 + dy, '3');
  }
  ctx.restore();
  if (phase === 'finish' || phase === 'results') drawConfetti(ctx, s.fx);
  if (phase === 'results' && s.result) {
    const r = s.result;
    const rw = 132;
    const rh = 80;
    const x = Math.round((W - rw) / 2);
    const y = Math.round(H / 2 - rh / 2 - 8);
    panel(ctx, x, y, rw, rh);
    centered(ctx, r.place === 1 ? 'YOU WIN!' : `${ordinal(r.place)} PLACE`, W / 2, y + 5, r.place === 1 ? '3' : 'K');
    ctx.fillStyle = PAL.t;
    ctx.fillRect(x + 8, y + 12, rw - 16, 1);
    drawText(ctx, 'TIME', x + 8, y + 17, 'D');
    const tm = clock(r.time);
    drawText(ctx, tm, x + rw - 8 - textWidth(tm), y + 17, 'K');
    if (r.record) drawText(ctx, 'NEW BEST!', x + 8, y + 24, '3');
    else if (bestRecord !== null) {
      drawText(ctx, 'BEST', x + 8, y + 24, 'D');
      const b = clock(bestRecord);
      drawText(ctx, b, x + rw - 8 - textWidth(b), y + 24, 'K');
    }
    if (r.bestLap !== null) {
      drawText(ctx, r.lapRecord ? 'BEST LAP!' : 'BEST LAP', x + 8, y + 31, r.lapRecord ? '3' : 'D');
      const b = clock(r.bestLap);
      drawText(ctx, b, x + rw - 8 - textWidth(b), y + 31, 'K');
    }
    drawText(ctx, 'COINS', x + 8, y + 38, 'D');
    const cn = `+${r.coins}`;
    drawText(ctx, cn, x + rw - 8 - textWidth(cn), y + 38, 'K');
    // final standings
    race.standings.forEach((id, i) => {
      const k = race.racers[id];
      const yy = y + 47 + i * 6;
      ctx.fillStyle = PAL[COLORS[id][0]];
      ctx.fillRect(x + 8, yy, 3, 4);
      drawText(ctx, `${i + 1} ${k.name}`, x + 14, yy, id === 0 ? '3' : 'K');
      const tt = k.done !== null ? clock(k.done) : '...';
      drawText(ctx, tt, x + rw - 8 - textWidth(tt), yy, 'D');
    });
    const b = kartButtons(W, H);
    button(ctx, b.again, 'RACE AGAIN', true);
    button(ctx, b.leave, 'LEAVE', false);
  }
}
