/** A* on a boolean grid (8-neighbour, no corner cutting). Returns cell indices from start to goal. */
export function astar(blocked: Uint8Array, gw: number, gh: number, start: number, goal: number, maxNodes = gw * gh): number[] | null {
  if (start === goal) return [start];
  const g = new Float32Array(gw * gh).fill(Infinity);
  const from = new Int32Array(gw * gh).fill(-1);
  const closed = new Uint8Array(gw * gh);
  const gx = goal % gw;
  const gy = (goal / gw) | 0;
  const h = (i: number) => {
    const dx = Math.abs((i % gw) - gx);
    const dy = Math.abs(((i / gw) | 0) - gy);
    return Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
  };
  // Binary heap of [f, index].
  const heap: number[] = [];
  const hf: number[] = [];
  const push = (i: number, f: number) => {
    heap.push(i);
    hf.push(f);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (hf[p] <= hf[k]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      [hf[p], hf[k]] = [hf[k], hf[p]];
      k = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const li = heap.pop()!;
    const lf = hf.pop()!;
    if (heap.length) {
      heap[0] = li;
      hf[0] = lf;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && hf[l] < hf[m]) m = l;
        if (r < heap.length && hf[r] < hf[m]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        [hf[m], hf[k]] = [hf[k], hf[m]];
        k = m;
      }
    }
    return top;
  };
  g[start] = 0;
  push(start, h(start));
  let expanded = 0;
  while (heap.length) {
    const cur = pop();
    if (cur === goal) {
      const path = [cur];
      let c = cur;
      while (from[c] !== -1) {
        c = from[c];
        path.push(c);
      }
      return path.reverse();
    }
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (++expanded > maxNodes) return null;
    const cx = cur % gw;
    const cy = (cur / gw) | 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const n = ny * gw + nx;
        if (blocked[n] || closed[n]) continue;
        if (dx && dy && (blocked[cy * gw + nx] || blocked[ny * gw + cx])) continue; // no corner cutting
        const cost = g[cur] + (dx && dy ? 1.414 : 1);
        if (cost < g[n]) {
          g[n] = cost;
          from[n] = cur;
          push(n, cost + h(n));
        }
      }
  }
  return null;
}

/**
 * A* over two stacked layers of the same grid. A node id is `layer * (gw * gh) + cell`. `open[layer][cell] = 1` is
 * walkable; a cell with `link[cell] = 1` can be left for the other layer (cost 1). 8-neighbour, no corner cutting.
 */
export function astarLayers(open: readonly [Uint8Array, Uint8Array], link: Uint8Array, gw: number, gh: number, start: number, goal: number, maxNodes = 2 * gw * gh): number[] | null {
  const N = gw * gh;
  if (start === goal) return [start];
  const g = new Float32Array(2 * N).fill(Infinity);
  const from = new Int32Array(2 * N).fill(-1);
  const closed = new Uint8Array(2 * N);
  const gc = goal % N;
  const gx = gc % gw;
  const gy = (gc / gw) | 0;
  const h = (id: number) => {
    const c = id % N;
    const dx = Math.abs((c % gw) - gx);
    const dy = Math.abs(((c / gw) | 0) - gy);
    return Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
  };
  const heap: number[] = [];
  const hf: number[] = [];
  const push = (i: number, f: number) => {
    heap.push(i);
    hf.push(f);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (hf[p] <= hf[k]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      [hf[p], hf[k]] = [hf[k], hf[p]];
      k = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const li = heap.pop()!;
    const lf = hf.pop()!;
    if (heap.length) {
      heap[0] = li;
      hf[0] = lf;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && hf[l] < hf[m]) m = l;
        if (r < heap.length && hf[r] < hf[m]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        [hf[m], hf[k]] = [hf[k], hf[m]];
        k = m;
      }
    }
    return top;
  };
  g[start] = 0;
  push(start, h(start));
  let expanded = 0;
  while (heap.length) {
    const cur = pop();
    if (cur === goal) {
      const path = [cur];
      let c = cur;
      while (from[c] !== -1) {
        c = from[c];
        path.push(c);
      }
      return path.reverse();
    }
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (++expanded > maxNodes) return null;
    const layer = cur >= N ? 1 : 0;
    const cell = cur - layer * N;
    const cx = cell % gw;
    const cy = (cell / gw) | 0;
    const op = open[layer];
    const relax = (n: number, cost: number) => {
      if (closed[n] || cost >= g[n]) return;
      g[n] = cost;
      from[n] = cur;
      push(n, cost + h(n));
    };
    if (link[cell] && open[1 - layer][cell]) relax((1 - layer) * N + cell, g[cur] + 1);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const n = ny * gw + nx;
        if (!op[n]) continue;
        if (dx && dy && (!op[cy * gw + nx] || !op[ny * gw + cx])) continue;
        relax(layer * N + n, g[cur] + (dx && dy ? 1.414 : 1));
      }
  }
  return null;
}
