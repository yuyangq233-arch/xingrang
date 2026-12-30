import { build } from 'esbuild';
import { writeFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
await mkdir('.qa', { recursive: true });
const result = await build({
  stdin: {
    contents: `
import {makeGlobe} from './src/globe.js';
import {Orbit} from './src/orbit.js';
import {PRESETS,conditions,buildTerrain} from './src/terrain.js';
import {solve,circulation} from './src/climate.js';
import {View} from './src/view.js';
import {sky} from './src/space.js';
const g=makeGlobe();
const orbit=new Orbit(g);orbit.setSize(innerWidth,innerHeight,false,true);
sky(document.querySelector('#sky'),innerWidth,innerHeight);
const c=document.querySelector('#globe'), ctx=c.getContext('webgl2',{antialias:true,alpha:true,preserveDrawingBuffer:true});
const view=new View(c,g,orbit,ctx);view.resize(innerWidth,innerHeight,1);
const air=circulation(g);
const config={layer:0,time:0,clouds:true,cloudiness:.85,sunTime:0,diurnal:false};
window.gen=(i,seed)=>{
 const p=PRESETS[i],h=buildTerrain(g,p,seed||p.seed),env=conditions(p);
 const s=solve(g,h,env,air);view.setState(h,env,s,null,true);
}
window.show=(lon=0,lat=9,clouds=.85,layer=0,zoom=1)=>{
  orbit.aim(lon,lat);orbit.zoom=zoom;
  config.cloudiness=clouds;config.layer=layer;
  view.draw(0,config);
};
window.gen(0);window.show();window.ready=true;
`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  loader: { '.glsl': 'text' },
});
await writeFile(
  '.qa/visual.html',
  '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#040811}canvas{position:fixed;inset:0}</style><canvas id="sky"></canvas><canvas id="globe"></canvas><script>' +
    result.outputFiles[0].text +
    '</script>'
);
const b = await chromium.launch({ channel: 'chrome' });
try {
  const width = Number(process.env.WIDTH || 1100),
    height = Number(process.env.HEIGHT || 900);
  const page = await b.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.error(e));
  page.on('console', (line) => console.log(line.type(), line.text().slice(0, 2500)));
  await page.goto(pathToFileURL(process.cwd() + '/.qa/visual.html').href);
  if (!(await page.evaluate(() => !!window.ready))) throw Error('no renderer');
  const commands = process.argv.slice(2);
  if (!commands.length) commands.push('0,9');
  for (const c of commands) {
    if (c.startsWith('g')) {
      await page.evaluate((a) => window.gen(...a), c.slice(1).split(',').map(Number));
      continue;
    }
    await page.evaluate((a) => window.show(...a), c.split(',').map(Number));
    await page.screenshot({ path: '.qa/vis-' + c + '.jpg', quality: 96 });
    console.log(c);
  }
} finally {
  await b.close();
}
