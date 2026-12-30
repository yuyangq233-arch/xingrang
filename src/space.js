import { random, clamp, TAU, noise3d } from './globe.js';

function glow(ctx, x, y, size, rgb, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, size);
  const c = 'rgba(' + rgb + ',';
  g.addColorStop(0, c + alpha + ')');
  g.addColorStop(0.17, c + alpha * 0.47 + ')');
  g.addColorStop(0.53, c + alpha * 0.135 + ')');
  g.addColorStop(1, c + '0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - size, y - size, size * 2, size * 2);
}

// Static sky. Its nebula is computed once at reduced resolution and cached.
let dust;
function nebula() {
  if (dust) return dust;
  dust = document.createElement('canvas');
  const w = (dust.width = 540),
    h = (dust.height = 360);
  const ctx = dust.getContext('2d');
  const pixels = ctx.createImageData(w, h);
  const n = noise3d(76),
    f = noise3d(8472);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = i / w,
        y = j / h,
        a = 4 * (i + w * j);
      const s = x * 3,
        t = (0.65 * x + y) * 2.5;
      const n1 = n(s, t, 8.1),
        n2 = f(s * 1.7, t * 2.4, 4.6);
      const warp = y - 0.86 + 0.65 * x - 0.11 * n1;
      const belt = Math.exp(-warp * warp * 12);
      let val = 0,
        amp = 0.56;
      for (let k = 1; k <= 64; k *= 2) {
        val += amp * f((s + n2 * 0.18) * k, (t + n1 * 0.18) * k, 2.91);
        amp *= 0.64;
      }
      const deeps = clamp(0.48 + val + 0.12 * n1);
      const d = (0.34 + deeps * 1.44) * belt;
      const gas = clamp((deeps - 0.26) * 1.39);
      const mid = Math.exp(-((x - 0.4) ** 2 + (y - 0.49) ** 2) * 6.2);
      const side = Math.exp(-((x - 0.12) ** 2 + (y - 0.11) ** 2) * 11.8);
      pixels.data[a] = 3 + 3 * mid + d * (5 + 6 * gas) + side * 2;
      pixels.data[a + 1] = 8 + 7 * mid + d * (8 + 15 * gas) + side * 8;
      pixels.data[a + 2] = 17 + 12 * mid + d * (12 + 23 * gas) + side * 14;
      pixels.data[a + 3] = 255;
    }
  ctx.putImageData(pixels, 0, 0);
  return dust;
}
export function sky(canvas, w, h, dpr = 1) {
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d'),
    r = random(80881);
  ctx.scale(dpr, dpr);
  ctx.drawImage(nebula(), 0, 0, w, h);
  const colors = ['165,198,239', '181,212,255', '121,169,225', '249,230,198', '236,245,255'];
  const count = Math.round(w * h * 0.0028);
  for (let i = 0; i < count; i++) {
    const x = r() * w,
      y = r() * h;
    const d = Math.abs(y / h - 0.86 + (0.65 * x) / w);
    if (d > 0.2 && r() > 0.55) continue;
    const s = Math.pow(r(), 6),
      rad = 0.34 + s * 0.77;
    const c = colors[Math.floor(r() * 5)];
    const alpha = r() * 0.49 + 0.1 + 0.36 * s;
    if (s > 0.75) glow(ctx, x, y, rad * 5.5, c, alpha * 0.42);
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, TAU);
    ctx.fillStyle = 'rgba(' + c + ',' + alpha + ')';
    ctx.fill();
    if (s > 0.968 && r() > 0.23) {
      glow(ctx, x, y, 15, c, 0.18);
      for (let t = 0; t < 2; t++) {
        ctx.strokeStyle = 'rgba(' + c + ',.36)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(x - 3 * (1 - t), y - 4 * t);
        ctx.lineTo(x + 3 * (1 - t), y + 4 * t);
        ctx.stroke();
      }
    }
  }
  const edge = ctx.createRadialGradient(
    w * 0.45,
    h * 0.49,
    h * 0.28,
    w * 0.45,
    h * 0.49,
    Math.max(w * 0.71, h * 0.72)
  );
  edge.addColorStop(0, 'rgba(0,2,9,0)');
  edge.addColorStop(1, 'rgba(0,1,8,.54)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, h);
}

export function makeSatellite(size = 320) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d'),
    pixels = ctx.createImageData(size, size);
  const n = noise3d(88);
  const craters = [],
    r = random(99);
  for (let i = 0; i < 65; i++) craters.push([r() * 2 - 1, r() * 2 - 1, 0.022 + 0.14 * r() ** 3]);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = (2 * (i + 0.5)) / size - 1,
        y = 1 - (2 * (j + 0.5)) / size,
        z = Math.sqrt(1 - x * x - y * y);
      if (!Number.isFinite(z)) continue;
      const a = (i + j * size) * 4;
      let rock =
        0.61 +
        n(x * 3, y * 3, z * 3) * 0.24 +
        n(x * 15, y * 15, z * 15) * 0.26 +
        n(x * 62, y * 62, z * 62) * 0.24;
      for (const [u, v, s] of craters) {
        if (Math.abs(u - x) > 1.4 * s || Math.abs(v - y) > 1.4 * s) continue;
        const dx = (u - x) / s,
          dy = (v - y) / s;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < 1.24) rock += (d < 0.83 ? -0.21 : 0.2) * (1 + (dx - dy) * 0.43);
      }
      const light = clamp(-x * 0.76 + y * 0.57 - 0.38 * z + 0.076 * rock);
      const b = light * rock * 1.21 + (1 - z) ** 3 * 0.09;
      pixels.data[a] = b * 206 + 10;
      pixels.data[a + 1] = b * 222 + 18;
      pixels.data[a + 2] = b * 233 + 31;
      pixels.data[a + 3] = 255 * clamp(z * 13);
    }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}
