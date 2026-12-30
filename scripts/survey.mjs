import { makeGlobe, nearest, fromLL } from '../src/globe.js';
import { PRESETS, buildTerrain, conditions } from '../src/terrain.js';
import { solve, BIOMES, circulation } from '../src/climate.js';
import { riverThreshold } from '../src/hydrology.js';
const now = () => Math.round(performance.now());
let t = now();
const g = makeGlobe(),
  a = circulation(g);
console.log('mesh and circulation', now() - t, g.count, riverThreshold(g));
for (const p of PRESETS) {
  t = now();
  const bed = buildTerrain(g, p),
    t1 = now();
  const s = solve(g, bed, conditions(p), a);
  const max = (arr) => arr.reduce((a, b) => Math.max(a, b));
  console.log(
    p.name,
    t1 - t,
    now() - t1,
    'ms',
    Object.entries(s.stats)
      .map(([k, v]) => k + ' ' + v.toFixed(3))
      .join(' ')
  );
  console.log('max H', max(bed), 'max Q', max(s.flow), 'max W', max(s.water), 'max R', max(s.rain));
  const cover = Array.from({ length: BIOMES.length }, () => 0);
  for (const b of s.type) cover[b]++;
  console.log(cover.map((c, i) => BIOMES[i] + ' ' + ((100 * c) / g.count).toFixed(1)).join(' '));
  if (p === PRESETS[0]) {
    let guess = 0;
    for (let lat = 88; lat >= -88; lat -= 5) {
      let line = '';
      for (let lon = -180; lon < 180; lon += 2.5) {
        const i = (guess = nearest(g, fromLL(lat, lon), guess));
        line += s.flow[i] > riverThreshold(g) && s.water[i] === 0 ? '|' : ' .,=^ATM%%go:;@'[s.type[i]];
      }
      console.log(line);
    }
  }
}
