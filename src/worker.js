import { circulation, solve } from './climate.js';
import { buildTerrain, PRESETS } from './terrain.js';
import { erode } from './hydrology.js';
let grid, air;
self.onmessage = ({ data }) => {
  const { task, id } = data;
  try {
    if (task === 'init') {
      grid = data.grid;
      air = circulation(grid);
      return;
    }
    let { bed, env } = data;
    if (task === 'build') bed = buildTerrain(grid, PRESETS[data.preset], data.seed);
    let state = solve(grid, bed, env, air);
    if (task === 'erode') {
      for (let i = 0; i < data.passes; i++) {
        erode(grid, bed, state, 1.8);
        state = solve(grid, bed, env, air);
        self.postMessage({ id, progress: (i + 1) / data.passes });
      }
    }
    const fields = Object.values(state)
      .filter(ArrayBuffer.isView)
      .map((v) => v.buffer);
    if (task !== 'solve') fields.push(bed.buffer);
    self.postMessage({ id, state, bed: task === 'solve' ? null : bed, env }, fields);
  } catch (e) {
    self.postMessage({ id, error: e.message });
  }
};
