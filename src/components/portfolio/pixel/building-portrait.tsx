'use client';

import { useEffect, useRef } from 'react';
import type { BuildingSpec } from '@/world/art/buildings';

type Props = {
  spec: BuildingSpec;
  /** Accessible description, e.g. "Pixel-art portrait of the Belle building in the town". */
  label: string;
  /** Largest art-pixel size in CSS px. */
  maxScale?: number;
  className?: string;
};

type Kit = {
  building: typeof import('@/world/art/buildings').building;
  buildingScene: typeof import('./render').buildingScene;
  blitInteger: typeof import('./render').blitInteger;
};

/** One shared load of the art kit for every portrait on the page. */
let kit: Promise<Kit> | null = null;
function loadKit(): Promise<Kit> {
  if (!kit) {
    kit = Promise.all([import('@/world/art/buildings'), import('./render')]).then(([b, r]) => ({
      building: b.building,
      buildingScene: r.buildingScene,
      blitInteger: r.blitInteger,
    }));
    kit.catch(() => {
      kit = null;
    });
  }
  return kit;
}

/**
 * A town building drawn from the shared art kit, integer-scaled and crisp. The kit is loaded only
 * when the portrait nears the viewport; the box it sits in is sized by CSS, so nothing shifts.
 */
export function BuildingPortrait({ spec, label, maxScale = 5, className }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    let cancelled = false;
    let scene: HTMLCanvasElement | null = null;
    let tools: Kit | null = null;
    let loading = false;

    const draw = () => {
      if (!scene || !tools || cancelled) return;
      tools.blitInteger(canvas, scene, box.clientWidth, box.clientHeight, maxScale);
      canvas.dataset.ready = 'true';
    };

    const start = () => {
      if (loading) return;
      loading = true;
      loadKit()
        .then((k) => {
          if (cancelled) return;
          tools = k;
          scene = k.buildingScene(k.building(spec), spec.seed ?? 1);
          draw();
        })
        .catch((err: unknown) => {
          loading = false;
          console.error('Building portrait failed', err);
        });
    };

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          start();
          io.disconnect();
        }
      },
      { rootMargin: '600px 0px' },
    );
    io.observe(box);
    const ro = new ResizeObserver(draw);
    ro.observe(box);
    return () => {
      cancelled = true;
      io.disconnect();
      ro.disconnect();
    };
  }, [spec, maxScale]);

  return (
    <div ref={boxRef} className={`pf-portrait ${className ?? ''}`}>
      <canvas ref={canvasRef} role="img" aria-label={label} className="pf-portrait-canvas" width={1} height={1} />
    </div>
  );
}
