import { palette } from './atlas.js';
import { updateElevation } from './view.js';
import { clamp, RAD, noise3d, smooth } from './globe.js';
import { locate, fanLookup, sampleScalar } from './projection.js';
import { riverThreshold } from './hydrology.js';

// CPU projection for browsers with WebGL disabled. Simulation, inspection,
// editing and exports use exactly the same vertex data as the GPU path.
export class SoftwareView {
  constructor(canvas, grid, orbit) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.grid = grid;
    this.orbit = orbit;
    this.alt = new Float32Array(grid.count);
    this.software = true;
    this.path = [];
    this.lastImpact = -10;
    this.clock = 0;
    this.raster = document.createElement('canvas');
    this.rctx = this.raster.getContext('2d');
    this.fan = fanLookup(grid);
    const n = noise3d(2071),
      cloud = (this.cloud = new Float32Array(grid.count));
    for (let i = 0; i < grid.count; i++) {
      const x = grid.pos[3 * i],
        y = grid.pos[3 * i + 1],
        z = grid.pos[3 * i + 2];
      const t = Math.sin(7 * y) * 0.63;
      cloud[i] =
        n(6 * x + t, 9 * y, 6 * z) * 0.6 +
        n(13 * x, 19 * y, 13 * z + t) * 0.33 +
        n(21 * x + t, 30 * y, 21 * z) * 0.205 +
        n(37 * x, 42 * y, 37 * z) * 0.14;
    }
  }
  resize(w, h) {
    this.canvas.width = w;
    this.canvas.height = h;
    this.dpr = 1;
    this.key = '';
  }
  surface(bed, env) {
    if (!this.state) return;
    this.bed = bed;
    this.env = env;
    updateElevation(this.grid, bed, env, this.state, this.solvedBed, this.alt);
    this.key = '';
    this.colors = null;
  }
  marks() {}
  vegetation(cover) {
    this.cover = cover;
    if (!this.lastLayer || this.lastLayer === 5) this.key = '';
  }
  setState(bed, env, state, scorch, reset, solvedBed = bed) {
    this.solvedBed = solvedBed.slice();
    this.state = state;
    this.surface(bed, env, scorch);
  }
  makeLines() {}
  selection(path, mask) {
    this.path = path;
    this.mask = mask;
    this.key = '';
  }
  impact(point, radius) {
    this.event = { point, radius };
    this.lastImpact = this.clock;
  }
  brush(p, radius, mode) {
    this.ring = p ? { p, radius, mode } : null;
  }
  compare(world, state) {
    this.before = new SoftwareView(document.createElement('canvas'), this.grid, this.orbit);
    this.before.setState(world.bed, world.env, state);
  }
  releaseCompare() {
    this.before = null;
  }
  project(cfg, size) {
    const { grid, orbit, state } = this;
    const { layer } = cfg;
    const sun = orbit.sun(cfg.sunTime, cfg.diurnal);
    const key = [
      layer,
      size,
      ...orbit.q.toArray(),
      Math.round(sun.x * 30),
      Math.round(sun.z * 30),
      cfg.clouds,
      cfg.cloudiness,
    ].join('/');
    if (this.key === key) return;
    this.key = key;
    if (this.lastLayer !== layer || !this.colors) {
      this.colors = palette(grid, this.bed, state, this.env, layer);
      this.lastLayer = layer;
    }
    const cols = this.colors;
    this.raster.width = this.raster.height = size;
    const img = this.rctx.createImageData(size, size);
    const u = orbit.local(orbit.track(orbit.cx, orbit.cy)),
      v = orbit.local(orbit.axis.clone().set(1, 0, 0)),
      w = orbit.local(orbit.axis.clone().set(0, 1, 0));
    let closest = 0;
    const p = [0, 0, 0],
      limit = riverThreshold(grid),
      hit = { a: 0, b: 0, c: 0, u: 0, v: 0, w: 0 };
    for (let j = 0; j < size; j++) {
      const y = 1 - (2 * (j + 0.5)) / size;
      for (let i = 0; i < size; i++) {
        const x = (2 * (i + 0.5)) / size - 1,
          d = 1 - x * x - y * y;
        if (d < 0) continue;
        const z = Math.sqrt(d),
          k = 4 * (j * size + i);
        for (let l = 0; l < 3; l++) p[l] = v[l] * x + w[l] * y + u[l] * z;
        const q = (closest = locate(grid, this.fan, p, closest, hit));
        const f = clamp(x * sun.x + y * sun.y + z * sun.z);
        const l = 0.26 + Math.sqrt(f) * 0.86;
        const light = layer ? 0.84 + 0.22 * f : l;
        const river =
          (layer === 4 || layer === 0) &&
          state.water[q] < 0.008 &&
          state.flow[q] > limit * (layer === 4 ? 0.47 : 1);
        const glow = (1 - z) ** 3;
        const cl =
          cfg.clouds && !layer
            ? smooth(0.13, 0.51, sampleScalar(this.cloud, hit) + clamp(state.rain[q] / 1900) * 0.087) *
              cfg.cloudiness *
              0.91
            : 0;
        const change =
          this.cover && !river && (layer === 0 || layer === 5) ? this.cover[q] - state.veg[q] : 0;
        const grain = ((((i * 7411) ^ (j * 4523)) * (j + 211)) & 127) / 127 - 0.5;
        for (let c = 0; c < 3; c++) {
          const base =
            hit.u * cols[hit.a * 3 + c] + hit.v * cols[hit.b * 3 + c] + hit.w * cols[hit.c * 3 + c];
          const tint = river ? [57, 190, 215][c] : base - change * (c === 0 ? 133 : 24);
          img.data[k + c] =
            (tint * (1 - cl) + cl * 240 + grain * 12) * light +
            glow * (44 + c * 73) +
            (this.mask?.[q] ? [86, 46, 0][c] : 0);
        }
        img.data[k + 3] = 255;
      }
    }
    this.rctx.putImageData(img, 0, 0);
  }
  draw(clock, cfg, ctx = this.ctx, layout = this.orbit, photo = false) {
    if (!this.state) return;
    this.clock = clock;
    const { cx, cy, radius: r } = layout;
    this.project(cfg, Math.min(photo ? 1050 : 520, Math.ceil(r * 1.65)));
    ctx.save();
    ctx.shadowColor = '#249aff';
    ctx.shadowBlur = r * 0.093;
    ctx.drawImage(this.raster, cx - r, cy - r, 2 * r, 2 * r);
    ctx.shadowBlur = 0;
    const project = (p) => {
      const u = this.orbit.world(p);
      return [cx + u.x * r, cy - u.y * r, u.z];
    };
    if (this.path.length > 1) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffd15d';
      ctx.beginPath();
      let front = false;
      for (const i of this.path) {
        const [x, y, z] = project(this.grid.pos.subarray(3 * i, 3 * i + 3));
        if (z > 0) {
          if (front) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        front = z > 0;
      }
      ctx.stroke();
    }
    if (this.ring && !photo) {
      const [x, y, z] = project(this.ring.p);
      if (z > 0) {
        ctx.beginPath();
        ctx.arc(x, y, r * Math.sin(this.ring.radius * RAD), 0, Math.PI * 2);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = this.ring.mode === 'impact' ? '#ffb672' : '#92ffe6';
        ctx.stroke();
      }
    }
    const age = clock - this.lastImpact;
    if (age < 1.8 && !photo) {
      const [x, y, z] = project(this.event.point);
      if (z > 0) {
        ctx.beginPath();
        ctx.arc(x, y, r * age * this.event.radius * RAD, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,190,76,' + (1 - age / 1.8) + ')';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  frame(clock, config, split = null) {
    const { width: w, height: h } = this.orbit;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);
    if (!this.before || split === null) {
      this.draw(clock, config);
      return;
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, split, h);
    ctx.clip();
    this.before.draw(clock, config, ctx);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(split, 0, w - split, h);
    ctx.clip();
    this.draw(clock, config);
    ctx.restore();
  }
  renderPhoto(ctx, size, clock, config, zoom = 1) {
    this.draw(clock, config, ctx, { cx: size / 2, cy: size / 2, radius: size * 0.397 * zoom }, true);
  }
}
