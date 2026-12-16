import { describe, expect, it } from 'vitest';
import { FANTASY_KINDS } from '../art/fantasy';
import { FLORA_KINDS } from '../art/nature';
import { PROP_KINDS } from '../art/props';
import { REALM_KINDS } from '../art/realm';
import { HOUSES, SCENERY } from './grown';
import { roadMask, ROADS, TH, TILE, TW } from './map';
import { DRAGON, POIS } from './pois';
import { REALM_PROPS, RUNE_DOOR, REALM_SCENERY, WYRM_CENTRE } from './realm';
import { CORNER_R } from './rail';
import { bendsOf } from './raised-art';
import { coveredByStructure, RAIL_CORNERS, SPANS, spanRect } from './structures';

/** The grown world, part two: districts, secrets and the dragon (iteration 8b). */
describe('the districts', () => {
  it('every new prop kind exists in an art registry, and every new art kind is registered', () => {
    const known = (k: string) => k in PROP_KINDS || k in FANTASY_KINDS || k in FLORA_KINDS;
    expect(REALM_PROPS.filter((p) => !known(p.kind)).map((p) => p.kind)).toEqual([]);
    for (const k of Object.keys(REALM_KINDS)) expect(FANTASY_KINDS[k], k).toBe(REALM_KINDS[k]);
  });

  it('no new prop, scenery or house is hidden for good behind a deck or a wall, or lost under a flight', () => {
    const lost = [
      ...REALM_PROPS.filter((p) => coveredByStructure(p.x, p.y)).map((p) => `${p.kind}@${p.x},${p.y}`),
      ...REALM_SCENERY.filter((s) => coveredByStructure(s.x, s.y)).map((s) => `${s.kind}@${s.x},${s.y}`),
      ...HOUSES.filter((h) => coveredByStructure(h.x, h.y)).map((h) => `house@${h.x},${h.y}`),
    ];
    expect(lost).toEqual([]);
  });

  it('solid new props never stand on a road, and everything new is inside the world', () => {
    const road = roadMask(ROADS);
    const bad: string[] = [];
    for (const p of REALM_PROPS) {
      expect(p.x > 0 && p.y > 0 && p.x < TW * TILE && p.y < TH * TILE, `${p.kind}@${p.x},${p.y}`).toBe(true);
      if (p.solid && road[Math.floor(p.y / TILE) * TW + Math.floor(p.x / TILE)]) bad.push(`${p.kind}@${p.x},${p.y}`);
    }
    expect(bad).toEqual([]);
  });

  it('lantern strings, rune stones and floating rocks are placed (the magic of the quarter and the hill)', () => {
    const n = (k: string) => REALM_PROPS.filter((p) => p.kind === k).length + REALM_SCENERY.filter((s) => s.kind === k).length;
    expect(n('lanternString')).toBeGreaterThanOrEqual(3);
    expect(n('runeStone')).toBeGreaterThanOrEqual(5);
    expect(n('floatingRock')).toBeGreaterThanOrEqual(3);
    expect(n('wisp')).toBeGreaterThanOrEqual(8);
    expect(n('coveredStall')).toBeGreaterThanOrEqual(3);
    expect(n('runeCircle')).toBe(1);
    expect(SCENERY.length).toBeGreaterThan(REALM_SCENERY.length);
  });

  it('the castle quarter and the district gate are walk-over walls with gates, towers and a nook', () => {
    const gated = SPANS.filter((s) => s.solid && s.gaps?.length);
    expect(gated.map((s) => s.id).sort()).toEqual(['cq-wall', 'lq-wall']);
    expect(SPANS.filter((s) => s.deco === 'tower').length).toBe(2);
    expect(SPANS.some((s) => s.deco === 'nook')).toBe(true);
    expect(SPANS.some((s) => s.deco === 'balcony' && spanRect(s).y0 < 200)).toBe(true);
  });
});

describe('secrets and the dragon', () => {
  it('has at least two secrets, each a mapped discovery with a talk line, and unique ids throughout', () => {
    const secrets = POIS.filter((p) => p.secret && p.mapped);
    expect(secrets.map((p) => p.id).sort()).toEqual(['secret-door', 'secret-nook']);
    for (const p of secrets) expect(p.action.type === 'talk' && p.action.line.length > 20).toBe(true);
    expect(new Set(POIS.map((p) => p.id)).size).toBe(POIS.length);
  });

  it('the rune door stands against the east cliff of the wizard hill, with its discovery point at its threshold', () => {
    const p = POIS.find((q) => q.id === 'secret-door')!;
    expect(Math.hypot(p.x - RUNE_DOOR.x, p.y - RUNE_DOOR.y)).toBeLessThan(40);
    expect(REALM_PROPS.some((q) => q.kind === 'runeDoor' && q.x === RUNE_DOOR.x && q.y === RUNE_DOOR.y)).toBe(true);
    expect(RUNE_DOOR.x).toBeGreaterThan(1952); // east of the hill's cliff ring
  });

  it('exports where the dragon is, matches a mapped dragon POI with art, and keeps clear of the tower', () => {
    expect(DRAGON).toEqual({ id: 'wyrm', x: WYRM_CENTRE.x, y: WYRM_CENTRE.y, rise: WYRM_CENTRE.rise });
    const p = POIS.find((q) => q.id === DRAGON.id)!;
    expect(p.icon).toBe('dragon');
    expect(p.mapped).toBe(true);
    expect(p.x).toBe(DRAGON.x);
    expect(p.y).toBe(DRAGON.y);
    expect(p.sprite && p.sprite.kind in FANTASY_KINDS).toBe(true);
    const tower = SCENERY.find((s) => s.kind === 'wizardTower')!;
    expect(Math.abs(tower.x - DRAGON.x)).toBeGreaterThan(48 + 22); // its orbit (48 px) and its half length stay off the tower body (half width ~16)
  });
});

describe('the railway corners', () => {
  it('every corner of the line is painted as a bend by both runs that meet there, with the train\'s radius', () => {
    const runs = SPANS.filter((x) => x.style === 'viaduct');
    expect(runs.length).toBe(RAIL_CORNERS.length);
    for (const run of runs) expect(bendsOf(run).length, run.id).toBe(2);
    const all = runs.flatMap((x) => bendsOf(x).map((b) => ({ x: b.ox + b.px, y: b.oy + b.py, r: b.r })));
    for (const [cx, cy] of RAIL_CORNERS) expect(all.filter((q) => q.x === cx && q.y === cy).length, `${cx},${cy}`).toBe(2);
    for (const q of all) expect(q.r).toBe(CORNER_R);
  });
});
