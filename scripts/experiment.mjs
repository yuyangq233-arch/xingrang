import { makeGlobe, nearest, fromLL, toLL, vectorAt } from '../src/globe.js';
import { conditions, buildTerrain, PRESETS, applyBrush } from '../src/terrain.js';
import { solve, circulation } from '../src/climate.js';
import { riverThreshold } from '../src/hydrology.js';
const grid = makeGlobe(64),
  air = circulation(grid);
const { count } = grid;
const coords = Array.from({ length: count }, (_, i) => toLL(vectorAt(grid, i)));
const bed = new Float32Array(
  coords.map(([lat, lon]) => (Math.abs(lon) < 55 && Math.abs(lat) < 55 ? 0.24 : -2))
);
const env = conditions(PRESETS[0]);
const plain = solve(grid, bed, env, air);
const next = bed.slice();
for (const [i, [lat, lon]] of coords.entries()) {
  if (Math.abs(lat) < 38) next[i] += 4.1 * Math.exp(-((lon / 5) ** 2));
}
const ridge = solve(grid, next, env, air);
for (let lon = 45; lon >= -45; lon -= 3) {
  const i = nearest(grid, fromLL(6, lon));
  console.log(
    lon,
    [next[i], plain.temp[i], ridge.temp[i], plain.rain[i], ridge.rain[i], plain.veg[i], ridge.veg[i]]
      .map((v) => v.toFixed(2))
      .join(' ')
  );
}
for (let i = 0; i < 3; i++) {
  const preset = PRESETS[i],
    h = buildTerrain(grid, preset);
  let s = solve(grid, h, conditions(preset), air);
  console.log(i, s.stats);
  const p = i === 0 ? fromLL(14, 35) : fromLL(5, 0);
  const k = nearest(grid, p),
    before = h[k];
  applyBrush(grid, h, 'impact', p, 11, 72, 1, 42);
  const t = solve(grid, h, conditions(preset), air);
  let changes = 0;
  for (let j = 0; j < count; j++)
    if (s.next[j] !== t.next[j] && s.flow[j] > riverThreshold(grid)) changes++;
  console.log('crater', before, h[k], t.water[k], s.ocean[k], t.ocean[k], changes);
}
