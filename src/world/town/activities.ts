import { drawText, PAL, rng, textWidth } from '../px';

/**
 * In-world activities: fishing (at the dock) and the meadow race. Pure state machines + pixel UI
 * drawn in screen space (logical px). The engine feeds input and draws the world around them.
 */

// ---------------------------------------------------------------- fishing

export type Fish = { id: string; name: string; rarity: number; zone: number; speed: number };

/** Six species: rarer fish have a smaller sweet spot that moves faster. */
export const FISH: readonly Fish[] = [
  { id: 'minnow', name: 'Minnow', rarity: 0.34, zone: 0.34, speed: 0.6 },
  { id: 'perch', name: 'Perch', rarity: 0.26, zone: 0.3, speed: 0.8 },
  { id: 'trout', name: 'Trout', rarity: 0.18, zone: 0.26, speed: 1.0 },
  { id: 'koi', name: 'Koi', rarity: 0.12, zone: 0.22, speed: 1.2 },
  { id: 'moonfin', name: 'Moonfin', rarity: 0.07, zone: 0.18, speed: 1.45 },
  { id: 'dragonscale', name: 'Dragonscale carp', rarity: 0.03, zone: 0.15, speed: 1.7 },
];

export type FishingState =
  | { phase: 'cast'; t: number }
  | { phase: 'wait'; t: number; biteAt: number }
  | { phase: 'bite'; t: number }
  | { phase: 'reel'; t: number; fish: Fish; marker: number; mv: number; zone: number; progress: number }
  | { phase: 'result'; t: number; fish: Fish | null };

const R = rng(Date.now() % 100000);

function pickFish(): Fish {
  let r = R();
  for (const f of FISH) {
    if (r < f.rarity) return f;
    r -= f.rarity;
  }
  return FISH[0];
}

export function startFishing(): FishingState {
  return { phase: 'cast', t: 0 };
}

/**
 * Advance fishing. `hold` = action held (reel), `press` = action pressed this step (strike).
 * Returns the new state; a 'result' state lasts ~2.4 s and then the caller ends the activity.
 */
export function stepFishing(s: FishingState, dt: number, hold: boolean, press: boolean): FishingState {
  const t = s.t + dt;
  switch (s.phase) {
    case 'cast':
      return t > 0.7 ? { phase: 'wait', t: 0, biteAt: 1.4 + R() * 2.6 } : { ...s, t };
    case 'wait':
      if (press) return { phase: 'result', t: 0, fish: null }; // struck too early
      return t >= s.biteAt ? { phase: 'bite', t: 0 } : { ...s, t };
    case 'bite':
      if (press) {
        const fish = pickFish();
        return { phase: 'reel', t: 0, fish, marker: 0.5, mv: 0, zone: 0.5, progress: 0.3 };
      }
      return t > 0.85 ? { phase: 'result', t: 0, fish: null } : { ...s, t };
    case 'reel': {
      // The fish's sweet spot drifts; holding lifts the marker, releasing lets it sink.
      const zone = 0.5 + Math.sin(t * s.fish.speed * 1.7) * 0.32 + Math.sin(t * s.fish.speed * 3.1 + 1) * 0.08;
      const mv = Math.max(-1.2, Math.min(1.2, s.mv + (hold ? 2.6 : -2.2) * dt));
      let marker = s.marker + mv * dt;
      let nmv = mv;
      if (marker < 0) {
        marker = 0;
        nmv = 0;
      }
      if (marker > 1) {
        marker = 1;
        nmv = 0;
      }
      const inside = Math.abs(marker - zone) < s.fish.zone / 2;
      const progress = Math.max(0, Math.min(1, s.progress + (inside ? 0.38 : -0.24) * dt));
      if (progress >= 1) return { phase: 'result', t: 0, fish: s.fish };
      if (progress <= 0) return { phase: 'result', t: 0, fish: null };
      return { ...s, t, zone, marker, mv: nmv, progress };
    }
    case 'result':
      return { ...s, t };
  }
}

export function fishingLabel(s: FishingState): string {
  switch (s.phase) {
    case 'cast':
      return 'Casting...';
    case 'wait':
      return 'Waiting for a bite. Press E when the float dips.';
    case 'bite':
      return 'Bite! Press E now!';
    case 'reel':
      return 'Reeling: hold E to keep the marker in the green zone.';
    case 'result':
      return s.fish ? `You caught a ${s.fish.name}!` : 'It got away. Try again?';
  }
}

// ---------------------------------------------------------------- race

export type RaceState =
  | { phase: 'countdown'; t: number }
  | { phase: 'run'; t: number; next: number }
  | { phase: 'finish'; t: number; time: number; best: boolean };

export function startRace(): RaceState {
  return { phase: 'countdown', t: 0 };
}

/** `track` = [start, ...checkpoints]; the lap ends back at the start. */
export function stepRace(
  s: RaceState,
  dt: number,
  pos: { x: number; y: number },
  track: readonly { x: number; y: number }[],
  best: number | null,
): RaceState {
  const t = s.t + dt;
  if (s.phase === 'countdown') return t >= 3 ? { phase: 'run', t: 0, next: 1 } : { ...s, t };
  if (s.phase === 'run') {
    const target = track[s.next % track.length];
    if (Math.hypot(pos.x - target.x, pos.y - target.y) < 22) {
      if (s.next === track.length) {
        return { phase: 'finish', t: 0, time: t, best: best === null || t < best };
      }
      return { ...s, t, next: s.next + 1 };
    }
    return { ...s, t };
  }
  return { ...s, t };
}

export const fmtTime = (sec: number) => `${Math.floor(sec / 60)}:${(sec % 60).toFixed(2).padStart(5, '0')}`;

// ---------------------------------------------------------------- pixel UI (screen space, logical px)

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = PAL.K;
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = PAL.D;
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = PAL.i;
  ctx.fillRect(x, y, w, h);
}

function centered(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, ch: string) {
  drawText(ctx, text, Math.round(cx - textWidth(text.toUpperCase()) / 2), y, ch);
}

export function drawFishingUI(ctx: CanvasRenderingContext2D, s: FishingState, W: number, H: number) {
  const w = Math.min(W - 16, 150);
  const h = s.phase === 'reel' ? 34 : 22;
  const x = Math.round((W - w) / 2);
  const y = Math.min(30, Math.round(H * 0.14)); // top of the screen: the angler stays visible
  panel(ctx, x, y, w, h);
  const msg =
    s.phase === 'cast' ? 'CASTING...' : s.phase === 'wait' ? 'WAIT FOR THE BITE' : s.phase === 'bite' ? 'BITE! PRESS E' : s.phase === 'reel' ? 'HOLD E: KEEP IT IN THE ZONE' : s.fish ? `CAUGHT: ${s.fish.name}` : 'IT GOT AWAY';
  centered(ctx, msg, x + w / 2, y + 4, s.phase === 'bite' ? '3' : 'K');
  if (s.phase === 'reel') {
    const bx = x + 6;
    const bw = w - 12;
    const by = y + 13;
    ctx.fillStyle = PAL.b;
    ctx.fillRect(bx, by, bw, 7);
    const zw = Math.round(bw * s.fish.zone);
    ctx.fillStyle = PAL.G;
    ctx.fillRect(Math.round(bx + bw * s.zone - zw / 2), by, zw, 7);
    ctx.fillStyle = PAL.h;
    ctx.fillRect(Math.round(bx + bw * s.zone - zw / 2), by, zw, 1);
    ctx.fillStyle = PAL['5'];
    ctx.fillRect(Math.round(bx + bw * s.marker) - 1, by - 2, 3, 11);
    // progress
    ctx.fillStyle = PAL.n;
    ctx.fillRect(bx, by + 10, bw, 3);
    ctx.fillStyle = PAL.U;
    ctx.fillRect(bx, by + 10, Math.round(bw * s.progress), 3);
  } else if (s.phase !== 'result') {
    centered(ctx, 'ESC TO STOP', x + w / 2, y + 12, 'D');
  } else {
    centered(ctx, s.fish ? 'ADDED TO YOUR JOURNAL' : 'PRESS E TO CAST AGAIN', x + w / 2, y + 12, 'D');
  }
}

export function drawRaceUI(ctx: CanvasRenderingContext2D, s: RaceState, W: number, H: number, total: number, best: number | null) {
  if (s.phase === 'countdown') {
    const n = 3 - Math.floor(s.t);
    const w = 60;
    panel(ctx, Math.round((W - w) / 2), Math.round(H / 2 - 24), w, 22);
    centered(ctx, n > 0 ? `GET READY ${n}` : 'GO!', W / 2, Math.round(H / 2 - 17), n > 0 ? 'K' : '3');
    return;
  }
  const w = 108;
  const x = Math.round((W - w) / 2);
  panel(ctx, x, 6, w, 16);
  if (s.phase === 'run') {
    centered(ctx, `FLAG ${Math.min(s.next, total)}/${total}  ${fmtTime(s.t)}`, W / 2, 11, 'K');
  } else {
    centered(ctx, `${s.best ? 'NEW BEST! ' : 'FINISH '}${fmtTime(s.time)}`, W / 2, 11, s.best ? '3' : 'K');
    if (best !== null && !s.best) centered(ctx, `BEST ${fmtTime(best)}`, W / 2, 26, 'K');
  }
}
