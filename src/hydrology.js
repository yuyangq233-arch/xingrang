import { clamp, smooth, lerp } from './globe.js';
import { MAX_H, MIN_H } from './terrain.js';

// Largest connected body below the chosen datum is the world ocean.
// Isolated craters below that datum have to collect their own runoff.
export function oceanMask(grid, bed, sea) {
  const { count, adj, degree, area } = grid,
    ocean = new Uint8Array(count);
  const queue = new Int32Array(count),
    labels = new Int32Array(count);
  let largest = 0,
    label = 0,
    winner = 0,
    min = 0;
  for (let i = 0; i < count; i++) {
    if (bed[i] < bed[min]) min = i;
    if (bed[i] >= sea || labels[i]) continue;
    let size = 0,
      head = 0,
      tail = 1;
    label++;
    labels[i] = label;
    queue[0] = i;
    while (head < tail) {
      const j = queue[head++];
      size += area[j];
      for (let k = 6 * j, end = k + degree[j]; k < end; k++) {
        const u = adj[k];
        if (!labels[u] && bed[u] < sea) {
          labels[u] = label;
          queue[tail++] = u;
        }
      }
    }
    if (size > largest) {
      winner = label;
      largest = size;
    }
  }
  if (winner) for (let i = 0; i < count; i++) ocean[i] = +(labels[i] === winner);
  return { ocean, min };
}

// Min-heap priority flood, starting at the coastline. A cell is assigned
// its least possible spill elevation on discovery. The pop order is a
// topological order, including the flat floors of impounded lakes.
export function drainage(grid, bed, sea) {
  const { count, adj, degree, pos } = grid;
  const { ocean, min } = oceanMask(grid, bed, sea);
  const spill = bed.slice(),
    seen = ocean.slice(),
    next = new Int32Array(count).fill(-1);
  const order = new Int32Array(count),
    rank = new Int32Array(count);
  const heap = new Int32Array(count);
  let size = 0,
    n = 0;
  const lower = (a, b) => spill[a] < spill[b] || (spill[a] === spill[b] && a < b);
  function push(i) {
    let j = size++;
    while (j > 0) {
      const p = (j - 1) >> 1;
      if (!lower(i, heap[p])) break;
      heap[j] = heap[p];
      j = p;
    }
    heap[j] = i;
  }
  function pop() {
    const i = heap[0],
      last = heap[--size];
    let a = 0;
    while (a * 2 + 1 < size) {
      let b = a * 2 + 1;
      if (b + 1 < size && lower(heap[b + 1], heap[b])) b++;
      if (!lower(heap[b], last)) break;
      heap[a] = heap[b];
      a = b;
    }
    heap[a] = last;
    return i;
  }
  for (let i = 0; i < count; i++)
    if (ocean[i]) {
      spill[i] = sea;
      order[n] = i;
      rank[i] = n++;
    }
  const countSea = n;
  function visit(i) {
    for (let k = i * 6, end = k + degree[i]; k < end; k++) {
      const j = adj[k];
      if (seen[j]) continue;
      seen[j] = 1;
      spill[j] = Math.max(spill[i], bed[j]);
      next[j] = i;
      push(j);
    }
  }
  if (!countSea) {
    seen[min] = 1;
    push(min);
  } else for (let i = 0; i < countSea; i++) visit(order[i]);
  while (size) {
    const i = pop();
    order[n] = i;
    rank[i] = n++;
    visit(i);
  }
  // On a slope choose steepest descent, not the lowest absolute neighbour.
  // Equal flats retain the flood parent and hence cannot form cycles.
  for (let o = countSea; o < count; o++) {
    const i = order[o];
    let best = 0;
    for (let k = i * 6, end = k + degree[i]; k < end; k++) {
      const j = adj[k],
        drop = spill[i] - spill[j];
      if (drop <= 0 || rank[j] >= o) continue;
      const dist2 =
        (pos[i * 3] - pos[j * 3]) ** 2 +
        (pos[i * 3 + 1] - pos[j * 3 + 1]) ** 2 +
        (pos[i * 3 + 2] - pos[j * 3 + 2]) ** 2;
      const s = (drop * drop) / dist2;
      if (s > best) {
        best = s;
        next[i] = j;
      }
    }
  }
  return { ocean, spill, next, order, countSea };
}

export const riverThreshold = (grid) => Math.max(2.1, grid.count / 5500);
export function runoff(grid, bed, drain, temp, rain) {
  const { count, adj, degree, area } = grid;
  const { ocean, spill, next, order, countSea } = drain;
  const water = new Float32Array(count),
    flow = new Float32Array(count);
  const basins = new Int32Array(count).fill(-1),
    queue = new Int32Array(count);
  const supply = new Float64Array(count),
    demand = new Float64Array(count),
    floor = new Float32Array(count);
  const parent = new Int32Array(count).fill(-1);
  const level = new Float32Array(count);
  let generated = 0,
    evaporated = 0,
    terminal = 0;
  // Group connected depressions. A common water surface is computed for
  // each lake, even if the bed is below the ocean's datum.
  for (let o = 0; o < count; o++) {
    const i = order[o];
    if (ocean[i]) {
      water[i] = spill[i] - bed[i];
      continue;
    }
    const liquid = 0.26 + 0.74 * smooth(-17, 4, temp[i]);
    const loss = 140 + Math.max(0, temp[i] + 3) * 13;
    const wet = rain[i] * liquid;
    const q = (0.055 * wet + Math.max(0, wet - loss) * 0.76) * 0.001 * area[i];
    flow[i] = q;
    generated += q;
    if (basins[i] !== -1 || spill[i] <= bed[i]) continue;
    let tail = 1,
      head = 0;
    basins[i] = i;
    queue[0] = i;
    floor[i] = bed[i];
    while (head < tail) {
      const j = queue[head++];
      floor[i] = Math.min(floor[i], bed[j]);
      demand[i] += (0.43 + 0.041 * Math.max(0, 10 + temp[j])) * area[j];
      for (let k = 6 * j, end = k + degree[j]; k < end; k++) {
        const u = adj[k];
        if (basins[u] === -1 && !ocean[u] && spill[u] === spill[i] && spill[u] > bed[u]) {
          basins[u] = i;
          parent[u] = j;
          queue[tail++] = u;
        }
      }
    }
  }
  // Collapse each basin to its first popped vertex. It has an outlet
  // outside the basin and is earlier than every incoming catchment.
  // Only spill in excess of evaporation can feed a downstream lake.
  for (let i = 0; i < count; i++) supply[basins[i] < 0 ? i : basins[i]] += flow[i];
  for (let p = count - 1; p >= countSea; p--) {
    const i = order[p],
      j = next[i],
      b = basins[i];
    if (b >= 0 && b !== i) continue;
    let q = supply[i];
    if (b >= 0) {
      const f = Math.sqrt(clamp(q / demand[i]));
      level[i] = lerp(floor[i], spill[i], f);
      q = Math.max(0, q - demand[i]);
    }
    if (j >= 0) supply[basins[j] < 0 ? j : basins[j]] += q;
  }
  // Flooded lakes drain along a tree to a single saddle. Closed depressions
  // instead drain downhill to their current waterline or a dry local sink.
  const incoming = new Uint8Array(count);
  for (let p = countSea; p < count; p++) {
    const i = order[p],
      b = basins[i];
    if (b >= 0) {
      water[i] = Math.max(0, level[b] - bed[i]);
      if (supply[b] > demand[b]) {
        if (i !== b) next[i] = parent[i];
      } else {
        next[i] = -1;
        if (!water[i]) {
          let lowest = bed[i];
          for (let k = i * 6, end = k + degree[i]; k < end; k++) {
            const u = adj[k];
            if (basins[u] === b && bed[u] < lowest) {
              lowest = bed[u];
              next[i] = u;
            }
          }
        }
      }
    }
    if (next[i] >= 0) incoming[next[i]]++;
  }
  let head = 0,
    tail = 0;
  for (let i = 0; i < count; i++) if (!incoming[i]) queue[tail++] = i;
  while (head < tail) {
    const i = queue[head++],
      j = next[i];
    let q = flow[i];
    if (j < 0) {
      terminal += q;
      continue;
    }
    if (basins[i] === i) {
      const loss = Math.min(q, demand[i]);
      evaporated += loss;
      q -= loss;
    }
    flow[j] += q;
    if (!--incoming[j]) queue[tail++] = j;
  }
  if (head !== count) throw Error('汇流网络出现循环');
  return { water, flow, budget: { generated, terminal, evaporated } };
}

export function trace(next, i) {
  const path = [];
  while (i >= 0 && path.length < next.length) {
    path.push(i);
    i = next[i];
  }
  return path;
}
export function catchment(grid, next, start) {
  const mask = new Uint8Array(grid.count),
    q = new Int32Array(grid.count);
  let head = 0,
    tail = 1,
    total = 0;
  q[0] = start;
  mask[start] = 1;
  while (head < tail) {
    const i = q[head++];
    total += grid.area[i];
    for (let k = i * 6, end = k + grid.degree[i]; k < end; k++) {
      const j = grid.adj[k];
      if (!mask[j] && next[j] === i) {
        mask[j] = 1;
        q[tail++] = j;
      }
    }
  }
  return { mask, total };
}

// One accelerated geomorphic pass, not a calibrated geological timescale.
// Incision depends on discharge and slope. Some sediment travels farther
// on steep reaches, and the remainder is laid down in the next cell.
export function erode(grid, bed, state, amount = 1) {
  const { count, area } = grid,
    { next, water, flow, veg } = state;
  const d = new Float32Array(count),
    threshold = riverThreshold(grid);
  for (let i = 0; i < count; i++) {
    const j = next[i];
    if (j < 0 || water[i] > 0.01) continue;
    const slope = Math.max(0, bed[i] - bed[j] - water[j]);
    const strength = Math.sqrt(flow[i] / threshold) * Math.pow(slope, 0.72);
    const cut = Math.min(0.36 * slope, 0.34, amount * 0.12 * strength * (1 - 0.53 * veg[i]));
    d[i] -= cut;
    const k = next[j];
    const carry = k >= 0 ? smooth(0.06, 0.75, bed[j] - bed[k]) * 0.59 : 0;
    d[j] += ((cut * area[i]) / area[j]) * (1 - carry);
    if (carry) d[k] += ((cut * area[i]) / area[k]) * carry;
    // Diffusive hillslope creep as a paired, area-weighted exchange.
    for (let k = i * 6, end = k + grid.degree[i]; k < end; k++) {
      const u = grid.adj[k];
      if (bed[u] >= bed[i]) continue;
      const m = (bed[i] - bed[u]) * Math.min(0.021, 0.005 * amount) * Math.min(area[u], area[i]);
      d[i] -= m / area[i];
      d[u] += m / area[u];
    }
  }
  for (let i = 0; i < count; i++) bed[i] = clamp(bed[i] + d[i], MIN_H, MAX_H);
  return bed;
}
