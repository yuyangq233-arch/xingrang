import {
  clamp,
  lerp,
  smooth,
  random,
  normal,
  noise3d,
  diffuse,
  neighboursMean,
  TAU,
  RAD,
} from './globe.js';

export const PRESETS = [
  {
    name: '苍屿',
    seed: 7482,
    code: 'XR-01',
    kind: '温带行星',
    desc: '浅海、河网与高大的褶皱山系',
    land: 0.417,
    scale: 1.72,
    ridge: 1,
    heat: 0,
    vapor: 1,
    lon: 5,
    lat: 8,
  },
  {
    name: '澜汐',
    seed: 6091,
    code: 'XR-02',
    kind: '群岛行星',
    desc: '大洋上的火山弧和茂密的雨林',
    land: 0.249,
    scale: 3.1,
    ridge: 0.81,
    heat: 6,
    vapor: 1.35,
    lon: 34,
    lat: 13,
  },
  {
    name: '赤砾',
    seed: 1984,
    code: 'XR-03',
    kind: '干旱行星',
    desc: '绵延的沙海与季节性内陆湖',
    land: 0.704,
    scale: 1.48,
    ridge: 0.92,
    heat: 12,
    vapor: 0.42,
    lon: -15,
    lat: 16,
  },
  {
    name: '凛冬',
    seed: 3517,
    code: 'XR-04',
    kind: '冰封行星',
    desc: '低温大陆，冰盖抵近中纬度',
    land: 0.525,
    scale: 1.95,
    ridge: 1.18,
    heat: -22,
    vapor: 0.85,
    lon: 15,
    lat: 24,
  },
  {
    name: '岚脊',
    seed: 6283,
    code: 'XR-05',
    kind: '高山行星',
    desc: '年轻的山脉阻断湿润的季风',
    land: 0.54,
    scale: 1.29,
    ridge: 1.52,
    heat: 3,
    vapor: 1.08,
    lon: -100,
    lat: 18,
  },
  {
    name: '初海',
    seed: 12,
    code: 'XR-06',
    kind: '造陆沙盘',
    desc: '只有一片浅海，从第一座岛开始',
    land: 0,
    scale: 1,
    ridge: 0,
    heat: 2,
    vapor: 1,
    lon: 0,
    lat: 0,
  },
];
export const MIN_H = -11,
  MAX_H = 10;
export function conditions(preset) {
  return { sea: 0, heat: preset.heat, vapor: preset.vapor, season: 0 };
}

// Heights are in km. A warped spherical Voronoi partition places some of
// the mountain belts at convergent boundaries. Other ridges follow the
// domain-warped highlands so that not every range is a straight segment.
export function buildTerrain(grid, preset, seed = preset.seed) {
  const { pos, count } = grid;
  const rng = random(seed),
    noise = noise3d(seed),
    values = new Float32Array(count);
  const ridges = new Float32Array(count);
  const { land, scale, ridge } = preset;
  const plates = [];
  for (let p = 0; p < 23; p++) {
    const y = rng() * 2 - 1,
      t = rng() * TAU,
      r = Math.sqrt(1 - y * y);
    plates.push([r * Math.cos(t), y, r * Math.sin(t), rng() * 0.058, 0.13 + rng() * 0.87]);
  }
  const shift = 11.3 + rng() * 6;
  for (let i = 0; i < count; i++) {
    const j = i * 3;
    let x = pos[j],
      y = pos[j + 1],
      z = pos[j + 2];
    if (!land) {
      values[i] = -0.55 + 0.18 * noise(x * 3, y * 3, z * 3);
      continue;
    }
    const ax = x + 0.21 * noise(3.3 * x + 4, 3.3 * y, 3.3 * z) + 0.038 * noise(x * 13, y * 13, z * 13);
    const ay = y + 0.21 * noise(3.3 * x, 3.3 * y + 6, 3.3 * z) + 0.038 * noise(x * 13 + 7, y * 13, z * 13);
    const az = z + 0.21 * noise(3.3 * x, 3.3 * y, 3.3 * z + 3) + 0.038 * noise(x * 13, y * 13, z * 13 + 3);
    let high = -5,
      next = -5,
      pa = 0,
      pb = 0;
    for (let k = 0; k < plates.length; k++) {
      const p = plates[k],
        score = ax * p[0] + ay * p[1] + az * p[2] + p[3];
      if (score > high) {
        next = high;
        pb = pa;
        high = score;
        pa = k;
      } else if (score > next) {
        next = score;
        pb = k;
      }
    }
    const belt = Math.exp(-39 * (high - next)) * (plates[pa][4] + plates[pb][4]) * 0.6;
    let body = 0;
    let f = scale,
      amp = 0.71;
    for (let k = 0; k < 6; k++) {
      body +=
        amp *
        noise(
          (ax * 0.63 + x * 0.37) * f + shift,
          (ay * 0.63 + y * 0.37) * f + 5,
          (az * 0.63 + z * 0.37) * f
        );
      amp *= 0.493;
      f *= 2.08;
    }
    const hills = noise(ax * 4 + 14, ay * 4, az * 4);
    let spine = 0;
    f = 4.1;
    amp = 0.57;
    for (let k = 0; k < 5; k++) {
      const q = Math.max(
        0,
        1 -
          Math.abs(
            noise(
              (x * 0.75 + 0.25 * ax) * f - 5,
              (y * 0.75 + 0.25 * ay) * f + 9,
              (z * 0.75 + 0.25 * az) * f
            )
          ) *
            1.52
      );
      spine += amp * q * q;
      amp *= 0.61;
      f *= 2.07;
    }
    values[i] = body + 0.043 * belt;
    ridges[i] = (0.88 * belt + smooth(-0.15, 0.67, hills) * 0.77) * Math.pow(spine, 1.45);
  }
  if (!land) return values;
  const sorted = values.slice().sort(),
    pivot = sorted[Math.floor((1 - land) * count)];
  for (let i = 0; i < count; i++) {
    const a = values[i] - pivot;
    const rise = ridge * ridges[i] * (0.19 + smooth(-0.019, 0.2, a) * 0.81);
    const shelf = 1 - Math.exp(-Math.abs(a) * 2.85);
    const h = a < 0 ? -6.1 * shelf * (0.43 + 0.57 * smooth(0.02, 0.37, -a)) : 1.58 * shelf + 0.68 * a;
    values[i] = clamp(h + rise * 6.7 - 0.06, MIN_H, MAX_H);
  }
  return diffuse(grid, values, 0.19);
}

export const BRUSHES = {
  raise: { title: '隆起', initial: 8, power: 52, help: '按住拖动，连起山脉或让陆地浮出海面' },
  lower: { title: '下沉', initial: 7, power: 45, help: '拖动开凿低谷，接通海峡或改变河道' },
  smooth: { title: '平整', initial: 10, power: 62, help: '沿着山坡涂抹，柔化山脊和坑壁' },
  impact: { title: '陨击', initial: 11, power: 65, help: '单击落下陨石，形成坑底与环形山' },
};

// A brush is a spherical cap. Chord distance is monotone in angular
// distance and keeps this inner loop free of acos, even across the poles.
export function applyBrush(grid, bed, mode, centre, radius, strength, amount = 1, seed = 0, scorch = null) {
  const { pos, count } = grid;
  const [x, y, z] = centre,
    radiusRad = radius * RAD;
  const invD = 1 / (1 - Math.cos(radiusRad)),
    power = strength * 0.01;
  const impact = mode === 'impact',
    smoothMode = mode === 'smooth';
  const original = smoothMode ? bed.slice() : null;
  const f = noise3d(seed + 392);
  let changed = 0;
  const extent = impact ? 1.66 : 1;
  const minDot = 1 - (extent * extent) / invD;
  for (let i = 0; i < count; i++) {
    const a = pos[3 * i],
      b = pos[3 * i + 1],
      c = pos[3 * i + 2];
    const dot = a * x + b * y + c * z;
    if (dot < minDot) continue;
    let d = Math.sqrt(Math.max(0, (1 - dot) * invD));
    const old = bed[i];
    if (impact) {
      const ejecta = f(a * 29, b * 29, c * 29);
      d *= 1 + 0.048 * ejecta;
      const bowl = 1 - smooth(0.1, 0.91, d);
      const rim = Math.exp(-(((d - 0.92) / 0.146) ** 2)) * (0.92 + 0.32 * ejecta);
      const centrePeak = (1 - smooth(0, 0.24, d)) * smooth(7, 18, radius);
      const rays = (1 - smooth(0.91, 1.64, d)) * smooth(0.93, 1.1, d) * (0.4 + ejecta);
      let h = (-bowl * 1.03 + 0.49 * rim + 0.18 * centrePeak + 0.19 * rays) * power * 8.8;
      bed[i] = clamp(old + h, MIN_H, MAX_H);
      if (scorch) scorch[i] = Math.max(scorch[i], (1 - smooth(0.83, 1.55, d)) * (0.76 + 0.2 * ejecta));
    } else {
      const falloff = 1 - smooth(0.012, 1, d);
      if (smoothMode) {
        bed[i] = lerp(
          old,
          neighboursMean(grid, original, i),
          1 - Math.exp(-amount * power * 3.8 * falloff)
        );
      } else {
        const crag = 0.93 + 0.22 * f(32 * a, 32 * b, 32 * c) + 0.16 * f(12 * a, 12 * b, 12 * c);
        const sign = mode === 'raise' ? 1 : -1;
        bed[i] = clamp(old + sign * power * amount * falloff * crag * 2.9, MIN_H, MAX_H);
      }
    }
    if (old !== bed[i]) changed++;
  }
  return changed;
}

export function arcPoints(from, to, step) {
  const a = Math.acos(clamp(from[0] * to[0] + from[1] * to[1] + from[2] * to[2], -1, 1));
  const n = Math.max(1, Math.ceil(a / step));
  return Array.from({ length: n }, (_, j) => {
    const t = (j + 1) / n;
    return normal(lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t));
  });
}
