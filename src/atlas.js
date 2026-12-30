import { clamp, lerp, nearest, TAU, RAD, random } from './globe.js';
import { PRESETS, MIN_H, MAX_H } from './terrain.js';
import { riverThreshold } from './hydrology.js';
import { scaleField } from './climate.js';
import { LAYERS, LEGENDS } from './interface.js';
import covers from './covers.json';
import { project, sampleScalar } from './projection.js';

const biomeRGB = [
  [7, 43, 89],
  [17, 129, 157],
  [29, 139, 163],
  [179, 215, 233],
  [232, 241, 245],
  [139, 119, 101],
  [145, 151, 112],
  [59, 110, 69],
  [41, 117, 72],
  [17, 91, 65],
  [158, 179, 95],
  [189, 177, 101],
  [226, 173, 105],
  [200, 159, 92],
  [62, 145, 116],
];
const ramps = [
  null,
  [
    [6, 23, 58],
    [10, 86, 148],
    [42, 179, 186],
    [176, 188, 102],
    [244, 227, 204],
  ],
  [
    [39, 39, 123],
    [45, 144, 245],
    [130, 220, 211],
    [255, 184, 69],
    [227, 42, 41],
  ],
  [
    [176, 93, 48],
    [237, 198, 130],
    [69, 200, 174],
    [17, 136, 222],
    [71, 44, 173],
  ],
  [
    [4, 25, 47],
    [26, 59, 72],
    [41, 90, 98],
    [47, 157, 194],
    [184, 255, 255],
  ],
  [
    [176, 131, 83],
    [206, 196, 96],
    [121, 190, 77],
    [27, 149, 73],
    [2, 80, 53],
  ],
];
function rampRGB(r, v) {
  const u = clamp(v) * (r.length - 1),
    a = Math.min(Math.floor(u), r.length - 2);
  return [0, 1, 2].map((j) => lerp(r[a][j], r[a + 1][j], u - a));
}
const topography = [
  [62, 126, 77],
  [176, 189, 97],
  [219, 149, 76],
  [139, 82, 55],
  [255, 244, 225],
];
export function palette(grid, bed, state, env, layer) {
  const { count, adj, degree, pos } = grid;
  const { type, temp, rain, flow, water, veg, ocean } = state;
  const out = new Uint8ClampedArray(count * 3);
  const rng = random(864);
  for (let i = 0; i < count; i++) {
    const h = bed[i] - env.sea,
      wet = water[i] > 0.008;
    let rgb;
    if (!layer) {
      rgb = biomeRGB[type[i]];
      if (type[i] === 0 || type[i] === 1)
        rgb = rampRGB(
          [
            [2, 23, 66],
            [3, 67, 124],
            [13, 178, 182],
          ],
          Math.exp(-water[i] * 0.81)
        );
    } else if (layer === 1) {
      rgb = wet
        ? rampRGB(
            [
              [5, 21, 55],
              [24, 99, 151],
              [38, 185, 196],
            ],
            Math.exp(-water[i] * 0.52)
          )
        : rampRGB(topography, h * 0.205);
    } else if ((layer === 4 || layer === 5) && wet) rgb = [8, 32, 62];
    else {
      const value = scaleField(layer, h, temp[i], rain[i], veg[i], flow[i], ocean[i]);
      rgb = rampRGB(ramps[layer], value);
    }
    let slope = 0;
    if (!wet)
      for (let k = i * 6, end = k + degree[i]; k < end; k++) {
        const j = adj[k];
        const dx = pos[j * 3] - pos[i * 3],
          dy = pos[j * 3 + 1] - pos[i * 3 + 1],
          dz = pos[j * 3 + 2] - pos[i * 3 + 2];
        const x = pos[i * 3],
          z = pos[i * 3 + 2];
        slope += ((bed[j] - bed[i]) * (dx * z - dz * x - dy)) / grid.spacing;
      }
    let shade = clamp(
      1 + slope * (layer ? 0.055 : 0.107) + (rng() - 0.5) * (layer ? 0.035 : 0.11),
      0.52,
      1.45
    );
    if (wet && (layer === 2 || layer === 3)) shade *= 0.77;
    for (let k = 0; k < 3; k++) out[3 * i + k] = rgb[k] * shade;
  }
  return out;
}
export function miniatures(grid, world, state) {
  const canvases = Array.from(document.querySelectorAll('.orb'));
  const colors = canvases.map((_, i) => palette(grid, world.bed, state, world.env, i));
  const maps = canvases.map((c) => c.getContext('2d').createImageData(80, 80));
  const lon = PRESETS[world.preset].lon * RAD,
    lat = PRESETS[world.preset].lat * RAD;
  let index = 0;
  for (let j = 0; j < 80; j++)
    for (let i = 0; i < 80; i++) {
      const x = (i - 39.5) / 39.5,
        y = (39.5 - j) / 39.5,
        z2 = 1 - x * x - y * y;
      if (z2 < 0) continue;
      const z = Math.sqrt(z2);
      const b = z * Math.cos(lat) - y * Math.sin(lat);
      index = nearest(
        grid,
        [
          x * Math.cos(lon) + b * Math.sin(lon),
          y * Math.cos(lat) + z * Math.sin(lat),
          b * Math.cos(lon) - x * Math.sin(lon),
        ],
        index
      );
      const L = 0.31 + 0.85 * clamp(-0.45 * x + 0.56 * y + z * 0.77);
      for (let m = 0; m < 6; m++) {
        const k = (i + 80 * j) * 4,
          d = maps[m].data;
        for (let c = 0; c < 3; c++)
          d[k + c] = colors[m][index * 3 + c] * L + 14 + (1 - z) ** 3 * (30 + c * 31);
        d[k + 3] = 255;
      }
    }
  for (let i = 0; i < 6; i++) canvases[i].getContext('2d').putImageData(maps[i], 0, 0);
}
export function coverTag(index) {
  if (covers[index]) return '<img src="' + covers[index] + '" alt="">';
  return '<canvas class="placeholder" data-index="' + index + '" width="128" height="128"></canvas>';
}
export function heightPreview(grid, world) {
  const canvas = document.createElement('canvas');
  const w = (canvas.width = 768),
    h = (canvas.height = w / 2);
  const ctx = canvas.getContext('2d'),
    pixels = ctx.createImageData(w, h);
  project(grid, w, (i, hit) => {
    const q = ((sampleScalar(world.bed, hit) - MIN_H) * 255) / (MAX_H - MIN_H);
    pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = q;
    pixels.data[i * 4 + 3] = 255;
  });
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

// Geographic plate, north up. Rivers are redrawn separately at the end.
export function atlas(grid, world, state, layer, width = 2560) {
  const colors = palette(grid, world.bed, state, world.env, layer);
  const { pos } = grid;
  const map = document.createElement('canvas');
  const w = (map.width = width),
    h = (map.height = width / 2);
  const ctx = map.getContext('2d'),
    image = ctx.createImageData(w, h);
  const noise = random(99);
  project(grid, w, (i, { a, b, c, u, v, w: wc }) => {
    const grain = (noise() - 0.5) * (layer === 0 ? 9 : 3);
    for (let k = 0; k < 3; k++)
      image.data[i * 4 + k] =
        colors[a * 3 + k] * u + colors[b * 3 + k] * v + colors[c * 3 + k] * wc + grain;
    image.data[i * 4 + 3] = 255;
  });
  ctx.putImageData(image, 0, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const limit = riverThreshold(grid);
  if (layer === 0 || layer === 4) {
    const point = (i) => [
      (0.5 + Math.atan2(pos[3 * i], pos[3 * i + 2]) / TAU) * w,
      (0.5 - Math.asin(clamp(pos[3 * i + 1], -1, 1)) / Math.PI) * h,
    ];
    for (let i = 0; i < grid.count; i++) {
      const j = state.next[i],
        amount = state.flow[i] / limit;
      if (j < 0 || state.water[i] > 0.008 || amount < (layer === 4 ? 0.25 : 0.78)) continue;
      const [ax, ay] = point(i),
        [bx, by] = point(j);
      ctx.strokeStyle = layer === 4 ? '#70eafb' : '#38b6ce';
      ctx.lineWidth = (0.71 + Math.log1p(amount) * 0.76) * (w / 2560);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      if (Math.abs(ax - bx) > w / 2) {
        const dx = ax > bx ? w : -w;
        ctx.lineTo(bx + dx, by);
        ctx.moveTo(ax - dx, ay);
      }
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
  }
  return map;
}
export function chart(grid, world, state, layer, width = 2560) {
  const map = atlas(grid, world, state, layer, width);
  const out = document.createElement('canvas'),
    s = width / 2560;
  out.width = width + 160 * s;
  out.height = width * 0.5 + 322 * s;
  const ctx = out.getContext('2d');
  ctx.scale(s, s);
  ctx.fillStyle = '#071523';
  ctx.fillRect(0, 0, 2720, 1602);
  ctx.drawImage(map, 80, 165, 2560, 1280);
  const text = (str, x, y, size = 23, color = '#9bafc2', align = 'left', bold = false) => {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.font = (bold ? '600 ' : '') + size + 'px "Segoe UI","Microsoft YaHei",sans-serif';
    ctx.fillText(str, x, y);
  };
  const { name } = PRESETS[world.preset],
    { stats } = state;
  text(name + '   /   ' + LAYERS[layer] + '图', 80, 93, 50, '#edf7ff', 'left', true);
  text('星 壤    X I N G R A N G     •     SEED  ' + world.seed, 2640, 87, 25, '#9cefd9', 'right');
  ctx.strokeStyle = 'rgba(222,242,255,.2)';
  ctx.lineWidth = 1.25;
  for (let lat = -90; lat <= 90; lat += 30) {
    const y = 805 - (lat * 1280) / 180;
    ctx.beginPath();
    ctx.moveTo(80, y);
    ctx.lineTo(2640, y);
    ctx.stroke();
    text(Math.abs(lat) + '°' + (lat > 0 ? 'N' : lat < 0 ? 'S' : ''), 70, y + 6, 20, '#a3baca', 'right');
  }
  for (let l = -180; l <= 180; l += 30) {
    const x = 1360 + (l * 2560) / 360;
    ctx.beginPath();
    ctx.moveTo(x, 165);
    ctx.lineTo(x, 1445);
    ctx.stroke();
    text(Math.abs(l) + '°' + (l < 0 ? 'W' : l > 0 ? 'E' : ''), x, 146, 20, '#a3baca', 'center');
  }
  text(
    '正距圆柱投影   ·   ' +
      ['春分', '夏至', '秋分', '冬至'][world.env.season / 90] +
      '   ·   均温 ' +
      stats.meanT.toFixed(1) +
      ' °C   ·   海洋 ' +
      (100 * stats.ocean).toFixed(1) +
      '%   ·   陆地植被 ' +
      (100 * stats.green).toFixed(1) +
      '%',
    80,
    1536,
    26,
    '#bdcfdf'
  );
  if (layer) {
    const [title, l, m, r, gradient] = LEGENDS[layer];
    text(title, 1920, 1536, 25, '#dfebf4', 'right');
    const ramp = ctx.createLinearGradient(1960, 0, 2640, 0);
    const colors = gradient.split(',');
    colors.forEach((c, i) => {
      const [hex, stop] = c.split(' ');
      ramp.addColorStop(
        stop
          ? parseFloat(stop) / 100
          : layer === 1 && i > 2
            ? 0.5 + 0.125 * (i - 2)
            : i / (colors.length - 1),
        hex
      );
    });
    ctx.fillStyle = ramp;
    ctx.fillRect(1960, 1504, 680, 12);
    [l, m, r].forEach((str, i) =>
      text(str, 1960 + 340 * i, 1551, 22, '#c7d7e7', ['left', 'center', 'right'][i])
    );
  } else text('90°N     /     0°     /     90°S', 2640, 1536, 24, '#a3baca', 'right');
  return out;
}
