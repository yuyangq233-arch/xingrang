// Vertices are simulation cells. Neighbour slots describe the dual of a
// subdivided icosahedron. No special polar, antimeridian or face-edge cells.
export const FREQ = 88;
export const PLANET_KM = 6371;
export const TAU = Math.PI * 2,
  RAD = Math.PI / 180;
export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sq = (x) => x * x;
export function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
export function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let v = Math.imul(s ^ (s >>> 15), 1 | s);
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}
export function normal(x, y, z) {
  const f = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
  return [x * f, y * f, z * f];
}
export function fromLL(lat, lon) {
  const a = lat * RAD,
    b = lon * RAD;
  return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
}
export function toLL([x, y, z]) {
  return [Math.asin(clamp(y, -1, 1)) / RAD, Math.atan2(x, z) / RAD];
}
export function vectorAt({ pos }, i) {
  return [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
}
export function makeGlobe(freq = FREQ) {
  const g = (1 + Math.sqrt(5)) / 2;
  const corners = [
    [-1, g, 0],
    [1, g, 0],
    [-1, -g, 0],
    [1, -g, 0],
    [0, -1, g],
    [0, 1, g],
    [0, -1, -g],
    [0, 1, -g],
    [g, 0, -1],
    [g, 0, 1],
    [-g, 0, -1],
    [-g, 0, 1],
  ];
  const faces = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  const count = 10 * freq * freq + 2;
  const pos = new Float32Array(count * 3),
    tris = new Uint32Array(60 * freq * freq);
  const adj = new Int32Array(count * 6).fill(-1),
    area = new Float32Array(count);
  const degree = new Uint8Array(count);
  const seam = new Map();
  let nv = 0,
    nt = 0;
  function link(a, b) {
    const k = a * 6;
    for (let j = 0; j < degree[a]; j++) if (adj[k + j] === b) return;
    adj[k + degree[a]++] = b;
  }
  function tri(a, b, c) {
    tris[nt++] = a;
    tris[nt++] = b;
    tris[nt++] = c;
    link(a, b);
    link(b, c);
    link(c, a);
    link(b, a);
    link(c, b);
    link(a, c);
    const i = a * 3,
      j = b * 3,
      k = c * 3;
    const x = pos[j] - pos[i],
      y = pos[j + 1] - pos[i + 1],
      z = pos[j + 2] - pos[i + 2];
    const u = pos[k] - pos[i],
      v = pos[k + 1] - pos[i + 1],
      w = pos[k + 2] - pos[i + 2];
    const ar = Math.sqrt(sq(y * w - z * v) + sq(z * u - x * w) + sq(x * v - y * u)) / 6;
    area[a] += ar;
    area[b] += ar;
    area[c] += ar;
  }
  for (const [ia, ib, ic] of faces) {
    const a = corners[ia],
      b = corners[ib],
      c = corners[ic];
    let prev;
    for (let v = 0; v <= freq; v++) {
      const row = [];
      for (let u = 0; u <= freq - v; u++) {
        const w = freq - u - v;
        const [x, y, z] = normal(
          a[0] * w + b[0] * u + c[0] * v,
          a[1] * w + b[1] * u + c[1] * v,
          a[2] * w + b[2] * u + c[2] * v
        );
        let k;
        if (!u || !v || !w) {
          const key = [Math.round(x * 1e6), Math.round(y * 1e6), Math.round(z * 1e6)].join('.');
          k = seam.get(key);
          if (k === undefined) seam.set(key, nv);
        }
        if (k === undefined) {
          k = nv++;
          pos[3 * k] = x;
          pos[3 * k + 1] = y;
          pos[3 * k + 2] = z;
        }
        row.push(k);
        if (v) {
          tri(prev[u], prev[u + 1], k);
          if (u) tri(prev[u], k, row[u - 1]);
        }
      }
      prev = row;
    }
  }
  if (nv !== count || nt !== tris.length) throw Error('球面网格连接异常');
  // Area is expressed in mean cell units. Thus sum(area) = vertex count.
  const scale = count / area.reduce((a, b) => a + b, 0);
  for (let i = 0; i < count; i++) area[i] *= scale;
  const spacing = Math.sqrt((8 * Math.PI) / Math.sqrt(3) / count);
  return { pos, tris, adj, area, degree, count, spacing, freq };
}
// Hill-climbing on the convex hull, optionally seeded by a nearby sample.
export function nearest({ pos, adj, degree }, [x, y, z], guess = 0) {
  let i = guess,
    best = -Infinity;
  for (;;) {
    const k = i;
    const score = pos[k * 3] * x + pos[k * 3 + 1] * y + pos[k * 3 + 2] * z;
    best = Math.max(best, score);
    for (let p = k * 6, end = p + degree[k]; p < end; p++) {
      const j = adj[p];
      const d = pos[j * 3] * x + pos[j * 3 + 1] * y + pos[j * 3 + 2] * z;
      if (d > best) {
        i = j;
        best = d;
      }
    }
    if (i === k) return i;
  }
}
export function neighboursMean(grid, field, i) {
  let s = 0;
  for (let k = i * 6, end = k + grid.degree[i]; k < end; k++) s += field[grid.adj[k]];
  return s / grid.degree[i];
}
export function diffuse(grid, field, amount, passes = 1) {
  const prev = new Float32Array(grid.count);
  for (let n = 0; n < passes; n++) {
    prev.set(field);
    for (let i = 0; i < grid.count; i++) field[i] = lerp(prev[i], neighboursMean(grid, prev, i), amount);
  }
  return field;
}

// Three-dimensional gradient noise with a deterministic permutation table.
// All samples use Cartesian positions, including samples on the poles.
export function noise3d(seed) {
  const r = random(seed),
    p = new Uint8Array(512);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const a = p[i];
    p[i] = p[j];
    p[j] = a;
  }
  p.set(p.subarray(0, 256), 256);
  function grad(i, x, y, z) {
    const h = p[i] & 15,
      u = h < 8 ? x : y,
      v = h < 4 ? y : h === 12 || h === 14 ? x : z;
    return (h & 1 ? -u : u) + (h & 2 ? -v : v);
  }
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return function noise(x, y, z) {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      iz = Math.floor(z);
    x -= ix;
    y -= iy;
    z -= iz;
    const a = p[ix & 255] + (iy & 255),
      b = p[(ix + 1) & 255] + (iy & 255),
      k = iz & 255;
    const aa = p[a] + k,
      ab = p[a + 1] + k,
      ba = p[b] + k,
      bb = p[b + 1] + k;
    const u = fade(x),
      v = fade(y),
      w = fade(z);
    return (
      lerp(
        lerp(
          lerp(grad(aa, x, y, z), grad(ba, x - 1, y, z), u),
          lerp(grad(ab, x, y - 1, z), grad(bb, x - 1, y - 1, z), u),
          v
        ),
        lerp(
          lerp(grad(aa + 1, x, y, z - 1), grad(ba + 1, x - 1, y, z - 1), u),
          lerp(grad(ab + 1, x, y - 1, z - 1), grad(bb + 1, x - 1, y - 1, z - 1), u),
          v
        ),
        w
      ) * 1.34
    );
  };
}
