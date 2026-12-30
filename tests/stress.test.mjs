import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGlobe, random, fromLL } from '../src/globe.js';
import { applyBrush, buildTerrain, PRESETS } from '../src/terrain.js';
import { circulation, solve } from '../src/climate.js';
import { erode } from '../src/hydrology.js';
test('alternating shocks, edits, erosion, severe climate extremes and isolated basins stay finite', () => {
  const grid = makeGlobe(22),
    rng = random(155),
    air = circulation(grid);
  const modes = ['lower', 'smooth', 'raise', 'impact', 'raise', 'impact'];
  let cases = 0;
  for (const preset of PRESETS) {
    const bed = buildTerrain(grid, preset, Math.floor(rng() * 1e8));
    for (let j = 0; j < 12; j++) {
      for (let i = 0; i < 9; i++) {
        const loc = fromLL(
          i === 0 ? 89 : (Math.asin(rng() * 2 - 1) * 180) / Math.PI,
          i === 0 ? -179 : rng() * 360 - 180
        );
        applyBrush(
          grid,
          bed,
          modes[Math.floor(rng() * modes.length)],
          loc,
          2 + rng() * 23,
          100,
          rng() * 4,
          preset.seed
        );
      }
      const env = {
        sea: j % 2 === 0 ? 3.5 : -3.5,
        heat: j % 3 === 0 ? -35 : 35,
        vapor: j % 4 === 0 ? 0 : 2.2,
        season: (j % 4) * 90,
      };
      const state = solve(grid, bed, env, air);
      const { generated, terminal, evaporated } = state.budget;
      assert.ok(Math.abs(generated - terminal - evaporated) < 1e-5 * Math.max(1, generated));
      for (const f of ['water', 'rain', 'temp', 'flow', 'veg']) assert.ok(state[f].every(Number.isFinite));
      assert.ok(state.veg.every((v) => v >= 0 && v <= 1));
      erode(grid, bed, state, 1.8);
      assert.ok(bed.every((v) => v >= -11 && v <= 10));
      cases++;
    }
  }
  assert.equal(cases, 72);
});
test('flat crater rims and flooded saddles have stable downstream pointers on repeated solves', () => {
  const g = makeGlobe(32),
    air = circulation(g);
  const bed = buildTerrain(g, PRESETS[3]).map((h) => Math.round(h * 0.7));
  applyBrush(g, bed, 'impact', fromLL(79, 179), 14, 97, 1, 525);
  const env = { heat: 4, sea: 0.01, vapor: 1.3, season: 180 };
  const a = solve(g, bed, env, air),
    b = solve(g, bed, env, air);
  assert.deepEqual(a.next, b.next);
  assert.deepEqual(a.water, b.water);
  assert.deepEqual(a.stats, b.stats);
});
