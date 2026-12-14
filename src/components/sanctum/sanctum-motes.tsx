'use client';

import { useEffect, useRef } from 'react';
import './sanctum.css';

/**
 * Fireflies for the quote: a few dozen soft points of lantern light drifting upward and swaying,
 * each one twinkling. One small canvas, sprites pre-rendered, drawn only while it is on screen and
 * the tab is visible. Under reduced motion it is a single still frame.
 */

type Mote = { x: number; y: number; vy: number; sway: number; ph: number; sp: number; r: number; spr: number; tw: number };

const TINTS = ['255,213,106', '251,181,76', '255,236,170', '255,236,170', '146,234,240'];

function sprite(rgb: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, `rgba(${rgb},1)`);
  grd.addColorStop(0.16, `rgba(${rgb},0.85)`);
  grd.addColorStop(0.45, `rgba(${rgb},0.22)`);
  grd.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);
  return c;
}

export function SanctumMotes({ count }: { count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const n = count ?? (coarse ? 26 : 44);
    const sprites = TINTS.map(sprite);
    let w = 0;
    let h = 0;
    let dpr = 1;
    let raf = 0;
    let onScreen = false;
    let last = 0;
    let time = 0;

    const motes: Mote[] = Array.from({ length: n }, () => ({
      x: Math.random(),
      y: Math.random(),
      vy: 0.012 + Math.random() * 0.03,
      sway: 0.01 + Math.random() * 0.03,
      ph: Math.random() * Math.PI * 2,
      sp: 0.3 + Math.random() * 0.7,
      r: 2.5 + Math.random() * 5.5,
      spr: Math.floor(Math.random() * TINTS.length),
      tw: 0.8 + Math.random() * 1.6,
    }));

    const size = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = cv.clientWidth;
      h = cv.clientHeight;
      cv.width = Math.max(1, Math.round(w * dpr));
      cv.height = Math.max(1, Math.round(h * dpr));
      draw();
    };

    function draw() {
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.clearRect(0, 0, w, h);
      ctx!.globalCompositeOperation = 'lighter';
      for (const m of motes) {
        const y = (((m.y - time * m.vy) % 1) + 1) % 1;
        const x = m.x + Math.sin(time * m.sp + m.ph) * m.sway;
        // fade at the top and the bottom so they are born and die in the dark
        const edge = Math.min(1, y * 5, (1 - y) * 5);
        const twinkle = 0.45 + 0.55 * Math.sin(time * m.tw + m.ph * 3) ** 2;
        const a = edge * twinkle * 0.85;
        if (a < 0.02) continue;
        ctx!.globalAlpha = a;
        const r = m.r;
        ctx!.drawImage(sprites[m.spr], x * w - r, y * h - r, r * 2, r * 2);
      }
      ctx!.globalAlpha = 1;
      ctx!.globalCompositeOperation = 'source-over';
    }

    const frame = (t: number) => {
      raf = 0;
      if (!onScreen || document.hidden) return;
      const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
      last = t;
      time += dt;
      draw();
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (reduced || raf || !onScreen || document.hidden) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const ro = new ResizeObserver(size);
    ro.observe(cv);
    const io = new IntersectionObserver((e) => {
      onScreen = e.some((x) => x.isIntersecting);
      if (onScreen) start();
    });
    io.observe(cv);
    const onVis = () => start();
    document.addEventListener('visibilitychange', onVis);
    size();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [count]);

  return <canvas ref={ref} className="sanct-motes" aria-hidden="true" />;
}

/** The shared atmosphere: slow lantern light, faint rays, fireflies and film grain. */
export function SanctumAtmosphere() {
  return (
    <div className="sanct-fx" aria-hidden="true">
      <div className="sanct-light" />
      <div className="sanct-rays" />
      <SanctumMotes />
      <div className="sanct-grain" />
    </div>
  );
}
