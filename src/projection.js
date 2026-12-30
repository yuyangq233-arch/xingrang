import { nearest, TAU } from './globe.js';

// Pixel centre rays intersect triangular faces. The closest vertex supplies
// a small candidate fan so the same barycentric interpolant works on all
// 20 faces and across the date line, without a UV rasterisation seam.
export function fanLookup(grid) {
  const { tris, count } = grid,
    fan = new Int32Array(count * 12),
    written = new Uint8Array(count);
  function add(i, j, k) {
    const a = 12 * i + 2 * written[i]++;
    fan[a] = j;
    fan[a + 1] = k;
  }
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i],
      b = tris[i + 1],
      c = tris[i + 2];
    add(a, b, c);
    add(b, c, a);
    add(c, a, b);
  }
  return fan;
}
export function locate(grid, fan, p, guess, result) {
  const a = nearest(grid, p, guess);
  const { pos, degree } = grid;
  const x = p[0],
    y = p[1],
    z = p[2];
  const xi = pos[a * 3],
    yi = pos[a * 3 + 1],
    zi = pos[a * 3 + 2];
  const rx = y * zi - z * yi,
    ry = z * xi - x * zi,
    rz = x * yi - y * xi;
  for (let slot = a * 12, end = slot + degree[a] * 2; slot < end; slot += 2) {
    const b = fan[slot],
      c = fan[slot + 1],
      u = 3 * b,
      v = 3 * c;
    const wc = rx * pos[u] + ry * pos[u + 1] + rz * pos[u + 2];
    if (wc < -1e-12) continue;
    const wb = -rx * pos[v] - ry * pos[v + 1] - rz * pos[v + 2];
    if (wb < -1e-12) continue;
    const wa =
      x * (pos[u + 1] * pos[v + 2] - pos[u + 2] * pos[v + 1]) +
      y * (pos[u + 2] * pos[v] - pos[u] * pos[v + 2]) +
      z * (pos[u] * pos[v + 1] - pos[u + 1] * pos[v]);
    const sum = wa + wb + wc;
    if (wa < -1e-12 || sum < 1e-15) continue;
    result.a = a;
    result.b = b;
    result.c = c;
    result.u = wa / sum;
    result.v = wb / sum;
    result.w = wc / sum;
    return a;
  }
  result.a = result.b = result.c = a;
  result.u = 1;
  result.v = result.w = 0;
  return a;
}
export function project(grid, w, paint) {
  const h = w / 2,
    fan = fanLookup(grid);
  const xs = new Float64Array(w),
    zs = new Float64Array(w);
  for (let x = 0; x < w; x++) {
    const lon = ((x + 0.5 - w / 2) * TAU) / w;
    xs[x] = Math.sin(lon);
    zs[x] = Math.cos(lon);
  }
  const hit = { a: 0, b: 0, c: 0, u: 0, v: 0, w: 0 },
    p = [0, 0, 0];
  let guess = 0;
  for (let y = 0; y < h; y++) {
    const lat = (0.5 - (y + 0.5) / h) * Math.PI,
      r = Math.cos(lat);
    p[1] = Math.sin(lat);
    for (let x = 0; x < w; x++) {
      p[0] = xs[x] * r;
      p[2] = zs[x] * r;
      guess = locate(grid, fan, p, guess, hit);
      paint(x + y * w, hit);
    }
  }
}
export function sampleScalar(field, { a, b, c, u, v, w }) {
  return u * field[a] + v * field[b] + w * field[c];
}
