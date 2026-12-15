'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { begin, finish, getActive, isWorldReady, probeWorld, subscribe, type RiftRequest } from '../rift-store';
import type { Forge, Landing } from './renderer';

/**
 * "Copperplate": the passage between the portfolio and the world. Mounted once in the root layout so it
 * survives the route change. The page is captured and becomes an engraved plate; it creases along the
 * town's river, breaks into slabs, and you fall through strata cut to the town's valleys onto the land,
 * which settles exactly onto the live canvas. Leaving runs the same world backwards.
 *
 * The renderer, shaders and terrain are loaded on the first hover or focus of a rift link, never with the
 * page. Without WebGL2, or under reduced motion, it is a short veil in the same colours.
 */

const TIMEOUT = 8;
const PUSH_AT = 0.16;
/** A processor that takes longer than this to build the height field builds the town after the fall, not during it. */
const SLOW_BUILD_MS = 260;
const TILE = 16;

type Kit = {
  forge: Forge;
  shatter: typeof import('./shatter');
  timeline: typeof import('./timeline');
  capture: typeof import('./capture');
  estimate: (href: string, W: number, H: number) => Landing;
  /** false when the land could not be built: cross with the veil instead */
  prepare: () => Promise<boolean>;
};

type Run = {
  req: RiftRequest;
  t: number;
  te: number;
  last: number;
  clock: number;
  pushed: boolean;
  waited: number;
  landing: Landing;
  locked: boolean;
  pageReady: boolean;
  capturing: boolean;
  impactAt: number;
  announcedArrive: boolean;
  fading: number;
  timers: number[];
  frames: number;
  slow: number;
  dpr: number;
};

export function RiftOverlay() {
  const router = useRouter();
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLParagraphElement>(null);
  const pathRef = useRef(pathname);
  const routerRef = useRef(router);
  useEffect(() => {
    pathRef.current = pathname;
    routerRef.current = router;
  });

  useEffect(() => {
    const root = rootRef.current;
    const live = liveRef.current;
    let canvas = canvasRef.current;
    if (!root || !live || !canvas) return;
    const html = document.documentElement;
    const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const small = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 720;
    const debug = new URLSearchParams(location.search).has('riftdebug');
    let frozen: number | null = null;
    let lowRes = false;
    const pixelRatio = () => (lowRes ? 0.75 : Math.min(window.devicePixelRatio || 1, small ? 1 : 1.5));
    let kit: Kit | null = null;
    let kitPromise: Promise<Kit | null> | null = null;
    let noGl = false;
    let slowCpu = (navigator.hardwareConcurrency || 8) <= 2;
    let cur: Run | null = null;
    let raf = 0;
    let inerted: HTMLElement[] = [];

    /* ------------------------------------------------ loading, on intent only */
    const loadKit = (): Promise<Kit | null> =>
      (kitPromise ??= (async () => {
        try {
          const [renderer, shatter, timeline, capture, terrain, view, map, pois, aerial] = await Promise.all([

            import('./renderer'),
            import('./shatter'),
            import('./timeline'),
            import('./capture'),
            import('./terrain'),
            import('@/world/view'),
            import('@/world/town/map'),
            import('@/world/town/pois'),
            import('./aerial'),
          ]);
          const forge = renderer.createForge(canvas!, small);
          if (!forge) {
            noGl = true;
            return null;
          }
          // where the town camera will sit for this link, by the same sums the engine uses
          const estimate = (href: string, W: number, H: number): Landing => {
            const v = view.computeView(W, H, window.devicePixelRatio || 1, 0);
            const hash = href.split('#')[1] ?? '';
            const loc = map.LOCATIONS.find((l) => l.hash === hash);
            const poi = pois.POIS.find((p) => p.mapped && p.id === hash);
            let x = map.SPAWN.x;
            let y = map.SPAWN.y;
            if (loc) {
              x = loc.building ? loc.building.x : loc.at.x;
              y = (loc.building ? loc.building.y : loc.at.y) + 8;
            } else if (poi) {
              x = poi.x;
              y = poi.y + 14;
            }
            const camX = Math.max(0, Math.min(map.TW * TILE - v.W, x - v.W / 2));
            const camY = Math.max(0, Math.min(map.TH * TILE - v.H, y - 12 - v.H / 2));
            return { left: 0, top: 0, width: v.W * v.S, height: v.H * v.S, x0: camX / TILE, y0: camY / TILE, ppt: v.S * TILE };
          };
          let prepared: Promise<boolean> | null = null;
          /** the land: a height field and the town from above. Only once someone means to cross. */
          const prepare = () =>
            (prepared ??= (async () => {
              // let the fault line reach the screen before the main thread is taken (rAF stalls in a hidden tab)
              await new Promise<void>((r) => {
                requestAnimationFrame(() => setTimeout(r, 0));
                setTimeout(r, 120);
              });
              const t0 = performance.now();
              const data = terrain.buildTerrainData();
              if (performance.now() - t0 > SLOW_BUILD_MS) slowCpu = true;
              forge.setTerrain(data);
              // the real town art replaces the painted stand-in as soon as it is baked
              void aerial.buildAerial().then((c) => forge.setAerial(c)).catch(() => {});
              // compile the pipelines now, not on the click
              if (!cur) {
                const W = window.innerWidth;
                const H = window.innerHeight;
                const mock = { left: 0, top: 0, width: W, height: H, x0: 30, y0: 20, ppt: 64 };
                forge.setSize(W, H, pixelRatio());
                forge.setShatter(shatter.buildShatter(W, H, { x: W / 2, y: H / 2 }, small));
                for (const te of [0.9, 1.9]) forge.draw({ te, clock: 0, click: { x: W / 2, y: H / 2 }, landing: mock, kick: false, impact: 0 });
                forge.clear();
              }
              return true;
            })().catch((e) => {
              console.warn('rift: could not build the land', e);
              prepared = null; // the next sign of intent tries again
              return false;
            }));
          return { forge, shatter, timeline, capture, estimate, prepare };
        } catch (e) {
          console.warn('rift: falling back to a veil', e);
          noGl = true;
          return null;
        }
      })().then((k) => (kit = k)));

    const warm = (kind: 'enter' | 'exit') => {
      if (!reduceMq.matches) void loadKit().then((k) => k?.prepare());
      if (kind === 'enter') {
        routerRef.current.prefetch('/world');
        void import('@/components/world/town');
        void import('@/world/town/ground').then((m) => m.preBakeGround()).catch(() => {});
      } else routerRef.current.prefetch('/portfolio');
    };
    const warmed = new Set<string>();
    // the page is photographed on pointer-down, so the click itself starts the motion at once
    let shot: { at: number; scroll: number; picture: Promise<HTMLCanvasElement>; plate: import('./shatter').Shatter | null; x: number; y: number } | null = null;
    const pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const usable = () => shot && shot.scroll === window.scrollY && performance.now() - shot.at < 6000;
    let photoQueued = false;
    const photograph = () => {
      if (!kit || cur) return;
      shot = { at: performance.now(), scroll: window.scrollY, picture: kit.capture.capturePage(Math.min(window.devicePixelRatio || 1, 1.5)), plate: null, x: 0, y: 0 };
    };
    /** cut the plate for a blow at (x, y), unless the one in hand is already close enough */
    const cut = (x: number, y: number) => {
      if (!kit || !shot || (shot.plate && Math.hypot(shot.x - x, shot.y - y) < 90)) return;
      shot.plate = kit.shatter.buildShatter(window.innerWidth, window.innerHeight, { x, y }, small);
      shot.x = x;
      shot.y = y;
    };
    function prephoto() {
      if (photoQueued || usable()) return;
      photoQueued = true;
      (window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 60)))(() => {
        photoQueued = false;
        photograph();
        cut(pointer.x, pointer.y);
      });
    }
    const onDown = (e: Event) => {
      const a = (e.target as Element | null)?.closest?.('a[data-rift="enter"]');
      if (!a || !kit || cur) return;
      const p = e as PointerEvent;
      if (!usable()) photograph();
      cut(p.clientX, p.clientY);
    };
    const onWarm = (e: Event) => {
      const a = (e.target as Element | null)?.closest?.('a[data-rift]') as HTMLElement | null;
      if (!a) return;
      const kind = a.dataset.rift === 'exit' ? 'exit' : 'enter';
      if (kind === 'enter' && e.type !== 'touchstart') {
        if (e instanceof PointerEvent) {
          pointer.x = e.clientX;
          pointer.y = e.clientY;
        }
        prephoto();
      }
      if (warmed.has(kind)) return;
      warmed.add(kind);
      warm(kind);
      // the first hover arrives before the renderer does: photograph once it has loaded
      if (kind === 'enter') void kitPromise?.then(() => prephoto());
    };

    /* ------------------------------------------------ shared plumbing */
    const setInert = (on: boolean) => {
      if (on) {
        inerted = Array.from(document.body.children).filter(
          (el): el is HTMLElement => el instanceof HTMLElement && el !== root && el !== live && el.tagName !== 'SCRIPT' && !el.inert,
        );
        inerted.forEach((el) => (el.inert = true));
      } else {
        inerted.forEach((el) => (el.inert = false));
        inerted = [];
      }
    };
    const block = (e: Event) => e.preventDefault();
    const pathMatches = (r: Run) => pathRef.current === r.req.href.split(/[?#]/)[0];
    const push = (r: Run) => {
      r.pushed = true;
      r.waited = 0;
      routerRef.current.push(r.req.href);
    };

    const done = () => {
      const r = cur;
      if (!r) return;
      cancelAnimationFrame(raf);
      r.timers.forEach((t) => window.clearTimeout(t));
      root.hidden = true;
      root.style.opacity = '';
      root.style.transition = '';
      delete root.dataset.veil;
      if (r.frames > 12 && r.slow > r.frames * 0.4) lowRes = true;
      kit?.forge.clear();
      kit?.forge.setLive(null);
      kit?.forge.setPage(null);
      window.removeEventListener('wheel', block);
      window.removeEventListener('touchmove', block);
      setInert(false);
      live.textContent = r.req.kind === 'enter' ? 'You are in the pixel world.' : 'Back in the portfolio.';
      delete html.dataset.rift;
      delete html.dataset.riftfx;
      if (r.req.kind === 'exit') document.getElementById('main')?.focus({ preventScroll: true });
      cur = null;
      finish();
    };

    /* ------------------------------------------------ reduced motion / no WebGL: a veil */
    const veil = (r: Run) => {
      root.hidden = false;
      root.dataset.veil = reduceMq.matches ? 'plain' : 'fault';
      root.style.transition = 'none';
      root.style.opacity = '0';
      void root.offsetWidth;
      root.style.transition = 'opacity .26s linear';
      root.style.opacity = '1';
      const wait = (ms: number, fn: () => void) => r.timers.push(window.setTimeout(fn, ms));
      wait(300, () => {
        routerRef.current.push(r.req.href);
        const t1 = performance.now();
        const poll = () => {
          const ok = pathMatches(r) && (r.req.kind === 'exit' || isWorldReady());
          if (ok || performance.now() - t1 > TIMEOUT * 1000) {
            root.style.transition = 'opacity .3s linear';
            root.style.opacity = '0';
            wait(330, done);
          } else wait(50, poll);
        };
        poll();
      });
    };

    /* ------------------------------------------------ the full passage */
    const settle = (r: Run, target: Landing, dt: number) => {
      // ease from the estimate to what the town really shows (they normally agree)
      const k = r.locked ? 1 : 1 - Math.exp(-dt * 14);
      const l = r.landing;
      for (const key of ['left', 'top', 'width', 'height', 'x0', 'y0', 'ppt'] as const) l[key] += (target[key] - l[key]) * k;
      if (Math.abs(l.x0 - target.x0) + Math.abs(l.y0 - target.y0) < 0.01) r.locked = true;
    };

    const capturePortfolio = (r: Run) => {
      r.capturing = true;
      r.timers.push(
        window.setTimeout(() => {
          void kit!.capture.capturePage(Math.min(window.devicePixelRatio || 1, 1.5)).then((c) => {
            if (cur !== r || !kit) return;
            kit.forge.setShatter(kit.shatter.buildShatter(window.innerWidth, window.innerHeight, r.req.origin, small));
            kit.forge.setPage(c);
            r.pageReady = true;
          });
        }, 140),
      );
    };

    const step = (now: number) => {
      const r = cur;
      if (!r || !kit) return;
      const real = Math.max(0, (now - r.last) / 1000);
      const dt = Math.min(0.05, real);
      r.last = now;
      r.clock += dt;
      if (r.pushed) r.waited += dt;
      const { forge, timeline } = kit;
      const enter = r.req.kind === 'enter';

      // a machine that cannot keep up gets fewer pixels NEXT time: resizing the buffer mid-flight would
      // itself stall. Only the frames after the town has finished building count.
      if (isWorldReady() && r.te < 2.4) {
        r.frames++;
        if (real > 0.034) r.slow++;
      }

      let impact = 0;
      let opacity = 1;
      if (enter) {
        const view = isWorldReady() && pathMatches(r) ? probeWorld() : null;
        if (view) {
          settle(r, view, dt);
          forge.setLive(view.canvas);
        }
        let next = r.te + dt;
        if (!view && next > timeline.ENTER_HOLD) next = timeline.ENTER_HOLD;
        r.te = frozen ?? next;
        r.t = r.te;
        if (!r.pushed && r.te >= (slowCpu && frozen === null ? timeline.ENTER_HOLD : PUSH_AT)) push(r);
        if (r.te > 1.9 && !r.announcedArrive && view) {
          r.announcedArrive = true;
          html.dataset.rift = 'arrive';
        }
        impact = timeline.ramp(2.56, 2.96, r.te);
        opacity = 1 - timeline.ramp(2.74, timeline.ENTER_DUR, r.te);
        if (r.pushed && r.waited > TIMEOUT && !view) {
          delete html.dataset.rift; // fall back to the boot card
          done();
          return;
        }
      } else {
        let next = r.t + dt;
        if (!r.pageReady && timeline.exitTime(next) < timeline.EXIT_HOLD) next = r.t;
        r.t = frozen ?? next;
        r.te = timeline.exitTime(r.t);
        if (!r.pushed && r.t >= PUSH_AT) push(r);
        if (r.pushed && !r.capturing && pathMatches(r)) capturePortfolio(r);
        opacity = Math.min(timeline.ramp(0, 0.12, r.t), 1 - timeline.ramp(timeline.EXIT_DUR - 0.2, timeline.EXIT_DUR, r.t));
        if (r.pushed && r.waited > TIMEOUT && !r.pageReady) {
          done();
          return;
        }
      }

      if (forge.lost()) {
        noGl = true;
        if (!r.pushed) routerRef.current.push(r.req.href);
        done();
        return;
      }
      root.style.opacity = String(frozen === null ? opacity : 1);
      forge.draw({ te: r.te, clock: frozen === null ? r.clock : r.te, click: r.req.origin, landing: r.landing, kick: enter, impact: impact < 1 ? impact : 0 });

      const over = enter ? r.te >= timeline.ENTER_DUR : r.t >= timeline.EXIT_DUR;
      if (over && frozen === null) done();
      else raf = requestAnimationFrame(step);
    };

    const start = async (req: RiftRequest) => {
      const enter = req.kind === 'enter';
      const W = window.innerWidth;
      const H = window.innerHeight;
      const r: Run = {
        req: enter ? req : { ...req, origin: { x: W / 2, y: H / 2 } },
        t: 0,
        te: 0,
        last: 0,
        clock: 0,
        pushed: false,
        waited: 0,
        landing: { left: 0, top: 0, width: W, height: H, x0: 0, y0: 0, ppt: 64 },
        locked: false,
        pageReady: false,
        capturing: false,
        impactAt: 0,
        announcedArrive: false,
        fading: 0,
        timers: [],
        frames: 0,
        slow: 0,
        dpr: pixelRatio(),
      };
      cur = r;
      document.querySelectorAll('dialog[open]').forEach((d) => (d as HTMLDialogElement).close());
      warm(req.kind);
      let town = enter ? null : probeWorld();
      if (!enter && town && !town.settled) {
        // inside a building, or a room still fading: step outside first, then photograph the town
        const until = performance.now() + 900;
        while (cur === r && performance.now() < until && !probeWorld()?.settled) await new Promise((res) => window.setTimeout(res, 40));
        if (cur !== r) return;
        town = probeWorld();
      }
      let snapshot: HTMLCanvasElement | null = null;
      if (town) {
        snapshot = document.createElement('canvas');
        snapshot.width = town.canvas.width;
        snapshot.height = town.canvas.height;
        snapshot.getContext('2d')!.drawImage(town.canvas, 0, 0);
      }
      live.textContent = enter ? 'Entering the pixel world.' : 'Returning to the portfolio.';
      html.dataset.riftfx = 'forge'; // QA marker: the passage is running
      setInert(true);
      window.addEventListener('wheel', block, { passive: false });
      window.addEventListener('touchmove', block, { passive: false });

      // if the land is not ready yet, the fault line opens at once, so the click is never silent
      if (!reduceMq.matches && !noGl && !(kit && kit.forge.hasTerrain)) {
        root.hidden = false;
        root.dataset.veil = 'pending';
      }
      const k = reduceMq.matches || noGl ? null : await loadKit();
      const ready = k ? await k.prepare() : false;
      if (cur !== r) return;
      if (root.dataset.veil === 'pending') {
        root.hidden = true;
        delete root.dataset.veil;
      }
      if (!k || !ready || k.forge.lost() || (!enter && !town)) {
        html.dataset.rift = req.kind;
        veil(r);
        return;
      }
      k.forge.setSize(W, H, r.dpr);
      if (enter) {
        r.landing = k.estimate(req.href, W, H);
        const fresh = usable() ? shot : null;
        shot = null;
        const page = await (fresh ? fresh.picture : k.capture.capturePage(Math.min(window.devicePixelRatio || 1, 1.5)));
        if (cur !== r) return;
        k.forge.setShatter(fresh?.plate ?? k.shatter.buildShatter(W, H, req.origin, small));
        k.forge.setPage(page);
        r.pageReady = true;
      } else {
        r.landing = { left: town!.left, top: town!.top, width: town!.width, height: town!.height, x0: town!.x0, y0: town!.y0, ppt: town!.ppt };
        r.locked = true;
        k.forge.setLive(snapshot);
      }
      html.dataset.rift = req.kind;
      root.hidden = false;
      delete root.dataset.veil;
      root.style.transition = 'none';
      r.last = performance.now();
      if (!enter) root.style.opacity = '0';
      step(r.last);
      if (enter) root.style.opacity = '1';
    };

    const unsub = subscribe(() => {
      const req = getActive();
      if (req && !cur) void start(req);
    });

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[data-rift]') as Element | null;
      if (!a) return;
      const href = a.getAttribute('href');
      if (!href || (a.getAttribute('target') ?? '_self') !== '_self' || a.hasAttribute('download')) return;
      const url = new URL(href, location.href);
      if (url.origin !== location.origin) return;
      e.preventDefault();
      e.stopPropagation();
      if (getActive()) return;
      let x = e.clientX;
      let y = e.clientY;
      if (!x && !y) {
        const b = a.getBoundingClientRect();
        x = b.left + b.width / 2;
        y = b.top + b.height / 2;
      }
      begin({ kind: a.getAttribute('data-rift') === 'exit' ? 'exit' : 'enter', href: url.pathname + url.search + url.hash, origin: { x, y } });
    };
    const onPop = () => {
      if (cur) done();
    };
    // a resized window mid-passage would no longer match: finish at once
    let width = window.innerWidth;
    let height = window.innerHeight;
    const onResize = () => {
      const turned = window.innerWidth !== width || Math.abs(window.innerHeight - height) > height * 0.25;
      width = window.innerWidth;
      height = window.innerHeight;
      if (turned && cur && cur.pushed && frozen === null) done();
    };
    const signs = ['pointermove', 'touchstart', 'keydown', 'scroll'] as const;
    let early = 0;
    const onSign = () => {
      signs.forEach((n) => window.removeEventListener(n, onSign));
      // only fetch the code. Compiling shaders and building the town wait for a crossing link to be
      // hovered, focused or touched, so someone just reading the page never pays for them.
      const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 200));
      early = window.setTimeout(() => idle(() => {
        const a = document.querySelector<HTMLElement>('a[data-rift]');
        if (a && !reduceMq.matches)
          void Promise.all([import('./renderer'), import('./shatter'), import('./timeline'), import('./capture'), import('./terrain'), import('./aerial')]).catch(() => {});
      }), 900);
    };
    signs.forEach((n) => window.addEventListener(n, onSign, { passive: true }));
    if (debug)
      Object.assign(window, {
        __rift: {
          freeze: (v: number | null) => void (frozen = v),
          hasTerrain: () => !!kit?.forge.hasTerrain,
          snapshot: async () => (await kit?.capture.capturePage(1))?.toDataURL(),
        },
      });

    document.addEventListener('click', onClick, true);
    document.addEventListener('pointerover', onWarm, { passive: true });
    document.addEventListener('focusin', onWarm);
    document.addEventListener('touchstart', onWarm, { passive: true });
    document.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('popstate', onPop);
    window.addEventListener('resize', onResize);
    return () => {
      unsub();
      window.clearTimeout(early);
      signs.forEach((n) => window.removeEventListener(n, onSign));
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('pointerover', onWarm);
      document.removeEventListener('focusin', onWarm);
      document.removeEventListener('touchstart', onWarm);
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('resize', onResize);
      if (cur) done();
      canvas = null;
    };
  }, []);

  return (
    <>
      <div ref={rootRef} className="forge rift" hidden aria-hidden="true">
        <canvas ref={canvasRef} className="forge-canvas" width={1} height={1} />
      </div>
      <p ref={liveRef} className="sr-only" role="status" aria-live="polite" />
    </>
  );
}
