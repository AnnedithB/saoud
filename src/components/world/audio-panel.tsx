'use client';

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { Channel, TownAudio } from '@/world/audio';
import './audio-panel.css';

const SLIDERS: [Channel, string][] = [
  ['master', 'Master'],
  ['engine', 'Engines'],
  ['effects', 'Effects'],
  ['ambience', 'Ambience'],
];

const never = () => () => {};

/**
 * Sound control for the HUD: an on/off button and a small mixer. Keys pressed in here stay in here.
 * Wrap it in <div className="audio-dock"> inside .hud to use the built-in placement.
 */
export function AudioPanel({ audio }: { audio: TownAudio }) {
  const s = useSyncExternalStore(audio.subscribe, audio.getSettings, audio.getSettings);
  // the server has no AudioContext: render the control there anyway so hydration matches
  const supported = useSyncExternalStore(never, () => audio.supported, () => true);
  const [open, setOpen] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const mix = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);

  if (!supported) return null;

  return (
    <div
      ref={root}
      className="audio-panel"
      // keydown only: letting keyup through means a driving key held while focus moves here still releases
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' && open) {
          e.preventDefault();
          setOpen(false);
          mix.current?.focus();
        }
      }}
    >
      <button
        type="button"
        className="audio-btn audio-toggle"
        aria-label="Sound"
        aria-pressed={s.enabled}
        onClick={(e) => {
          // a mouse or touch click hands the keyboard straight back to the game
          if (e.detail > 0) e.currentTarget.blur();
          setBlocked(false);
          if (audio.isEnabled()) audio.disable();
          else
            void audio.enable().then((ok) => {
              if (ok) audio.play('ui');
              else setBlocked(true);
            });
        }}
      >
        {s.enabled ? (s.muted ? 'SOUND MUTED' : 'SOUND ON') : 'SOUND OFF'}
      </button>
      <button
        ref={mix}
        type="button"
        className="audio-btn"
        aria-label="Mix: sound settings"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(e) => {
          if (open && e.detail > 0) e.currentTarget.blur();
          setOpen(!open);
        }}
      >
        MIX
      </button>
      <span className="audio-note" role="status">
        {blocked ? 'Sound is blocked by the browser' : ''}
      </span>
      {open ? (
        <div id={id} className="audio-pop" role="group" aria-label="Sound settings">
          {SLIDERS.map(([channel, label]) => {
            const pct = Math.round(s[channel] * 100);
            return (
              <label key={channel} className="audio-row">
                <span className="audio-label">{label}</span>
                <span className="audio-value" aria-hidden="true">
                  {pct}
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={pct}
                  aria-label={`${label} volume`}
                  aria-valuetext={`${pct} percent`}
                  onChange={(e) => {
                    audio.setVolume(channel, Number(e.target.value) / 100);
                    if (channel === 'effects') audio.play('coin');
                  }}
                />
              </label>
            );
          })}
          <button type="button" className="audio-btn audio-mute" aria-pressed={s.muted} onClick={() => audio.setMuted(!s.muted)}>
            MUTE ALL
          </button>
        </div>
      ) : null}
    </div>
  );
}
