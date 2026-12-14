'use client';

import { useEffect, useRef } from 'react';
import { getActive, isTransitioning, subscribe } from '@/components/rift/rift-store';
import type { Anchored, HeroSprites } from '@/world/art/types';
import { delayFor, FAST_TIMING, findPlacements, pickLine, quotaFor, TIMING, type Placement, type Rect } from './cameo-rules';
import { loadHero, whenIdle } from './hero-art';

/**
 * The hero from the town, now and then crossing into the portfolio to invite a visitor in.
 *
 * He is a guest, not a popup: he walks in along the bottom edge of the screen, stops where the
 * footprint of his walk and his speech bubble touches no text, button or link, waves, says one short
 * line with an "Explore the World" button, and leaves. He only appears when the visitor is calm
 * (not scrolling, not using the header or menu, nothing selected, no dialog, contact area out of
 * view), never on a case study, at most three times a visit (one for someone who has already
 * explored the town), and never again after being dismissed. The page underneath stays scrollable
 * the whole time; if the visitor scrolls while he is out, he steps away.
 */

const KEY_SESSION = 'cameo-v1';
const KEY_DISMISSED = 'cameo-dismissed';
const DISMISS_DAYS = 14;
const TICK = 400;

type Saved = { shown: number; used: string[]; lastSide: 'left' | 'right' | null };
type Stage = 'enter' | 'turn' | 'speak' | 'leave';
type Reason = 'timeout' | 'clicked' | 'dismissed' | 'scrolled' | 'aborted';

const TEXT_SEL = 'main p, main li, main h1, main h2, main h3, main h4, main dt, main dd, main blockquote, main figcaption, main label, main summary, main th, main td, footer p, footer li';
const BOX_SEL = 'main a, main button, main input, main textarea, main select, main [role="button"], footer a, footer button, .pf-header, .pf-skip';

const toRect = (r: DOMRect): Rect => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });

/** Everything near the band that must not be covered: text lines, links, buttons, the header. */
function collectProtected(top: number, bottom: number, textToo = true): Rect[] {
  const lo = top - 60;
  const hi = bottom + 60;
  const out: Rect[] = [];
  document.querySelectorAll<HTMLElement>(BOX_SEL).forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > 2 && r.height > 2 && r.bottom > lo && r.top < hi) out.push(toRect(r));
  });
  if (!textToo) return out;
  document.querySelectorAll<HTMLElement>(TEXT_SEL).forEach((el) => {
    const b = el.getBoundingClientRect();
    if (b.width < 3 || b.bottom < lo || b.top > hi) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    for (const r of range.getClientRects()) if (r.width > 2 && r.height > 2 && r.bottom > lo && r.top < hi) out.push(toRect(r));
  });
  return out;
}

function sectionInView(): string | null {
  const y = window.innerHeight * 0.4;
  let found: string | null = null;
  document.querySelectorAll<HTMLElement>('section[data-spy-nav]').forEach((s) => {
    const r = s.getBoundingClientRect();
    if (r.top <= y && r.bottom > y) found = s.dataset.spyNav ?? null;
  });
  return found;
}

function readSaved(): Saved {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY_SESSION) ?? 'null');
    if (v && typeof v.shown === 'number') return { shown: v.shown, used: Array.isArray(v.used) ? v.used : [], lastSide: v.lastSide ?? null };
  } catch {
    /* storage unavailable: the visit simply is not remembered */
  }
  return { shown: 0, used: [], lastSide: null };
}
const writeSaved = (s: Saved) => {
  try {
    sessionStorage.setItem(KEY_SESSION, JSON.stringify(s));
  } catch {
    /* ignore */
  }
};
function isDismissed() {
  try {
    return Number(localStorage.getItem(KEY_DISMISSED) ?? 0) > Date.now();
  } catch {
    return false;
  }
}
export function Cameo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const figRef = useRef<HTMLDivElement>(null);
  const cvsRef = useRef<HTMLCanvasElement>(null);
  const bubbleRef = useRef<HTMLElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const lane = laneRef.current;
    const fig = figRef.current;
    const cvs = cvsRef.current;
    const bubble = bubbleRef.current;
    const text = textRef.current;
    const closeBtn = closeRef.current;
    if (!root || !lane || !fig || !cvs || !bubble || !text || !closeBtn) return;
    const ctx = cvs.getContext('2d')!;
    const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const params = new URLSearchParams(location.search);
    const timing = params.get('cameo') === 'fast' ? FAST_TIMING : TIMING;
    const rand = Math.random;
    const state = readSaved();
    let dismissed = isDismissed();
    const quota = quotaFor(timing, false); // the same for everyone

    let disposed = false;
    let running = false;
    let accum = 0;
    let due = delayFor(state.shown, rand, timing);
    let waitedSince = 0; // accum value when he first wanted to appear but found no clear spot
    let lastScroll = 0;
    let lastInteract = 0;
    let interrupt: ((r: Reason) => void) | null = null;

    if (params.has('cameo')) {
      (window as unknown as { __cameo: () => unknown }).__cameo = () => ({ shown: state.shown, accum, due, running, dismissed, quota, busy: isBusy() });
    }

    const onScrollAny = () => {
      lastScroll = Date.now();
    };
    const onInteract = () => {
      lastInteract = Date.now();
    };
    window.addEventListener('scroll', onScrollAny, { passive: true });
    window.addEventListener('wheel', onScrollAny, { passive: true });
    window.addEventListener('touchmove', onScrollAny, { passive: true });
    window.addEventListener('pointerdown', onInteract, { passive: true });
    window.addEventListener('keydown', onInteract);

    function isBusy(): boolean {
      const t = Date.now();
      if (t - lastScroll < 1200 || t - lastInteract < 3000) return true;
      if (isTransitioning()) return true;
      if (document.querySelector('dialog[open], .pf-menu-btn[aria-expanded="true"], .pf-copy[data-state="copied"], .pf-header:hover')) return true;
      if (window.getSelection()?.toString().trim()) return true;
      const a = document.activeElement as HTMLElement | null;
      if (a && a !== document.body && a.matches?.(':focus-visible') && !root!.contains(a)) return true;
      const contact = document.getElementById('contact');
      if (contact) {
        const r = contact.getBoundingClientRect();
        if (r.top < window.innerHeight * 0.9 && r.bottom > window.innerHeight * 0.1) return true;
      }
      return false;
    }

    /* ----------------------------------------------------- one appearance */
    const appear = (p: Placement, line: string, art: HeroSprites, scale: number, spriteW: number, vw: number) =>
      new Promise<{ reason: Reason; spoke: boolean }>((resolve) => {
        const reduced = reduceMq.matches;
        const idleD = art.idle.down;
        cvs.width = idleD[0].sprite.canvas.width;
        cvs.height = idleD[0].sprite.canvas.height;
        fig.style.width = `${cvs.width * scale}px`;
        fig.style.height = `${cvs.height * scale}px`;
        bubble.style.left = `${p.bubbleX}px`;
        bubble.dataset.side = p.side;
        text.textContent = line;
        root.hidden = false;

        const inward = p.side === 'left' ? 'right' : 'left';
        const variant = (['wave', 'look', 'plain'] as const)[Math.floor(rand() * 3)];
        const SPEAK = reduced ? 8000 : 6500;
        const speed = 72;
        const startX = p.side === 'left' ? -spriteW - 12 : vw + 12;
        let x = reduced ? p.standX : startX;
        let stage: Stage = reduced ? 'speak' : 'enter';
        let stageT = 0;
        let hold = 0;
        let spoke = false;
        let reason: Reason = 'timeout';
        let hover = false;
        let fast = false;
        let last = performance.now();
        let raf = 0;
        const scroll0 = window.scrollY;

        const draw = (a: Anchored) => {
          ctx.clearRect(0, 0, cvs.width, cvs.height);
          ctx.drawImage(a.sprite.canvas, 0, 0);
        };
        const setStage = (s: Stage) => {
          stage = s;
          stageT = 0;
          if (s === 'speak') {
            spoke = true;
            bubble.dataset.open = '';
          }
          if (s === 'leave') delete bubble.dataset.open;
        };
        const speakFrame = (): Anchored => {
          if (reduced) return idleD[0];
          const breathe = idleD[Math.floor(hold / 650) % 2];
          const waveAt = (t0: number, len: number) => (hold >= t0 && hold < t0 + len ? art.wave[Math.floor((hold - t0) / 260) % 2] : null);
          if (variant === 'wave') return waveAt(900, 1400) ?? breathe;
          if (variant === 'look' && hold >= 1500 && hold < 2400) return art.idle[inward][Math.floor(hold / 650) % 2];
          return waveAt(SPEAK - 1500, 1200) ?? breathe;
        };
        const finish = (r: Reason) => {
          cancelAnimationFrame(raf);
          window.removeEventListener('scroll', onScroll);
          window.removeEventListener('keydown', onKey);
          bubble.removeEventListener('pointerenter', onEnter);
          bubble.removeEventListener('pointerleave', onLeave);
          fig.removeEventListener('pointerenter', onEnter);
          fig.removeEventListener('pointerleave', onLeave);
          bubble.removeEventListener('focusin', onEnter);
          bubble.removeEventListener('focusout', onLeave);
          closeBtn.removeEventListener('click', onClose);
          unsub();
          interrupt = null;
          delete bubble.dataset.open;
          root.hidden = true;
          resolve({ reason: r, spoke });
        };
        const requestLeave = (r: Reason, quick = false) => {
          if (stage === 'leave') return;
          reason = r;
          fast = quick;
          if (reduced || r === 'clicked' || r === 'dismissed') {
            // nothing to walk off (or the visitor said no/yes): fade and go
            delete bubble.dataset.open;
            fig.dataset.out = '';
            window.setTimeout(() => {
              delete fig.dataset.out;
              finish(r);
            }, 260);
            stage = 'leave';
            cancelAnimationFrame(raf);
            return;
          }
          setStage('leave');
        };
        interrupt = (r) => requestLeave(r, true);

        const onScroll = () => {
          if (stage !== 'leave' && Math.abs(window.scrollY - scroll0) > 70) requestLeave('scrolled', true);
        };
        const onKey = (e: KeyboardEvent) => {
          if (e.key === 'Escape') onClose();
        };
        const onEnter = () => {
          hover = true;
        };
        const onLeave = () => {
          hover = false;
        };
        const onClose = () => {
          try {
            localStorage.setItem(KEY_DISMISSED, String(Date.now() + DISMISS_DAYS * 86_400_000));
          } catch {
            /* ignore */
          }
          dismissed = true;
          requestLeave('dismissed');
        };
        // Starting the rift (from the button) means the visitor said yes.
        const unsub = subscribe(() => {
          if (getActive()) requestLeave('clicked');
        });

        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('keydown', onKey);
        bubble.addEventListener('pointerenter', onEnter);
        bubble.addEventListener('pointerleave', onLeave);
        fig.addEventListener('pointerenter', onEnter);
        fig.addEventListener('pointerleave', onLeave);
        bubble.addEventListener('focusin', onEnter);
        bubble.addEventListener('focusout', onLeave);
        closeBtn.addEventListener('click', onClose);

        if (reduced) {
          fig.style.transform = `translate3d(${x}px,0,0)`;
          draw(idleD[0]);
          bubble.dataset.open = '';
          spoke = true;
        }

        const loop = (now: number) => {
          const dt = Math.max(0, Math.min(64, now - last)); // rAF timestamps can precede performance.now()
          last = now;
          stageT += dt;
          const mult = fast ? 2.3 : 1;
          if (stage === 'enter') {
            const dir = p.side === 'left' ? 1 : -1;
            x += (dir * speed * dt) / 1000;
            const walk = art.walk[dir === 1 ? 'right' : 'left'];
            draw(walk[Math.floor(stageT / 110) % walk.length] ?? walk[0]);
            if (dir === 1 ? x >= p.standX : x <= p.standX) {
              x = p.standX;
              setStage('turn');
            }
          } else if (stage === 'turn') {
            draw(idleD[0]);
            if (stageT > 320) setStage('speak');
          } else if (stage === 'speak') {
            if (!hover || reduced) hold += dt;
            draw(speakFrame());
            if (hold >= SPEAK) requestLeave('timeout');
          } else {
            const dir = p.side === 'left' ? -1 : 1;
            x += (dir * speed * mult * dt) / 1000;
            const walk = art.walk[dir === 1 ? 'right' : 'left'];
            draw(walk[Math.floor(stageT / (110 / mult)) % walk.length] ?? walk[0]);
            if (dir === -1 ? x <= -spriteW - 12 : x >= vw + 12) {
              finish(reason);
              return;
            }
          }
          fig.style.transform = `translate3d(${Math.round(x)}px,0,0)`;
          raf = requestAnimationFrame(loop);
        };
        fig.style.transform = `translate3d(${Math.round(x)}px,0,0)`;
        raf = requestAnimationFrame(loop);
      });

    /* ------------------------------------------------------- the scheduler */
    const tick = async () => {
      if (disposed || running || document.hidden) return;
      if (location.pathname.startsWith('/portfolio/work')) return; // reading a case study: never
      if (dismissed || state.shown >= quota) return;
      accum += TICK;
      if (accum < due) return;
      if (isBusy()) {
        due = accum + 700;
        return;
      }
      running = true;
      try {
        const vw = window.innerWidth;
        const scale = vw >= 900 ? 3 : 2;
        const spriteW = 20 * scale;
        const spriteH = 30 * scale;
        const margin = vw >= 900 ? 20 : 10;
        const bubbleW = Math.min(300, vw - margin * 2 - spriteW - 16);
        if (bubbleW < 190) {
          due = accum + 5000;
          return;
        }
        const art = await loadHero();
        if (disposed || isBusy()) {
          due = accum + 700;
          return;
        }
        const line = pickLine(sectionInView(), state.used, rand);
        text.textContent = line;
        bubble.style.width = `${bubbleW}px`;
        // The root is display:none while idle, so un-hide it just for this synchronous measurement
        // (no frame is painted in between).
        root.style.removeProperty('--cb');
        root.hidden = false;
        const vh = window.innerHeight;
        const baseCb = vh - lane.getBoundingClientRect().top;
        const bubbleH = bubble.offsetHeight;
        root.hidden = true;
        const bandH = Math.max(spriteH, 18 + bubbleH) + 8;
        const headerB = document.querySelector('.pf-header')?.getBoundingClientRect().bottom ?? 0;
        const protAll = collectProtected(0, vh);
        const protBoxes = collectProtected(0, vh, false);
        // Patience ladder, so everyone gets him: a fully clear spot first; after a few seconds a spot
        // where only he and his bubble avoid buttons, links and text (the walk in may cross text);
        // after a few more, just where he and the bubble avoid buttons, links and the header.
        if (!waitedSince) waitedSince = accum;
        const waited = accum - waitedSince;
        const tiers: Array<[readonly Rect[], boolean]> = [[protAll, false]];
        if (waited >= 3500) tiers.push([protAll, true]);
        if (waited >= 7000) tiers.push([protBoxes, true]);
        // Every free band in the viewport counts, lowest first: sections always leave gaps, so he
        // can nearly always find somewhere that touches nothing, however dense the page is.
        let pick: Placement | null = null;
        let cb = baseCb;
        search: for (const [prot, standOnly] of tiers) {
          for (cb = baseCb; vh - cb - bandH > headerB + 8; cb += 24) {
            const layout = { vw, top: vh - cb - bandH, bottom: vh - cb + 4, spriteW, bubbleW, margin, offsets: vw >= 900 ? [0, 70, 170, 300, 440] : [0, 20] };
            const spots = findPlacements(layout, prot, rand, standOnly);
            if (spots.length) {
              pick = spots.find((sp) => sp.side !== state.lastSide) ?? spots[0];
              break search;
            }
          }
        }
        if (!pick) {
          due = accum + 900; // nowhere clear right now: wait for the next calm moment
          return;
        }
        root.style.setProperty('--cb', `${cb}px`);
        const res = await appear(pick, line, art, scale, spriteW, vw);
        if (res.spoke) {
          state.shown += 1;
          state.used = [...state.used, line];
          state.lastSide = pick.side;
          writeSaved(state);
          accum = 0;
          waitedSince = 0;
          due = delayFor(state.shown, rand, timing);
        } else {
          accum = 0;
          due = 3000;
        }
        if (res.reason === 'clicked') state.shown = quota;
      } finally {
        running = false;
      }
    };
    const timer = window.setInterval(() => void tick(), TICK);
    // Warm the sprites a little before the first appearance, off the critical path.
    whenIdle(() => {
      if (!disposed && !dismissed && state.shown < quota) void loadHero();
    });
    const onHide = () => {
      if (document.hidden) interrupt?.('aborted');
    };
    document.addEventListener('visibilitychange', onHide);

    return () => {
      disposed = true;
      window.clearInterval(timer);
      interrupt?.('aborted');
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('scroll', onScrollAny);
      window.removeEventListener('wheel', onScrollAny);
      window.removeEventListener('touchmove', onScrollAny);
      window.removeEventListener('pointerdown', onInteract);
      window.removeEventListener('keydown', onInteract);
    };
  }, []);

  return (
    <div ref={rootRef} className="cameo" hidden>
      <div ref={laneRef} className="cameo-lane" aria-hidden="true" />
      <div ref={figRef} className="cameo-figure" aria-hidden="true">
        <canvas ref={cvsRef} width={20} height={30} />
      </div>
      <aside ref={bubbleRef} className="cameo-bubble" aria-label="A visitor from the pixel world" data-side="left">
        <p ref={textRef} className="cameo-line" />
        <div className="cameo-actions">
          <a className="cameo-go" href="/world" data-rift="enter">
            Explore the World
          </a>
          <button ref={closeRef} type="button" className="cameo-x" aria-label="Not now">
            <span aria-hidden="true">×</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
