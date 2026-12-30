import { mkdir, writeFile } from 'node:fs/promises';
import { makeGlobe, nearest, vectorAt, toLL } from '../src/globe.js';
import { Orbit } from '../src/orbit.js';
import { PRESETS, buildTerrain, conditions, applyBrush } from '../src/terrain.js';
import { solve, circulation, BIOMES } from '../src/climate.js';
import { encode } from '../src/save.js';
import { erode, riverThreshold } from '../src/hydrology.js';
import { collision, ridgeStrokes, islandStrokes } from './scenes.mjs';
const grid = makeGlobe(),
  orbit = new Orbit(grid),
  air = circulation(grid);
const root = '示例星球';
await mkdir(root, { recursive: true });
await mkdir('.qa', { recursive: true });
const reports = [];
async function create(name, preset, strokes, lon, lat, zoom, n = 0) {
  const p = PRESETS[preset],
    world = { preset, seed: p.seed, bed: buildTerrain(grid, p), env: conditions(p) };
  const { bed, env } = world;
  const base = solve(grid, bed, env, air);
  for (const s of strokes) applyBrush(grid, bed, s.mode, s.point, s.radius, s.power, s.amount, p.seed);
  let s = solve(grid, bed, env, air);
  for (let i = 0; i < n; i++) {
    erode(grid, bed, s, 1.8);
    s = solve(grid, bed, env, air);
  }
  orbit.aim(lon, lat);
  const file = root + '/' + name + '.xingrang';
  await writeFile(file, encode(world, { q: orbit.q.toArray(), zoom }));
  const location = nearest(grid, collision.point);
  const measurement = (i, data) =>
    [data.rain[i], data.temp[i], data.water[i] * 1000, data.veg[i] * 100].map((x) => +x.toFixed(1));
  let rerouted = 0,
    lee = 0,
    windward = 0,
    peak = 0;
  for (let i = 0; i < grid.count; i++) {
    if (base.next[i] !== s.next[i] && base.flow[i] > riverThreshold(grid) && base.water[i] < 0.008)
      rerouted++;
    if (s.rain[i] - base.rain[i] > s.rain[windward] - base.rain[windward]) windward = i;
    if (s.rain[i] - base.rain[i] < s.rain[lee] - base.rain[lee]) lee = i;
    if (bed[i] > bed[peak]) peak = i;
  }
  const read = (i) => ({
    id: i,
    ll: toLL(vectorAt(grid, i)).map((v) => +v.toFixed(2)),
    h: Math.round(bed[i] * 1000),
    from: measurement(i, base),
    to: measurement(i, s),
    biome: BIOMES[s.type[i]],
  });
  const report = {
    name,
    file,
    stats: s.stats,
    rerouted,
    probe: read(location),
    positive: read(windward),
    negative: read(lee),
    summit: read(peak),
  };
  reports.push(report);
  console.log(name, s.stats.land.toFixed(3), rerouted, JSON.stringify(report.probe));
}
await create('01 风过苍屿', 0, ridgeStrokes(), 32, 12, 1.62);
await create('02 陨落内海', 0, [collision], 32, 14, 1.83);
await create('03 双月列岛', 5, islandStrokes(), -3, 8, 1.1, 3);
await writeFile('.qa/scenes.json', JSON.stringify(reports, null, 2));
