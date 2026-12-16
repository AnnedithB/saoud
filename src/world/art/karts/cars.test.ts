import { describe, expect, it } from 'vitest';
import { PAL } from '../../px';
import { GARAGE } from '../../racing/garage';
import { CAR_IDS, CARS, carFxTint, carSpec, legacySpec } from './cars';
import { HEADINGS, SH, SW, renderCarRGBA } from './model';
import { kartPalette, renderKartRGBA } from '../../town/kart-art';

function hash(px: Uint8ClampedArray) {
  let h = 2166136261;
  for (let i = 0; i < px.length; i++) h = Math.imul(h ^ px[i], 16777619) >>> 0;
  return h;
}

const alpha = (px: Uint8ClampedArray) => {
  const m = new Uint8Array(SW * SH);
  for (let i = 0; i < m.length; i++) m[i] = px[i * 4 + 3] === 255 ? 1 : 0;
  return m;
};

function hue(hex: string): { h: number; s: number; l: number } {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  const d = mx - mn;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s, l };
}
const isVioletOrMagenta = (hex: string) => {
  const { h, s } = hue(hex);
  return s > 0.12 && h >= 255 && h <= 345;
};

describe('garage karts', () => {
  it('has art for exactly the garage ids, in order', () => {
    expect(CAR_IDS).toEqual(GARAGE.map((g) => g.id));
  });

  it('every kart yields a distinct pixel hash at every heading', () => {
    for (const h of [0, 3, 5, 8, 16, 21, 27]) {
      const hashes = CARS.map((c) => hash(renderCarRGBA(c, h, 0, 0)));
      expect(new Set(hashes).size, `heading ${h}`).toBe(CARS.length);
    }
  });

  it('silhouettes differ, not just colours (every pair, side-on and three-quarter)', () => {
    for (const h of [0, 5]) {
      const masks = CARS.map((c) => alpha(renderCarRGBA(c, h, 0, 0)));
      for (let a = 0; a < masks.length; a++)
        for (let b = a + 1; b < masks.length; b++) {
          let d = 0;
          for (let i = 0; i < masks[a].length; i++) if (masks[a][i] !== masks[b][i]) d++;
          expect(d, `${CARS[a].id} vs ${CARS[b].id} at heading ${h}`).toBeGreaterThanOrEqual(6);
        }
    }
  });

  it('draws every heading, steering and roll frame inside the sprite with a margin', () => {
    const bad: string[] = [];
    for (const c of CARS)
      for (let h = 0; h < HEADINGS; h++)
        for (const st of [0, 1, 2] as const)
          for (const ro of [0, 1] as const) {
            const px = renderCarRGBA(c, h, st, ro);
            let solid = 0;
            for (let y = 0; y < SH; y++)
              for (let x = 0; x < SW; x++) {
                if (px[(y * SW + x) * 4 + 3] !== 255) continue;
                solid++;
                // opaque pixels never touch the border (the outline would be clipped)
                if (x === 0 || y === 0 || x === SW - 1 || y === SH - 1) bad.push(`${c.id} h${h} st${st} ro${ro} (${x},${y})`);
              }
            if (solid <= 120) bad.push(`${c.id} h${h} too small (${solid})`);
          }
    expect(bad).toEqual([]);
  }, 30000);

  it('wheel roll and steering change the frame', () => {
    for (const c of CARS) {
      expect(hash(renderCarRGBA(c, 0, 0, 0))).not.toBe(hash(renderCarRGBA(c, 0, 0, 1)));
      expect(hash(renderCarRGBA(c, 0, 0, 0))).not.toBe(hash(renderCarRGBA(c, 0, 1, 0)));
      expect(hash(renderCarRGBA(c, 0, 1, 0))).not.toBe(hash(renderCarRGBA(c, 0, 2, 0)));
    }
  });

  it('is deterministic', () => {
    for (const c of CARS) expect(hash(renderCarRGBA(c, 7, 2, 1))).toBe(hash(renderCarRGBA(c, 7, 2, 1)));
  });

  it('has no violet or magenta anywhere: palette chars and rendered pixels', () => {
    const chars = new Set<string>();
    for (const c of CARS) {
      for (const ch of [...c.ramp, c.accent, ...c.helmet, ...c.suit, c.plate.bg, c.hub, c.cover, c.wingMark, c.chip, c.smoke, ...c.flame]) if (ch) chars.add(ch);
    }
    for (const ch of chars) expect(isVioletOrMagenta(PAL[ch]), `${ch} ${PAL[ch]}`).toBe(false);
    for (const c of CARS) {
      const px = renderCarRGBA(c, 5, 0, 0);
      for (let i = 0; i < px.length; i += 4) {
        if (!px[i + 3]) continue;
        const hex = '#' + [px[i], px[i + 1], px[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('');
        expect(isVioletOrMagenta(hex), `${c.id} ${hex}`).toBe(false);
      }
    }
  });

  it('kartPalette returns livery colours for each id', () => {
    for (const k of GARAGE) {
      const p = kartPalette(k.id);
      expect(p.id).toBe(k.id);
      for (const key of ['body', 'mid', 'light', 'accent', 'helmet', 'plate', 'chip', 'smoke'] as const) expect(p[key]).toMatch(/^#[0-9a-f]{6}$/i);
      expect(p.flame).toHaveLength(5);
    }
    // every kart reads as its own colour: no two share the same body ramp
    const ramps = CARS.map((c) => c.ramp.join(''));
    expect(new Set(ramps).size).toBe(CARS.length);
    // unknown ids fall back rather than throwing
    expect(kartPalette('nope').id).toBe(GARAGE[0].id);
  });

  it('the legacy numbered liveries still render and match the id-less path', () => {
    for (let l = 0; l < 4; l++) {
      const a = renderKartRGBA(l, 3, 0, 0);
      expect(hash(a)).toBe(hash(renderCarRGBA(legacySpec(l), 3, 0, 0)));
    }
    expect(hash(renderKartRGBA(0, 3, 0, 0, 'tidewater'))).toBe(hash(renderCarRGBA(carSpec('tidewater'), 3, 0, 0)));
    expect(hash(renderKartRGBA(0, 3, 0, 0))).not.toBe(hash(renderKartRGBA(0, 3, 0, 0, 'lantern')));
  });

  it('fx tints are 1-based per garage id and 0 for unknown', () => {
    expect(carFxTint()).toBe(0);
    expect(carFxTint('nope')).toBe(0);
    expect(CAR_IDS.map((id) => carFxTint(id))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});
