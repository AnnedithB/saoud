'use client';

import { useEffect, useRef } from 'react';

/**
 * A tiny live corner of the town for the landing page: the home cottage, two trees and the
 * player walking the lane. Loaded on idle once visible, so it never competes with the headline.
 * Under reduced motion it paints one still frame.
 */
export function WorldVignette() {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    let cancelled = false;
    let raf = 0;
    let visible = false;
    let started = false;
    let stopLoop: (() => void) | null = null;
    let startLoop: (() => void) | null = null;
    let relayout: (() => void) | null = null;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

    const boot = async () => {
      const [{ building }, { hero: makeHero }, { tree, flowers, bush }, { LOCATIONS }, { PAL, rng }, { castShadow }] =
        await Promise.all([
          import('@/world/art/buildings'),
          import('@/world/art/characters'),
          import('@/world/art/nature'),
          import('@/world/town/map'),
          import('@/world/px'),
          import('@/world/art/shade'),
        ]);
      const { opaqueBox } = await import('../pixel/render');
      if (cancelled) return;

      // Bake the sprites in small slices so no single task blocks input for long.
      const slice = () => new Promise<void>((r) => setTimeout(r, 0));
      const home = LOCATIONS.find((l) => l.id === 'about')?.building;
      const cottage = home ? building({ ...home }) : null;
      const above = cottage ? cottage.ay - opaqueBox(cottage.sprite.canvas).y0 : 60;
      await slice();
      const h8 = makeHero();
      const hero = {
        idle: { down: h8.idle.down[0], up: h8.idle.up[0], left: h8.idle.left[0], right: h8.idle.right[0] },
        walk: { down: h8.walk.down, up: h8.walk.up, left: h8.walk.left, right: h8.walk.right },
      };
      await slice();
      const trees = [tree('round', 2)];
      await slice();
      trees.push(tree('blossom', 4));
      await slice();
      trees.push(tree('fruit', 1));
      await slice();
      const deco = [flowers(1), flowers(4), bush(3), bush(5, true)];
      await slice();
      if (cancelled) return;

      const out = canvas.getContext('2d')!;
      const art = document.createElement('canvas');
      const ctx = art.getContext('2d')!;
      const bg = document.createElement('canvas');
      let W = 0, H = 0, k = 1, laneY = 0;

      const dot = (c: CanvasRenderingContext2D, ch: string, x: number, y: number, w = 1, h = 1) => {
        c.fillStyle = PAL[ch];
        c.fillRect(x, y, w, h);
      };

      const bake = () => {
        const dpr = window.devicePixelRatio || 1;
        const cw = box.clientWidth, ch = box.clientHeight;
        k = Math.max(1, Math.min(Math.round((cw * dpr) / 168), Math.floor((ch * dpr) / (above + 30))));
        W = Math.ceil((cw * dpr) / k);
        H = Math.ceil((ch * dpr) / k);
        canvas.width = W * k;
        canvas.height = H * k;
        canvas.style.width = `${(W * k) / dpr}px`;
        canvas.style.height = `${(H * k) / dpr}px`;
        art.width = bg.width = W;
        art.height = bg.height = H;
        laneY = H - 9;
        const b = bg.getContext('2d')!;
        const r = rng(42);
        dot(b, 'G', 0, 0, W, H);
        for (let y = 0; y < H; y++)
          for (let x = 0; x < W; x++) {
            const n = r();
            if (n < 0.035) dot(b, 'h', x, y);
            else if (n < 0.06) dot(b, 'g', x, y);
            else if (n > 0.9985) dot(b, 'H', x, y);
          }
        // Lane: warm earth with a dark grass rim below and a lit rim above.
        const top = laneY - 5, bot = laneY + 6;
        dot(b, 'w', 0, top, W, bot - top);
        dot(b, 'h', 0, top - 1, W, 1);
        dot(b, 'v', 0, top, W, 1);
        dot(b, 'g', 0, bot, W, 2);
        for (let x = 0; x < W; x++) {
          const n = r();
          if (n < 0.08) dot(b, 'v', x, top + 1 + Math.floor(r() * (bot - top - 1)));
          else if (n < 0.12) dot(b, 'x', x, top + 1 + Math.floor(r() * (bot - top - 1)));
        }
        // Short path from the cottage door to the lane.
        if (cottage) {
          const cx = Math.round(W * 0.46);
          const dx = cx + cottage.door.x;
          const baseY = laneY - 14;
          dot(b, 'w', dx - 4, baseY, 9, top - baseY);
          dot(b, 'v', dx - 4, baseY, 1, top - baseY);
          dot(b, 'v', dx + 4, baseY, 1, top - baseY);
        }
      };

      type Item = { y: number; draw: () => void };
      let walkerX = 0;
      let dir: 1 | -1 = 1;
      let pause = 0;
      let last = 0;

      const frame = (t: number) => {
        const dt = last ? Math.min(0.12, (t - last) / 1000) : 0;
        last = t;
        const still = reduce.matches;
        if (!still) {
          if (pause > 0) pause -= dt;
          else {
            walkerX += dir * 15 * dt;
            const lo = W * 0.08, hi = W * 0.92;
            if (walkerX > hi || walkerX < lo) {
              walkerX = Math.max(lo, Math.min(hi, walkerX));
              dir = dir === 1 ? -1 : 1;
              pause = 1.1;
            }
          }
        }
        ctx.drawImage(bg, 0, 0);
        const items: Item[] = [];
        const place = (s: { sprite: { canvas: HTMLCanvasElement }; ax: number; ay: number }, x: number, y: number, shadow?: [number, number]) =>
          items.push({
            y,
            draw: () => {
              if (shadow) castShadow(ctx, x + 2, y, shadow[0], shadow[1]);
              ctx.drawImage(s.sprite.canvas, Math.round(x - s.ax), Math.round(y - s.ay));
            },
          });
        if (cottage) place(cottage, Math.round(W * 0.46), laneY - 14, [30, 3]);
        const sway = (i: number) => (still ? 0 : Math.floor((t / 1000) * trees[i].fps) % trees[i].frames.length);
        place(trees[0].frames[sway(0)], Math.round(W * 0.1), laneY - 16, [12, 3]);
        place(trees[1].frames[sway(1)], Math.round(W * 0.86), laneY - 13, [12, 3]);
        place(trees[2].frames[sway(2)], Math.round(W * 0.72), laneY - 34, [10, 2]);
        place(deco[0], Math.round(W * 0.24), laneY - 9);
        place(deco[1], Math.round(W * 0.66), laneY - 10);
        place(deco[2], Math.round(W * 0.27), laneY - 12, [8, 2]);
        place(deco[3], Math.round(W * 0.64), laneY - 12, [8, 2]);
        const moving = !still && pause <= 0;
        const facing = moving ? (dir === 1 ? 'right' : 'left') : 'down';
        const sprite = moving ? hero.walk[facing][Math.floor((t / 1000) * 8) % hero.walk[facing].length] : hero.idle[facing];
        place(sprite, Math.round(walkerX), laneY + 3, [5, 2]);
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();
        out.imageSmoothingEnabled = false;
        out.drawImage(art, 0, 0, W * k, H * k);
        if (!still && visible && !document.hidden) raf = requestAnimationFrame(tick);
        else raf = 0;
      };

      // Pixel art moves in steps: 12 redraws a second is plenty and keeps the main thread quiet.
      let lastDraw = 0;
      const tick = (t: number) => {
        if (t - lastDraw >= 1000 / 12) {
          lastDraw = t;
          frame(t);
        } else raf = requestAnimationFrame(tick);
      };

      relayout = () => {
        bake();
        if (!walkerX) walkerX = W * (reduce.matches ? 0.46 : 0.2);
        if (!raf) frame(performance.now());
      };
      startLoop = () => {
        if (!raf) {
          last = 0;
          raf = requestAnimationFrame(tick);
        }
      };
      stopLoop = () => {
        cancelAnimationFrame(raf);
        raf = 0;
      };
      relayout();
      canvas.dataset.ready = 'true';
    };

    const io = new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting);
      if (visible && !started) {
        started = true;
        // After the page has loaded and the main thread is idle: never competes with first paint.
        const go = () => void boot();
        const idle = () =>
          'requestIdleCallback' in window ? window.requestIdleCallback(go, { timeout: 4000 }) : setTimeout(go, 600);
        if (document.readyState === 'complete') idle();
        else window.addEventListener('load', idle, { once: true });
      } else if (visible) startLoop?.();
      else stopLoop?.();
    });
    io.observe(box);
    const ro = new ResizeObserver(() => relayout?.());
    ro.observe(box);
    const onVis = () => (document.hidden ? stopLoop?.() : visible && startLoop?.());
    document.addEventListener('visibilitychange', onVis);
    const onMotion = () => relayout?.();
    reduce.addEventListener('change', onMotion);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      reduce.removeEventListener('change', onMotion);
    };
  }, []);

  return (
    <div ref={boxRef} className="pf-vignette" aria-hidden="true">
      <canvas ref={canvasRef} className="pf-vignette-canvas" width={1} height={1} />
    </div>
  );
}
