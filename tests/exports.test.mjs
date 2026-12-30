import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { makeGlobe, normal, random, fromLL, vectorAt } from '../src/globe.js';
import { fanLookup, locate, project, sampleScalar } from '../src/projection.js';
import { heightPNG, meshData } from '../src/export3d.js';
import { buildTerrain, PRESETS, conditions } from '../src/terrain.js';
import { solve } from '../src/climate.js';
import { airPath, samplePath, advect } from '../src/profile.js';
const g = makeGlobe(32);
const world = { seed: 7482, preset: 0, env: conditions(PRESETS[0]), bed: buildTerrain(g, PRESETS[0]) };
const state = solve(g, world.bed, world.env);
test('tangent fan barycentrics reconstruct rays on the sphere, including all twelve pentagons', () => {
  const hit = {},
    fan = fanLookup(g),
    r = random(16);
  const rays = [
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, -1],
  ];
  for (let i = 0; i < g.count; i++) if (g.degree[i] === 5) rays.push(vectorAt(g, i));
  for (let i = 0; i < 5000; i++) rays.push(fromLL(r() * 180 - 90, r() * 360 - 180));
  let guess = 0;
  for (const p of rays) {
    guess = locate(g, fan, p, guess, hit);
    assert.notEqual(hit.a, hit.b);
    assert.ok(Math.abs(hit.u + hit.v + hit.w - 1) < 1e-8);
    const other = normal(
      ...[0, 1, 2].map(
        (k) => g.pos[hit.a * 3 + k] * hit.u + g.pos[hit.b * 3 + k] * hit.v + g.pos[hit.c * 3 + k] * hit.w
      )
    );
    assert.ok(Math.hypot(...p.map((x, i) => x - other[i])) < 1e-6);
  }
});
test('GLB mesh UV spans remain local across date line and pole fans, with continuous normals', () => {
  const { position, uv, index, normal: n } = meshData(g, world, state);
  assert.equal(index.length, g.tris.length);
  assert.ok(position.length > g.pos.length);
  for (let i = 0; i < index.length; i += 3) {
    const us = [0, 1, 2].map((k) => uv[index[i + k] * 2]);
    assert.ok(Math.max(...us) - Math.min(...us) < 0.4, 'UV wrap ' + us);
    for (let k = 0; k < 3; k++) {
      const a = index[i + k] * 3,
        b = g.tris[i + k] * 3;
      for (let j = 0; j < 3; j++) {
        assert.equal(position[a + j], position[b + j]);
        assert.equal(n[a + j], n[b + j]);
      }
    }
  }
  for (let k = 0; k < n.length; k += 3)
    assert.ok(Math.abs(Math.hypot(n[k], n[k + 1], n[k + 2]) - 1) < 1e-5);
});
test('16-bit PNG preserves signed elevations to one half LSB, with both compression paths', async () => {
  const width = 384,
    halfLSB = 21000 / 65535 / 2 + 0.00001;
  for (const fallback of [false, true]) {
    const encoded = Buffer.from(await (await heightPNG(g, world, width, fallback)).arrayBuffer());
    assert.equal(encoded.readUInt32BE(16), width);
    assert.equal(encoded[24], 16);
    assert.equal(encoded[25], 0);
    const start = encoded.indexOf(Buffer.from('IDAT')),
      size = encoded.readUInt32BE(start - 4);
    const rows = inflateSync(encoded.subarray(start + 4, start + 4 + size));
    assert.equal(rows.length, (width / 2) * (1 + width * 2));
    project(g, width, (i, hit) => {
      const j = Math.floor(i / width) * (1 + width * 2) + 1 + 2 * (i % width);
      const val = (rows.readUInt16BE(j) * 21000) / 65535 - 11000;
      assert.ok(Math.abs(val - 1000 * sampleScalar(world.bed, hit)) <= halfLSB);
    });
  }
});
test('wind integration remains on the sphere and profile distances increase from upwind to downwind', () => {
  let p = fromLL(35, 0);
  for (let k = 0; k < 2400; k++) {
    p = advect(p, 0.012);
    assert.ok(Math.abs(Math.hypot(...p) - 1) < 1e-10);
  }
  const path = airPath(g, 225);
  const { results, at } = samplePath(g, world, state, path, 225, true);
  assert.equal(results[at].distance, 0);
  assert.ok(results[0].distance < 0 && results.at(-1).distance > 0);
  for (let i = 1; i < results.length; i++) assert.ok(results[i].distance > results[i - 1].distance);
});
