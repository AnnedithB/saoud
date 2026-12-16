import { drawText, PAL, rgb, textWidth } from '../px';
import { building, type Building } from '../art/buildings';
import { switchOffice } from '../art/switch';
import { character, hero, mount, VILLAGER_LOOKS } from '../art/characters';
import { babyDragon, FANTASY_BUILDINGS, FANTASY_KINDS } from '../art/fantasy';
import { FLORA_KINDS, tree } from '../art/nature';
import { PROP_KINDS } from '../art/props';
import { DECOR } from './decor';
import { FLORA } from './flora';
import { castShadow } from '../art/shade';
import type { Anchored, Anim, CharacterSprites, Dir, Dir8, HeroSprites, MountSprites } from '../art/types';
import { computeView, type View } from '../view';
import { block as navBlock, createNav, feetFree as navFeetFree, findPath, finishLinks, free as navFree, placePiers, stepLayer, upperAt } from './nav';
import { carsAt, railAt, STOPS, trainAt, untilAt } from './rail';
import { coveredByStructure, FLIGHTS, RISE_VIADUCT, flightGeom, SPANS, spanKey, spanRect, spanGround, STATIONS, type Rect, type Span } from './structures';
import { carSprite, deckSprite, flightSprite, parapetSprite, pierSprite, sceneryArt } from './raised-art';
import { GROWN_PROPS, HOUSES, SCENERY } from './grown';
import { drawInterior, INTERIORS, type InteriorId } from './interiors';
import {
  drawFishingUI,
  drawRaceUI,
  fishingLabel,
  fmtTime,
  startFishing,
  startRace,
  stepFishing,
  stepRace,
  type FishingState,
  type RaceState,
} from './activities';
import { FISHING_WATER, POIS, RACE_TRACK, type Poi } from './pois';
import {
  buildResults,
  carSounds,
  drawKartConfetti,
  drawKartFx,
  drawKartGround,
  fillHud,
  fitSetup,
  garageInfo,
  kartItems,
  loadSetup,
  mapInput,
  menuSession,
  ordinal,
  saveSetup,
  shakeOffset,
  startSession,
  stepSession,
  type CarSoundRow,
  type GarageInfo,
  type Hud,
  type KartSession,
  type RaceResults,
  type RaceSetup,
} from './karts';
import { loadProfile, saveProfile, summarize, type Profile, type ProfileSummary } from '../racing/profile';
import { inConnectorLane, worldCourses } from '../racing/world';
import { newInput } from '../racing/vehicle';
import type { RaceEvent } from '../racing/events';
import type { TownAudio } from '../audio';
import { emitImpact } from '../impact';
import { paintRailOverlay, paintWorldMap } from './worldmap';
import { applyEvent, loadState, QUESTS, questProgress, saveState, type QuestState } from './quests';
import { questGiversOnOffer } from './questhints';
import { bakedGround, CS, type Ground } from './ground';
import {
  ARCADE_CABINETS,
  LANDMARKS,
  buildTerrain,
  buildTreeCandidates,
  LOCATIONS,
  NPCS,
  PROPS,
  roadMask,
  SPAWN,
  T,
  TH,
  TILE,
  TW,
  WORLD_H,
  WORLD_W,
  type Location,
} from './map';

/**
 * Top-down town engine: free 8-direction roaming, collision, click/tap-to-walk (A*), y-sorted drawing,
 * NPCs, ambient life, interactions. The page never scrolls; the canvas fills the viewport.
 */

const SPEED = 78; // px/s
const NEAR = 26;

export type Callbacks = {
  onBoot: (p: number) => void;
  onReady: () => void;
  onPlace: (label: string, group: string) => void;
  onPrompt: (p: { x: number; y: number; text: string } | null) => void;
  onSay: (s: { x: number; y: number; name: string; text: string } | null) => void;
  open: (loc: Location) => void;
  /** short message for the toast area (discoveries, quest steps) */
  onToast: (msg: string) => void;
  /** quest / journal state changed */
  onJournal: (s: QuestState) => void;
  /** activity status text for screen readers + touch action button (null = no activity) */
  onActivity: (label: string | null) => void;
  openMap: () => void;
  openStone: () => void;
  /** the kart overlay should change: the garage, a race phase, the results (null = no kart activity) */
  onRace?: (stage: RaceStage | null) => void;
  /** procedural sound (created once by the page; null or off until the visitor switches it on) */
  audio?: TownAudio | null;
};

export type RaceStage = 'menu' | 'countdown' | 'race' | 'finish' | 'results';

/** What the page needs to run the garage, the HUD and the results screen. */
export type RaceApi = {
  hud: () => Hud | null;
  garage: () => GarageInfo | null;
  setup: () => RaceSetup;
  /** change garage choices (saved) */
  setSetup: (patch: Partial<RaceSetup>) => void;
  start: () => void;
  again: () => void;
  toMenu: () => void;
  results: () => RaceResults | null;
  /** the points of the route outline for the minimap (world px, NaN separates branches) */
  outline: () => readonly number[];
  /** ?racedebug: everything the AI has learned and who is on the grid */
  debug: () => RaceDebug;
  /** ?racedebug: forget everything the rivals learned (keeps unlocks) */
  forgetLearning: () => void;
  /** QA: what the race physics thinks of a world point (solid, surface, inside the route lane, the nav grid) */
  probe: (x: number, y: number) => { solid: boolean; surface: string; lane: boolean; nav: boolean } | null;
};

export type RaceDebug = {
  profile: ProfileSummary;
  track: string | null;
  drivers: { id: number; name: string; kart: string; difficulty: number; aggression: number; risk: number; drift: number; shortcut: number; consistency: number; adapt: number; learnedSections: number; branchTrips: number }[];
  assist: number;
  steering: string;
  fairness: { player: { top: number; accel: number; grip: number }; maxAi: { top: number; accel: number; grip: number } | null };
  storageBytes: number;
};

/** Riding the enchanted railway: the hero is in the train; the camera follows it (position = a pure function of the sim clock). */
type RideState = { at: number; wantOff: boolean; card: { name: string; t: number } | null; eta: number };

type Sortable = { y: number; draw: (ctx: CanvasRenderingContext2D, cx: number, cy: number, t: number) => void };

type Npc = {
  spr: CharacterSprites;
  x: number;
  y: number;
  route: { x: number; y: number }[];
  i: number;
  wait: number;
  dir: Dir;
  walk: number;
  moving: boolean;
  name?: string;
  line?: string;
  talk: number;
};

export type TownEngine = {
  progress: () => QuestState;
  /** paint the illustrated world map (same data as the world) */
  paintMap: (c: HTMLCanvasElement) => void;
  /** current player position (world px) */
  where: () => { x: number; y: number; dir: string; layer: number; /** where the camera is looking (raised on a deck or the train) */ vx: number; vy: number };
  /** the ride in progress (null when not riding): the next stop, the station it stands at, and whether the hero gets off there */
  rideInfo: () => { next: string; at: string | null; leaving: boolean; reduced: boolean } | null;
  /** instant travel to the next stop (reduced motion alternative to riding) */
  rideSkip: () => void;
  /** fast-travel to any world point (nearest walkable spot) */
  travelTo: (x: number, y: number) => void;
  stopActivity: () => void;
  /** touch driving controls (null = release); merged with the keyboard while a kart race is running */
  setKartInput: (i: { steer: number; gas: number; brake: number; drift: boolean; reset?: boolean } | null) => void;
  /** kart race snapshot for the touch overlay and QA (null when not in the kart activity) */
  kartState: () => { phase: string; speed: number; restart: () => void } | null;
  /** the racing overlay's window into the engine */
  race: RaceApi;
  discovered: () => readonly string[];
  /** QA: last rendered frame positions in device px */
  debug: () => { t: number; playerScreenX: number; playerScreenY: number; camX: number; camY: number };
  /** QA: per-frame recorder (?debug): [time ms, camera x, camera y, player screen x, player screen y] in device px */
  /** outdoors with no room fade running, so the canvas shows the town */
  isOutdoors: () => boolean;
  perfStart: () => void;
  perfStop: () => number[][];
  enter: (id: string) => void;
  exitInterior: () => void;
  destroy: () => void;
  teleport: (id: string) => void;
  focusLocation: (id: string | null) => void;
  setZoom: (z: 0 | 1) => void;
  view: () => View;
  minimap: (canvas: HTMLCanvasElement) => void;
  teleportTo: (x: number, y: number, layer?: number) => void;
  /** ignore keys, clicks and wheel (while the rift transition covers the screen) */
  setInputLocked: (locked: boolean) => void;
};

export function createTown(
  canvas: HTMLCanvasElement,
  stage: HTMLElement,
  anchor: HTMLElement,
  reduced: boolean,
  cb: Callbacks,
): TownEngine {
  const ctx = canvas.getContext('2d', { alpha: false })!;
  let zoom: 0 | 1 = 0;
  let view = computeView(stage.clientWidth, stage.clientHeight, window.devicePixelRatio || 1, zoom);
  let destroyed = false;
  let ready = false;
  let inputLocked = false;
  let raf = 0;
  let last = performance.now();
  let ground: Ground | null = null;

  const terrain = buildTerrain();
  // Two walkable levels (nav.ts): layer 0 is the ground, layer 1 the platforms, bridge decks and their stairs.
  const nav = createNav(terrain);
  const sortables: Sortable[] = [];
  const buildings: { loc: Location; b: Building; x: number; y: number }[] = [];
  const chimneys: { x: number; y: number }[] = [];
  const beacons: { x: number; y: number }[] = [];
  const blossoms: { x: number; y: number }[] = [];
  const treeSpots: { x: number; y: number; kind: string }[] = [];
  const landmarks: { b: Building; x: number; y: number; kind: string }[] = [];
  let player: CharacterSprites; // 4-dir view of the hero (interiors)
  let heroSpr: HeroSprites;
  let mounts: { pony: MountSprites; dragon: MountSprites };
  let dir8: Dir8 = 'down';
  // Baby dragon companion (reward for Ember's egg): follows a trail of the player's recent positions.
  let babySpr: Record<Dir, Anchored[]> | null = null;
  const trail: { x: number; y: number }[] = [];
  const baby = { x: SPAWN.x, y: SPAWN.y, dir: 'down' as Dir, walk: 0, px: SPAWN.x, py: SPAWN.y };
  const npcs: Npc[] = [];
  const me = { x: SPAWN.x, y: SPAWN.y, dir: 'down' as Dir, walk: 0, moving: false, layer: 0 };
  // Smooth movement (iteration 4): velocity with acceleration, fixed-step simulation, render interpolation.
  const vel = { x: 0, y: 0 };
  const prev = { x: SPAWN.x, y: SPAWN.y };
  const camPrev = { x: 0, y: 0 };
  const npcPrev = new Map<Npc, { x: number; y: number }>();
  let acc = 0;
  /** last rendered frame, device px (QA only; exposed via api.debug) */
  let lastDbg = { t: 0, playerScreenX: 0, playerScreenY: 0, camX: 0, camY: 0 };
  let perfLog: number[][] | null = null;
  const look = { x: 0, y: 0 };
  let path: { x: number; y: number; layer: number }[] = [];
  /** Sim clock (s): advanced only in the fixed step, so the train is identical at any frame rate. */
  let simT = 0;
  /** Ride zoom: the view is one integer scale lower while riding (a wider look at the line). */
  let rideZoom = false;
  /** Raised pieces that fade to about half opacity while the ground hero is behind them. */
  const pieces: { rect: Rect; key: number; a: number }[] = [];
  let keyOfHero = 0;
  let lastDrawT = 0;
  let pending: Location | null = null;
  const keys = new Set<string>();
  const cam = { x: 0, y: 0 };
  let focus: { x: number; y: number } | null = null;
  let fade = 0;
  let lastPlace = '';
  let lastPrompt = '';
  let interior: { id: InteriorId; label: string } | null = null;
  let near: { kind: 'loc'; loc: Location } | { kind: 'npc'; npc: Npc } | { kind: 'poi'; poi: Poi } | { kind: 'station'; i: number } | null = null;
  // Quests, discovery, activities (iteration 4).
  let qs: QuestState = loadState();
  let activity: { kind: 'fish'; s: FishingState } | { kind: 'race'; s: RaceState } | { kind: 'kart'; s: KartSession } | { kind: 'ride'; s: RideState } | null = null;
  let held = false;
  let pressed = false;
  // Kart mode: touch controls feed this (merged with the keyboard); a seed per race; where the hero stood before.
  const kartTouch = { steer: 0, gas: 0, brake: 0, drift: false, on: false, reset: false };
  let kartSeed = (Date.now() & 0xffff) + 1;
  let kartReturn: { x: number; y: number } | null = null;
  let kartStage: RaceStage | null = null;
  const kartPin = newInput();
  const kartKeys = { left: false, right: false, up: false, down: false, brakeKey: false, drift: false, reset: false };
  const kartSounds: CarSoundRow[] = [];
  let profile: Profile | null = null;
  const audio = cb.audio ?? null;
  const store = (): Storage | null => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };
  const getProfile = () => (profile ??= loadProfile(store()));
  let lastActivityLabel = '';
  const commit = (ev: Parameters<typeof applyEvent>[1]) => {
    const r = applyEvent(qs, ev);
    qs = r.state;
    saveState(qs);
    cb.onJournal(qs);
    for (const m of r.messages) cb.onToast(m);
  };
  const accept = (id: string) => {
    if (qs.accepted.includes(id)) return;
    qs = { ...qs, accepted: [...qs.accepted, id] };
    saveState(qs);
    cb.onJournal(qs);
    const q = QUESTS.find((x) => x.id === id);
    if (q) cb.onToast(`New quest: ${q.title}`);
  };
  const poiActive = (p: Poi) => {
    if (p.action.type === 'pickup') {
      if (qs.items.includes(p.action.item)) return false;
      const needs = p.action.item === 'egg' ? 'egg' : 'blueprints';
      return qs.accepted.includes(needs);
    }
    return true;
  };

  // ---------------- collision ----------------
  /** Things standing on the ground (inclusive pixel bounds, like the old grid). */
  const block = (x0: number, y0: number, x1: number, y1: number) => navBlock(nav, x0, y0, x1 + 0.01, y1 + 0.01);
  const free = (x: number, y: number) => navFree(nav, 0, x, y);
  /** The feet box fits at (x, y) on the level the player stands on. */
  const feetFree = (x: number, y: number) => navFeetFree(nav, me.layer, x, y);
  const tileAt = (x: number, y: number) => terrain[Math.max(0, Math.min(TH - 1, Math.floor(y / TILE))) * TW + Math.max(0, Math.min(TW - 1, Math.floor(x / TILE)))];

  function add(a: Anchored | Anim, x: number, y: number, shadow?: [number, number, number, number], key = y) {
    const anim: Anim = 'frames' in a ? a : { frames: [a], fps: 0 };
    sortables.push({
      y: key,
      draw: (c, cx, cy, t) => {
        if (shadow) castShadow(c, x + shadow[0] - cx, y + shadow[1] - cy, shadow[2], shadow[3]);
        const f = anim.fps && !reduced ? anim.frames[Math.floor(t * anim.fps + x * 0.013) % anim.frames.length] : anim.frames[0];
        c.drawImage(f.sprite.canvas, Math.round(x - f.ax - cx), Math.round(y - f.ay - cy));
      },
    });
  }

  // ---------------- world build ----------------
  async function build() {
    const T0 = performance.now();
    const lap = (n: string) => { if (location.search.includes('buildtime')) console.info('[town]', n, Math.round(performance.now() - T0)); };
    // The sprite build is a lot of synchronous work. Slice it so the page (the rift animation that
    // covers the screen while the town loads) keeps getting frames instead of freezing for ~0.6 s.
    let sliceT = performance.now();
    const slice = async () => {
      if (performance.now() - sliceT < 18) return;
      await new Promise<void>((res) => {
        const bail = setTimeout(res, 40);
        requestAnimationFrame(() => {
          clearTimeout(bail);
          setTimeout(res, 0);
        });
      });
      sliceT = performance.now();
    };
    // Buildings + locations.
    for (const loc of LOCATIONS) {
      await slice();
      if (!loc.building) continue;
      const b = loc.id === 'switch' ? switchOffice(loc.building) : building(loc.building);
      const { x, y } = loc.building;
      loc.at = { x: x + b.door.x, y: y + b.door.y + 4 };
      buildings.push({ loc, b, x, y });
      block(x + b.footprint.x0, y + b.footprint.y0, x + b.footprint.x1, y + b.footprint.y1 - 2);
      sortables.push({
        y,
        draw: (c, cx, cy) => {
          // Cast shadow: a soft band down-right of the building.
          c.save();
          c.globalAlpha = 0.2;
          c.fillStyle = PAL.K;
          c.fillRect(Math.round(x + b.footprint.x1 - cx), Math.round(y + b.footprint.y0 + 10 - cy), 6, b.footprint.y1 - b.footprint.y0 - 6);
          c.fillRect(Math.round(x + b.footprint.x0 + 4 - cx), Math.round(y + 1 - cy), b.footprint.x1 - b.footprint.x0 + 2, 3);
          c.restore();
          c.drawImage(b.sprite.canvas, Math.round(x - b.ax - cx), Math.round(y - b.ay - cy));
        },
      });
      if (b.chimney) chimneys.push({ x: x + b.chimney.x, y: y + b.chimney.y });
      if (b.beacon) beacons.push({ x: x + b.beacon.x, y: y + b.beacon.y });
    }
    // Fantasy landmarks (castle, stable, ruins gate): same handling as buildings (collision, y-sort, smoke).
    for (const lm of LANDMARKS) {
      await slice();
      const make = FANTASY_BUILDINGS[lm.kind];
      if (!make) continue;
      const b = make();
      const { x, y } = lm;
      landmarks.push({ b, x, y, kind: lm.kind });
      block(x + b.footprint.x0, y + b.footprint.y0, x + b.footprint.x1, y + b.footprint.y1 - 2);
      sortables.push({ y, draw: (c, cx, cy) => c.drawImage(b.sprite.canvas, Math.round(x - b.ax - cx), Math.round(y - b.ay - cy)) });
      if (b.chimney) chimneys.push({ x: x + b.chimney.x, y: y + b.chimney.y });
      if (b.beacon) beacons.push({ x: x + b.beacon.x, y: y + b.beacon.y });
    }
    // The Lantern Quarter's houses (decorative, with collision) and the grown world's scenery (towers, falls, stones, walls, stations).
    for (const h of HOUSES) {
      await slice();
      const b = building(h);
      landmarks.push({ b, x: h.x, y: h.y, kind: 'house' });
      block(h.x + b.footprint.x0, h.y + b.footprint.y0, h.x + b.footprint.x1, h.y + b.footprint.y1 - 2);
      sortables.push({ y: h.y, draw: (c, cx, cy) => c.drawImage(b.sprite.canvas, Math.round(h.x - b.ax - cx), Math.round(h.y - b.ay - cy)) });
      if (b.chimney) chimneys.push({ x: h.x + b.chimney.x, y: h.y + b.chimney.y });
    }
    for (const sc of SCENERY) {
      await slice();
      const a = sceneryArt(sc);
      add(a, sc.x, sc.y);
      if (sc.solid && sc.solid.hw > 0) block(sc.x - sc.solid.hw, sc.y - sc.solid.d, sc.x + sc.solid.hw, sc.y);
    }
    // Points of interest are real things in the world (the dragon on its roost, the stone, the map table, the arch).
    for (const p of POIS) {
      await slice();
      if (!p.sprite) continue;
      const make = FANTASY_KINDS[p.sprite.kind];
      if (!make) continue;
      const y = p.y + (p.sprite.dy ?? 0);
      add(make(p.sprite.arg), p.x, y);
      if (p.sprite.solid) block(p.x - p.sprite.solid / 2, y - 6, p.x + p.sprite.solid / 2, y);
    }
    cb.onBoot(0.08);
    lap('buildings');
    // Props.
    // Collision from the base of a sprite; animated kinds use their first frame.
    const solidRect = (k: Anchored | Anim, x: number, y: number) => {
      const a = 'frames' in k ? k.frames[0] : k;
      block(x - a.ax + 1, y - Math.min(8, a.sprite.h * 0.5), x - a.ax + a.sprite.w - 2, y);
    };
    const placements = [
      ...[...PROPS, ...ARCADE_CABINETS, ...GROWN_PROPS, ...DECOR].filter((p) => !coveredByStructure(p.x, p.y) && !inConnectorLane(p.x, p.y)).map((p) => ({ p, make: PROP_KINDS[p.kind] ?? FANTASY_KINDS[p.kind] ?? FLORA_KINDS[p.kind] })),
      ...FLORA.filter((p) => !coveredByStructure(p.x, p.y) && !inConnectorLane(p.x, p.y)).map((p) => ({ p, make: FLORA_KINDS[p.kind] ?? FANTASY_KINDS[p.kind] ?? PROP_KINDS[p.kind] })), // flora placements prefer flora kinds
    ];
    for (const { p, make } of placements) {
      await slice();
      if (!make) continue;
      const a = make(p.arg);
      add(a, p.x, p.y, p.kind === 'lighthouse' ? [8, 0, 14, 4] : undefined);
      if (p.solid) solidRect(a, p.x, p.y);
    }
    cb.onBoot(0.15);
    lap('props+flora');
    // Raised structures. Piers go in after every fixed thing (so they never land on one) and before the trees.
    const npcSegs: [number, number, number, number][] = [];
    for (const n of NPCS) for (let i = 0; i < n.route.length; i++) npcSegs.push([n.route[i].x, n.route[i].y, n.route[(i + 1) % n.route.length].x, n.route[(i + 1) % n.route.length].y]);
    placePiers(nav, terrain, roadMask(), npcSegs);
    finishLinks(nav);
    await buildRaised(slice);
    // Trees: only on grass, clear of roads, buildings, water, props and each other.
    const placed: { x: number; y: number }[] = [];
    const clearOf = (x: number, y: number) =>
      tileAt(x, y) === T.Grass &&
      tileAt(x - 12, y) === T.Grass &&
      tileAt(x + 12, y) === T.Grass &&
      tileAt(x, y + 10) !== T.Water &&
      free(x, y) &&
      free(x, y - 14) &&
      !buildings.some(({ b, x: bx, y: by }) => x > bx + b.footprint.x0 - 22 && x < bx + b.footprint.x1 + 22 && y > by + b.footprint.y0 - 6 && y < by + 30) &&
      !LOCATIONS.some((l) => Math.hypot(l.at.x - x, l.at.y - y) < 40) &&
      !placed.some((q) => Math.hypot(q.x - x, q.y - y) < 18);
    for (const tc of buildTreeCandidates()) {
      await slice();
      if (!clearOf(tc.x, tc.y) || coveredByStructure(tc.x, tc.y) || inConnectorLane(tc.x, tc.y)) continue;
      placed.push(tc);
      treeSpots.push({ x: tc.x, y: tc.y, kind: tc.kind });
      const a = tree(tc.kind, tc.seed);
      const cw = a.frames[0].sprite.w;
      add(a, tc.x, tc.y, [4, -1, Math.round(cw * 0.42), 4]);
      block(tc.x - 4, tc.y - 4, tc.x + 3, tc.y);
      if (tc.kind === 'blossom') blossoms.push({ x: tc.x, y: tc.y - 26 });
    }
    cb.onBoot(0.25);
    lap('raised+trees');
    // Characters.
    heroSpr = hero();
    mounts = { pony: mount('pony'), dragon: mount('dragon') };
    player = {
      idle: { down: heroSpr.idle.down[0], up: heroSpr.idle.up[0], left: heroSpr.idle.left[0], right: heroSpr.idle.right[0] },
      walk: { down: heroSpr.walk.down, up: heroSpr.walk.up, left: heroSpr.walk.left, right: heroSpr.walk.right },
    };
    const looks = VILLAGER_LOOKS.map((l) => character(l));
    for (const n of NPCS) {
      await slice();
      npcs.push({ spr: looks[n.look % looks.length], x: n.route[0].x, y: n.route[0].y, route: n.route, i: 1 % n.route.length, wait: 0, dir: 'down', walk: 0, moving: false, name: n.name, line: n.line, talk: 0 });
    }
    // Hash deep link.
    const target = LOCATIONS.find((l) => '#' + l.hash === location.hash);
    const poiTarget = POIS.find((p) => p.mapped && '#' + p.id === location.hash);
    if (target) placeAt(target.at.x, target.at.y + 8);
    else if (poiTarget) placeAt(poiTarget.x, poiTarget.y + 14);
    // Ground last (largest bake), progress 25% -> 100%.
    lap('characters');
    ground = await bakedGround(terrain, (p) => cb.onBoot(0.25 + p * 0.75));
    lap('ground');
    if (destroyed) return;
    ready = true;
    snapCam();
    cb.onReady();
    start();
    // the race network takes a few hundred ms to build: do it while the visitor is still looking around
    const warm = () => {
      if (!destroyed) worldCourses();
    };
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(warm, { timeout: 10000 });
    else window.setTimeout(warm, 4000);
  }

  /** Draw `a` (or rows [sy0, sy1) of it) with its anchor at (x, y); only the part on screen is copied. */
  function blit(a: Anchored, x: number, y: number, cx: number, cy: number, sy0 = 0, sy1 = a.sprite.h) {
    const dx = Math.round(x - a.ax - cx);
    const dy = Math.round(y - a.ay - cy);
    const sx0 = Math.max(0, -dx);
    const sx1 = Math.min(a.sprite.w, view.W + 1 - dx);
    const r0 = Math.max(sy0, -dy);
    const r1 = Math.min(sy1, view.H + 1 - dy);
    if (sx1 <= sx0 || r1 <= r0) return;
    ctx.drawImage(a.sprite.canvas, sx0, r0, sx1 - sx0, r1 - r0, dx + sx0, dy + r0, sx1 - sx0, r1 - r0);
  }

  /** Sort key of the deck piece under an upper-level point: the span's south edge on the ground (32 px slices for tall decks). */
  const SLICE = 32;
  function spanKeyAt(s: Span, y: number): number {
    const r = spanRect(s);
    if (s.dir === 'h') return spanKey(s);
    return r.y0 + Math.min(s.length, Math.max(1, Math.ceil((y - r.y0) / SLICE)) * SLICE) + s.rise;
  }
  function deckKeyAt(x: number, y: number): number {
    for (const s of SPANS) {
      const r = spanRect(s);
      if (x >= r.x0 - 3 && x < r.x1 + 3 && y >= r.y0 - 3 && y <= r.y1 + 3) return spanKeyAt(s, y);
    }
    return y + RISE_VIADUCT;
  }
  /** Draw order of the hero on the upper level: just after the piece he stands on. */
  function upperKey(x: number, y: number): number {
    const up = upperAt(x, y);
    if (up?.flight) return flightGeom(up.flight).footY + 0.5;
    if (up?.span) return spanKeyAt(up.span, y) + 0.5;
    return deckKeyAt(x, y) + 0.5;
  }
  /** The ground point below an upper-level one (stairs interpolate the rise). */
  function groundOf(x: number, y: number, layer: number) {
    if (layer === 0) return { x, y };
    const up = upperAt(x, y);
    if (up?.flight) {
      const g = flightGeom(up.flight);
      return { x, y: y + up.flight.rise * Math.max(0, Math.min(1, 1 - (y - g.deck.y0) / Math.max(1, g.deck.y1 - g.deck.y0))) };
    }
    return { x, y: y + (up?.span?.rise ?? RISE_VIADUCT) };
  }

  async function buildRaised(slice: () => Promise<void>) {
    for (const p of nav.piers) {
      const s = SPANS.find((q) => q.id === p.span)!;
      add(pierSprite(s, Math.round(p.x * 7 + p.y * 13)), p.x, p.y, undefined, p.y - 0.01);
    }
    for (const s of SPANS) {
      await slice();
      const a = deckSprite(s);
      const r = spanRect(s);
      const par = s.kind === 'bridge' ? parapetSprite(s.length) : null;
      if (s.dir === 'h') {
        const piece = { rect: { x0: r.x0 - a.ax, y0: r.y0 - a.ay, x1: r.x0 - a.ax + a.sprite.w, y1: r.y0 - a.ay + a.sprite.h }, key: spanKey(s), a: 1 };
        pieces.push(piece);
        sortables.push({
          y: piece.key,
          draw: (c, cx, cy) => {
            c.globalAlpha = piece.a;
            blit(a, r.x0, r.y0, cx, cy);
            if (par) blit(par, r.x0, r.y0 + 6, cx, cy);
            c.globalAlpha = 1;
          },
        });
      } else {
        const n = Math.ceil(s.length / SLICE);
        const piece = { rect: { x0: r.x0 - a.ax, y0: r.y0 - a.ay, x1: r.x0 - a.ax + a.sprite.w, y1: r.y0 - a.ay + a.sprite.h }, key: spanKey(s), a: 1 };
        pieces.push(piece);
        for (let k = 0; k < n; k++) {
          const sy0 = k === 0 ? 0 : a.ay + k * SLICE;
          const sy1 = k === n - 1 ? a.sprite.h : a.ay + (k + 1) * SLICE;
          sortables.push({
            y: r.y0 + Math.min(s.length, (k + 1) * SLICE) + s.rise,
            draw: (c, cx, cy) => {
              c.globalAlpha = piece.a;
              blit(a, r.x0, r.y0, cx, cy, sy0, sy1);
              c.globalAlpha = 1;
            },
          });
        }
      }
    }
    for (const f of FLIGHTS) {
      const a = flightSprite(f);
      const g = flightGeom(f);
      const piece = { rect: { x0: f.x - a.ax, y0: g.footY - a.ay, x1: f.x - a.ax + a.sprite.w, y1: g.footY - a.ay + a.sprite.h }, key: g.footY, a: 1 };
      pieces.push(piece);
      sortables.push({
        y: g.footY,
        draw: (c, cx, cy) => {
          c.globalAlpha = piece.a;
          blit(a, f.x, g.footY, cx, cy);
          c.globalAlpha = 1;
        },
      });
    }
  }

  function enter(l: Location) {
    if (INTERIORS.includes(l.id)) {
      interior = { id: l.id as InteriorId, label: l.label };
      fade = reduced ? 0 : 1;
    }
    cb.open(l);
  }

  // ---------------- movement ----------------
  function placeAt(x: number, y: number, layer = 0) {
    // Nearest free spot (spiral search) on the level asked for.
    for (let r = 0; r < 64; r += 4)
      for (let a = 0; a < 16; a++) {
        const px = x + Math.round(Math.cos((a / 16) * Math.PI * 2) * r);
        const py = y + Math.round(Math.sin((a / 16) * Math.PI * 2) * r);
        if (navFeetFree(nav, layer, px, py)) {
          me.x = px;
          me.y = py;
          me.layer = layer;
          prev.x = px; // no interpolation streak across a teleport
          prev.y = py;
          baby.x = baby.px = px - 14;
          baby.y = baby.py = py - 2;
          trail.length = 0;
          vel.x = 0;
          vel.y = 0;
          return;
        }
      }
  }

  /** True when the feet box can walk the straight segment a->b on one level (sampled every 2 px). */
  function lineClear(a: { x: number; y: number }, b: { x: number; y: number }, layer: number) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.ceil(d / 2));
    for (let i = 1; i <= n; i++) if (!navFeetFree(nav, layer, a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n)) return false;
    return true;
  }
  /**
   * String-pull the grid path: keep only the corners the feet box cannot cut, so clicks walk in straight lines.
   * Each run of one level is pulled on its own; the cell where the level changes always stays a waypoint.
   */
  function smoothPath(from: { x: number; y: number; layer: number }, pts: { x: number; y: number; layer: number }[]) {
    if (pts.length < 2) return pts;
    const out: { x: number; y: number; layer: number }[] = [];
    let anchor: { x: number; y: number } = from;
    let i = 0;
    while (i < pts.length) {
      const layer = pts[i].layer;
      let end = i;
      while (end + 1 < pts.length && pts[end + 1].layer === layer) end++;
      let k = i;
      while (k <= end) {
        let j = Math.min(end, k + 24);
        while (j > k && !lineClear(anchor, pts[j], layer)) j--;
        out.push(pts[j]);
        anchor = pts[j];
        k = j + 1;
      }
      i = end + 1;
    }
    return out;
  }
  /** Walk to a point on a level (0 ground, 1 raised), then optionally open a location. */
  function walkTo(x: number, y: number, then: Location | null, layer = 0) {
    const cells = findPath(nav, { layer: me.layer, x: me.x, y: me.y }, { layer, x, y });
    if (!cells) return;
    path = smoothPath({ x: me.x, y: me.y, layer: me.layer }, cells.slice(1));
    pending = then;
    focus = null;
  }

  /** Blocked by a corner: if a 1-3 px sideways shift frees the way, slide that way instead of stopping dead. */
  function nudge(axis: 'x' | 'y', dt: number) {
    const along = axis === 'x' ? vel.x : vel.y;
    if (Math.abs(along) < 20 || !(keys.size > 0)) return false;
    for (const o of [1, 2, 3, -1, -2, -3]) {
      const nx = axis === 'x' ? me.x + along * dt : me.x + o;
      const ny = axis === 'x' ? me.y + o : me.y + along * dt;
      if (stepLayer(nav, me.layer, me.x, me.y, nx, ny) >= 0 && feetFree(me.x, me.y)) {
        const k = Math.min(1, (40 * dt) / Math.abs(o));
        if (axis === 'x') me.y += o * k;
        else me.x += o * k;
        return true;
      }
    }
    return false;
  }

  function step(dt: number) {
    simT += dt;
    if (interior) return;
    stepActivity(dt);
    const frozen = activity?.kind === 'fish' || activity?.kind === 'kart' || activity?.kind === 'ride' || (activity?.kind === 'race' && activity.s.phase !== 'run');
    let vx = 0;
    let vy = 0;
    let arrive = 1;
    if (!frozen && (keys.has('arrowleft') || keys.has('a'))) vx -= 1;
    if (!frozen && (keys.has('arrowright') || keys.has('d'))) vx += 1;
    if (!frozen && (keys.has('arrowup') || keys.has('w'))) vy -= 1;
    if (!frozen && (keys.has('arrowdown') || keys.has('s'))) vy += 1;
    if (vx || vy) {
      path = [];
      pending = null;
      focus = null;
    } else if (path.length) {
      const p = path[0];
      const dx = p.x - me.x;
      const dy = p.y - me.y;
      const d = Math.hypot(dx, dy);
      // Intermediate waypoints are passed without stopping; only the last one is arrived at.
      if (d < (path.length > 1 ? 5 : 2)) {
        path.shift();
        if (!path.length && pending) {
          const l = pending;
          pending = null;
          enter(l);
        }
      } else {
        vx = dx / d;
        vy = dy / d;
        // Ease into the final waypoint instead of braking late and sliding past it.
        if (path.length === 1) arrive = Math.max(0.2, Math.min(1, d / 18));
      }
    }
    const len = Math.hypot(vx, vy);
    if (len > 0) {
      vx /= len;
      vy /= len;
      // Facing with hysteresis: on a diagonal keep the current facing if it is one of the two components,
      // so the sprite never flickers between e.g. "up" and "right".
      const h: Dir = vx > 0 ? 'right' : 'left';
      const v: Dir = vy > 0 ? 'down' : 'up';
      const diag = Math.abs(vx) > 0.38 && Math.abs(vy) > 0.38;
      dir8 = diag ? (((vy > 0 ? 'down' : 'up') + (vx > 0 ? 'Right' : 'Left')) as Dir8) : Math.abs(vx) > Math.abs(vy) ? h : v;
      if (diag) {
        if (me.dir !== h && me.dir !== v) me.dir = Math.abs(vx) >= Math.abs(vy) ? h : v;
      } else me.dir = Math.abs(vx) > Math.abs(vy) ? h : v;
    }
    // Ease velocity toward the target (~0.1 s to full speed, ~0.08 s to stop): no abrupt starts or stops.
    const sp = (activity?.kind === 'race' ? SPEED * 1.8 : SPEED) * arrive;
    const tx = vx * sp;
    const ty = vy * sp;
    const k = 1 - Math.exp(-dt * (len > 0 ? 14 : 18));
    vel.x += (tx - vel.x) * k;
    vel.y += (ty - vel.y) * k;
    if (len === 0 && Math.hypot(vel.x, vel.y) < 3) {
      vel.x = 0;
      vel.y = 0;
    }
    if (vel.x || vel.y) {
      const ox = me.x;
      const oy = me.y;
      if (activity?.kind !== 'ride') {
        const lx = stepLayer(nav, me.layer, me.x, me.y, me.x + vel.x * dt, me.y);
        if (lx >= 0) {
          me.x += vel.x * dt;
          me.layer = lx;
        } else if (!nudge('x', dt)) vel.x = 0;
        const ly = stepLayer(nav, me.layer, me.x, me.y, me.x, me.y + vel.y * dt);
        if (ly >= 0) {
          me.y += vel.y * dt;
          me.layer = ly;
        } else if (!nudge('y', dt)) vel.y = 0;
      }
      if (me.x === ox && me.y === oy && path.length) path = []; // stuck: give up
      me.walk += Math.hypot(me.x - ox, me.y - oy);
    }
    me.moving = Math.hypot(vel.x, vel.y) > 12;
    // Companion: hover a little behind the player along the path they walked.
    if (qs.companion && activity?.kind !== 'ride') {
      const last = trail[trail.length - 1];
      if (!last || Math.hypot(last.x - me.x, last.y - me.y) > 2) trail.push({ x: me.x, y: me.y });
      if (trail.length > 40) trail.shift();
      const target = trail.length > 12 ? trail[trail.length - 12] : { x: me.x - 14, y: me.y - 2 };
      baby.px = baby.x;
      baby.py = baby.y;
      const dx = target.x - baby.x;
      const dy = target.y - baby.y;
      const d = Math.hypot(dx, dy);
      if (d > 60) {
        baby.x = target.x;
        baby.y = target.y;
      } else if (d > 0.5) {
        const k = 1 - Math.exp(-dt * 6);
        baby.x += dx * k;
        baby.y += dy * k;
        baby.walk += d * k;
        baby.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
      }
    }
    // Camera follows inside the fixed step so it is interpolated with the player (no relative wobble).
    // A gentle look-ahead (<= 10 px) along the walking direction, low-passed so it never twitches.
    const riding = activity?.kind === 'ride';
    const lk = reduced || focus || (activity && !riding) ? 0 : 1;
    const lkk = 1 - Math.exp(-dt * 2.6);
    let lax = Math.max(-10, Math.min(10, vel.x * 0.12));
    let lay = Math.max(-10, Math.min(10, vel.y * 0.12));
    if (riding) {
      // Ride camera: look a little way down the line, in proportion to the train's speed (none under reduced motion).
      const tr = trainAt(simT);
      const hd = railAt(tr.s);
      const f = Math.min(1, tr.speed / 120) * 26;
      lax = Math.cos(hd.a) * f;
      lay = Math.sin(hd.a) * f;
    }
    look.x += (lax * lk - look.x) * lkk;
    look.y += (lay * lk - look.y) * lkk;
    const ct = camTarget();
    const ck = reduced ? 1 : 1 - Math.exp(-dt * (riding ? 9 : 6.5));
    cam.x += (ct.x - cam.x) * ck;
    cam.y += (ct.y - cam.y) * ck;
    // End the long exponential tail so the camera comes to rest instead of creeping a device pixel at a time.
    if (Math.abs(ct.x - cam.x) < 0.04) cam.x = ct.x;
    if (Math.abs(ct.y - cam.y) < 0.04) cam.y = ct.y;
    // NPCs.
    for (const n of npcs) {
      if (n.talk > 0) {
        n.talk -= dt;
        n.moving = false;
        continue;
      }
      if (n.wait > 0) {
        n.wait -= dt;
        n.moving = false;
        continue;
      }
      const tgt = n.route[n.i];
      const dx = tgt.x - n.x;
      const dy = tgt.y - n.y;
      const d = Math.hypot(dx, dy);
      if (d < 1.5) {
        n.i = (n.i + 1) % n.route.length;
        n.wait = 1 + ((n.x * 7) % 3);
        continue;
      }
      const sp = (reduced ? 0 : 26) * dt;
      n.x += (dx / d) * Math.min(sp, d);
      n.y += (dy / d) * Math.min(sp, d);
      n.walk += Math.min(sp, d);
      n.moving = sp > 0;
      n.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    }
  }

  /** The station the train is at, or the nearest one behind/ahead when it runs (used when a ride has to end on the spot). */
  function stationNow(): number {
    const tr = trainAt(simT);
    if (tr.at >= 0) return tr.at;
    let best = 0;
    let bd = Infinity;
    STOPS.forEach((s, i) => {
      const d = Math.abs(s - tr.s);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  /** `station`: where a ride ends (default: the one the train is at / nearest to). */
  function endActivity(station?: number) {
    // Leaving the karts: a finished race is committed first; the hero goes back where he stood by the arch.
    if (activity?.kind === 'kart') {
      const r = activity.s.race;
      if (r && (r.phase === 'finish' || r.phase === 'results') && !activity.s.saved) commitKartRace(activity.s);
      if (kartReturn) {
        placeAt(kartReturn.x, kartReturn.y);
        kartReturn = null;
      }
      kartTouch.on = false;
      keys.clear();
      audio?.cars([]);
      audio?.ambience(zoneNow());
      if (kartStage !== null) {
        kartStage = null;
        cb.onRace?.(null);
      }
    }
    // Getting off the train: onto the platform of that station, on the upper level.
    if (activity?.kind === 'ride') {
      const st = STATIONS[station ?? stationNow()];
      rideZoom = false;
      layout();
      placeAt(st.at.x, st.at.y, 1);
      me.dir = 'down';
      dir8 = 'down';
      focus = null;
      look.x = 0;
      look.y = 0;
      fade = reduced ? 0 : 0.7;
      snapCam();
      cb.onToast(`You step off at ${st.name}.`);
    }
    activity = null;
    held = false;
    pressed = false;
    lastActivityLabel = '';
    cb.onActivity(null);
  }

  /** Board the train that stands at station i. */
  function boardTrain(i: number) {
    const st = STATIONS[i];
    path = [];
    pending = null;
    vel.x = 0;
    vel.y = 0;
    keys.clear();
    cb.onPrompt(null);
    lastPrompt = '';
    activity = { kind: 'ride', s: { at: i, wantOff: false, card: { name: st.name, t: simT }, eta: 0 } };
    me.layer = 1;
    rideZoom = true;
    layout();
    fade = reduced ? 0 : 0.7;
    const tr = trainAt(simT);
    const p = railAt(tr.s);
    me.x = prev.x = p.x;
    me.y = prev.y = p.y;
    snapCam();
    cb.onToast('Riding the enchanted railway. Press Esc to get off at the next stop.');
    audio?.play('whistle');
    emitImpact('station');
  }

  /** Esc / the touch button: get off at the next stop (right away if the train is standing at one). */
  function leaveRide() {
    if (activity?.kind !== 'ride') return;
    const tr = trainAt(simT);
    if (tr.at >= 0) return endActivity(tr.at);
    activity.s.wantOff = true;
    lastActivityLabel = '';
    cb.onToast(`Getting off at ${STATIONS[tr.next].name}.`);
  }

  /** Instant travel (reduced motion): step off at the next stop without riding there. */
  function rideSkip() {
    if (activity?.kind !== 'ride') return;
    const tr = trainAt(simT);
    endActivity(tr.at >= 0 ? (tr.at + 1) % STATIONS.length : tr.next);
  }

  // ---------------- karts ----------------
  /** Where the sound bed belongs: the wood in the north-west, the harbour in the south, the town otherwise. */
  function zoneNow(): 'town' | 'wood' | 'harbour' | 'race' {
    if (activity?.kind === 'kart' && activity.s.race) return 'race';
    const tx = me.x / TILE;
    const ty = me.y / TILE;
    if (tx < 34 && ty < 31) return 'wood';
    if (ty > 62) return 'harbour';
    return 'town';
  }

  function setKartStage(stage: RaceStage | null) {
    if (stage === kartStage) return;
    kartStage = stage;
    cb.onRace?.(stage);
  }

  function setupNow(): RaceSetup {
    if (activity?.kind === 'kart') return activity.s.setup;
    return fitSetup(loadSetup(store()), getProfile());
  }

  /** Open the garage at the arch: nothing moves until a race is chosen. */
  function openGarage() {
    kartReturn = { x: me.x, y: me.y };
    activity = { kind: 'kart', s: menuSession(fitSetup(loadSetup(store()), getProfile()), reduced) };
    path = [];
    pending = null;
    vel.x = 0;
    vel.y = 0;
    keys.clear();
    lastActivityLabel = '';
    setKartStage('menu');
    audio?.play('ui');
    cb.onToast('Kart garage: pick a course and a kart, then start your engine. Esc to leave.');
  }

  function beginRace(setup: RaceSetup) {
    if (activity?.kind !== 'kart') return;
    const env = { terrain, blocked: (x: number, y: number) => !navFree(nav, 0, x, y), profile: getProfile(), reduced };
    const s = startSession(env, setup, kartSeed++);
    activity = { kind: 'kart', s };
    const pk = s.race!.racers[0].car;
    me.x = prev.x = pk.x;
    me.y = prev.y = pk.y;
    keys.clear();
    fade = reduced ? 0 : 0.8;
    lastActivityLabel = '';
    snapCam();
    fillHud(s);
    setKartStage('countdown');
    audio?.ambience('race');
    cb.onToast(`${s.course!.name}: ${s.hud.laps > 1 ? `${s.hud.laps} laps` : 'one run'}. Hold the gas as the last light goes on for a boost start.`);
  }

  function restartKarts() {
    if (activity?.kind !== 'kart' || !activity.s.race) return;
    const s = activity.s;
    if (s.race && (s.race.phase === 'finish' || s.race.phase === 'results') && !s.saved) commitKartRace(s);
    beginRace(s.setup);
  }

  function kartToMenu() {
    if (activity?.kind !== 'kart') return;
    const s = activity.s;
    if (s.race && (s.race.phase === 'finish' || s.race.phase === 'results') && !s.saved) commitKartRace(s);
    const pos = kartReturn;
    activity = { kind: 'kart', s: menuSession(s.setup, reduced) };
    if (pos) {
      me.x = prev.x = pos.x;
      me.y = prev.y = pos.y;
    }
    fade = reduced ? 0 : 0.6;
    lastActivityLabel = '';
    snapCam();
    audio?.cars([]);
    audio?.ambience(zoneNow());
    setKartStage('menu');
  }

  /** Commit a finished race: the profile (race.ts does the learning), the journal, the sounds. Once per race. */
  function commitKartRace(ks: KartSession) {
    if (ks.saved) return;
    ks.saved = true;
    const profile = getProfile();
    const r = buildResults(ks, profile);
    saveProfile(store(), profile);
    if (!r) return;
    const best = ks.course?.id === 'paddock';
    qs = {
      ...qs,
      kartBest: best && r.commit?.record && r.me.time > 0 ? r.me.time : qs.kartBest,
      kartBestLap: best && r.bestLap != null ? Math.min(qs.kartBestLap ?? Infinity, r.bestLap) : qs.kartBestLap,
      kartWins: (qs.kartWins ?? 0) + (r.rows.length > 1 && r.me.place === 1 ? 1 : 0),
      kartCoins: (qs.kartCoins ?? 0) + r.coins,
    };
    saveState(qs);
    cb.onJournal(qs);
    cb.onToast(r.rows.length > 1 ? (r.me.place === 1 ? `You won on ${r.course}!` : `${r.course}: ${ordinal(r.me.place).toLowerCase()} place`) : `${r.course}: ${r.me.time.toFixed(1)} s`);
    for (const k of r.newKarts) cb.onToast(`New kart unlocked: ${k.name}`);
    if (r.me.podium) audio?.play('podium');
  }

  /** Race events -> sound and impact frames (the visuals are handled by karts.ts). */
  function kartEvent(ks: KartSession, e: RaceEvent) {
    const race = ks.race!;
    const pl = race.racers[0].car;
    const pan = Math.max(-1, Math.min(1, (e.x - pl.x) / 240));
    const mine = e.id === 0;
    switch (e.type) {
      case 'lights':
        audio?.play('lights', { value: e.a });
        break;
      case 'go':
        audio?.play('go');
        emitImpact('start');
        break;
      case 'start-boost':
        if (mine) audio?.play('start-boost');
        break;
      case 'checkpoint':
        audio?.play('checkpoint');
        break;
      case 'lap':
        if (mine) audio?.play('lap');
        break;
      case 'final-lap':
        audio?.play('final-lap');
        break;
      case 'finish':
        if (mine) {
          audio?.play('finish');
          emitImpact('finish');
        }
        break;
      case 'coin':
        audio?.play('coin', { value: e.a });
        break;
      case 'boost':
        if (mine) audio?.play('boost', { value: e.a });
        break;
      case 'drift-tier':
        if (mine) audio?.play('drift-tier', { value: Math.min(2, e.a) });
        break;
      case 'great-drift':
        if (mine) {
          audio?.play('great-drift');
          emitImpact('drift');
        }
        break;
      case 'overtake':
        audio?.play('overtake');
        emitImpact('overtake');
        break;
      case 'wall':
        if (mine) audio?.play('wall', { gain: Math.min(1, e.a / 160) });
        break;
      case 'bump':
        audio?.play('bump', { pan, gain: Math.min(1, e.a / 120) });
        break;
      case 'respawn':
        if (mine) audio?.play('respawn');
        break;
    }
  }

  function kartInput(ks: KartSession) {
    kartKeys.left = keys.has('arrowleft') || keys.has('a');
    kartKeys.right = keys.has('arrowright') || keys.has('d');
    kartKeys.up = keys.has('arrowup') || keys.has('w');
    kartKeys.down = keys.has('arrowdown') || keys.has('s');
    kartKeys.brakeKey = keys.has('z') || keys.has('x') || keys.has('b');
    kartKeys.drift = keys.has('shift') || keys.has(' ');
    kartKeys.reset = keys.has('r');
    mapInput(ks, kartKeys, kartTouch, kartPin);
  }

  function stepActivity(dt: number) {
    if (!activity) return;
    const press = pressed;
    pressed = false;
    if (activity.kind === 'ride') {
      const r = activity.s;
      const tr = trainAt(simT);
      const p = railAt(tr.s);
      me.x = p.x;
      me.y = p.y;
      me.moving = false;
      if (tr.at !== r.at) {
        r.at = tr.at;
        if (tr.at >= 0) {
          const st = STATIONS[tr.at];
          if (r.wantOff) return endActivity(tr.at);
          r.card = { name: st.name, t: simT };
          cb.onToast(`Arriving at ${st.name}.`);
          emitImpact('station', { caption: st.name.toUpperCase() });
        }
      }
      const label = tr.at >= 0 ? `Riding the railway: stopped at ${STATIONS[tr.at].name}` : `Riding the railway: next stop ${STATIONS[tr.next].name}`;
      if (label !== lastActivityLabel) {
        lastActivityLabel = label;
        cb.onActivity(label);
      }
      return;
    }
    if (activity.kind === 'kart') {
      const ks = activity.s;
      me.moving = false;
      if (!ks.race) {
        if (lastActivityLabel !== 'Kart garage') {
          lastActivityLabel = 'Kart garage';
          cb.onActivity('Kart garage');
        }
        return;
      }
      kartInput(ks);
      const events = stepSession(ks, dt, kartPin);
      const pk = ks.race.racers[0].car;
      me.x = pk.x;
      me.y = pk.y;
      for (const e of events) kartEvent(ks, e);
      const ph = ks.race.phase;
      if (ph === 'results' && !ks.saved) commitKartRace(ks);
      setKartStage(ph);
      const label = ph === 'countdown' ? 'Kart race starting' : ph === 'race' ? 'Kart race under way' : ph === 'finish' ? 'Kart race finished' : 'Kart race results';
      if (label !== lastActivityLabel) {
        lastActivityLabel = label;
        cb.onActivity(label);
      }
      return;
    }
    if (activity.kind === 'fish') {
      const cur: FishingState = activity.s.phase === 'result' && press ? startFishing() : activity.s;
      const before = cur.phase;
      const ns = stepFishing(cur, dt, held, press);
      activity = { kind: 'fish', s: ns };
      me.dir = 'down';
      dir8 = 'down';
      if (ns.phase === 'result' && before !== 'result') {
        const f = ns.fish;
        if (f) {
          qs = { ...qs, fish: { ...qs.fish, [f.id]: (qs.fish[f.id] ?? 0) + 1 } };
          saveState(qs);
          cb.onToast(`You caught a ${f.name}!`);
          commit({ event: 'fish' });
        }
      }
    } else {
      const s0 = activity.s;
      activity.s = stepRace(activity.s, dt, me, RACE_TRACK, qs.bestRace);
      if (activity.s.phase === 'finish' && s0.phase !== 'finish') {
        const time = activity.s.time;
        if (qs.bestRace === null || time < qs.bestRace) qs = { ...qs, bestRace: time };
        saveState(qs);
        cb.onToast(`Lap finished in ${fmtTime(time)}${activity.s.best ? ' (new best!)' : ''}`);
        commit({ event: 'race' });
      }
      if (activity.s.phase === 'finish' && activity.s.t > 3.5) return endActivity();
    }
    const label = activity.kind === 'fish' ? fishingLabel(activity.s) : activity.s.phase === 'countdown' ? 'Race starting' : activity.s.phase === 'run' ? 'Racing: ride through the flags in order' : 'Race finished';
    if (label !== lastActivityLabel) {
      lastActivityLabel = label;
      cb.onActivity(label);
    }
  }

  // ---------------- camera ----------------
  function camTarget() {
    const f = focus ?? me;
    // Karts: look ahead along the velocity (smoothed in karts.ts) so the road ahead stays readable.
    const lk = activity?.kind === 'kart' && activity.s.race ? activity.s.look : null;
    return {
      x: Math.max(0, Math.min(WORLD_W - view.W, f.x + (lk ? lk.x : look.x) - view.W / 2)),
      y: Math.max(0, Math.min(WORLD_H - view.H, f.y + (lk ? lk.y : look.y) - 12 - view.H / 2)),
    };
  }
  function snapCam() {
    const t = camTarget();
    cam.x = t.x;
    cam.y = t.y;
    camPrev.x = t.x;
    camPrev.y = t.y;
  }

  // ---------------- drawing ----------------
  const waterHi = rgb('C');
  function drawWater(t: number, cx: number, cy: number) {
    if (!ground) return;
    const tx0 = Math.max(0, Math.floor(cx / TILE));
    const ty0 = Math.max(0, Math.floor(cy / TILE));
    const tx1 = Math.min(TW - 1, Math.ceil((cx + view.W) / TILE));
    const ty1 = Math.min(TH - 1, Math.ceil((cy + view.H) / TILE));
    ctx.fillStyle = `rgb(${waterHi[0]},${waterHi[1]},${waterHi[2]})`;
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++) {
        if (terrain[ty * TW + tx] !== T.Water || ground.waterDist[ty * TW + tx] < 1.5) continue;
        const h = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
        const phase = (h % 100) / 100;
        const k = reduced ? 0.5 : (t * 0.35 + phase) % 1;
        if (k > 0.75) continue;
        const x = tx * TILE + (h % 9) + Math.round(Math.sin((t + phase * 6) * 1.3) * (reduced ? 0 : 2));
        const y = ty * TILE + ((h >> 5) % 12) + 2;
        const w = 3 + ((h >> 9) % 4);
        ctx.fillRect(x - cx, y - cy, w, 1);
        if (k < 0.3) ctx.fillRect(x - cx + 1, y - cy - 1, w - 2, 1);
      }
  }

  /** Snap a logical coordinate to the device-pixel grid (moving things glide in 1-device-px steps). */
  const snap = (v: number) => Math.round(v * view.s) / view.s;

  function drawChar(spr: CharacterSprites, x: number, y: number, dir: Dir, moving: boolean, walk: number, cx: number, cy: number) {
    castShadow(ctx, snap(x + 1 - cx), snap(y - cy), 6, 2, 0.28);
    const a = moving ? spr.walk[dir][Math.floor(walk / 7) % spr.walk[dir].length] : spr.idle[dir];
    ctx.drawImage(a.sprite.canvas, snap(x - a.ax - cx), snap(y - a.ay - cy));
  }

  /** A small parchment bubble with a red "!" above a quest giver. */
  function drawOffer(x: number, y: number, cx: number, cy: number, t: number) {
    const bx = snap(x - cx) - 4;
    const by = snap(y - cy) - 10 + (reduced ? 0 : Math.round(Math.sin(t * 3) * 1.5));
    ctx.fillStyle = PAL.K;
    ctx.fillRect(bx - 1, by - 1, 9, 11);
    ctx.fillStyle = PAL['6'];
    ctx.fillRect(bx, by, 7, 9);
    ctx.fillStyle = PAL.I;
    ctx.fillRect(bx, by, 7, 1);
    drawText(ctx, '!', bx + 2, by + 2, '3');
  }

  /** The player: 8-direction hero, breathing idle, fishing poses, or riding a mount during the race. */
  function drawHero(x: number, y: number, cx: number, cy: number, t: number) {
    if (activity?.kind === 'kart' && activity.s.race) return; // the hero is in the kart
    const put = (a: Anchored, ax = x, ay = y) => ctx.drawImage(a.sprite.canvas, snap(ax - a.ax - cx), snap(ay - a.ay - cy));
    if (activity?.kind === 'race') {
      const m = qs.companion ? mounts.dragon : mounts.pony;
      const d = me.dir;
      const frames = m.walk[d];
      const f = me.moving ? frames[Math.floor(me.walk / 6) % frames.length] : frames[0];
      castShadow(ctx, snap(x + 1 - cx), snap(y - cy), 10, 3, 0.28);
      const rider = heroSpr.ride[d];
      const seat = m.saddle[d];
      // Mount first, rider on top in every direction (from behind we see the rider's back over the saddle).
      put(f);
      put(rider, x + seat.x, y + seat.y);
      return;
    }
    castShadow(ctx, snap(x + 1 - cx), snap(y - cy), 6, 2, 0.28);
    if (activity?.kind === 'fish') {
      const s = activity.s;
      const a = s.phase === 'cast' ? heroSpr.fish.cast[Math.min(heroSpr.fish.cast.length - 1, Math.floor((s.t / 0.7) * heroSpr.fish.cast.length))] : heroSpr.fish.hold;
      put(a);
      return;
    }
    if (me.moving) {
      const frames = heroSpr.walk[dir8];
      put(frames[Math.floor(me.walk / 6) % frames.length]);
    } else {
      const frames = heroSpr.idle[dir8];
      put(frames[reduced ? 0 : Math.floor(t * 1.4) % frames.length]);
    }
  }

  function draw(t: number, alpha: number) {
    const s = view.s;
    if (interior) {
      ctx.setTransform(s, 0, 0, s, 0, 0);
      drawInterior(ctx, interior.id, view.W, view.H, t, reduced, player, interior.label);
      if (fade > 0) {
        ctx.globalAlpha = Math.min(1, fade);
        ctx.fillStyle = PAL.K;
        ctx.fillRect(0, 0, view.W, view.H);
        ctx.globalAlpha = 1;
      }
      return;
    }
    // Interpolated camera snapped to device pixels. Static art is drawn at integer logical offsets from
    // (cx, cy); the sub-pixel remainder becomes a whole-device-pixel translate, so the world glides smoothly.
    const shk = activity?.kind === 'kart' && activity.s.race ? shakeOffset(activity.s, t) : 0; // <= 2 px on wall hits, never under reduced motion
    const camIx = camPrev.x + (cam.x - camPrev.x) * alpha;
    const camIy = camPrev.y + (cam.y - camPrev.y) * alpha;
    const camX = snap(camIx) + shk;
    const camY = snap(camIy) - shk;
    // Characters are placed relative to the camera and rounded ONCE (not each to the device grid
    // separately), so a hero held at a steady offset by the camera never flickers by a device pixel.
    const relX = (wx: number) => camX + snap(wx - camIx);
    const relY = (wy: number) => camY + snap(wy - camIy);
    const cx = Math.floor(camX);
    const cy = Math.floor(camY);
    ctx.setTransform(s, 0, 0, s, -Math.round((camX - cx) * s), -Math.round((camY - cy) * s));
    ctx.fillStyle = PAL.b;
    ctx.fillRect(0, 0, view.W + 1, view.H + 1);
    if (ground) {
      const c0 = Math.max(0, Math.floor(cx / CS));
      const c1 = Math.min(ground.cols - 1, Math.floor((cx + view.W) / CS));
      const r0 = Math.max(0, Math.floor(cy / CS));
      const r1 = Math.min(ground.rows - 1, Math.floor((cy + view.H) / CS));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) ctx.drawImage(ground.chunks[r * ground.cols + c], c * CS - cx, r * CS - cy);
    }
    drawWater(t, cx, cy);
    // Raised spans cast a soft shadow on the ground below them (the span's rect moved down by its rise).
    ctx.fillStyle = PAL.K;
    ctx.globalAlpha = 0.2;
    for (const sp of SPANS) {
      const g = spanGround(sp);
      if (g.x1 < cx || g.x0 > cx + view.W || g.y1 < cy || g.y0 > cy + view.H) continue;
      ctx.fillRect(g.x0 - cx, g.y0 - cy, g.x1 - g.x0, g.y1 - g.y0);
    }
    ctx.globalAlpha = 1;
    if (activity?.kind === 'kart' && activity.s.race) drawKartGround(ctx, activity.s, cx, cy, view.W, view.H, t);

    // Y-sorted world.
    const list: Sortable[] = [];
    const margin = 200; // tall sprites (castle, lighthouse) must not pop in at the bottom edge
    for (const s of sortables) if (s.y > cy - 20 && s.y < cy + view.H + margin) list.push(s);
    // Quest givers with something on offer get a bobbing "!" (the dragon's roost too).
    const offers = questGiversOnOffer(qs);
    if (offers.has('Ember the dragon')) {
      const roost = POIS.find((p) => p.id === 'roost');
      if (roost) list.push({ y: roost.y + 1, draw: () => drawOffer(roost.x, roost.y - 40, cx, cy, t) });
    }
    // Characters render at positions interpolated between the last two fixed simulation steps.
    const clear = activity?.kind === 'kart' ? activity.s.fns : null; // villagers keep off the race roads
    for (const n of npcs)
      if (n.x > cx - 20 && n.x < cx + view.W + 20 && !(clear && clear.nearRoute(n.x, n.y))) {
        const p = npcPrev.get(n) ?? n;
        const nx = relX(p.x + (n.x - p.x) * alpha);
        const ny = relY(p.y + (n.y - p.y) * alpha);
        const offer = !!n.name && offers.has(n.name);
        list.push({
          y: ny,
          draw: () => {
            drawChar(n.spr, nx, ny, n.dir, n.moving, n.walk, cx, cy);
            if (offer) drawOffer(nx, ny - 32, cx, cy, t);
          },
        });
      }
    for (const p of POIS) {
      if (p.action.type !== 'pickup' || !poiActive(p)) continue;
      if (p.x < cx - 20 || p.x > cx + view.W + 20 || p.y < cy - 20 || p.y > cy + view.H + 30) continue;
      list.push({ y: p.y, draw: () => drawPickup(p, cx, cy, t) });
    }
    if (qs.companion && activity?.kind !== 'ride') {
      if (!babySpr) babySpr = babyDragon();
      const bx = relX(baby.px + (baby.x - baby.px) * alpha);
      const by = relY(baby.py + (baby.y - baby.py) * alpha);
      const frames = babySpr[baby.dir];
      const f = frames[reduced ? 0 : Math.floor(t * 6) % frames.length];
      list.push({ y: me.layer === 1 ? keyOfHero - 0.3 : by, draw: () => ctx.drawImage(f.sprite.canvas, snap(bx - f.ax - cx), snap(by - f.ay - cy)) });
    }
    if (activity?.kind === 'kart' && activity.s.race) kartItems(activity.s, alpha, snap, list);
    const px = relX(prev.x + (me.x - prev.x) * alpha);
    const py = relY(prev.y + (me.y - prev.y) * alpha);
    lastDbg = { t, playerScreenX: Math.round((px - camX) * s), playerScreenY: Math.round((py - camY) * s), camX: Math.round(camX * s), camY: Math.round(camY * s) };
    // The hero's draw key: upper level = just after the deck or stair he stands on; in the link rows of a stair he
    // is drawn in front of its foot; on the ground by his y.
    const linkF = me.layer === 0 ? FLIGHTS.find((f) => { const g = flightGeom(f); return px >= g.link.x0 - 4 && px < g.link.x1 + 4 && py >= g.link.y0 - 6 && py < g.footY + 4; }) : undefined;
    const heroKey = me.layer === 1 ? upperKey(px, py) : linkF ? flightGeom(linkF).footY + 0.5 : py;
    keyOfHero = heroKey;
    // Spans, stairs: about half opacity while the ground hero is hidden behind them (never when he is on the upper level).
    const dtf = Math.min(0.1, Math.max(0, t - lastDrawT));
    lastDrawT = t;
    for (const pc of pieces) {
      const hidden = me.layer === 0 && !linkF && activity?.kind !== 'ride' && py < pc.key && px + 8 > pc.rect.x0 && px - 8 < pc.rect.x1 && py > pc.rect.y0 && py - 30 < pc.rect.y1;
      const target = hidden ? 0.5 : 1;
      pc.a = reduced ? target : pc.a + (target - pc.a) * Math.min(1, dtf * 10);
      if (Math.abs(pc.a - target) < 0.02) pc.a = target;
    }
    if (activity?.kind !== 'ride') list.push({ y: heroKey, draw: () => drawHero(px, py, cx, cy, t) });
    // The enchanted train: one always-running loop, the same function of the sim clock everywhere.
    {
      const tr = trainAt(simT - STEP * (1 - alpha));
      for (const car of carsAt(tr.s)) {
        if (car.x < cx - 40 || car.x > cx + view.W + 40 || car.y < cy - 60 || car.y > cy + view.H + 60) continue;
        const a = carSprite(car.heading, car.engine);
        const rx = relX(car.x);
        const ry = relY(car.y);
        list.push({ y: deckKeyAt(car.x, car.y) + 0.4, draw: () => ctx.drawImage(a.sprite.canvas, snap(rx - a.ax - cx), snap(ry - a.ay - cy)) });
      }
    }
    list.sort((a, b) => a.y - b.y);
    for (const s of list) s.draw(ctx, cx, cy, t);

    if (!reduced) {
      // Chimney smoke.
      for (const ch of chimneys) {
        for (let k = 0; k < 5; k++) {
          const ph = (t * 0.45 + k / 5) % 1;
          const x = ch.x + Math.sin((ph + k) * 4) * 2 + ph * 6 - cx;
          const y = ch.y - ph * 22 - cy;
          ctx.globalAlpha = 0.55 * (1 - ph);
          ctx.fillStyle = PAL.M;
          const s = 2 + Math.floor(ph * 3);
          ctx.fillRect(Math.round(x), Math.round(y), s, s);
        }
      }
      ctx.globalAlpha = 1;
      // Falling blossom petals.
      ctx.fillStyle = PAL.q;
      for (const b of blossoms) {
        for (let k = 0; k < 3; k++) {
          const ph = (t * 0.25 + k / 3 + b.x * 0.01) % 1;
          ctx.fillRect(Math.round(b.x + Math.sin(ph * 9 + k) * 10 + k * 5 - cx), Math.round(b.y + ph * 34 - cy), 1, 1);
        }
      }
      // Antenna beacon.
      if (Math.floor(t * 1.5) % 2 === 0) {
        ctx.fillStyle = PAL['4'];
        for (const b of beacons) ctx.fillRect(b.x - 1 - cx, b.y - 1 - cy, 3, 3);
      }
      // Butterflies over the meadows.
      for (let i = 0; i < 6; i++) {
        const bx = ((i * 271) % WORLD_W) + Math.sin(t * 0.7 + i) * 30;
        const by = ((i * 433 + 300) % (WORLD_H - 300)) + Math.cos(t * 0.9 + i * 2) * 20;
        if (bx < cx || bx > cx + view.W || by < cy || by > cy + view.H) continue;
        ctx.fillStyle = PAL[i % 2 ? '6' : 'Q'];
        const flap = Math.floor(t * 8 + i) % 2;
        ctx.fillRect(Math.round(bx - cx) - 1, Math.round(by - cy), 1, flap ? 1 : 2);
        ctx.fillRect(Math.round(bx - cx) + 1, Math.round(by - cy), 1, flap ? 1 : 2);
      }
    }
    if (activity?.kind === 'kart' && activity.s.race) drawKartFx(ctx, activity.s, cx, cy, t);
    drawActivityWorld(cx, cy, t);
    // Screen-space UI (no camera offset).
    ctx.setTransform(s, 0, 0, s, 0, 0);
    if (activity?.kind === 'fish') drawFishingUI(ctx, activity.s, view.W, view.H);
    if (activity?.kind === 'race') drawRaceUI(ctx, activity.s, view.W, view.H, RACE_TRACK.length - 1, qs.bestRace);
    if (activity?.kind === 'kart') drawKartConfetti(ctx, activity.s, view.W, view.H);
    if (activity?.kind === 'ride' && activity.s.card) drawStationCard(activity.s.card, simT);
    if (fade > 0) {
      ctx.globalAlpha = Math.min(1, fade);
      ctx.fillStyle = PAL.K;
      ctx.fillRect(0, 0, view.W, view.H);
      ctx.globalAlpha = 1;
    }
  }

  /** The station name card shown on arrival: a small parchment plate at the top of the screen. */
  function drawStationCard(card: { name: string; t: number }, now: number) {
    const age = now - card.t;
    if (age < 0 || age > 4.4) return;
    const a = reduced ? 1 : Math.min(1, age / 0.35, (4.4 - age) / 0.6);
    const label = card.name.toUpperCase();
    const w = textWidth(label) + 16;
    const x = Math.round((view.W - w) / 2);
    const y = 16;
    ctx.globalAlpha = Math.max(0, a);
    ctx.fillStyle = PAL.K;
    ctx.fillRect(x - 1, y - 1, w + 2, 22);
    ctx.fillStyle = PAL['6'];
    ctx.fillRect(x, y, w, 20);
    ctx.fillStyle = PAL.I;
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + 19, w, 1);
    drawText(ctx, label, x + 8, y + 7, '3');
    ctx.globalAlpha = 1;
  }

  function drawPickup(p: Poi, cx: number, cy: number, t: number) {
    const kind = p.icon === 'egg' ? 'dragonEgg' : 'blueprint';
    const made = FANTASY_KINDS[kind]?.(p.id);
    const bob = reduced ? 0 : Math.round(Math.sin(t * 3 + p.x) * 1);
    castShadow(ctx, Math.round(p.x - cx), Math.round(p.y - cy), 5, 2, 0.25);
    if (made) {
      const f = 'frames' in made ? made.frames[0] : made;
      ctx.drawImage(f.sprite.canvas, Math.round(p.x - f.ax - cx), Math.round(p.y - f.ay - cy) - bob);
      return;
    }
    // Fallback art until the fantasy kit provides one.
    const x = Math.round(p.x - cx);
    const y = Math.round(p.y - cy) - bob;
    if (kind === 'dragonEgg') {
      ctx.fillStyle = PAL.K;
      ctx.fillRect(x - 4, y - 11, 8, 11);
      ctx.fillStyle = PAL.I;
      ctx.fillRect(x - 3, y - 10, 6, 9);
      ctx.fillStyle = PAL.U;
      ctx.fillRect(x - 2, y - 8, 2, 2);
      ctx.fillRect(x + 1, y - 5, 2, 2);
    } else {
      ctx.fillStyle = PAL.K;
      ctx.fillRect(x - 6, y - 7, 12, 7);
      ctx.fillStyle = PAL.S;
      ctx.fillRect(x - 5, y - 6, 10, 5);
      ctx.fillStyle = PAL.B;
      ctx.fillRect(x - 1, y - 7, 2, 7);
    }
    // a little sparkle so it can be spotted
    if (!reduced && Math.floor(t * 2 + p.x) % 3 === 0) {
      ctx.fillStyle = PAL.M;
      ctx.fillRect(x + 4, y - 12, 1, 1);
    }
  }

  function drawActivityWorld(cx: number, cy: number, t: number) {
    if (activity?.kind === 'fish' && (activity.s.phase === 'wait' || activity.s.phase === 'bite' || activity.s.phase === 'reel')) {
      const bx = Math.round(FISHING_WATER.x - cx);
      const dip = activity.s.phase === 'bite' ? 2 : 0;
      const by = Math.round(FISHING_WATER.y - cy) + dip + (reduced ? 0 : Math.round(Math.sin(t * 4) * 0.6));
      // line from the rod tip
      ctx.strokeStyle = PAL.M;
      ctx.lineWidth = 1 / view.s;
      ctx.beginPath();
      ctx.moveTo(me.x + 6 - cx, me.y - 16 - cy);
      ctx.lineTo(bx + 0.5, by - 2);
      ctx.stroke();
      const bob = FANTASY_KINDS.bobber?.();
      if (bob) {
        const f = 'frames' in bob ? bob.frames[Math.floor(t * 4) % bob.frames.length] : bob;
        ctx.drawImage(f.sprite.canvas, bx - f.ax, by - f.ay);
      } else {
        ctx.fillStyle = PAL.K;
        ctx.fillRect(bx - 2, by - 4, 4, 5);
        ctx.fillStyle = PAL['4'];
        ctx.fillRect(bx - 1, by - 3, 2, 2);
        ctx.fillStyle = PAL.M;
        ctx.fillRect(bx - 1, by - 1, 2, 1);
      }
      if (activity.s.phase === 'bite') {
        ctx.fillStyle = PAL.W;
        ctx.fillRect(bx - 4, by + 1, 2, 1);
        ctx.fillRect(bx + 3, by + 1, 2, 1);
      }
    }
    // Race flags are always visible on the course; during a race the next one glows.
    const next = activity?.kind === 'race' && activity.s.phase === 'run' ? activity.s.next : -1;
    RACE_TRACK.forEach((f, i) => {
      if (i === 0) return;
      const x = Math.round(f.x - cx);
      const y = Math.round(f.y - cy);
      if (x < -20 || x > view.W + 20 || y < -30 || y > view.H + 20) return;
      const made = FANTASY_KINDS.raceFlag?.(String(i));
      if (i === next) {
        ctx.globalAlpha = 0.35 + 0.25 * Math.sin(t * 6);
        ctx.fillStyle = PAL['6'];
        ctx.fillRect(x - 9, y - 4, 18, 5);
        ctx.globalAlpha = 1;
      }
      if (made) {
        const fr = 'frames' in made ? made.frames[Math.floor(t * 3) % made.frames.length] : made;
        ctx.drawImage(fr.sprite.canvas, x - fr.ax, y - fr.ay);
      } else {
        ctx.fillStyle = PAL.K;
        ctx.fillRect(x, y - 18, 1, 18);
        ctx.fillStyle = i === next ? PAL['3'] : PAL['5'];
        ctx.fillRect(x + 1, y - 18, 7, 5);
        drawText(ctx, String(i), x + 3, y - 18, 'K');
      }
    });
  }

  // ---------------- interaction + DOM sync ----------------
  function stationPrompt(i: number): string {
    const tr = trainAt(simT);
    if (tr.at === i) return tr.eta > 0.8 ? 'BOARD THE TRAIN' : 'TRAIN LEAVING';
    const n = Math.max(1, Math.ceil(untilAt(simT, i)));
    return `NEXT TRAIN IN ${n}S`;
  }

  function updateNear() {
    // Level 0 reaches doors, villagers and things on the ground; level 1 only the platform's boarding point.
    // Discovery and the place label use the ground below the hero (the upper level is drawn raised).
    const gp = groundOf(me.x, me.y, me.layer);
    let best: typeof near = null;
    let bd = NEAR;
    if (me.layer === 0) {
      for (const l of LOCATIONS) {
        const d = Math.hypot(l.at.x - me.x, l.at.y - me.y);
        if (d < bd) {
          bd = d;
          best = { kind: 'loc', loc: l };
        }
      }
      for (const n of npcs) {
        if (!n.line) continue;
        const d = Math.hypot(n.x - me.x, n.y - me.y);
        if (d < 20 && d < bd) {
          bd = d;
          best = { kind: 'npc', npc: n };
        }
      }
      for (const p of POIS) {
        if (!poiActive(p) || p.action.type === 'board') continue;
        const d = Math.hypot(p.x - me.x, p.y - me.y);
        if (d < 24 && d < bd) {
          bd = d;
          best = { kind: 'poi', poi: p };
        }
      }
    } else {
      for (let i = 0; i < STATIONS.length; i++) {
        const d = Math.hypot(STATIONS[i].at.x - me.x, STATIONS[i].at.y - me.y);
        if (d < 56 && d < bd + 30) {
          bd = d;
          best = { kind: 'station', i };
        }
      }
    }
    if (activity) best = null; // no prompts while busy
    near = best;
    // Discovery: walking close to a place marks it on the map (and counts for "visit" objectives).
    for (const l of LOCATIONS) {
      if (qs.discovered.includes(l.id) || Math.hypot(l.at.x - gp.x, l.at.y - gp.y) > 96) continue;
      qs = { ...qs, discovered: [...qs.discovered, l.id] };
      saveState(qs);
      cb.onToast(`Discovered: ${l.label}`);
      audio?.play('discovery');
      commit({ visit: l.id });
    }
    for (const p of POIS) {
      if (!p.mapped || qs.discovered.includes(p.id) || Math.hypot(p.x - gp.x, p.y - gp.y) > (p.radius ?? 80)) continue;
      qs = { ...qs, discovered: [...qs.discovered, p.id] };
      saveState(qs);
      cb.onToast(`Discovered: ${p.label}`);
      audio?.play('discovery');
      if (p.id === 'roost' || p.id === 'wyrm') emitImpact('dragon');
      commit({ visit: p.id });
    }
    const stText = best && best.kind === 'station' ? stationPrompt(best.i) : '';
    const key = best ? (best.kind === 'loc' ? best.loc.id : best.kind === 'poi' ? 'poi:' + best.poi.id : best.kind === 'station' ? `st:${best.i}:${stText}` : 'npc:' + best.npc.name) : '';
    if (key !== lastPrompt) {
      lastPrompt = key;
      if (!best) cb.onPrompt(null);
      else if (best.kind === 'loc') cb.onPrompt({ x: best.loc.at.x, y: best.loc.at.y - 40, text: best.loc.prompt });
      else if (best.kind === 'poi') cb.onPrompt({ x: best.poi.x, y: best.poi.y - 30, text: best.poi.prompt });
      else if (best.kind === 'station') cb.onPrompt({ x: STATIONS[best.i].at.x, y: STATIONS[best.i].at.y - 40, text: stText });
      else cb.onPrompt({ x: best.npc.x, y: best.npc.y - 30, text: 'TALK' });
    }
    // Place label: nearest location within 170 px.
    let pl = 'Town';
    let pg = 'Explore';
    let pd = 170;
    for (const l of LOCATIONS) {
      const d = Math.hypot(l.at.x - gp.x, l.at.y - gp.y);
      if (d < pd) {
        pd = d;
        pl = l.label;
        pg = l.group;
      }
    }
    if (me.layer === 1) {
      const st = STATIONS.find((x) => Math.hypot(x.at.x - me.x, x.at.y - me.y) < 90);
      if (st) {
        pl = `${st.name} station`;
        pg = 'Railway';
      }
    }
    if (pl !== lastPlace) {
      lastPlace = pl;
      cb.onPlace(pl, pg);
    }
  }

  function act() {
    if (!near) return;
    if (near.kind === 'station') {
      const tr = trainAt(simT);
      if (tr.at === near.i && tr.eta > 0.8) boardTrain(near.i);
      else cb.onToast(tr.at === near.i ? 'The train is pulling out. Wait for the next one.' : `The train is not in yet: about ${Math.max(1, Math.ceil(untilAt(simT, near.i)))} s.`);
    } else if (near.kind === 'loc') enter(near.loc);
    else if (near.kind === 'poi') {
      const p = near.poi;
      const a = p.action;
      if (a.type === 'map') cb.openMap();
      else if (a.type === 'stone') {
        accept('stone');
        cb.openStone();
        commit({ event: 'stone' });
      } else if (a.type === 'fish') {
        accept('angler');
        activity = { kind: 'fish', s: startFishing() };
        path = [];
        vel.x = 0;
        vel.y = 0;
      } else if (a.type === 'race' && p.id === 'karts') {
        openGarage();
      } else if (a.type === 'race') {
        accept('race');
        placeAt(RACE_TRACK[0].x, RACE_TRACK[0].y);
        activity = { kind: 'race', s: startRace() };
        path = [];
      } else if (a.type === 'pickup') {
        cb.onToast(p.action.type === 'pickup' && a.item === 'egg' ? 'You found the dragon egg! Take it back to the roost.' : 'Blueprint found!');
        commit({ pickup: a.item });
      } else if (a.type === 'talk') {
        if (p.id === 'roost') {
          if (!qs.accepted.includes('egg')) accept('egg');
          else if (qs.items.includes('egg')) commit({ visit: 'roost' });
        }
        const q = QUESTS.find((x) => x.giver === a.name);
        const line = q && qs.accepted.includes(q.id) && questProgress(q, qs).complete ? q.done : a.line;
        cb.onSay({ x: p.x, y: p.y - 34, name: a.name, text: line });
        window.setTimeout(() => cb.onSay(null), 6000);
      }
    } else {
      const n = near.npc;
      n.talk = 5;
      n.dir = Math.abs(me.x - n.x) > Math.abs(me.y - n.y) ? (me.x > n.x ? 'right' : 'left') : me.y > n.y ? 'down' : 'up';
      // Quest givers offer their quest; otherwise villagers share a true hint.
      const q = QUESTS.find((x) => x.giver === n.name);
      let text = n.line ?? '';
      if (q) {
        if (!qs.accepted.includes(q.id)) {
          accept(q.id);
          text = q.intro;
        } else {
          const pr = questProgress(q, qs);
          text = pr.complete ? q.done : `${q.title}: ${pr.n} of ${pr.total} done. ${q.intro}`;
        }
      }
      cb.onSay({ x: n.x, y: n.y - 30, name: n.name ?? '', text });
      window.setTimeout(() => cb.onSay(null), 5000);
    }
  }

  const STEP = 1 / 120; // fixed simulation step: identical motion at 60, 90, 120 or 144 Hz

  function frame(now: number) {
    raf = 0;
    if (destroyed || !ready || document.hidden) return;
    const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    acc += dt;
    while (acc >= STEP) {
      prev.x = me.x;
      prev.y = me.y;
      camPrev.x = cam.x;
      camPrev.y = cam.y;
      for (const n of npcs) npcPrev.set(n, { x: n.x, y: n.y });
      step(STEP);
      acc -= STEP;
    }
    const alpha = acc / STEP;
    if (fade > 0) fade = Math.max(0, fade - dt * 3);
    draw(now / 1000, alpha);
    if (perfLog) perfLog.push([now, lastDbg.camX, lastDbg.camY, lastDbg.playerScreenX, lastDbg.playerScreenY]);
    // The DOM layer (prompts, location buttons) uses the same snapped, interpolated camera as the canvas.
    const ax = snap(camPrev.x + (cam.x - camPrev.x) * alpha);
    const ay = snap(camPrev.y + (cam.y - camPrev.y) * alpha);
    anchor.style.transform = `translate3d(${-ax * view.S}px, ${-ay * view.S}px, 0)`;
    updateNear();
    soundFrame(dt);
    raf = requestAnimationFrame(frame);
  }

  // ---------------- sound ----------------
  let lastZone = '';
  let trainClock = 0;
  let trainPrevAt = -2;
  /** Once per frame: the audio clock, the bed for the zone, the engines of a race and the elevated train. */
  function soundFrame(dt: number) {
    if (activity?.kind === 'kart' && activity.s.race) fillHud(activity.s);
    if (!audio) return;
    audio.update(dt);
    const z = zoneNow();
    if (z !== lastZone) {
      lastZone = z;
      audio.ambience(z);
    }
    if (activity?.kind === 'kart' && activity.s.race) audio.cars(carSounds(activity.s, kartSounds));
    trainClock += dt;
    if (trainClock < 0.1) return;
    trainClock = 0;
    const tr = trainAt(simT);
    const p = railAt(tr.s);
    const dx = p.x - me.x;
    const dy = p.y - me.y;
    const d = Math.hypot(dx, dy);
    audio.train(!interior && d < 720 ? { moving: Math.min(1, tr.speed / 120), dx, dy } : null);
    if (tr.at !== trainPrevAt) {
      if (trainPrevAt !== -2 && d < 520) audio.play(tr.at >= 0 ? 'arrive' : 'depart', { pan: Math.max(-1, Math.min(1, dx / 320)) });
      trainPrevAt = tr.at;
    }
  }

  function start() {
    if (!raf && !destroyed && ready && !document.hidden) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  function layout() {
    view = computeView(stage.clientWidth, stage.clientHeight, window.devicePixelRatio || 1, zoom);
    if (rideZoom && view.s > 1) {
      // On the train the view is one integer scale lower: a wider look at the line (still whole device pixels per art pixel).
      const s = view.s - 1;
      const vw = Math.max(1, Math.round(stage.clientWidth * view.dpr));
      const vh = Math.max(1, Math.round(stage.clientHeight * view.dpr));
      view = { ...view, s, W: Math.ceil(vw / s), H: Math.ceil(vh / s), S: s / view.dpr };
    }
    // Device-resolution backing store; art is scaled up by an integer transform when drawing.
    canvas.width = view.W * view.s;
    canvas.height = view.H * view.s;
    canvas.style.width = `${view.W * view.S}px`;
    canvas.style.height = `${view.H * view.S}px`;
    stage.style.setProperty('--s', String(view.S));
    ctx.imageSmoothingEnabled = false;
  }

  // ---------------- input ----------------
  const isTyping = () => {
    const a = document.activeElement;
    return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || (a as HTMLElement).isContentEditable);
  };
  const dialogOpen = () => !!document.querySelector('dialog[open]');
  const onKeyDown = (e: KeyboardEvent) => {
    if (inputLocked || dialogOpen() || isTyping()) return;
    const k = e.key.toLowerCase();
    if (activity?.kind === 'kart') {
      // Esc always leaves. A focused button, link or field (the garage, the results, the sound mixer) keeps its own
      // Space / Enter / arrows: the game only takes the keys while the focus is on the page itself.
      if (k === 'escape') {
        endActivity();
        e.preventDefault();
        return;
      }
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('button, a[href], select, input, textarea, summary, [role="radio"], [role="option"], [role="slider"], .race-ui')) return;
      const ph = activity.s.race?.phase;
      if (ph === 'countdown' || ph === 'race' || ph === 'finish') {
        if (KART_KEYS.includes(k)) {
          keys.add(k);
          e.preventDefault();
        }
      } else if (k === 'r' && ph === 'results') {
        restartKarts();
        e.preventDefault();
      }
      return;
    }
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd'].includes(k)) {
      keys.add(k);
      e.preventDefault();
    } else if (k === 'escape' && activity) {
      if (activity.kind === 'ride') leaveRide();
      else endActivity();
      e.preventDefault();
    } else if (k === 'e' || ((k === 'enter' || k === ' ') && (document.activeElement === document.body || document.activeElement === canvas))) {
      if (activity) {
        if (!held) pressed = true;
        held = true;
      } else act();
      e.preventDefault();
    } else if (k === '+' || k === '=') api.setZoom(1);
    else if (k === '-') api.setZoom(0);
  };
  const KART_KEYS = ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd', ' ', 'shift', 'z', 'x', 'b', 'r'];
  const onKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    keys.delete(k);
    if (k === 'e' || k === ' ' || k === 'enter') held = false;
  };
  const onBlur = () => keys.clear();

  const onPointer = (e: PointerEvent) => {
    if (!ready || inputLocked) return;
    const r = canvas.getBoundingClientRect();
    if (activity?.kind === 'kart') return; // the garage, the HUD and the results are page elements: the canvas ignores taps
    if (activity?.kind === 'ride') return; // on the train: taps do nothing (the Get off button and Esc do)
    const wx = cam.x + (e.clientX - r.left) / view.S;
    const wy = cam.y + (e.clientY - r.top) / view.S;
    // A click on a deck or a stair goes to the upper level, unless the hero is under that very deck (then he walks below).
    const up = upperAt(wx, wy);
    if (up) {
      const under = me.layer === 0 && up.span && (() => {
        const g = spanGround(up.span);
        return me.x > g.x0 - 6 && me.x < g.x1 + 6 && me.y > g.y0 - 10 && me.y < g.y1 + 10;
      })();
      if (!under) {
        walkTo(wx, wy, null, 1);
        return;
      }
    }
    // Clicked a building or a location point? Walk to its door, then open it.
    for (const bl of buildings) {
      const { b, x, y } = bl;
      if (wx > x - b.ax && wx < x - b.ax + b.sprite.w && wy > y - b.ay && wy < y + 6) {
        walkTo(bl.loc.at.x, bl.loc.at.y, bl.loc);
        return;
      }
    }
    for (const l of LOCATIONS) {
      if (!l.building && Math.hypot(l.at.x - wx, l.at.y - 10 - wy) < 24) {
        walkTo(l.at.x, l.at.y, l);
        return;
      }
    }
    for (const n of npcs) {
      if (n.line && Math.abs(n.x - wx) < 9 && wy > n.y - 24 && wy < n.y + 2) {
        walkTo(n.x, n.y + 10, null);
        return;
      }
    }
    walkTo(wx, wy, null);
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (inputLocked) return;
    api.setZoom(e.deltaY < 0 ? 1 : 0);
  };

  // A resize or a display change re-lays out the canvas; the camera then eases to its new target (no jump).
  const ro = new ResizeObserver(() => layout());
  ro.observe(stage);
  // Moving the window to another screen, or browser zoom, changes devicePixelRatio without resizing the stage.
  let dprQuery: MediaQueryList | null = null;
  const onDpr = () => {
    layout();
    watchDpr();
  };
  function watchDpr() {
    dprQuery?.removeEventListener('change', onDpr);
    dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    dprQuery.addEventListener('change', onDpr);
  }
  watchDpr();
  const onVis = () => start();
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointer);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  layout();
  void build();

  const api: TownEngine = {
    setInputLocked(locked) {
      inputLocked = locked;
      if (locked) keys.clear();
    },
    progress: () => qs,
    paintMap: (c) =>
      paintWorldMap(c, {
        terrain,
        trees: treeSpots,
        buildings: buildings.map(({ b, x, y, loc }) => ({ x0: x + b.footprint.x0, y0: y + b.footprint.y0, x1: x + b.footprint.x1, y1: y + b.footprint.y1, roof: loc.building?.roof === 'thatch' ? 'A' : loc.building?.roof === 'teal' ? 'U' : loc.building?.roof === 'slate' ? 'n' : loc.building?.roof === 'pink' ? 'P' : loc.building?.roof === 'violet' ? 'X' : loc.building?.roof === 'plank' ? 'D' : 'z' })).concat(landmarks.map(({ b, x, y, kind }) => ({ x0: x + b.footprint.x0, y0: y + b.footprint.y0, x1: x + b.footprint.x1, y1: y + b.footprint.y1, roof: kind === 'castle' ? 'N' : kind === 'stable' ? 'A' : kind === 'house' ? 'z' : 'm' }))),
      }),
    // The ground below the hero (on a platform or the train the drawn position is raised): the minimap and the compass use it.
    where: () => {
      const g = activity?.kind === 'ride' ? { x: me.x, y: me.y + RISE_VIADUCT } : groundOf(me.x, me.y, me.layer);
      return { x: g.x, y: g.y, dir: me.dir, layer: me.layer, vx: me.x, vy: me.y };
    },
    travelTo(x, y) {
      fade = reduced ? 0 : 1.2;
      path = [];
      pending = null;
      endActivity();
      placeAt(x, y);
      if (reduced) snapCam();
    },
    // The stop button / Esc: on the train that means "get off at the next stop"; everything else ends on the spot.
    stopActivity: () => (activity?.kind === 'ride' ? leaveRide() : endActivity()),
    rideInfo: () => {
      if (activity?.kind !== 'ride') return null;
      const tr = trainAt(simT);
      return { next: STATIONS[tr.next].name, at: tr.at >= 0 ? STATIONS[tr.at].name : null, leaving: activity.s.wantOff, reduced };
    },
    rideSkip: () => rideSkip(),
    setKartInput(i) {
      kartTouch.on = !!i;
      kartTouch.steer = i?.steer ?? 0;
      kartTouch.gas = i?.gas ?? 0;
      kartTouch.brake = i?.brake ?? 0;
      kartTouch.drift = !!i?.drift;
      kartTouch.reset = !!i?.reset;
    },
    kartState: () => {
      if (activity?.kind !== 'kart') return null;
      const r = activity.s.race;
      return { phase: r ? r.phase : 'menu', speed: r ? Math.hypot(r.racers[0].car.vx, r.racers[0].car.vy) : 0, restart: restartKarts };
    },
    race: {
      hud: () => (activity?.kind === 'kart' ? activity.s.hud : null),
      garage: () => (activity?.kind === 'kart' ? garageInfo(getProfile(), activity.s.setup) : null),
      setup: () => setupNow(),
      setSetup(patch) {
        if (activity?.kind !== 'kart') return;
        const next = fitSetup({ ...activity.s.setup, ...patch }, getProfile());
        activity.s.setup = next;
        saveSetup(store(), next);
      },
      start() {
        if (activity?.kind === 'kart') beginRace(activity.s.setup);
      },
      again: () => restartKarts(),
      toMenu: () => kartToMenu(),
      results: () => (activity?.kind === 'kart' ? activity.s.results : null),
      outline: () => (activity?.kind === 'kart' ? activity.s.outline : []),
      probe: (x, y) => {
        if (activity?.kind !== 'kart' || !activity.s.fns) return null;
        const f = activity.s.fns;
        return { solid: f.solid(x, y), surface: String(f.surfaceAt(x, y)), lane: f.nearRoute(x, y), nav: !navFree(nav, 0, x, y) };
      },
      debug: () => raceDebug(),
      forgetLearning() {
        const p = getProfile();
        p.routes = {};
        saveProfile(store(), p);
      },
    },
    discovered: () => qs.discovered,
    debug: () => lastDbg,
    isOutdoors: () => !interior && fade <= 0.02,
    perfStart() {
      perfLog = [];
    },
    perfStop() {
      const r = perfLog ?? [];
      perfLog = null;
      return r;
    },
    enter(id) {
      const l = LOCATIONS.find((x) => x.id === id);
      if (l) enter(l);
    },
    exitInterior() {
      if (!interior) return;
      interior = null;
      fade = reduced ? 0 : 1;
    },
    view: () => view,
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      dprQuery?.removeEventListener('change', onDpr);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onPointer);
      canvas.removeEventListener('wheel', onWheel);
    },
    teleport(id) {
      const l = LOCATIONS.find((x) => x.id === id);
      if (!l) return;
      fade = reduced ? 0 : 1.2;
      path = [];
      pending = null;
      endActivity(); // a ride, a race or a fishing line ends where it is: the map's fast travel always works
      placeAt(l.at.x, l.at.y + 8);
      me.dir = 'up';
      focus = null;
      if (reduced) snapCam();
    },
    teleportTo(x, y, layer = 0) {
      fade = reduced ? 0 : 1.2;
      path = [];
      pending = null;
      endActivity();
      placeAt(x, y, layer);
      if (reduced) snapCam();
    },
    focusLocation(id) {
      const l = id ? LOCATIONS.find((x) => x.id === id) : null;
      focus = l ? { x: l.at.x, y: l.at.y - 20 } : null;
    },
    setZoom(z) {
      if (z === zoom) return;
      // Gentle fade-through instead of a sudden scale jump (pixel art stays on an integer scale).
      const apply = () => {
        zoom = z;
        layout();
        snapCam();
      };
      if (reduced) return apply();
      canvas.style.transition = 'opacity 140ms ease';
      canvas.style.opacity = '0';
      window.setTimeout(() => {
        apply();
        canvas.style.opacity = '1';
      }, 150);
    },
    minimap(c) {
      // Static terrain map, 1 px per tile, with building footprints.
      c.width = TW;
      c.height = TH;
      const g = c.getContext('2d')!;
      const img = g.createImageData(TW, TH);
      const col: Record<number, string> = { [T.Grass]: 'G', [T.Dirt]: 'w', [T.Sand]: 't', [T.Water]: 'B', [T.Plaza]: 'm', [T.Soil]: 'D', [T.Deck]: 'l', [T.Cliff]: 'a', [T.Stairs]: 'm', [T.Track]: 'n' };
      for (let i = 0; i < TW * TH; i++) {
        const [r, gg, b] = rgb(col[terrain[i]] ?? 'G');
        img.data.set([r, gg, b, 255], i * 4);
      }
      g.putImageData(img, 0, 0);
      g.fillStyle = PAL.z;
      for (const { b, x, y } of buildings) g.fillRect(Math.floor((x + b.footprint.x0) / TILE), Math.floor((y + b.footprint.y0) / TILE), Math.ceil((b.footprint.x1 - b.footprint.x0) / TILE), 2);
      for (const { b, x, y } of landmarks) g.fillRect(Math.floor((x + b.footprint.x0) / TILE), Math.floor((y + b.footprint.y0) / TILE), Math.ceil((b.footprint.x1 - b.footprint.x0) / TILE), 2);
      paintRailOverlay(g, 1);
    },
  };
  /** ?racedebug: the profile as the rivals see it, and the grid of the race in progress. */
  function raceDebug(): RaceDebug {
    const p = getProfile();
    const race = activity?.kind === 'kart' ? activity.s.race : null;
    const drivers = race
      ? race.racers
          .filter((r) => r.driver)
          .map((r) => {
            const d = r.driver!;
            let learned = 0;
            if (d.learned) for (let i = 0; i < d.learned.w.length; i++) if (d.learned.w[i] > 0) learned++;
            return { id: r.id, name: r.name, kart: r.kart, difficulty: d.difficulty, aggression: d.me.aggression, risk: d.me.risk, drift: d.me.drift, shortcut: d.me.shortcut, consistency: d.me.consistency, adapt: d.adapt, learnedSections: learned, branchTrips: r.branchTrips };
          })
      : [];
    const pl = race?.racers[0];
    const ai = race ? race.racers.slice(1) : [];
    const maxOf = (f: (r: (typeof ai)[number]) => number) => ai.reduce((m, r) => Math.max(m, f(r)), 0);
    return {
      profile: summarize(p),
      track: race ? race.track.key : null,
      drivers,
      assist: race ? race.assist : 0,
      steering: activity?.kind === 'kart' ? activity.s.setup.steering : 'screen',
      fairness: { player: pl ? { top: pl.params.top, accel: pl.params.accel, grip: pl.params.grip } : { top: 0, accel: 0, grip: 0 }, maxAi: ai.length ? { top: maxOf((r) => r.params.top), accel: maxOf((r) => r.params.accel), grip: maxOf((r) => r.params.grip) } : null },
      storageBytes: summarize(p).bytes,
    };
  }

  // Expose player position for the minimap overlay + QA (read-only).
  Object.defineProperty(api, 'player', { get: () => ({ x: me.x, y: me.y }) });
  return api;
}
