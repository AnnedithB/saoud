'use client';

import { useEffect, useRef, useState } from 'react';
import type { TownAudio } from '@/world/audio';
import type { RaceStage, TownEngine } from '@/world/town/engine';
import type { GarageInfo, Hud, RaceResults, RaceSetup } from '@/world/town/karts';
import { ASSISTS, DIFFICULTIES, GRID_SIZES, clock, ordinal } from '@/world/town/karts';
import { drawKartPortrait, kartPalette, kartPortraitSize } from '@/world/town/kart-art';
import { TILE } from '@/world/town/map';
import './race-ui.css';

/**
 * The racing overlay: garage (course, kart, rivals), HUD (lights, lap, position, timing, route minimap), results
 * with the podium, and the ?racedebug panel. Everything is plain DOM so it can be tabbed, read and operated by
 * keyboard; the engine ignores Space / Enter / arrows while the focus is on one of these controls.
 */

type Props = { getEngine: () => TownEngine | null; stage: RaceStage | null; audio: TownAudio | null; touch: boolean };

const ui = (audio: TownAudio | null) => () => audio?.play('ui');

export function RaceOverlay({ getEngine, stage, audio, touch }: Props) {
  const eng = getEngine();
  if (!eng || !stage) return null;
  return (
    <div className="race-ui" data-stage={stage}>
      {stage === 'menu' ? <Garage eng={eng} audio={audio} /> : null}
      {stage === 'countdown' || stage === 'race' || stage === 'finish' ? <RaceHud eng={eng} touch={touch} /> : null}
      {stage === 'results' ? <Results eng={eng} audio={audio} /> : null}
    </div>
  );
}

// ---------------------------------------------------------------- shared bits

function Portrait({ id, scale = 2 }: { id: string; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = kartPortraitSize(scale);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    drawKartPortrait(ctx, id, 0, 0, scale);
  }, [id, scale]);
  return <canvas ref={ref} className="race-portrait" width={size.w} height={size.h} aria-hidden="true" />;
}

const STAT_NAMES: [keyof GarageInfo['karts'][number]['stats'], string][] = [
  ['speed', 'Speed'],
  ['accel', 'Pickup'],
  ['braking', 'Brakes'],
  ['grip', 'Grip'],
  ['drift', 'Drift'],
  ['weight', 'Weight'],
];

// ---------------------------------------------------------------- garage

function Garage({ eng, audio }: { eng: TownEngine; audio: TownAudio | null }) {
  const [info, setInfo] = useState<GarageInfo | null>(() => eng.race.garage());
  const root = useRef<HTMLElement>(null);
  const click = ui(audio);
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);
  if (!info) return null;
  const s = info.setup;
  const set = (patch: Partial<RaceSetup>) => {
    eng.race.setSetup(patch);
    setInfo(eng.race.garage());
    click();
  };
  const course = info.courses.find((c) => c.id === s.course) ?? info.courses[0];
  const trial = course.format === 'trial';
  const lapsOk = course.closed;
  const chosen = info.karts.find((k) => k.id === s.kart) ?? info.karts[0];
  return (
    <section ref={root} className="race-panel race-garage" role="dialog" aria-modal="false" aria-labelledby="race-garage-t" tabIndex={-1}>
      <header className="race-bar">
        <p className="race-eyebrow">Kart garage</p>
        <button type="button" className="race-btn race-btn-ghost" onClick={() => eng.stopActivity()}>
          LEAVE
        </button>
      </header>
      <div className="race-body">
        <h2 id="race-garage-t" className="race-title">
          Pick a course and a kart
        </h2>
        <p className="race-note">
          Career: {info.career.races} races, {info.career.wins} wins, {info.career.podiums} podiums, {info.career.coins} coins. Rivals learn from the way you drive, but they never cheat: every car has the same physics as yours.
        </p>

        <fieldset className="race-set">
          <legend>Course</legend>
          <div className="race-courses">
            {info.courses.map((c) => (
              <label key={c.id} className="race-card" data-on={c.id === s.course ? '1' : undefined}>
                <input type="radio" name="race-course" value={c.id} checked={c.id === s.course} onChange={() => set({ course: c.id })} />
                <span className="race-card-name">{c.name}</span>
                <span className="race-card-line">{c.blurb}</span>
                <span className="race-card-meta">
                  {c.closed && c.format !== 'trial' ? `${c.laps} laps` : c.format === 'trial' ? `${c.laps} laps, solo` : 'one run'} · {Math.round(c.lengthPx / TILE)} tiles
                  {c.shortcuts ? ` · ${c.shortcuts} shortcut${c.shortcuts > 1 ? 's' : ''}` : ''}
                </span>
                <span className="race-card-meta">{c.best ? `Best ${clock(c.best)}` : c.bestLap ? `Best lap ${clock(c.bestLap)}` : 'Not raced yet'}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="race-set">
          <legend>
            Kart: {chosen.name}
          </legend>
          <div className="race-karts">
            {info.karts.map((k) => (
              <label key={k.id} className="race-kart" data-on={k.id === s.kart ? '1' : undefined} data-locked={k.unlocked ? undefined : '1'}>
                <input type="radio" name="race-kart" value={k.id} disabled={!k.unlocked} checked={k.id === s.kart} onChange={() => set({ kart: k.id })} aria-describedby={`kart-${k.id}-d`} />
                <Portrait id={k.id} />
                <span className="race-kart-name">{k.name}</span>
                <span id={`kart-${k.id}-d`} className="race-kart-desc">
                  {k.unlocked ? k.blurb : `Locked. ${k.need}.`}
                </span>
                {k.unlocked ? (
                  <span className="race-stats" role="img" aria-label={STAT_NAMES.map(([key, label]) => `${label} ${k.stats[key]} of 10`).join(', ')}>
                    {STAT_NAMES.map(([key]) => (
                      <i key={key} style={{ width: `${k.stats[key] * 10}%` }} />
                    ))}
                  </span>
                ) : (
                  <span className="race-lock" aria-hidden="true">
                    LOCKED
                  </span>
                )}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="race-opts">
          <fieldset className="race-set race-inline" disabled={trial}>
            <legend>Rivals</legend>
            {DIFFICULTIES.map((d) => (
              <label key={d.id} className="race-pill" data-on={Math.abs(s.difficulty - d.value) < 0.01 ? '1' : undefined}>
                <input type="radio" name="race-diff" checked={Math.abs(s.difficulty - d.value) < 0.01} onChange={() => set({ difficulty: d.value })} />
                {d.label}
              </label>
            ))}
          </fieldset>
          <fieldset className="race-set race-inline">
            <legend>Steering assist</legend>
            {ASSISTS.map((d) => (
              <label key={d.id} className="race-pill" data-on={Math.abs(s.assist - d.value) < 0.01 ? '1' : undefined}>
                <input type="radio" name="race-assist" checked={Math.abs(s.assist - d.value) < 0.01} onChange={() => set({ assist: d.value })} />
                {d.label}
              </label>
            ))}
          </fieldset>
          <fieldset className="race-set race-inline">
            <legend>Controls</legend>
            <label className="race-pill" data-on={s.steering === 'screen' ? '1' : undefined}>
              <input type="radio" name="race-steer" checked={s.steering === 'screen'} onChange={() => set({ steering: 'screen' })} />
              Screen: arrows point where you go
            </label>
            <label className="race-pill" data-on={s.steering === 'car' ? '1' : undefined}>
              <input type="radio" name="race-steer" checked={s.steering === 'car'} onChange={() => set({ steering: 'car' })} />
              Car: left and right turn the wheel
            </label>
          </fieldset>
          <div className="race-set race-inline">
            <label className="race-field">
              Grid
              <select value={trial ? 1 : s.cars} disabled={trial} onChange={(e) => set({ cars: Number(e.target.value) })}>
                {trial ? <option value={1}>You alone</option> : null}
                {GRID_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n} cars
                  </option>
                ))}
              </select>
            </label>
            <label className="race-field">
              Laps
              <select value={lapsOk ? s.laps : 1} disabled={!lapsOk} onChange={(e) => set({ laps: Number(e.target.value) })}>
                {(lapsOk ? [1, 2, 3, 4, 5, 6] : [1]).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <p className="race-note">
          {s.steering === 'screen'
            ? 'Arrows or WASD: head toward that side of the screen (the kart holds the gas while you press). Space or Shift: drift, and release for a boost. Z, X or B: brake and reverse. R: back on the road. Esc: leave.'
            : 'Left and right steer, up is gas, down brakes. Space or Shift: drift, and release for a boost. R: back on the road. Esc: leave.'}
        </p>
        <div className="race-actions">
          <button
            type="button"
            className="race-btn race-btn-go"
            onClick={() => {
              click();
              eng.race.start();
            }}
          >
            START ENGINES
          </button>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- HUD

type Snap = {
  stage: Hud['stage'];
  lights: number;
  go: boolean;
  lap: number;
  laps: number;
  place: number;
  field: number;
  time: number;
  lapTime: number;
  bestLap: number;
  lastLap: number;
  kmh: number;
  speedFrac: number;
  boost: boolean;
  tier: number;
  charge: number;
  coins: number;
  wrongWay: boolean;
  gapAhead: number;
  gapBehind: number;
  nameAhead: string;
  nameBehind: string;
  ghostDelta: number | null;
  banner: string;
  rows: { id: number; name: string; kart: string; gap: number; player: boolean; finished: boolean }[];
  course: string;
  format: Hud['format'];
};

function snapOf(h: Hud): Snap {
  return {
    stage: h.stage,
    lights: h.lights,
    go: h.go,
    lap: h.lap,
    laps: h.laps,
    place: h.place,
    field: h.field,
    time: h.time,
    lapTime: h.lapTime,
    bestLap: h.bestLap,
    lastLap: h.lastLap,
    kmh: Math.round(h.speed * 1.5),
    speedFrac: h.speedFrac,
    boost: h.boost,
    tier: h.tier,
    charge: h.charge,
    coins: h.coins,
    wrongWay: h.wrongWay,
    gapAhead: h.gapAhead,
    gapBehind: h.gapBehind,
    nameAhead: h.nameAhead,
    nameBehind: h.nameBehind,
    ghostDelta: h.ghostDelta,
    banner: h.banner,
    rows: h.rows.map((r) => ({ id: r.id, name: r.name, kart: r.kart, gap: r.gap, player: r.player, finished: r.finished })),
    course: h.courseName,
    format: h.format,
  };
}

const gapText = (g: number) => (g > 0 ? `+${g.toFixed(1)}` : '');

function RaceHud({ eng, touch }: { eng: TownEngine; touch: boolean }) {
  const [s, setS] = useState<Snap | null>(null);
  const [say, setSay] = useState('');
  const seen = useRef(-1);
  // text and numbers: 8 times a second, never per frame
  useEffect(() => {
    const tick = () => {
      const h = eng.race.hud();
      if (!h) return;
      setS(snapOf(h));
      if (h.announceId !== seen.current) {
        seen.current = h.announceId;
        setSay(h.announce);
      }
    };
    tick();
    const id = window.setInterval(tick, 125);
    return () => window.clearInterval(id);
  }, [eng]);
  if (!s) return null;
  const countdown = s.stage === 'countdown';
  const ahead = s.ghostDelta;
  const me = s.rows.findIndex((r) => r.player);
  return (
    <>
      <p className="sr-only" role="status" aria-live="polite">
        {say}
      </p>
      <div className="race-top" aria-hidden="true">
        <div className="race-big">
          <span className="race-lap">{s.format === 'sprint' || s.laps === 1 ? s.course.toUpperCase() : `LAP ${s.lap}/${s.laps}`}</span>
          {s.field > 1 ? (
            <span className="race-pos">
              {ordinal(s.place)}
              <small>/{s.field}</small>
            </span>
          ) : null}
        </div>
        <div className="race-times">
          <span>{clock(s.time)}</span>
          <span className="race-lapt">LAP {clock(s.lapTime)}</span>
          {s.bestLap > 0 ? <span className="race-best">BEST {clock(s.bestLap)}</span> : null}
        </div>
        {ahead !== null ? (
          <div className="race-ghost" data-ahead={ahead >= 0 ? '1' : '0'}>
            GHOST {ahead >= 0 ? '-' : '+'}
            {Math.abs(ahead).toFixed(1)}
          </div>
        ) : null}
      </div>

      {countdown || s.go ? (
        <div className="race-lights" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <i key={i} data-on={s.go ? 'go' : i < s.lights ? 'red' : undefined} />
          ))}
        </div>
      ) : null}
      {s.banner ? (
        <div className="race-banner" aria-hidden="true">
          {s.banner}
        </div>
      ) : countdown ? (
        <div className="race-banner race-banner-soft" aria-hidden="true">
          {s.lights === 0 ? 'GET READY' : 'HOLD THE GAS'}
        </div>
      ) : null}
      {s.wrongWay ? (
        <div className="race-wrong" aria-hidden="true">
          WRONG WAY
        </div>
      ) : null}

      <ol className="race-tower" aria-hidden="true">
        {s.rows.map((r, i) =>
          Math.abs(i - me) <= 3 || i < 3 ? (
            <li key={r.id} data-me={r.player ? '1' : undefined} className={Math.abs(i - me) > 2 && i >= 3 ? 'race-far' : undefined}>
              <b>{i + 1}</b>
              <i style={{ background: kartPalette(r.kart).chip }} />
              <span>{r.name}</span>
              <em>{r.finished ? 'END' : gapText(r.gap)}</em>
            </li>
          ) : null,
        )}
      </ol>

      <RouteMap eng={eng} />

      <div className="race-gauge" aria-hidden="true">
        <div className="race-speed" data-boost={s.boost ? '1' : undefined}>
          <i style={{ width: `${Math.min(100, s.speedFrac * 100)}%` }} />
        </div>
        <span className="race-kmh">
          {s.kmh}
          <small> KM/H</small>
        </span>
        <span className="race-drift" data-tier={s.tier}>
          <i data-on={s.tier >= 1 ? '1' : undefined} />
          <i data-on={s.tier >= 2 ? '1' : undefined} />
          <i data-on={s.tier >= 3 ? '1' : undefined} />
        </span>
        <span className="race-coins">COINS {String(s.coins).padStart(2, '0')}</span>
      </div>
      {s.nameAhead || s.nameBehind ? (
        <div className="race-gaps" aria-hidden="true">
          {s.nameAhead ? (
            <span>
              {s.nameAhead} <b>{gapText(s.gapAhead) || '+0.0'}</b>
            </span>
          ) : null}
          {s.nameBehind ? (
            <span>
              {s.nameBehind} <b>-{s.gapBehind.toFixed(1)}</b>
            </span>
          ) : null}
        </div>
      ) : null}
      {!touch ? (
        <button
          type="button"
          className="race-btn race-btn-ghost race-reset"
          onClick={(e) => {
            // a click hands the keyboard straight back to the game
            e.currentTarget.blur();
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r' }));
            window.setTimeout(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'r' })), 120);
          }}
        >
          R: BACK ON ROAD
        </button>
      ) : null}
    </>
  );
}

/** The route as a drawn line with a dot per car. Redrawn 15 times a second from the engine's own numbers. */
function RouteMap({ eng }: { eng: TownEngine }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const out = eng.race.outline();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < out.length; i += 2) {
      if (Number.isNaN(out[i])) continue;
      x0 = Math.min(x0, out[i]); x1 = Math.max(x1, out[i]); y0 = Math.min(y0, out[i + 1]); y1 = Math.max(y1, out[i + 1]);
    }
    if (!Number.isFinite(x0)) return;
    const W = cv.width;
    const H = cv.height;
    const pad = 8;
    const k = Math.min((W - pad * 2) / Math.max(1, x1 - x0), (H - pad * 2) / Math.max(1, y1 - y0));
    const ox = (W - (x1 - x0) * k) / 2 - x0 * k;
    const oy = (H - (y1 - y0) * k) / 2 - y0 * k;
    const base = document.createElement('canvas');
    base.width = W;
    base.height = H;
    const b = base.getContext('2d')!;
    b.lineJoin = 'round';
    b.lineCap = 'round';
    const trace = () => {
      b.beginPath();
      let pen = false;
      for (let i = 0; i < out.length; i += 2) {
        if (Number.isNaN(out[i])) {
          pen = false;
          continue;
        }
        const px = out[i] * k + ox;
        const py = out[i + 1] * k + oy;
        if (pen) b.lineTo(px, py);
        else b.moveTo(px, py);
        pen = true;
      }
      b.stroke();
    };
    b.strokeStyle = '#2b1d14';
    b.lineWidth = 6;
    trace();
    b.strokeStyle = '#f6e8c6';
    b.lineWidth = 3;
    trace();
    const colors = new Map<number, string>();
    let last = 0;
    let raf = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 66) return;
      last = now;
      const h = eng.race.hud();
      if (!h) return;
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(base, 0, 0);
      for (let i = h.count - 1; i >= 0; i--) {
        const me = h.rows.find((r) => r.id === i)?.player;
        if (!colors.has(i)) {
          const row = h.rows.find((r) => r.id === i);
          colors.set(i, row ? kartPalette(row.kart).chip : '#fff7e2');
        }
        const px = h.pos[i * 2] * k + ox;
        const py = h.pos[i * 2 + 1] * k + oy;
        const r = me ? 4.5 : 3;
        ctx.fillStyle = me ? '#fff7e2' : '#2b1d14';
        ctx.fillRect(Math.round(px - r - 1), Math.round(py - r - 1), r * 2 + 2, r * 2 + 2);
        ctx.fillStyle = me ? '#f2c230' : (colors.get(i) as string);
        ctx.fillRect(Math.round(px - r), Math.round(py - r), r * 2, r * 2);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [eng]);
  return <canvas ref={ref} className="race-map" width={168} height={120} aria-hidden="true" />;
}

// ---------------------------------------------------------------- results

function Results({ eng, audio }: { eng: TownEngine; audio: TownAudio | null }) {
  const [r] = useState<RaceResults | null>(() => eng.race.results());
  const root = useRef<HTMLElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  const click = ui(audio);
  useEffect(() => {
    again.current?.focus({ preventScroll: true });
  }, []);
  if (!r) return null;
  const solo = r.rows.length === 1;
  const title = solo ? 'Time trial' : r.me.place === 1 ? 'You win!' : `${ordinal(r.me.place)} place`;
  const podium = r.rows.slice(0, 3);
  const order = podium.length === 3 ? [1, 0, 2] : podium.map((_, i) => i);
  return (
    <section ref={root} className="race-panel race-results" role="dialog" aria-modal="false" aria-labelledby="race-res-t">
      <header className="race-bar">
        <p className="race-eyebrow">{r.course}</p>
      </header>
      <div className="race-body">
        <p className="sr-only" role="status" aria-live="polite">
          {`${title}. ${r.course}. Time ${clock(r.me.time)}.${r.newKarts.length ? ` New kart unlocked: ${r.newKarts.map((k) => k.name).join(', ')}.` : ''}`}
        </p>
        <h2 id="race-res-t" className="race-title">
          {title}
        </h2>
        {!solo ? (
          <ol className="race-podium" aria-label="Podium">
            {order.map((i) => {
              const row = podium[i];
              return (
                <li key={row.id} data-place={row.place} data-me={row.player ? '1' : undefined}>
                  <Portrait id={row.kart} />
                  <strong>{row.name}</strong>
                  <span>{clock(row.time)}</span>
                  <b>{row.place}</b>
                </li>
              );
            })}
          </ol>
        ) : null}
        <p className="race-facts">
          <span>Time {clock(r.me.time)}</span>
          {r.me.bestLap != null ? <span>Best lap {clock(r.me.bestLap)}</span> : null}
          <span>Coins {r.coins}</span>
          {r.commit?.record ? <strong>New best time!</strong> : null}
          {r.commit?.lapRecord ? <strong>New best lap!</strong> : null}
        </p>
        {r.newKarts.length ? <p className="race-unlock">New kart unlocked: {r.newKarts.map((k) => k.name).join(', ')}. Find it in the garage.</p> : null}
        <table className="race-table">
          <caption className="sr-only">Final classification</caption>
          <thead>
            <tr>
              <th scope="col">Pos</th>
              <th scope="col">Driver</th>
              <th scope="col">Kart</th>
              <th scope="col">Time</th>
              <th scope="col">Gap</th>
            </tr>
          </thead>
          <tbody>
            {r.rows.map((row) => (
              <tr key={row.id} data-me={row.player ? '1' : undefined}>
                <th scope="row">{row.place}</th>
                <td>
                  {row.name}
                  {row.player ? ' (you)' : ''}
                </td>
                <td>{kartName(row.kart)}</td>
                <td>
                  {row.estimated ? '~' : ''}
                  {clock(row.time)}
                </td>
                <td>{row.place === 1 ? '' : `+${row.gap.toFixed(1)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="race-learn">
          Rivals have learned from {r.learnedRaces} race{r.learnedRaces === 1 ? '' : 's'} on this course
          {r.learnedSections > 0 ? `, and picked up ${r.learnedSections} new line${r.learnedSections === 1 ? '' : 's'} from you this time` : ''}.
        </p>
        <div className="race-actions">
          <button
            ref={again}
            type="button"
            className="race-btn race-btn-go"
            onClick={() => {
              click();
              eng.race.again();
            }}
          >
            RACE AGAIN
          </button>
          <button
            type="button"
            className="race-btn"
            onClick={() => {
              click();
              eng.race.toMenu();
            }}
          >
            GARAGE
          </button>
          <button type="button" className="race-btn race-btn-ghost" onClick={() => eng.stopActivity()}>
            LEAVE
          </button>
        </div>
      </div>
    </section>
  );
}

function kartName(id: string) {
  return id.replace(/(^|-)([a-z])/g, (_, a: string, b: string) => `${a ? ' ' : ''}${b.toUpperCase()}`);
}

// ---------------------------------------------------------------- ?racedebug

/** An inspectable view of what the rivals know. Opened with ?racedebug; polls once a second while open. */
export function RaceDebugPanel({ getEngine }: { getEngine: () => TownEngine | null }) {
  const [open, setOpen] = useState(true);
  const [d, setD] = useState<ReturnType<TownEngine['race']['debug']> | null>(null);
  useEffect(() => {
    if (!open) return;
    const tick = () => {
      try {
        setD(getEngine()?.race.debug() ?? null);
      } catch {
        setD(null);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [open, getEngine]);
  return (
    <aside className="race-debug" aria-label="Racing debug">
      <button type="button" className="race-btn race-btn-ghost" aria-expanded={open} onClick={(e) => { setOpen(!open); e.currentTarget.blur(); }}>
        RACE DEBUG
      </button>
      {open && d ? (
        <div className="race-debug-body">
          <p>
            Career: {d.profile.career.races} races, {d.profile.career.wins} wins, {d.profile.career.podiums} podiums, {d.profile.career.coins} coins · kart {d.profile.kart} · {d.profile.bytes} bytes saved
          </p>
          <table>
            <thead>
              <tr>
                <th>Route</th>
                <th>Races</th>
                <th>Learned</th>
                <th>Weight</th>
                <th>Mistakes</th>
                <th>Shortcuts</th>
              </tr>
            </thead>
            <tbody>
              {d.profile.routes.map((r) => (
                <tr key={r.key} data-now={r.key === d.track ? '1' : undefined}>
                  <td>{r.key}</td>
                  <td>{r.races}</td>
                  <td>
                    {r.learned}/{r.sections}
                  </td>
                  <td>{r.meanWeight.toFixed(2)}</td>
                  <td>{(r.mistakeRate * 100).toFixed(0)}%</td>
                  <td>{r.branches.map((b) => `${b.preference.toFixed(2)}@${b.weight.toFixed(2)}`).join(' ') || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {d.drivers.length ? (
            <table>
              <thead>
                <tr>
                  <th>Rival</th>
                  <th>Kart</th>
                  <th>Skill</th>
                  <th>Aggr</th>
                  <th>Risk</th>
                  <th>Drift</th>
                  <th>Cut</th>
                  <th>Steady</th>
                  <th>Uses</th>
                  <th>Lines</th>
                </tr>
              </thead>
              <tbody>
                {d.drivers.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td>{r.kart}</td>
                    <td>{r.difficulty.toFixed(2)}</td>
                    <td>{r.aggression.toFixed(2)}</td>
                    <td>{r.risk.toFixed(2)}</td>
                    <td>{r.drift.toFixed(2)}</td>
                    <td>{r.shortcut.toFixed(2)}</td>
                    <td>{r.consistency.toFixed(2)}</td>
                    <td>{r.adapt.toFixed(2)}</td>
                    <td>{r.learnedSections}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>No race in progress.</p>
          )}
          <p>
            Fairness: assist {d.assist.toFixed(2)} for everyone · player top {d.fairness.player.top.toFixed(0)} px/s
            {d.fairness.maxAi ? ` · fastest rival kart ${d.fairness.maxAi.top.toFixed(0)} px/s (a garage kart, never boosted for catch-up)` : ''} · no rubber-banding.
          </p>
          <button
            type="button"
            className="race-btn race-btn-ghost"
            onClick={(e) => {
              getEngine()?.race.forgetLearning();
              setD(getEngine()?.race.debug() ?? null);
              e.currentTarget.blur();
            }}
          >
            FORGET WHAT THE RIVALS LEARNED
          </button>
        </div>
      ) : null}
    </aside>
  );
}
