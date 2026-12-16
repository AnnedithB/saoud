'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { TownEngine } from '@/world/town/engine';

/**
 * Touch controls for the kart race (rendered only on coarse pointers, and only while racing).
 * Left thumb: a steering pad (analogue, slide anywhere on it). Right thumb: GAS, BRAKE / reverse, DRIFT.
 * Auto-gas is on by default (toggle) and engages at the green light, so the start boost still works.
 * Pointer events with capture: every control tracks its own finger, so steer + gas + drift work together.
 */
export function KartControls({ getEngine }: { getEngine: () => TownEngine | null }) {
  const [auto, setAuto] = useState(true);
  const [phase, setPhase] = useState<string>('countdown');
  const pad = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLSpanElement>(null);
  const st = useRef({ steer: 0, gas: false, brake: false, drift: false, reset: false, auto: true });

  useEffect(() => {
    try {
      const v = localStorage.getItem('kart-autogas');
      if (v === '0') {
        st.current.auto = false;
        setAuto(false);
      }
    } catch {
      /* storage unavailable */
    }
  }, []);

  // One input push per frame: gas switches on at the green light when auto-gas is on.
  useEffect(() => {
    let raf = 0;
    let slow = 0;
    const loop = () => {
      const eng = getEngine();
      const k = eng?.kartState();
      const s = st.current;
      if (eng && k) {
        const racing = k.phase !== 'countdown';
        const gas = s.gas || (s.auto && racing && !s.brake) ? 1 : 0;
        eng.setKartInput({ steer: s.steer, gas, brake: s.brake ? 1 : 0, drift: s.drift, reset: s.reset });
        if (++slow % 6 === 0) setPhase((p) => (p === k.phase ? p : k.phase));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      getEngine()?.setKartInput(null);
    };
  }, [getEngine]);

  const hold = useCallback(
    (key: 'gas' | 'brake' | 'drift' | 'reset') => ({
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        st.current[key] = true;
        e.currentTarget.dataset.on = '1';
      },
      onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
        st.current[key] = false;
        delete e.currentTarget.dataset.on;
      },
      onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
        st.current[key] = false;
        delete e.currentTarget.dataset.on;
      },
      onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
        st.current[key] = false;
        delete e.currentTarget.dataset.on;
      },
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    }),
    [],
  );

  const steerFrom = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const u = ((e.clientX - r.left) / r.width - 0.5) * 2; // -1 .. 1 across the pad
    const v = Math.abs(u) < 0.12 ? 0 : Math.sign(u) * Math.min(1, (Math.abs(u) - 0.12) / 0.6);
    st.current.steer = v;
    if (knob.current) knob.current.style.transform = `translateX(${Math.round(u * (r.width / 2 - 22))}px)`;
  };
  const steerEnd = () => {
    st.current.steer = 0;
    if (knob.current) knob.current.style.transform = 'translateX(0)';
    pad.current?.removeAttribute('data-on');
  };

  if (phase === 'results' || phase === 'menu') return null;
  return (
    <div className="kart-touch" role="group" aria-label="Kart controls">
      <div
        ref={pad}
        className="kart-pad"
        role="button"
        aria-label="Steer: slide left or right"
        tabIndex={-1}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.dataset.on = '1';
          steerFrom(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) steerFrom(e);
        }}
        onPointerUp={steerEnd}
        onPointerCancel={steerEnd}
        onLostPointerCapture={steerEnd}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span className="kart-arrow kart-arrow-l" aria-hidden="true" />
        <span className="kart-arrow kart-arrow-r" aria-hidden="true" />
        <span ref={knob} className="kart-knob" aria-hidden="true" />
      </div>
      <button
        type="button"
        className="kart-auto"
        aria-pressed={auto}
        onClick={() => {
          const v = !st.current.auto;
          st.current.auto = v;
          setAuto(v);
          try {
            localStorage.setItem('kart-autogas', v ? '1' : '0');
          } catch {
            /* storage unavailable */
          }
        }}
      >
        AUTO GAS {auto ? 'ON' : 'OFF'}
      </button>
      <div className="kart-right">
        <button type="button" className="kart-btn kart-reset" aria-label="Back on the road" {...hold('reset')}>
          RESET
        </button>
        <button type="button" className="kart-btn kart-drift" aria-label="Drift" {...hold('drift')}>
          DRIFT
        </button>
        <button type="button" className="kart-btn kart-brake" aria-label="Brake and reverse" {...hold('brake')}>
          BRAKE
        </button>
        <button type="button" className="kart-btn kart-gas" aria-label="Gas" {...hold('gas')}>
          GAS
        </button>
      </div>
    </div>
  );
}
