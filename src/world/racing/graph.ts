/**
 * Road network and routes. The road data is a parameter (map.ts ROADS or anything shaped like it): nothing here
 * knows the map size.
 *
 *   const net = buildNetwork(ROADS, { connectors });
 *   const tracks = buildTracks(net);            // sprint, circuit, grand, trial (found from the topology)
 *   buildTrack(net, spec)                       // or a hand-made RouteSpec from routeThrough(net, waypoints, closed)
 *
 * Roads are split where one ends on another or two cross. Loose ends near each other (roads that stop at a paved
 * square) are joined in a ring unless `plazaGap` is 0. Drivable half-width is max(minHalf, road width / 2 + 4) px.
 */
import { spline, TILE } from '../town/map';
import { finishPath, indexAt, makeGates, makePath, newLoc, projectPath, type Branch, type Format, type Path, type Track } from './track';

export type RoadInput = { pts: readonly (readonly [number, number])[]; w: number };
/** An extra edge in the same shape as a road (tiles). `shortcut` marks it as one. */
export type Connector = RoadInput & { shortcut?: boolean };

export type Edge = { a: number; b: number; xs: number[]; ys: number[]; len: number; half: number; shortcut: boolean };
export type Node = { x: number; y: number; edges: number[] };
export type Network = { nodes: Node[]; edges: Edge[] };

export type NetworkOptions = {
  connectors?: readonly Connector[];
  /** join loose road ends this close together (tiles); 0 turns it off. Default 11. */
  plazaGap?: number;
  /** minimum drivable half-width (px). Default 24. */
  minHalf?: number;
};

// ---------------------------------------------------------------- network

type Raw = { x: number[]; y: number[]; w: number; shortcut: boolean };

function split(raws: Raw[], minHalf: number): Network {
  // every cut is a (road, sample) pair; a union-find says which cuts are the same node
  const cutAt: Map<number, number>[] = raws.map(() => new Map());
  const parent: number[] = [];
  const px: number[] = [];
  const py: number[] = [];
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a: number, b: number) => {
    parent[find(a)] = find(b);
  };
  const cut = (road: number, k: number) => {
    let id = cutAt[road].get(k);
    if (id === undefined) {
      id = parent.length;
      parent.push(id);
      px.push(raws[road].x[k]);
      py.push(raws[road].y[k]);
      cutAt[road].set(k, id);
    }
    return id;
  };
  raws.forEach((r, i) => {
    cut(i, 0);
    cut(i, r.x.length - 1);
  });
  // a road ending on (or very near) another road joins it
  raws.forEach((a, i) => {
    for (const end of [0, a.x.length - 1]) {
      raws.forEach((b, j) => {
        if (i === j) return;
        const reach = Math.max(1.6, (a.w + b.w) / 4 + 0.6);
        let best = reach * reach;
        let at = -1;
        for (let k = 0; k < b.x.length; k++) {
          const d = (b.x[k] - a.x[end]) ** 2 + (b.y[k] - a.y[end]) ** 2;
          if (d <= best) {
            best = d;
            at = k;
          }
        }
        if (at < 0) return;
        if (at < 6) at = 0;
        else if (at > b.x.length - 7) at = b.x.length - 1;
        union(cut(i, end), cut(j, at));
      });
    }
  });
  // crossings
  for (let i = 0; i < raws.length; i++)
    for (let j = i + 1; j < raws.length; j++) {
      const a = raws[i];
      const b = raws[j];
      for (let p = 0; p + 1 < a.x.length; p++) {
        const rx = a.x[p + 1] - a.x[p];
        const ry = a.y[p + 1] - a.y[p];
        for (let q = 0; q + 1 < b.x.length; q++) {
          if (Math.abs(b.x[q] - a.x[p]) > 1 || Math.abs(b.y[q] - a.y[p]) > 1) continue;
          const sx = b.x[q + 1] - b.x[q];
          const sy = b.y[q + 1] - b.y[q];
          const den = rx * sy - ry * sx;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((b.x[q] - a.x[p]) * sy - (b.y[q] - a.y[p]) * sx) / den;
          const u = ((b.x[q] - a.x[p]) * ry - (b.y[q] - a.y[p]) * rx) / den;
          if (t >= 0 && t < 1 && u >= 0 && u < 1) union(cut(i, p), cut(j, q));
        }
      }
    }
  for (let i = 0; i < parent.length; i++) for (let j = i + 1; j < parent.length; j++) if (Math.hypot(px[i] - px[j], py[i] - py[j]) < 1.4) union(i, j);

  // nodes
  const nodeOf = new Map<number, number>();
  const sum: { x: number; y: number; n: number }[] = [];
  for (let i = 0; i < parent.length; i++) {
    const root = find(i);
    let id = nodeOf.get(root);
    if (id === undefined) {
      id = sum.length;
      nodeOf.set(root, id);
      sum.push({ x: 0, y: 0, n: 0 });
    }
    sum[id].x += px[i];
    sum[id].y += py[i];
    sum[id].n++;
  }
  const nodes: Node[] = sum.map((s) => ({ x: (s.x / s.n) * TILE, y: (s.y / s.n) * TILE, edges: [] }));
  const edges: Edge[] = [];

  const add = (r: Raw, k0: number, k1: number, a: number, b: number) => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let k = k0; k <= k1; k++) {
      xs.push(r.x[k] * TILE);
      ys.push(r.y[k] * TILE);
    }
    // pull the ends onto the node, fading the correction out over 24 px
    const pull = (from: number, dir: 1 | -1, node: Node) => {
      const ex = node.x - xs[from];
      const ey = node.y - ys[from];
      let s = 0;
      let lx = xs[from];
      let ly = ys[from];
      for (let k = from; k >= 0 && k < xs.length; k += dir) {
        s += Math.hypot(xs[k] - lx, ys[k] - ly);
        if (s >= 24) break;
        lx = xs[k];
        ly = ys[k];
        xs[k] += ex * (1 - s / 24);
        ys[k] += ey * (1 - s / 24);
      }
    };
    pull(0, 1, nodes[a]);
    pull(xs.length - 1, -1, nodes[b]);
    let len = 0;
    for (let k = 1; k < xs.length; k++) len += Math.hypot(xs[k] - xs[k - 1], ys[k] - ys[k - 1]);
    nodes[a].edges.push(edges.length);
    if (b !== a) nodes[b].edges.push(edges.length);
    edges.push({ a, b, xs, ys, len, half: Math.max(minHalf, (r.w * TILE) / 2 + 4), shortcut: r.shortcut });
  };

  raws.forEach((r, i) => {
    const ks = [...cutAt[i].keys()].sort((a, b) => a - b);
    let k0 = ks[0];
    for (let c = 1; c < ks.length; c++) {
      const k1 = ks[c];
      const a = nodeOf.get(find(cutAt[i].get(k0)!))!;
      const b = nodeOf.get(find(cutAt[i].get(k1)!))!;
      if (a === b) {
        // same junction: drop a stub, but cut a real loop in two so it can be driven round
        if (k1 - k0 > 24) {
          const m = (k0 + k1) >> 1;
          const mid = nodes.length;
          nodes.push({ x: r.x[m] * TILE, y: r.y[m] * TILE, edges: [] });
          add(r, k0, m, a, mid);
          add(r, m, k1, mid, b);
          k0 = k1;
        }
        continue;
      }
      add(r, k0, k1, a, b);
      k0 = k1;
    }
  });
  return { nodes, edges };
}

function toRaw(r: Connector): Raw {
  const pts = spline(r.pts, false, 0.25);
  return { x: pts.map((p) => p[0]), y: pts.map((p) => p[1]), w: r.w, shortcut: !!r.shortcut };
}

/** Rings across the places where roads just stop next to each other (a paved square). */
function plazaLinks(net: Network, gap: number): Connector[] {
  const loose = net.nodes.filter((n) => n.edges.length === 1).map((n) => [n.x / TILE, n.y / TILE] as const);
  const seen = loose.map(() => false);
  const out: Connector[] = [];
  for (let i = 0; i < loose.length; i++) {
    if (seen[i]) continue;
    const group = [i];
    seen[i] = true;
    for (let g = 0; g < group.length; g++)
      for (let j = 0; j < loose.length; j++)
        if (!seen[j] && Math.hypot(loose[j][0] - loose[group[g]][0], loose[j][1] - loose[group[g]][1]) <= gap) {
          seen[j] = true;
          group.push(j);
        }
    if (group.length < 2) continue;
    const cx = group.reduce((a, j) => a + loose[j][0], 0) / group.length;
    const cy = group.reduce((a, j) => a + loose[j][1], 0) / group.length;
    group.sort((a, b) => Math.atan2(loose[a][1] - cy, loose[a][0] - cx) - Math.atan2(loose[b][1] - cy, loose[b][0] - cx));
    const links = group.length === 2 ? 1 : group.length;
    for (let k = 0; k < links; k++) out.push({ pts: [loose[group[k]], loose[group[(k + 1) % group.length]]], w: 3 });
  }
  return out;
}

export function buildNetwork(roads: readonly RoadInput[], opts: NetworkOptions = {}): Network {
  const minHalf = opts.minHalf ?? 24;
  const raws = [...roads, ...(opts.connectors ?? [])].filter((r) => r.pts.length > 1).map(toRaw);
  const net = split(raws, minHalf);
  const gap = opts.plazaGap ?? 11;
  if (gap <= 0) return net;
  const links = plazaLinks(net, gap);
  return links.length ? split(raws.concat(links.map(toRaw)), minHalf) : net;
}

// ---------------------------------------------------------------- path finding

// A leg is a directed edge: edge * 2, +1 when driven from b to a.
const edgeOf = (leg: number) => leg >> 1;
const tail = (n: Network, leg: number) => (leg & 1 ? n.edges[leg >> 1].b : n.edges[leg >> 1].a);
const head = (n: Network, leg: number) => (leg & 1 ? n.edges[leg >> 1].a : n.edges[leg >> 1].b);
const MAX_TURN = 2.35;

/** Heading of travel on a leg, leaving (atEnd false) or arriving (true), measured over ~30 px. */
function legDir(n: Network, leg: number, atEnd: boolean) {
  const e = n.edges[leg >> 1];
  const rev = (leg & 1) === 1;
  const m = e.xs.length;
  const from = atEnd !== rev ? m - 1 : 0;
  const step = from === 0 ? 1 : -1;
  let k = from;
  while (k + step >= 0 && k + step < m && Math.hypot(e.xs[k] - e.xs[from], e.ys[k] - e.ys[from]) < 30) k += step;
  // heading of travel: from -> k is along the edge's own order when from is its start
  const dx = from === 0 ? e.xs[k] - e.xs[from] : e.xs[from] - e.xs[k];
  const dy = from === 0 ? e.ys[k] - e.ys[from] : e.ys[from] - e.ys[k];
  const sign = rev ? -1 : 1;
  return Math.atan2(sign * dy, sign * dx);
}
function turn(n: Network, a: number, b: number) {
  const d = legDir(n, b, false) - legDir(n, a, true);
  return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
}

type Search = { from: number; to: number; prev?: number; next?: number; ban?: ReadonlySet<number>; used?: ReadonlySet<number> };

/** Cheapest drivable leg sequence (no U-turns) from node `from` to node `to`. */
export function findPath(n: Network, q: Search): number[] | null {
  const m = n.edges.length * 2;
  const cost = new Array<number>(m).fill(Infinity);
  const back = new Array<number>(m).fill(-1);
  const done = new Array<boolean>(m).fill(false);
  const price = (leg: number) => n.edges[leg >> 1].len * (q.used?.has(leg >> 1) ? 6 : 1);
  const open = (leg: number) => !q.ban?.has(leg >> 1);
  for (const e of n.nodes[q.from].edges)
    for (const leg of [e * 2, e * 2 + 1]) {
      if (tail(n, leg) !== q.from || !open(leg)) continue;
      const t = q.prev === undefined ? 0 : turn(n, q.prev, leg);
      if (t <= MAX_TURN) cost[leg] = price(leg) + t * 60;
    }
  for (;;) {
    let cur = -1;
    for (let i = 0; i < m; i++) if (!done[i] && cost[i] < Infinity && (cur < 0 || cost[i] < cost[cur])) cur = i;
    if (cur < 0) return null;
    done[cur] = true;
    const at = head(n, cur);
    if (at === q.to && (q.next === undefined || turn(n, cur, q.next) <= MAX_TURN)) {
      const out: number[] = [];
      for (let i = cur; i >= 0; i = back[i]) out.push(i);
      return out.reverse();
    }
    for (const e of n.nodes[at].edges)
      for (const leg of [e * 2, e * 2 + 1]) {
        if (done[leg] || tail(n, leg) !== at || !open(leg) || e === edgeOf(cur)) continue;
        const t = turn(n, cur, leg);
        const c = cost[cur] + price(leg) + t * 60;
        if (t <= MAX_TURN && c < cost[leg]) {
          cost[leg] = c;
          back[leg] = cur;
        }
      }
  }
}

// ---------------------------------------------------------------- routes

export type RouteSpec = { id: string; name: string; format: Format; closed: boolean; laps: number; legs: number[] };

const lengthOf = (n: Network, legs: number[]) => legs.reduce((a, l) => a + n.edges[l >> 1].len, 0);
const unique = (legs: number[]) => new Set(legs.map(edgeOf)).size === legs.length;

export function nearestNode(n: Network, tx: number, ty: number) {
  let best = 0;
  let bd = Infinity;
  n.nodes.forEach((node, i) => {
    const d = Math.hypot(node.x - tx * TILE, node.y - ty * TILE);
    if (node.edges.length && d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

/** Legs through a list of waypoints (tiles), snapped to the nearest junctions. Null if it cannot be driven. */
export function routeThrough(n: Network, waypoints: readonly (readonly [number, number])[], closed: boolean): number[] | null {
  const ids = waypoints.map((w) => nearestNode(n, w[0], w[1])).filter((id, i, a) => i === 0 || id !== a[i - 1]);
  if (closed && ids.length > 1 && ids[ids.length - 1] !== ids[0]) ids.push(ids[0]);
  const legs: number[] = [];
  const used = new Set<number>();
  for (let i = 0; i + 1 < ids.length; i++) {
    const last = closed && i + 2 === ids.length;
    const q: Search = { from: ids[i], to: ids[i + 1], prev: legs[legs.length - 1], next: last ? legs[0] : undefined, used };
    const part = findPath(n, q) ?? findPath(n, { ...q, next: undefined });
    if (!part) return null;
    for (const l of part) {
      legs.push(l);
      used.add(l >> 1);
    }
  }
  return legs.length ? legs : null;
}

function loops(n: Network): number[][] {
  const seen = new Set<string>();
  const out: number[][] = [];
  for (let e = 0; e < n.edges.length; e++) {
    const first = e * 2;
    const rest = findPath(n, { from: head(n, first), to: tail(n, first), prev: first, next: first, ban: new Set([e]) });
    if (!rest) continue;
    const legs = [first, ...rest];
    if (!unique(legs)) continue;
    const key = legs.map(edgeOf).sort((a, b) => a - b).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(legs);
  }
  return out;
}

/** Clockwise on screen (positive shoelace area with y down). */
function clockwise(n: Network, legs: number[]) {
  let area = 0;
  for (const leg of legs) {
    const e = n.edges[leg >> 1];
    const sign = leg & 1 ? -1 : 1;
    for (let k = 1; k < e.xs.length; k++) area += sign * (e.xs[k - 1] * e.ys[k] - e.xs[k] * e.ys[k - 1]);
  }
  return area >= 0 ? legs : legs.map((l) => l ^ 1).reverse();
}

/** The four routes, derived from whatever network it is given. Fewer loops means fewer (or open) routes. */
export function findRoutes(n: Network): RouteSpec[] {
  const live = n.nodes.filter((d) => d.edges.length);
  if (!live.length) return [];
  const cx = live.reduce((a, d) => a + d.x, 0) / live.length;
  const cy = live.reduce((a, d) => a + d.y, 0) / live.length;
  const all = loops(n);
  const sharp = (legs: number[]) => legs.reduce((a, l, i) => a + (turn(n, l, legs[(i + 1) % legs.length]) > 1.8 ? 1 : 0), 0);
  const away = (legs: number[]) => Math.hypot(legs.reduce((a, l) => a + n.nodes[tail(n, l)].x, 0) / legs.length - cx, legs.reduce((a, l) => a + n.nodes[tail(n, l)].y, 0) / legs.length - cy);
  const pick = (target: number, not?: number[]) => {
    let best: number[] | null = null;
    let score = Infinity;
    for (const c of all) {
      if (c === not) continue;
      const len = lengthOf(n, c);
      if (len < 900) continue;
      const s = Math.abs(len - target) + 0.3 * away(c) + 250 * sharp(c);
      if (s < score) {
        score = s;
        best = c;
      }
    }
    return best;
  };

  // grand tour: the furthest looping junction in eight directions, visited in order of bearing
  const looped = new Set(all.flat().map(edgeOf));
  const core = n.nodes.map((d, i) => ({ d, i })).filter((q) => q.d.edges.some((e) => looped.has(e)));
  let grand: number[] | null = null;
  if (core.length > 2) {
    const anchors: number[] = [];
    for (let k = 0; k < 8; k++) {
      const a = -Math.PI + (k * Math.PI) / 4;
      let best = core[0];
      for (const q of core) if ((q.d.x - cx) * Math.cos(a) + (q.d.y - cy) * Math.sin(a) > (best.d.x - cx) * Math.cos(a) + (best.d.y - cy) * Math.sin(a)) best = q;
      if (!anchors.includes(best.i)) anchors.push(best.i);
    }
    anchors.sort((a, b) => Math.atan2(n.nodes[a].y - cy, n.nodes[a].x - cx) - Math.atan2(n.nodes[b].y - cy, n.nodes[b].x - cx));
    grand = routeThrough(
      n,
      anchors.map((i) => [n.nodes[i].x / TILE, n.nodes[i].y / TILE] as const),
      true,
    );
    // the walk must close: end where it began without a U-turn
    if (grand && (head(n, grand[grand.length - 1]) !== tail(n, grand[0]) || turn(n, grand[grand.length - 1], grand[0]) > MAX_TURN)) grand = null;
  }
  const longest = all.reduce<number[] | null>((a, c) => (!a || lengthOf(n, c) > lengthOf(n, a) ? c : a), null);
  if (!grand || (longest && lengthOf(n, grand) < lengthOf(n, longest))) grand = longest;

  // sprint: a fairly direct point-to-point run of ~2400 px
  let sprint: number[] | null = null;
  let bestScore = Infinity;
  const ids = n.nodes.map((_, i) => i).filter((i) => n.nodes[i].edges.length);
  for (const a of ids)
    for (const b of ids) {
      if (a === b) continue;
      const direct = Math.hypot(n.nodes[a].x - n.nodes[b].x, n.nodes[a].y - n.nodes[b].y);
      if (direct < 500 || direct > 2800) continue;
      const p = findPath(n, { from: a, to: b });
      if (!p || !unique(p)) continue;
      const len = lengthOf(n, p);
      const score = Math.abs(len - 2400) + (len - direct) * 0.4;
      if (score < bestScore) {
        bestScore = score;
        sprint = p;
      }
    }

  const circuit = pick(3200);
  const trial = pick(2200, circuit ?? undefined) ?? circuit;
  const out: RouteSpec[] = [];
  const add = (id: string, name: string, format: Format, closed: boolean, laps: number, legs: number[] | null) => {
    if (legs) out.push({ id, name, format, closed, laps, legs: closed ? clockwise(n, legs) : legs });
  };
  add('sprint', 'Lantern Sprint', 'sprint', false, 1, sprint);
  add('circuit', 'Town Circuit', 'circuit', !!circuit, circuit ? 3 : 1, circuit ?? sprint);
  add('grand', 'Grand Tour', 'grand', !!grand, 1, grand ?? sprint);
  add('trial', 'Time Trial', 'trial', !!trial, trial ? 3 : 1, trial ?? sprint);
  return out;
}

// ---------------------------------------------------------------- track

type Mark = { node: number; s: number; leg: number };

function polyline(n: Network, legs: number[]) {
  const x: number[] = [];
  const y: number[] = [];
  const h: number[] = [];
  const marks: Mark[] = [];
  let s = 0;
  legs.forEach((leg, i) => {
    const e = n.edges[leg >> 1];
    const m = e.xs.length;
    marks.push({ node: tail(n, leg), s, leg: i });
    for (let k = 0; k < m; k++) {
      const j = leg & 1 ? m - 1 - k : k;
      if (x.length && k === 0) continue;
      if (x.length) s += Math.hypot(e.xs[j] - x[x.length - 1], e.ys[j] - y[y.length - 1]);
      x.push(e.xs[j]);
      y.push(e.ys[j]);
      h.push(e.half);
    }
  });
  marks.push({ node: head(n, legs[legs.length - 1]), s, leg: legs.length });
  return { x, y, h, marks, length: s };
}

/** Move s = 0 of a loop to the start of its straightest stretch (room for the grid). */
function rotateToStraight(p: Path) {
  const n = p.n;
  const back = Math.round(170 / p.ds);
  const ahead = Math.round(90 / p.ds);
  if (n <= back + ahead) return { path: p, shift: 0 };
  let best = 0;
  let score = Infinity;
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = -back; k <= ahead; k += 2) sum += Math.abs(p.kappa[(i + k + n) % n]);
    if (sum < score - 1e-6) {
      score = sum;
      best = i;
    }
  }
  const turned = (a: ArrayLike<number>) => Array.from({ length: n }, (_, i) => a[(i + best) % n]);
  return { path: finishPath(turned(p.xs), turned(p.ys), turned(p.half), true), shift: best * p.ds };
}

/** Other ways round parts of the route: shortcuts first, then detours of similar length. */
function findBranches(n: Network, spec: RouteSpec, main: Path, shift: number, marks: Mark[], rough: number): Branch[] {
  const banned = new Set(spec.legs.map(edgeOf));
  type Cand = { s0: number; s1: number; legs: number[]; alt: number; span: number };
  const cands: Cand[] = [];
  const L = main.length;
  const loc = newLoc();
  const sOf = (mark: Mark) => {
    let guess = (mark.s / rough) * L - shift;
    if (main.closed) guess = ((guess % L) + L) % L;
    projectPath(main, n.nodes[mark.node].x, n.nodes[mark.node].y, indexAt(main, guess), loc);
    return loc.s;
  };
  for (let i = 0; i < marks.length; i++)
    for (let j = i + 1; j < marks.length; j++) {
      const a = marks[i];
      const b = marks[j];
      const span = b.s - a.s;
      if (a.node === b.node || span < 180 || span > rough * 0.45) continue;
      const prev = a.leg > 0 ? spec.legs[a.leg - 1] : spec.closed ? spec.legs[spec.legs.length - 1] : undefined;
      const next = b.leg < spec.legs.length ? spec.legs[b.leg] : spec.closed ? spec.legs[0] : undefined;
      const legs = findPath(n, { from: a.node, to: b.node, prev, next, ban: banned });
      if (!legs) continue;
      const alt = lengthOf(n, legs);
      if (alt < span * 0.3 || alt > span * 1.25) continue;
      const s0 = sOf(a) - 48;
      const s1 = sOf(b) + 48;
      if (s0 < 60 || s1 > L - 60 || s1 - s0 < 150 || s1 - s0 > L * 0.5) continue;
      cands.push({ s0, s1, legs, alt, span });
    }
  cands.sort((a, b) => b.span - b.alt - (a.span - a.alt));
  const out: Branch[] = [];
  const taken = new Set<number>();
  for (const c of cands) {
    if (out.length >= 3) break;
    if (out.some((o) => c.s0 < o.s1 + 80 && c.s1 > o.s0 - 80) || c.legs.some((l) => taken.has(l >> 1))) continue;
    const q = polyline(n, c.legs);
    const x: number[] = [];
    const y: number[] = [];
    const h: number[] = [];
    const along = (from: number, to: number) => {
      for (let s = from; s <= to + 0.01; s += 6) {
        const k = indexAt(main, s);
        x.push(main.xs[k]);
        y.push(main.ys[k]);
        h.push(main.half[k]);
      }
    };
    along(c.s0, c.s0 + 24);
    for (let k = 0; k < q.x.length; k++) {
      // the branch's own samples near its ends overlap the borrowed stretches of the main line
      if (Math.hypot(q.x[k] - q.x[0], q.y[k] - q.y[0]) < 30 || Math.hypot(q.x[k] - q.x[q.x.length - 1], q.y[k] - q.y[q.y.length - 1]) < 30) continue;
      x.push(q.x[k]);
      y.push(q.y[k]);
      h.push(q.h[k]);
    }
    along(c.s1 - 24, c.s1);
    const path = makePath(x, y, h, false);
    for (const l of c.legs) taken.add(l >> 1);
    out.push({ path, s0: c.s0, s1: c.s1, shortcut: path.length < (c.s1 - c.s0) * 0.9 || c.legs.some((l) => n.edges[l >> 1].shortcut) });
  }
  return out.sort((a, b) => a.s0 - b.s0);
}

export function buildTrack(n: Network, spec: RouteSpec): Track {
  const q = polyline(n, spec.legs);
  if (spec.closed) {
    q.x.pop();
    q.y.pop();
    q.h.pop();
  }
  let main = makePath(q.x, q.y, q.h, spec.closed);
  let shift = 0;
  if (spec.closed) ({ path: main, shift } = rotateToStraight(main));
  const branches = findBranches(n, spec, main, shift, q.marks, q.length);
  const startS = spec.closed ? 0 : Math.min(180, main.length / 3);
  return {
    id: spec.id,
    key: `${spec.id}:${Math.round(main.length / 100)}`,
    name: spec.name,
    format: spec.format,
    closed: spec.closed,
    laps: spec.laps,
    main,
    branches,
    gates: makeGates(main, branches, startS),
    startS,
  };
}

/** Every default route of a network, ready to race. */
export const buildTracks = (n: Network): Track[] => findRoutes(n).map((spec) => buildTrack(n, spec));
