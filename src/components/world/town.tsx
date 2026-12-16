'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { quote } from '@/content/profile';
import { nastaliq } from '@/fonts/script';
import { FISH } from '@/world/town/activities';
import { isTransitioning, markWorldReady, onceIdle, registerWorldProbe, subscribe as subscribeRift } from '@/components/rift/rift-store';
import { createTown, type RaceStage, type TownEngine } from '@/world/town/engine';
import { createAudio } from '@/world/audio';
import { AudioPanel } from './audio-panel';
import { ImpactFrame } from './impact-frame';
import { KartControls } from './kart-ui';
import { RaceDebugPanel, RaceOverlay } from './race-ui';
import { LOCATIONS, TH, TILE, TW, type Group } from '@/world/town/map';
import { POIS } from '@/world/town/pois';
import { questHints } from '@/world/town/questhints';
import { QUESTS, questProgress, type QuestState } from '@/world/town/quests';

const at = (v: number) => `calc(var(--s) * ${v}px)`;
const GROUPS: Group[] = ['Start', 'About', 'Experience', 'Projects', 'Skills', 'Contact'];
const pct = (x: number, total: number) => `${((x / total) * 100).toFixed(2)}%`;

type Bubble = { x: number; y: number; text: string };
type Say = Bubble & { name: string };
type Toast = { id: number; text: string };

/** Marker glyphs for the map and minimap (one per kind of place). */
type Icon = 'start' | 'home' | 'work' | 'project' | 'skills' | 'contact' | 'wayfinder' | 'fish' | 'race' | 'stone' | 'dragon' | 'castle' | 'egg' | 'blueprint' | 'forest' | 'station';
const GROUP_ICON: Record<Group, Icon> = { Start: 'start', About: 'home', Experience: 'work', Projects: 'project', Skills: 'skills', Contact: 'contact' };
const GLYPH: Record<Icon, string> = {
  start: 'M8 2l1.8 4 4.2.3-3.2 2.8 1 4.2L8 11l-3.8 2.3 1-4.2L2 6.3 6.2 6z',
  home: 'M2 8l6-5 6 5v6H10v-4H6v4H2z',
  work: 'M3 5h10v8H3zM6 5V3h4v2',
  project: 'M8 2l5 5-5 7-5-7z',
  skills: 'M8 4a4 4 0 110 8 4 4 0 010-8zM7 1h2v3H7zM7 12h2v3H7zM1 7h3v2H1zM12 7h3v2h-3z',
  contact: 'M6 14V6l2-4 2 4v8zM4 6h8',
  wayfinder: 'M3 3h10v10H3zM5 6h6M5 9h4',
  fish: 'M2 8c3-4 7-4 10 0-3 4-7 4-10 0zM12 8l3-3v6z',
  race: 'M4 2v12M4 3h8l-2 3 2 3H4',
  stone: 'M5 14V5l3-3 3 3v9zM7 7h2M7 10h2',
  dragon: 'M3 12c0-5 4-8 9-8-2 2-2 4 0 6-3 0-4 2-4 4z',
  castle: 'M2 14V6h2v2h2V6h4v2h2V6h2v8z',
  egg: 'M8 2c3 0 5 5 5 8a5 5 0 01-10 0c0-3 2-8 5-8z',
  blueprint: 'M3 4h10v8H3z',
  forest: 'M8 2l4 6H4zM8 6l5 7H3z',
  station: 'M3 4h10v7H3zM5 6h2v2H5zM9 6h2v2H9zM4 13h3M9 13h3M2 11h12',
};
function Glyph({ icon }: { icon: Icon }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="glyph">
      <path d={GLYPH[icon]} />
    </svg>
  );
}

/**
 * Everything that appears on the map: portfolio locations + mapped points of interest.
 * Computed at render time: building door positions are only known once the town has been built.
 */
/** The map keeps the world's aspect ratio (one place for it: the world grew from 96x80 to 128x96 tiles). */
const MAP_VARS = { '--map-ar': `${TW} / ${TH}`, '--map-k': TW / TH } as React.CSSProperties;

const markers = () => [
  ...LOCATIONS.map((l) => ({ id: l.id, label: l.label, group: l.group as string, icon: GROUP_ICON[l.group], x: l.at.x, y: l.at.y, building: !!l.building })),
  ...POIS.filter((p) => p.mapped).map((p) => ({ id: p.id, label: p.label, group: p.kind === 'activity' ? 'Activities' : p.kind === 'map' ? 'Start' : 'Discoveries', icon: p.icon as Icon, x: p.x, y: p.y, building: false })),
];

/** Map filter chips: the chips double as the legend. */
const MAP_FILTERS: { id: string; label: string; icon?: Icon }[] = [
  { id: 'All', label: 'All' },
  { id: 'About', label: 'About', icon: 'home' },
  { id: 'Work', label: 'Work', icon: 'work' },
  { id: 'Projects', label: 'Projects', icon: 'project' },
  { id: 'Skills', label: 'Skills & contact', icon: 'skills' },
  { id: 'Activities', label: 'Activities', icon: 'fish' },
  { id: 'Discoveries', label: 'Discoveries', icon: 'stone' },
  { id: 'Quests', label: 'Quests', icon: 'race' },
];
const FILTER_OF: Record<string, string> = {
  Start: 'About',
  About: 'About',
  Experience: 'Work',
  Projects: 'Projects',
  Skills: 'Skills',
  Contact: 'Skills',
  Activities: 'Activities',
  Discoveries: 'Discoveries',
};

const GUIDE = [
  {
    title: 'Welcome, traveller!',
    text: 'I am Wren, the town cartographer. This town is Saoud Ahmed’s portfolio. Walk with WASD or the arrow keys, or just click (or tap) where you want to go. Press E near a door, a person or anything that glows.',
  },
  {
    title: 'Finding your way',
    text: 'The little map in the corner follows you. Open the big map with the MAP button, or at my Wayfinder table here in the square, and jump straight to any place you have heard of.',
  },
  {
    title: 'What is where',
    text: 'Work is up the north street, the projects are east, home and the library are west, skills are in the south workshop, and the lighthouse is where you reach Saoud. Quests, fishing and a race are optional. In a hurry? The PORTFOLIO button switches to the classic view.',
  },
];

export function Town({ dialogs }: { dialogs: React.ReactNode }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const miniRef = useRef<HTMLCanvasElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);
  const vpRef = useRef<HTMLDivElement>(null);
  const inscRef = useRef<HTMLDivElement>(null);
  const compassRef = useRef<HTMLDivElement>(null);
  const pinRef = useRef<{ id: string; label: string; x: number; y: number } | null>(null);
  const [pin, setPin] = useState<{ id: string; label: string; x: number; y: number } | null>(null);
  const [pinMode, setPinMode] = useState(false);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<TownEngine | null>(null);
  const toastId = useRef(0);
  const [boot, setBoot] = useState(0);
  const [ready, setReady] = useState(false);
  const [place, setPlace] = useState({ label: 'Town square', group: 'Start' });
  const [prompt, setPrompt] = useState<Bubble | null>(null);
  const [say, setSay] = useState<Say | null>(null);
  const [zoom, setZoom] = useState<0 | 1>(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [journal, setJournal] = useState<QuestState | null>(null);
  const [activity, setActivity] = useState<string | null>(null);
  const [guide, setGuide] = useState<number | null>(null);
  const [touch, setTouch] = useState(false);
  const [mapFilter, setMapFilter] = useState<string>('All');
  // Sound: one engine for the page, off until the visitor switches it on; the racing overlay and ?racedebug.
  const [audio] = useState(() => createAudio());
  const [raceStage, setRaceStage] = useState<RaceStage | null>(null);
  const [raceDebug, setRaceDebug] = useState(false);
  // Kart race on a touch device: the on-screen driving controls replace the ACTION button.
  const isKart = !!activity && activity.startsWith('Kart');
  const kartTouch = touch && isKart;
  const isRide = !!activity && activity.startsWith('Riding');
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const getEngine = useCallback(() => engineRef.current, []);

  const toast = useCallback((text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);

  useEffect(() => {
    const show = (id: string) => {
      const el = document.getElementById(id);
      if (el instanceof HTMLDialogElement && !el.open) el.showModal();
    };
    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    html.style.overflow = 'hidden';
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    try {
      localStorage.setItem('mode', 'world');
    } catch {
      /* storage unavailable */
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // The Runner's Stone: the camera pushes in toward the stone, the world dims and its interface
    // steps aside, then the quote takes the whole screen. Leaving plays the same in reverse.
    const timers: number[] = [];
    const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms));
    const openSanctum = () => {
      const dlg = document.getElementById('dlg-stone');
      const cv = canvasRef.current;
      if (!(dlg instanceof HTMLDialogElement) || !cv || dlg.open || html.hasAttribute('data-sanctum')) return;
      const d = engine.debug();
      cv.style.setProperty('--sx', `${((d.playerScreenX / (cv.width || 1)) * 100).toFixed(1)}%`);
      cv.style.setProperty('--sy', `${((d.playerScreenY / (cv.height || 1)) * 100 - 6).toFixed(1)}%`);
      engine.setInputLocked(true);
      html.setAttribute('data-sanctum', 'in');
      // the Nastaliq face is fetched while the camera moves, so the line never appears in a stand-in
      const urdu = dlg.querySelector('.stone-urdu');
      const face = urdu ? getComputedStyle(urdu).fontFamily : '';
      if (face && document.fonts) void document.fonts.load(`64px ${face}`, quote.ur).catch(() => {});
      later(() => {
        dlg.dataset.state = 'open';
        if (!dlg.open) dlg.showModal();
        // focus the panel, not the button, so no ring sits on it until the keyboard is used
        dlg.focus({ preventScroll: true });
      }, reduced ? 0 : 950);
    };
    const closeSanctum = () => {
      const dlg = document.getElementById('dlg-stone');
      if (!(dlg instanceof HTMLDialogElement) || !dlg.open || dlg.dataset.state === 'closing') return;
      dlg.dataset.state = 'closing';
      html.setAttribute('data-sanctum', 'out');
      later(() => {
        if (dlg.open) dlg.close();
      }, reduced ? 0 : 700);
    };
    const finishSanctum = () => {
      const dlg = document.getElementById('dlg-stone');
      if (dlg instanceof HTMLElement) dlg.removeAttribute('data-state');
      html.removeAttribute('data-sanctum');
      engine.setInputLocked(isTransitioning());
      canvasRef.current?.focus({ preventScroll: true });
    };
    const stoneEl = document.getElementById('dlg-stone');
    const onStoneCancel = (e: Event) => {
      e.preventDefault();
      closeSanctum();
    };
    const onStoneClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('[data-sanct-close]')) {
        e.preventDefault();
        closeSanctum();
      }
    };
    stoneEl?.addEventListener('cancel', onStoneCancel);
    stoneEl?.addEventListener('click', onStoneClick);
    stoneEl?.addEventListener('close', finishSanctum);

    const engine = createTown(canvasRef.current!, stageRef.current!, anchorRef.current!, reduced, {
      audio,
      onRace: setRaceStage,
      onBoot: setBoot,
      onReady: () => {
        setReady(true);
        setTouch(coarse);
        if (new URLSearchParams(location.search).has('racedebug')) setRaceDebug(true);
        setJournal(engine.progress());
        if (miniRef.current) engine.minimap(miniRef.current);
        markWorldReady();
        // The first-visit guide waits until the rift has finished.
        onceIdle(() => {
          try {
            if (!location.hash && !localStorage.getItem('guided')) setGuide(0);
          } catch {
            /* storage unavailable */
          }
        });
      },
      onPlace: (label, group) => setPlace({ label, group }),
      onPrompt: setPrompt,
      onSay: setSay,
      onToast: toast,
      onJournal: setJournal,
      onActivity: setActivity,
      openMap: () => {
        show('dlg-map');
        if (mapRef.current) engine.paintMap(mapRef.current);
      },
      openStone: () => openSanctum(),
      open: (loc) => {
        show(loc.dialog);
        history.replaceState(null, '', `#${loc.hash}`);
      },
    });
    engineRef.current = engine;
    // The rift lands on exactly what this canvas shows.
    const offProbe = registerWorldProbe(() => {
      const cv = canvasRef.current;
      const d = engine.debug();
      if (!cv || !d.t) return null;
      const v = engine.view();
      const r = cv.getBoundingClientRect();
      return { settled: engine.isOutdoors(), canvas: cv, left: r.left, top: r.top, width: r.width, height: r.height, x0: d.camX / v.s / TILE, y0: d.camY / v.s / TILE, ppt: v.S * TILE };
    });
    // Keys and clicks are ignored while the rift covers the screen (entering and leaving).
    engine.setInputLocked(isTransitioning());
    const offRift = subscribeRift(() => engine.setInputLocked(isTransitioning()));
    const params = new URLSearchParams(location.search);
    if (params.has('debug') || params.has('racedebug')) (window as unknown as { __town: TownEngine }).__town = engine;
    // Minimap player dot: follows the engine every frame (cheap, no React re-render), so it glides like the hero.
    let dotRaf = 0;
    let lastDir = '';
    const tickDot = () => {
      const p = engine.where();
      const d = dotRef.current;
      if (d) {
        d.style.left = pct(p.x, TW * TILE);
        d.style.top = pct(p.y, TH * TILE);
        if (p.dir !== lastDir) {
          lastDir = p.dir;
          d.dataset.dir = p.dir;
        }
      }
      const vw = engine.view();
      const vp = vpRef.current;
      if (vp) {
        vp.style.left = pct(p.vx - vw.W / 2, TW * TILE);
        vp.style.top = pct(p.vy - vw.H / 2, TH * TILE);
        vp.style.width = pct(vw.W, TW * TILE);
        vp.style.height = pct(vw.H, TH * TILE);
      }
      const insc = inscRef.current;
      if (insc) {
        const st = POIS.find((q) => q.id === 'stone');
        if (st) {
          const near = Math.hypot(st.x - p.x, st.y + 10 - p.y) < 150;
          if ((insc.dataset.near === '1') !== near) insc.dataset.near = near ? '1' : '0';
        }
      }
      const pn = pinRef.current;
      const cp = compassRef.current;
      if (pn && cp) {
        const dx = pn.x - p.x;
        const dy = pn.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 36) {
          pinRef.current = null;
          setPin(null);
        } else {
          const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
          const ar = cp.querySelector<HTMLElement>('.pin-arrow');
          const ds = cp.querySelector<HTMLElement>('.pin-dist');
          if (ar) ar.style.transform = `rotate(${ang.toFixed(1)}deg)`;
          if (ds) ds.textContent = `${Math.round(dist / TILE)} tiles`;
        }
      }
      dotRaf = requestAnimationFrame(tickDot);
    };
    dotRaf = requestAnimationFrame(tickDot);
    const onHash = () => {
      const l = LOCATIONS.find((x) => '#' + x.hash === location.hash);
      const p = POIS.find((x) => x.mapped && '#' + x.id === location.hash);
      if (l) engine.teleport(l.id);
      else if (p) engine.travelTo(p.x, p.y + 14);
    };
    window.addEventListener('hashchange', onHash);
    const onKeys = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === 'm' && !isTransitioning()) {
        e.preventDefault();
        show('dlg-map');
        if (mapRef.current) engine.paintMap(mapRef.current);
      } else if (k === 'p' && pinRef.current) {
        e.preventDefault();
        pinRef.current = null;
        setPin(null);
      }
    };
    window.addEventListener('keydown', onKeys);
    const onClose = () => {
      if (!document.querySelector('dialog[open]')) engine.exitInterior();
    };
    document.addEventListener('close', onClose, true);
    return () => {
      offRift();
      offProbe();
      timers.forEach((t) => window.clearTimeout(t));
      stoneEl?.removeEventListener('cancel', onStoneCancel);
      stoneEl?.removeEventListener('click', onStoneClick);
      stoneEl?.removeEventListener('close', finishSanctum);
      html.removeAttribute('data-sanctum');
      document.removeEventListener('close', onClose, true);
      html.style.overflow = prevOverflow;
      cancelAnimationFrame(dotRaf);
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('keydown', onKeys);
      engine.destroy();
      engineRef.current = null;
    };
  }, [toast, audio]);

  // the sound graph and its listeners go with the page
  useEffect(() => () => audio.dispose(), [audio]);

  const showDialog = (id: string) => {
    const el = document.getElementById(id);
    if (el instanceof HTMLDialogElement && !el.open) el.showModal();
  };
  const openMap = () => {
    showDialog('dlg-map');
    if (mapRef.current && engineRef.current) engineRef.current.paintMap(mapRef.current);
    setJournal(engineRef.current?.progress() ?? null);
  };
  const openJournal = () => {
    setJournal(engineRef.current?.progress() ?? null);
    showDialog('dlg-journal');
  };
  const travel = (m: { id: string; x: number; y: number }) => {
    (document.getElementById('dlg-map') as HTMLDialogElement | null)?.close();
    const loc = LOCATIONS.find((l) => l.id === m.id);
    if (loc) engineRef.current?.teleport(loc.id);
    else engineRef.current?.travelTo(m.x, m.y + 10);
    canvasRef.current?.focus();
  };
  const pinTo = (m: { id: string; label: string; x: number; y: number }) => {
    const next = { id: m.id, label: m.label, x: m.x, y: m.y };
    pinRef.current = next;
    setPin(next);
    setPinMode(false);
    (document.getElementById('dlg-map') as HTMLDialogElement | null)?.close();
    canvasRef.current?.focus();
  };
  const clearPin = () => {
    pinRef.current = null;
    setPin(null);
  };
  const toggleZoom = () => {
    const z = zoom ? 0 : 1;
    setZoom(z);
    engineRef.current?.setZoom(z);
  };
  const endGuide = () => {
    setGuide(null);
    try {
      localStorage.setItem('guided', '1');
    } catch {
      /* storage unavailable */
    }
  };
  const press = (down: boolean) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: 'e' }));
  const discovered = new Set(journal?.discovered ?? []);
  const MARKERS = markers().filter((m) => !POIS.find((p) => p.id === m.id)?.secret || discovered.has(m.id));
  const STONE = POIS.find((q) => q.id === 'stone');
  const hints = questHints(journal);
  const hintFor = (key: string) => hints.find((h) => h.key === key);
  const currentHash = LOCATIONS.find((l) => l.label === place.label)?.hash ?? '';
  // The town square corresponds to the top of the portfolio.
  const portfolioHash = currentHash === 'start' ? 'top' : currentHash;

  return (
    <>
      <div ref={stageRef} className="town-stage" data-ready={ready ? 'true' : 'false'}>
        <canvas ref={canvasRef} className="town-canvas" tabIndex={-1} aria-label="Pixel town. Use the location buttons, the map or the handbook to open each part of the portfolio." />

        {/* World-anchored layer: real buttons for every location (Tab + Enter), prompts, speech. */}
        <div ref={anchorRef} className="town-anchor">
          {LOCATIONS.map((l) => (
            <button
              key={l.id}
              type="button"
              className="loc-btn"
              aria-label={`${l.label}: ${l.prompt.toLowerCase()}`}
              style={{ left: at(l.at.x - 16), top: at(l.at.y - 34), width: at(32), height: at(34) }}
              onFocus={() => engineRef.current?.focusLocation(l.id)}
              onBlur={() => engineRef.current?.focusLocation(null)}
              onClick={() => engineRef.current?.enter(l.id)}
            />
          ))}
          {STONE ? (
            <div ref={inscRef} className={`town-inscription ${nastaliq.variable}`} lang="ur" dir="rtl" aria-hidden="true" style={{ left: at(STONE.x), top: at(STONE.y - 104) }}>
              <span>{quote.ur}</span>
            </div>
          ) : null}
          {prompt && !activity ? (
            <button type="button" className="town-prompt" style={{ left: at(prompt.x), top: at(prompt.y) }} onClick={() => press(true)}>
              <span className="town-key">{touch ? 'TAP' : 'E'}</span> {prompt.text}
            </button>
          ) : null}
          {say ? (
            <div className="town-say" role="status" style={{ left: at(say.x), top: at(say.y) }}>
              <strong>{say.name}</strong> {say.text}
            </div>
          ) : null}
        </div>

        {/* HUD */}
        <div className="hud" data-activity={activity ? "on" : undefined} data-kart={isKart ? 'on' : undefined} data-kart-touch={kartTouch ? 'on' : undefined} data-race-stage={isKart ? (raceStage ?? undefined) : undefined}>
          <div className="hud-loc" aria-live="polite">
            <span className="hud-group">{place.group}</span>
            <span className="hud-name">{place.label}</span>
          </div>
          {pin ? (
            <div ref={compassRef} className="hud-pin" role="status">
              <span className="pin-arrow" aria-hidden="true">➤</span>
              <span className="pin-text">
                <strong>{pin.label}</strong>
                <span className="pin-dist" />
              </span>
              <button type="button" className="pin-x" onClick={clearPin} aria-label="Stop guiding">
                ×
              </button>
            </div>
          ) : null}
          <div className="hud-actions">
            <button type="button" className="hud-btn" onClick={openMap}>
              MAP
            </button>
            <button type="button" className="hud-btn" onClick={openJournal}>
              JOURNAL
            </button>
            <button type="button" className="hud-btn" aria-label="Explorer's handbook" onClick={() => showDialog('dlg-welcome')}>
              ?
            </button>
            <a className="hud-btn hud-switch" data-rift="exit" href={`/portfolio${portfolioHash ? '#' + portfolioHash : ''}`}>
              PORTFOLIO
            </a>
            <button type="button" className="hud-btn hud-zoom" onClick={toggleZoom} aria-pressed={zoom === 1}>
              {zoom ? 'ZOOM -' : 'ZOOM +'}
            </button>
          </div>
          <button type="button" className="hud-mini" style={MAP_VARS} onClick={openMap} aria-label="Open the world map">
            <canvas ref={miniRef} />
            {MARKERS.map((m) => (
              <span key={m.id} className={`mini-mark${discovered.has(m.id) ? ' is-found' : ''}`} style={{ left: pct(m.x, TW * TILE), top: pct(m.y, TH * TILE) }} />
            ))}
            {hints.map((h) => (
              <span key={h.key} className={`mini-quest${h.area ? ' is-area' : ''}`} style={{ left: pct(h.x, TW * TILE), top: pct(h.y, TH * TILE) }} />
            ))}
            {pin ? <span className="mini-pin" style={{ left: pct(pin.x, TW * TILE), top: pct(pin.y, TH * TILE) }} /> : null}
            <div ref={vpRef} className="hud-mini-vp" />
            <div ref={dotRef} className="hud-mini-dot" />
          </button>
          <div className="toasts" role="status" aria-live="polite">
            {toasts.map((t) => (
              <p key={t.id} className="toast">
                {t.text}
              </p>
            ))}
          </div>
          <p className="sr-only" aria-live="assertive">
            {activity ?? ''}
          </p>
          <div className="audio-dock">
            <AudioPanel audio={audio} />
          </div>
          <RaceOverlay getEngine={getEngine} stage={raceStage} audio={audio} touch={touch} />
          {raceDebug ? <RaceDebugPanel getEngine={getEngine} /> : null}
          {kartTouch ? <KartControls getEngine={getEngine} /> : null}
          {touch && (prompt || activity) && !kartTouch && !isRide ? (
            <button
              type="button"
              className="touch-action"
              onPointerDown={(e) => {
                e.preventDefault();
                press(true);
              }}
              onPointerUp={() => press(false)}
              onPointerCancel={() => press(false)}
            >
              {activity ? 'ACTION' : 'E'}
            </button>
          ) : null}
          {activity ? (
            <button type="button" className="hud-btn activity-stop" onClick={() => engineRef.current?.stopActivity()}>
              {isRide ? 'GET OFF AT NEXT STOP' : 'STOP'}
            </button>
          ) : null}
          {isRide && reducedMotion ? (
            <button type="button" className="hud-btn activity-skip" onClick={() => engineRef.current?.rideSkip()}>
              TRAVEL TO NEXT STOP NOW
            </button>
          ) : null}
        </div>

        <ImpactFrame />

        {/* First-visit guide: Wren the cartographer. Short and skippable. */}
        {guide !== null && ready ? (
          <section className="guide" role="dialog" aria-modal="false" aria-labelledby="guide-t">
            <p className="guide-who">Wren, the cartographer</p>
            <h2 id="guide-t" className="guide-title">
              {GUIDE[guide].title}
            </h2>
            <p className="guide-text">{GUIDE[guide].text}</p>
            <div className="guide-actions">
              <button type="button" className="pixel-link" onClick={endGuide}>
                Skip
              </button>
              <span className="guide-step">
                {guide + 1} / {GUIDE.length}
              </span>
              {guide < GUIDE.length - 1 ? (
                <button type="button" className="pixel-button" onClick={() => setGuide(guide + 1)}>
                  Next
                </button>
              ) : (
                <button type="button" className="pixel-button" onClick={endGuide}>
                  Start exploring
                </button>
              )}
            </div>
          </section>
        ) : null}

        <div className="boot" role="status" aria-hidden={ready}>
          <p className="boot-title">Saoud Ahmed</p>
          <p className="boot-sub">Building the town&hellip; {Math.round(boot * 100)}%</p>
          <div className="boot-bar">
            <div style={{ width: `${Math.round(boot * 100)}%` }} />
          </div>
        </div>
      </div>

      {dialogs}

      {/* The world map: the map IS the interface (no long list). Chips filter, markers carry labels. */}
      <dialog id="dlg-map" className="pixel-dialog map-dialog" aria-labelledby="dlg-map-t">
        <form method="dialog" className="pixel-dialog-bar">
          <p className="pixel-dialog-eyebrow">The Wayfinder</p>
          <button className="pixel-dialog-close" aria-label="Close">
            CLOSE
          </button>
        </form>
        <div className="pixel-dialog-body map-body">
          <h2 id="dlg-map-t" className="sr-only">
            World map. Choose a place to travel there.
          </h2>
          <div className="map-mode" role="group" aria-label="What a click on the map does">
            <button type="button" className={pinMode ? '' : 'is-on'} aria-pressed={!pinMode} onClick={() => setPinMode(false)}>
              Travel there
            </button>
            <button type="button" className={pinMode ? 'is-on' : ''} aria-pressed={pinMode} onClick={() => setPinMode(true)}>
              Guide me (walk)
            </button>
          </div>
          <div className="map-chips" role="toolbar" aria-label="Show on the map">
            {MAP_FILTERS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`map-chip${mapFilter === c.id ? ' is-on' : ''}`}
                aria-pressed={mapFilter === c.id}
                onClick={() => setMapFilter(c.id)}
              >
                {c.icon ? <Glyph icon={c.icon} /> : null}
                {c.label}
                {c.id === 'Quests' && hints.length ? <span className="map-chip-n">{hints.length}</span> : null}
              </button>
            ))}
          </div>
          <div className="map-frame" data-filter={mapFilter} style={MAP_VARS}>
            <canvas ref={mapRef} className="map-canvas" aria-hidden="true" />
            {MARKERS.map((m) => {
              const found = true;
              const visited = discovered.has(m.id) || m.building;
              const cat = FILTER_OF[m.group] ?? 'All';
              const dim = mapFilter !== 'All' && mapFilter !== cat;
              const loud = mapFilter !== 'All' && mapFilter === cat;
              return (
                <button
                  key={m.id}
                  type="button"
                  className={`map-mark${found ? ' is-found' : ''}${visited ? ' is-visited' : ''}${dim ? ' is-dim' : ''}${loud ? ' is-loud' : ''}`}
                  style={{ left: pct(m.x, TW * TILE), top: pct(m.y, TH * TILE) }}
                  onClick={() => (pinMode ? pinTo(m) : travel(m))}
                  aria-label={`${pinMode ? 'Guide me to' : 'Travel to'} ${m.label} (${m.group})${visited ? '' : ', not visited yet'}`}
                  tabIndex={dim ? -1 : 0}
                >
                  {found ? <Glyph icon={m.icon} /> : <span aria-hidden="true">?</span>}
                  <span className="map-mark-label" aria-hidden="true">
                    <strong>{m.label}</strong>
                    <em>{visited ? m.group : `${m.group} · not visited yet`}</em>
                  </span>
                </button>
              );
            })}
            {hints.map((h) =>
              h.area ? (
                <span
                  key={h.key}
                  className={`quest-area${mapFilter !== 'All' && mapFilter !== 'Quests' ? ' is-dim' : ''}`}
                  aria-hidden="true"
                  style={{ left: pct(h.x, TW * TILE), top: pct(h.y, TH * TILE), width: pct(h.area * 2, TW * TILE), aspectRatio: '1 / 1' }}
                />
              ) : (
                <span
                  key={h.key}
                  className={`quest-mark${mapFilter !== 'All' && mapFilter !== 'Quests' ? ' is-dim' : ''}`}
                  aria-hidden="true"
                  style={{ left: pct(h.x, TW * TILE), top: pct(h.y, TH * TILE) }}
                >
                  !
                </span>
              ),
            )}
            {hints.length ? (
              <details className="map-quests" open={mapFilter === 'Quests' || undefined}>
                <summary>
                  <span className="quest-bang" aria-hidden="true">!</span> Quests ({hints.length})
                </summary>
                <ul>
                  {hints.map((h) => (
                    <li key={h.key}>
                      <button type="button" className="pixel-link" onClick={() => travel({ id: h.key, x: h.x, y: h.y + (h.area ? h.area : 0) })}>
                        {h.label}
                      </button>
                      <span className="map-hint">{h.hint}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
          <p className="map-foot">
            Click a marker to travel there. <span className="map-foot-key">?</span> = not found yet.{' '}
            <a className="pixel-link" data-rift="exit" href="/portfolio">
              Switch to the portfolio view
            </a>
          </p>
        </div>
      </dialog>

      {/* Journal: quests (optional), fish log, race time. */}
      <dialog id="dlg-journal" className="pixel-dialog" aria-labelledby="dlg-journal-t">
        <form method="dialog" className="pixel-dialog-bar">
          <p className="pixel-dialog-eyebrow">Journal</p>
          <button className="pixel-dialog-close" aria-label="Close">
            CLOSE
          </button>
        </form>
        <div className="pixel-dialog-body">
          <h2 id="dlg-journal-t" className="pixel-dialog-title">
            Your journal
          </h2>
          {journal && journal.accepted.length ? (
            <ul className="journal-quests">
              {QUESTS.filter((q) => journal.accepted.includes(q.id)).map((q) => {
                const p = questProgress(q, journal);
                return (
                  <li key={q.id}>
                    <p className="journal-q">
                      {q.title} <span className="journal-n">{p.complete ? 'complete' : `${p.n}/${p.total}`}</span>
                    </p>
                    <ul>
                      {q.objectives.map((o, i) => (
                        <li key={i} className={journal.done.includes(`${q.id}:${i}`) ? 'is-done' : ''}>
                          {o.label}
                          {hintFor(`${q.id}:${i}`) ? (
                            <span className="journal-hint">
                              {' '}
                              {hintFor(`${q.id}:${i}`)!.hint}{' '}
                              <button
                                type="button"
                                className="pixel-link"
                                onClick={() => {
                                  (document.getElementById('dlg-journal') as HTMLDialogElement | null)?.close();
                                  openMap();
                                }}
                              >
                                Show on map
                              </button>
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 pixel-hint">No quests yet. Talk to the villagers (press E next to them) to find some. They are all optional.</p>
          )}
          <h3 className="mt-6 pixel-subtitle">Fish caught</h3>
          <ul className="pixel-chips">
            {FISH.map((f) => (
              <li key={f.id}>{(journal?.fish[f.id] ?? 0) > 0 ? `${f.name} x${journal?.fish[f.id]}` : '???'}</li>
            ))}
          </ul>
          <p className="mt-4 pixel-hint">
            Best meadow lap: {journal?.bestRace != null ? `${journal.bestRace.toFixed(2)} s` : 'not raced yet'}
            {journal?.kartBest != null ? ` · Kart circuit best: ${journal.kartBest.toFixed(1)} s (${journal.kartWins ?? 0} wins)` : ''}
            {journal?.companion ? ' · A baby dragon follows you.' : ''}
          </p>
        </div>
      </dialog>
    </>
  );
}
