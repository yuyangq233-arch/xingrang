import { clamp, smooth, diffuse, neighboursMean, normal, RAD } from './globe.js';
import { drainage, runoff, riverThreshold } from './hydrology.js';

// Prevailing wind is tangent to the sphere. Upwind interpolation uses all
// incoming edges in the local tangent frame and favours aligned neighbours.
export function windAt(x, y, z) {
  const l = Math.abs(y),
    inv = 1 / Math.max(0.00001, Math.hypot(x, z));
  const east = -1 + 2 * smooth(0.33, 0.65, l) - 2 * smooth(0.8, 0.98, l);
  const north =
    -Math.sign(y) * (0.36 - 0.55 * smooth(0.38, 0.71, l)) + 0.24 * Math.sin(x * 8 + z * 3 + y * 5);
  const wx = z * inv * east - x * y * inv * north,
    wy = (1 - y * y) * inv * north,
    wz = -x * inv * east - y * z * inv * north;
  if (wx * wx + wy * wy + wz * wz < 1e-8) return [1, 0, 0];
  return normal(wx, wy, wz);
}
export function circulation(grid) {
  const { pos, adj, degree, count } = grid;
  const wind = new Float32Array(count * 3),
    weights = new Float32Array(6 * count);
  for (let i = 0; i < count; i++) {
    const x = pos[i * 3],
      y = pos[i * 3 + 1],
      z = pos[i * 3 + 2];
    const [u, v, w] = windAt(x, y, z);
    wind[3 * i] = u;
    wind[3 * i + 1] = v;
    wind[3 * i + 2] = w;
    let sum = 0;
    for (let k = i * 6, end = k + degree[i]; k < end; k++) {
      const j = adj[k] * 3;
      const a = x - pos[j],
        b = y - pos[j + 1],
        c = z - pos[j + 2];
      const dot = Math.max(0, (a * u + b * v + c * w) / Math.sqrt(a * a + b * b + c * c));
      weights[k] = dot ** 3 + 0.006;
      sum += weights[k];
    }
    for (let k = i * 6, end = k + degree[i]; k < end; k++) weights[k] /= sum;
  }
  return { weights, wind };
}
export function atmosphere(grid, bed, ocean, env, air) {
  const { count, pos, adj, degree, freq } = grid;
  const { weights } = air;
  const { heat, sea, vapor, season } = env;
  const temp = new Float32Array(count),
    rain = new Float32Array(count);
  const coast = diffuse(grid, Float32Array.from(ocean), 0.84, 8);
  const cap = new Float32Array(count),
    lift = new Float32Array(count);
  const alt = new Float32Array(count),
    add = new Float32Array(count),
    loss = new Float32Array(count);
  const decl = Math.sin(season * RAD),
    lag = Math.cos(season * RAD),
    resolution = 88 / freq;
  for (let i = 0; i < count; i++) {
    const y = pos[3 * i + 1],
      l = Math.abs(y),
      near = coast[i];
    const h = (alt[i] = ocean[i] ? 0 : Math.max(-1.2, bed[i] - sea));
    const annual = 29.8 - 36 * l * l - 16 * l ** 8 + heat;
    const variation = y * (decl * (19 - 11 * near) - lag * (1.65 + 2.45 * near));
    const t = annual + variation - 5.65 * h + near * (l * 7 - 2.2);
    temp[i] = t;
    cap[i] = 0.23 + 1.57 * smooth(-23, 32, t);
  }
  // Moisture is replenished above warm oceans. Convective bands shift
  // with solar declination. Ascending air deposits extra water on ridges.
  let moisture = new Float32Array(count),
    out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const y = pos[3 * i + 1],
      belt = Math.abs(y - 0.15 * decl);
    let from = 0;
    for (let k = i * 6, end = k + degree[i]; k < end; k++) from += weights[k] * alt[adj[k]];
    const dh = alt[i] - from;
    const tropic = 1 - smooth(0.05, 0.39, belt);
    const middle = smooth(0.49, 0.71, belt) * (1 - smooth(0.74, 0.95, belt));
    const zone = 0.01 + 0.04 * tropic + 0.029 * middle + 0.006 * smooth(0.74, 1, belt);
    const slope = Math.min(0.27, 0.14 * Math.max(0, dh));
    lift[i] = Math.max(0.002, zone * resolution + slope) * (1 - 0.67 * smooth(0.08, 0.8, -dh));
    const isSea = ocean[i];
    add[i] = cap[i] * (isSea ? 0.26 : 0.0051) * resolution;
    loss[i] = isSea ? 0.26 * resolution : 0.0062 * resolution;
    moisture[i] = cap[i] * (isSea ? 1 : 0.24);
  }
  const steps = Math.ceil(freq * 0.85);
  for (let t = 0; t < steps; t++) {
    for (let i = 0; i < count; i++) {
      const k = 6 * i;
      const incoming =
        weights[k] * moisture[adj[k]] +
        weights[k + 1] * moisture[adj[k + 1]] +
        weights[k + 2] * moisture[adj[k + 2]] +
        weights[k + 3] * moisture[adj[k + 3]] +
        weights[k + 4] * moisture[adj[k + 4]] +
        (degree[i] === 6 ? weights[k + 5] * moisture[adj[k + 5]] : 0);
      const wet = incoming * (1 - loss[i]) + add[i];
      const condensed = Math.min(wet * 0.64, wet * lift[i] + Math.max(0, wet - cap[i]) * 0.24);
      out[i] = wet - condensed;
      if (t === steps - 1) rain[i] = clamp((70 + (condensed * 33500) / resolution) * vapor, 0, 7200);
    }
    const swap = out;
    out = moisture;
    moisture = swap;
  }
  diffuse(grid, rain, 0.53, 2);
  return { temp, rain };
}

export const BIOMES = [
  '深海',
  '浅海',
  '湖泊',
  '海冰',
  '冰川',
  '高山裸岩',
  '苔原',
  '寒带针叶林',
  '温带森林',
  '热带雨林',
  '草原',
  '稀树草原',
  '荒漠',
  '半荒漠',
  '湿地',
];
export function biome(water, ocean, t, rain, veg, elevation, flow = 0, threshold = 14) {
  if (water > 0.008) return t < -5 ? 3 : ocean ? (water > 1.05 ? 0 : 1) : 2;
  if (t < -5 || (t < 0.2 && rain > 1100)) return 4;
  if (elevation > 3.35 && veg < 0.33) return 5;
  if (t < 4) return 6;
  if (veg < 0.09) return 12;
  if (veg < 0.26) return 13;
  if (flow > 3 * threshold && rain > 1350 && elevation < 0.55) return 14;
  if (veg < 0.57) return t > 20 ? 11 : 10;
  if (t < 11) return 7;
  return t > 21 && rain > 1480 ? 9 : 8;
}
export function solve(grid, bed, env, air = circulation(grid)) {
  const drain = drainage(grid, bed, env.sea);
  const { ocean, next } = drain;
  const { temp, rain } = atmosphere(grid, bed, ocean, env, air);
  const { water, flow, budget } = runoff(grid, bed, drain, temp, rain);
  const { count, area } = grid;
  const veg = new Float32Array(count),
    type = new Uint8Array(count);
  const cutoff = riverThreshold(grid);
  let sea = 0,
    meanT = 0,
    green = 0,
    meanRain = 0,
    lake = 0,
    ice = 0,
    rivers = 0;
  const margin = new Float32Array(count);
  for (let i = 0; i < count; i++)
    margin[i] = ocean[i] ? 0 : water[i] > 0.008 ? 1 : smooth(0.1, 1.4, flow[i] / cutoff);
  for (let i = 0; i < count; i++) {
    const t = temp[i],
      q = rain[i],
      a = area[i];
    const h = bed[i] - env.sea;
    if (ocean[i]) sea += a;
    else if (water[i] > 0.008) lake += a;
    else {
      const slope = Math.abs(neighboursMean(grid, bed, i) - bed[i]);
      const humid = q + (margin[i] * 0.7 + neighboursMean(grid, margin, i) * 0.48) * 580;
      const need = 417 + 22 * Math.max(0, t);
      const cover = smooth(0.13, 1.35, humid / need) * smooth(-6, 8, t) * (1 - smooth(38, 57, t));
      veg[i] = clamp(cover * (1 - 0.48 * smooth(0.18, 0.93, slope)) * (1 - 0.86 * smooth(2.9, 6.3, h)));
      green += a * veg[i];
      meanRain += q * a;
      if (flow[i] > cutoff) rivers++;
    }
    type[i] = biome(water[i], ocean[i], t, q, veg[i], h, flow[i], cutoff);
    if (type[i] === 3 || type[i] === 4) ice += a;
    meanT += a * t;
  }
  const dry = count - sea - lake;
  const stats = {
    ocean: sea / count,
    lakes: lake / count,
    meanT: meanT / count,
    ice: ice / count,
    rivers,
    meanRain: dry > 0.1 ? meanRain / dry : 0,
    green: dry > 0.1 ? green / dry : 0,
    land: Math.max(0, dry / count),
  };
  return { ocean, next, temp, rain, flow, water, veg, type, stats, budget };
}

// Blendable display scalar fields, useful for the atlas and software view.
export function scaleField(layer, h, t, r, v, f, o) {
  if (layer === 1) return clamp(0.52 + h * (h < 0 ? 0.086 : 0.091));
  if (layer === 2) return clamp((t + 35) / 75);
  if (layer === 3) return clamp(Math.sqrt(r / 3650));
  if (layer === 4) return o ? 0 : clamp(0.25 + 0.72 * Math.log(1 + f) * 0.17);
  if (layer === 5) return v;
  return 0;
}
