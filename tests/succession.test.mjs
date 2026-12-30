import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGlobe } from '../src/globe.js';
import { Succession } from '../src/succession.js';
const grid = makeGlobe(12),
  n = grid.count;
const field = (x) => new Float32Array(n).fill(x);
const state = (coverage, t = 20, rain = 1000) => ({
  temp: field(t),
  veg: field(coverage),
  water: field(0),
  rain: field(rain),
  stats: { land: 1 },
});
test('water immediately kills growth, and temperature, rain and nearby plant cover influence recovery', () => {
  const forest = new Succession(grid),
    dry = new Succession(grid),
    humid = new Succession(grid);
  for (const simulation of [forest, dry, humid])
    simulation.start(state(simulation === forest ? 1 : 0), null, field(1), true);
  const after = state(1, 25, 1800);
  after.veg[12] = 0;
  after.water[12] = 0.5;
  const uplift = field(1);
  uplift[0] = 9;
  forest.start(after, field(1), uplift);
  assert.ok(forest.cover[0] < 0.001);
  assert.equal(forest.cover[12], 0);
  dry.start(state(1, 3, 210), field(1), field(1));
  humid.start(after, field(1), field(1));
  for (const simulation of [forest, dry, humid]) simulation.step(0.7);
  assert.ok(forest.cover[0] > humid.cover[0] && humid.cover[0] > dry.cover[0]);
  for (const simulation of [forest, dry, humid]) {
    simulation.step(24);
    assert.equal(simulation.running, false);
    assert.deepEqual(simulation.cover, simulation.target);
  }
});
test('fixed-step succession is independent of frame rate, bounded and can be fast-forwarded', () => {
  const a = new Succession(grid),
    b = new Succession(grid);
  for (const s of [a, b]) {
    s.start(state(0.1), null, field(0));
    s.start(state(0.94), field(0), field(0.1));
  }
  for (let i = 0; i < 150; i++) a.step(1 / 60);
  for (let i = 0; i < 50; i++) b.step(1 / 20);
  assert.deepEqual(a.cover, b.cover);
  assert.ok(a.fraction > 0 && a.fraction < 0.94 && a.running);
  a.settle();
  assert.equal(a.running, false);
  assert.ok(Math.abs(a.fraction - 0.94) < 1e-6);
});
