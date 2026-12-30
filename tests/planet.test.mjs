import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGlobe, fromLL, toLL, vectorAt, nearest, random } from '../src/globe.js';
import { drainage, runoff, catchment, trace, erode, riverThreshold } from '../src/hydrology.js';
import { solve, circulation, BIOMES } from '../src/climate.js';
import { PRESETS, conditions, applyBrush, arcPoints, buildTerrain } from '../src/terrain.js';
import { encode, decode, History, FILE_LIMIT } from '../src/save.js';
const grid = makeGlobe(48),
  air = circulation(grid);
const close = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b);
const env = conditions(PRESETS[0]);
const planet = buildTerrain(grid, PRESETS[0]),
  base = solve(grid, planet, env, air);
const idx = (lat, lon) => nearest(grid, fromLL(lat, lon));
function validGraph(grid, bed, state) {
  const { next, flow, water, stats, veg, temp, rain, budget } = state,
    { adj, count, degree } = grid;
  const done = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (next[i] >= 0) assert.ok(adj.subarray(6 * i, 6 * i + degree[i]).includes(next[i]));
    assert.ok(Number.isFinite(flow[i]) && flow[i] >= 0 && Number.isFinite(water[i]) && water[i] >= 0);
    assert.ok(
      veg[i] >= 0 && veg[i] <= 1 && Number.isFinite(temp[i]) && rain[i] >= 0 && Number.isFinite(rain[i])
    );
    assert.ok(state.type[i] >= 0 && state.type[i] < BIOMES.length);
    if (water[i] > 0.008) assert.equal(veg[i], 0);
    if (done[i]) continue;
    let j = i;
    while (j >= 0 && done[j] === 0) {
      done[j] = 1;
      j = next[j];
    }
    assert.ok(j < 0 || done[j] === 2, 'drainage cycle at ' + i);
    j = i;
    while (j >= 0 && done[j] === 1) {
      done[j] = 2;
      j = next[j];
    }
  }
  close(stats.ocean + stats.land + stats.lakes, 1);
  close(budget.generated, budget.terminal + budget.evaporated, Math.max(0.00001, budget.generated * 2e-6));
}
test('icosphere is closed, outward-oriented and has exactly 12 five-valent vertices', () => {
  const g = makeGlobe();
  const { count, pos, tris, degree, area, adj } = g;
  assert.equal(count, 77442);
  assert.equal(tris.length / 3, 2 * count - 4);
  assert.equal(degree.filter((n) => n === 5).length, 12);
  assert.ok(degree.every((n) => n === 5 || n === 6));
  close(area.reduce((a, b) => a + b) / count, 1, 1e-6);
  for (let i = 0; i < count; i++) {
    close(Math.hypot(...vectorAt(g, i)), 1);
    const linked = adj.subarray(i * 6, i * 6 + degree[i]);
    assert.equal(new Set(linked).size, degree[i]);
    for (const j of linked) assert.ok(adj.subarray(6 * j, 6 * j + degree[j]).includes(i));
  }
  for (let k = 0; k < tris.length; k += 3) {
    const i = tris[k] * 3,
      j = tris[k + 1] * 3,
      l = tris[k + 2] * 3;
    const triple =
      pos[i] * (pos[j + 1] * pos[l + 2] - pos[j + 2] * pos[l + 1]) +
      pos[i + 1] * (pos[j + 2] * pos[l] - pos[j] * pos[l + 2]) +
      pos[i + 2] * (pos[j] * pos[l + 1] - pos[j + 1] * pos[l]);
    assert.ok(triple > 0);
  }
});
test('picking agrees with exhaustive search, including both poles and longitude wrap', () => {
  const r = random(63);
  for (let n = 0; n < 220; n++) {
    const p = fromLL(n === 0 ? 90 : n === 1 ? -90 : r() * 180 - 90, n === 2 ? 180 : r() * 360 - 180);
    const picked = nearest(grid, p);
    const best = vectorAt(grid, picked).reduce((sum, c, i) => sum + c * p[i], 0);
    let actual = -2;
    for (let i = 0; i < grid.pos.length; i += 3) {
      actual = Math.max(actual, grid.pos[i] * p[0] + grid.pos[i + 1] * p[1] + grid.pos[i + 2] * p[2]);
    }
    close(best, actual, 1e-7);
  }
  assert.equal(idx(15, 180), idx(15, -180));
});
test('each preset is deterministic and routes every cell without cycles or lost runoff', () => {
  for (const preset of PRESETS) {
    const bed = buildTerrain(grid, preset),
      s = solve(grid, bed, conditions(preset), air);
    validGraph(grid, bed, s);
    assert.deepEqual(bed, buildTerrain(grid, preset));
    assert.ok(s.stats.ocean >= 0 && s.stats.ocean < 1.0001);
    if (!preset.land) close(s.stats.ocean, 1);
  }
  assert.notDeepEqual(planet, buildTerrain(grid, PRESETS[0], 787));
});
test('advection weights are nonnegative, normalized and tangent even near the poles', () => {
  for (let i = 0; i < grid.count; i++) {
    const w = air.weights.subarray(i * 6, i * 6 + 6);
    assert.ok(w.every((v) => v >= 0));
    close(
      w.reduce((a, b) => a + b),
      1
    );
    const v = air.wind.subarray(3 * i, 3 * i + 3);
    close(Math.hypot(...v), 1);
    close(
      v.reduce((s, x, k) => s + x * grid.pos[i * 3 + k], 0),
      0,
      0.0001
    );
  }
});
test('artificial equatorial ridge cools the summit and creates a measurable rain shadow', () => {
  const g = makeGlobe(64),
    a = circulation(g);
  const coords = Array.from({ length: g.count }, (_, i) => toLL(vectorAt(g, i)));
  const bed = new Float32Array(
    coords.map(([lat, lon]) => (Math.abs(lon) < 55 && Math.abs(lat) < 55 ? 0.24 : -2))
  );
  const before = solve(g, bed, env, a);
  for (const [i, [lat, lon]] of coords.entries())
    if (Math.abs(lat) < 38) bed[i] += 4.1 * Math.exp(-((lon / 5) ** 2));
  const after = solve(g, bed, env, a);
  const sample = (lon) => nearest(g, fromLL(6, lon));
  const up = sample(6),
    down = sample(-6),
    top = sample(0);
  assert.ok(after.temp[top] < before.temp[top] - 20);
  assert.ok(after.rain[up] > before.rain[up] * 1.27);
  assert.ok(after.rain[down] < before.rain[down] * 0.71);
  assert.ok(after.veg[up] > after.veg[down] + 0.25);
});
test('a landlocked impact crater drains differently and never automatically becomes salt water', () => {
  const bed = planet.slice(),
    p = fromLL(14, 35),
    i = nearest(grid, p);
  applyBrush(grid, bed, 'impact', p, 11, 72, 1, 42);
  const s = solve(grid, bed, env, air);
  assert.ok(bed[i] < planet[i] - 4 && bed[i] < 0);
  assert.equal(s.ocean[i], 0);
  assert.ok(s.water[i] > 0.1);
  let diverted = 0,
    raised = 0;
  for (let j = 0; j < grid.count; j++) {
    if (base.next[j] !== s.next[j] && base.flow[j] > riverThreshold(grid)) diverted++;
    if (bed[j] > planet[j] + 0.5) raised++;
  }
  assert.ok(diverted > 0 && raised > 5);
  const dry = solve(grid, bed, { ...env, vapor: 0 }, air);
  assert.equal(dry.water[i], 0);
  validGraph(grid, bed, s);
});
test('lake overflow budget and catchment on two connected depressions', () => {
  const g = makeGlobe(30);
  const coords = Array.from({ length: g.count }, (_, i) => toLL(vectorAt(g, i)));
  const bed = new Float32Array(
    coords.map(
      ([lat, lon]) =>
        Math.max(0, 1.5 - lon * 0.014) +
        0.003 * Math.abs(lat) -
        3 * Math.exp(-((lat ** 2 + (lon + 14) ** 2) / 95)) -
        2 * Math.exp(-((lat ** 2 + (lon - 18) ** 2) / 95))
    )
  );
  const rain = new Float32Array(g.count).fill(5200),
    temp = new Float32Array(g.count).fill(14);
  const d = drainage(g, bed, 0.33),
    s = runoff(g, bed, d, temp, rain);
  assert.ok(s.budget.evaporated > 0);
  close(s.budget.terminal + s.budget.evaporated, s.budget.generated, s.budget.generated * 1e-6);
  const ix = nearest(g, fromLL(0, -14));
  assert.ok(s.water[ix] > 1);
  const path = trace(d.next, ix);
  assert.equal(d.ocean[path.at(-1)], 1);
  const basin = catchment(g, d.next, path.at(-1));
  assert.equal(basin.mask[ix], 1);
  assert.ok(basin.total > 10);
});
test('seasons reverse between hemispheres, heat reduces ice and zero humidity removes vegetation', () => {
  const summer = solve(grid, planet, { ...env, season: 90 }, air);
  const winter = solve(grid, planet, { ...env, season: 270 }, air);
  for (const lat of [51, -51])
    assert.ok((summer.temp[idx(lat, 0)] - winter.temp[idx(lat, 0)]) * Math.sign(lat) > 10);
  const warm = solve(grid, planet, { ...env, heat: 18 }, air);
  assert.ok(warm.stats.ice < base.stats.ice);
  const dry = solve(grid, planet, { ...env, vapor: 0 }, air);
  close(dry.stats.green, 0);
  close(dry.stats.lakes, 0);
  assert.equal(dry.stats.rivers, 0);
  const high = solve(grid, planet, { ...env, sea: 1.6 }, air);
  assert.ok(high.stats.ocean > base.stats.ocean);
});
test('all-land and all-ocean edge cases stay finite on a constant field', () => {
  for (const altitude of [-1, 1]) {
    const bed = new Float32Array(grid.count).fill(altitude);
    const s = solve(grid, bed, env, air);
    validGraph(grid, bed, s);
    close(s.stats.ocean, altitude < 0 ? 1 : 0);
  }
});
test('spherical painting joins across the date line and smooths a raised summit', () => {
  const h = new Float32Array(grid.count),
    p = fromLL(5, 179),
    q = fromLL(5, -179);
  const path = arcPoints(p, q, 0.006);
  assert.ok(path.length < 10);
  for (const c of path) applyBrush(grid, h, 'raise', c, 6, 60, 0.24);
  assert.ok(h[nearest(grid, p)] > 1 && h[nearest(grid, q)] > 1);
  assert.equal(h[idx(5, 0)], 0);
  const i = nearest(grid, p);
  h[i] = 9;
  applyBrush(grid, h, 'smooth', p, 6, 90);
  assert.ok(h[i] < 8);
  const a = h[i];
  applyBrush(grid, h, 'lower', p, 5, 72);
  assert.ok(h[i] < a);
});
test('erosion transfers sediment and conserves area-weighted mass away from height limits', () => {
  const volume = (h) => h.reduce((s, v, i) => s + v * grid.area[i], 0);
  const bed = planet.slice();
  const v = volume(bed);
  erode(grid, bed, base, 1.8);
  assert.notDeepEqual(bed, planet);
  close(v, volume(bed), 0.005);
});
test('archive roundtrip preserves float data, rejects malformed payloads and isolates history', () => {
  const world = { preset: 0, seed: 0, bed: planet.slice(), env: { ...env } };
  const pose = { q: [0, 0, 0, 1], zoom: 2.25 },
    s = encode(world, pose);
  assert.deepEqual(decode(s, grid.count), { ...world, pose });
  for (const bad of [
    '',
    'null',
    '{}',
    'x'.repeat(FILE_LIMIT + 1),
    s.replace('"version":1', '"version":2'),
    s.replace('"heat":0', '"heat":400'),
  ]) {
    assert.throws(() => decode(bad, grid.count));
  }
  const corrupt = world.bed.slice();
  corrupt[0] = NaN;
  assert.throws(() => decode(encode({ ...world, bed: corrupt }), grid.count));
  const h = new History(2);
  h.push(world);
  world.bed[0] = 4;
  world.env.vapor = 0;
  const before = h.move(world);
  assert.equal(before.bed[0], planet[0]);
  assert.equal(before.env.vapor, env.vapor);
  const after = h.move(before, true);
  assert.equal(after.bed[0], 4);
  h.push(after);
  h.push(after);
  assert.equal(h.past.length, 2);
  h.move(world);
  h.push(world);
  assert.equal(h.future.length, 0);
});
