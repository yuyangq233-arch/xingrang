// Film the actual offline renderer at a fixed timestep. The only additions
// to the UI are captions and an opacity fade. No external visual assets.
import { launch, enter, logs } from './browser.mjs';
import { ridgeStrokes, collision } from './scenes.mjs';
import { writeFile, readFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';

const proof = process.argv.includes('--proof'),
  fps = 24,
  seconds = 28;
const B = await launch();
const out = 'docs/星壤演示.mp4';
const marks = [1.7, 3.9, 5.6, 7.95, 10.2, 12.9, 14.1, 16.3, 17.05, 17.55, 19.9, 22.7, 24.4, 26.7];
const proofFrames = new Set(marks.map((t) => Math.round(t * fps)));
await mkdir('docs', { recursive: true });
let pipe, exit;
try {
  const p = await enter(B, 1440, 810, { offline: true });
  await p.evaluate(async () => {
    const a = window.__lab;
    a.frame = () => {};
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    a.controls.finish();
    a.config.spin = false;
    a.config.time = 0;
    a.view.clock = 100;
    a.view.blendAt = 0;
  });
  await p.addStyleTag({
    content: `
    *{transition:none!important;animation:none!important}
    #hint,#tip,#toast,#editReport,#compExit,#leave{display:none!important}
    #filmText{position:fixed;z-index:18;left:var(--globe-x);top:21px;pointer-events:none;transform:translateX(-50%);display:flex;align-items:center;gap:15px;border-radius:10px;color:#f3ffff;background:#081728e8;box-shadow:0 7px 32px #02091529;border:1px solid #94efd737;padding:11px 20px;white-space:nowrap;font-size:17px;font-weight:500;letter-spacing:.7px}
    #filmText i{font-family:"Segoe UI";font-size:13px;font-weight:650;letter-spacing:.7px;font-style:normal;color:#87f4d9;border-right:1px solid #8befe047;padding-right:15px}
    #curtain{position:fixed;inset:0;background:#040a14;opacity:0;pointer-events:none;z-index:98}
    #afterTag,#beforeTag{top:11%}
    #ui #compareBar{z-index:7}
  `,
  });
  const island = await readFile('示例星球/03 双月列岛.xingrang', 'utf8');
  const expected = await Promise.all(
    ['01 风过苍屿', '02 陨落内海'].map(
      async (n) => JSON.parse(await readFile('示例星球/' + n + '.xingrang', 'utf8')).height
    )
  );
  await p.evaluate(
    ({ island, strokes, collision, expected, fps }) => {
      const a = __lab,
        v = a.view,
        o = a.orbit,
        c = a.controls;
      const caption = document.body.appendChild(document.createElement('div'));
      caption.id = 'filmText';
      const curtain = document.body.appendChild(document.createElement('div'));
      curtain.id = 'curtain';
      const styleKey = (number, text, alpha = 1) => {
        caption.innerHTML = '<i>' + number + '</i><span>' + text + '</span>';
        caption.style.opacity = alpha;
      };
      const clamp = (t) => Math.max(0, Math.min(1, t));
      const ramp = (a, b, t) => {
        const q = clamp((t - a) / (b - a));
        return q * q * (3 - 2 * q);
      };
      const wait = async () => {
        const limit = Date.now() + 20000;
        while (a.engine.busy || a.locked) {
          if (Date.now() > limit) throw Error('model did not finish');
          await new Promise((r) => setTimeout(r, 16));
        }
      };
      const verify = (which) => {
        const bytes = new Uint8Array(a.world.bed.buffer),
          raw = atob(expected[which]);
        if (raw.length !== bytes.length || !bytes.every((v, i) => v === raw.charCodeAt(i)))
          throw Error('Mismatch with sample ' + which);
      };
      const aim = (lon, lat, zoom) => {
        o.aim(lon, lat);
        o.zoom = o.targetZoom = zoom;
      };
      const setTool = (key, params) => {
        if (params) Object.assign(c.brushes[key], { radius: params.radius, power: params.power });
        c.setTool(key);
      };
      let step = 0,
        sample = 0;
      const probe = 61251;
      const baseTemp = a.state.temp[probe];
      let riverIndex = null,
        depth = 0;
      function riverSource() {
        // Find a tributary that actually terminates in the new crater.
        const { grid, state } = a;
        const { next, water, ocean } = state;
        let best = 0,
          chosen = probe;
        for (let i = 0; i < grid.count; i++) {
          if (ocean[i] || water[i] > 0.008) continue;
          const pos = grid.pos;
          const dot = (j) =>
            pos[3 * j] * collision.point[0] +
            pos[3 * j + 1] * collision.point[1] +
            pos[3 * j + 2] * collision.point[2];
          if (dot(i) < 0.88) continue;
          let j = i,
            k = 0;
          while (next[j] >= 0 && k < 150) {
            j = next[j];
            k++;
          }
          if (k > best && !ocean[j] && water[j] > 0.008 && dot(j) > 0.987) {
            best = k;
            chosen = i;
          }
        }
        if (best < 2) {
          for (let i = 0; i < grid.count; i++) {
            if (ocean[i] || water[i] > 0.008) continue;
            const j = i * 3,
              x = grid.pos[j],
              y = grid.pos[j + 1],
              z = grid.pos[j + 2];
            if (x * collision.point[0] + y * collision.point[1] + z * collision.point[2] < 0.934) continue;
            let c = i,
              depth = 0;
            while (next[c] >= 0 && depth < 140) {
              c = next[c];
              depth++;
            }
            if (depth > best) {
              best = depth;
              chosen = i;
            }
          }
        }
        return chosen;
      }
      window.renderAt = async (frame, render) => {
        const t = frame / fps;
        v.clock = 100 + t;
        a.config.time = t;
        if (t < 3.75) {
          const r = ramp(0, 3.75, t),
            d = ramp(1.76, 3.75, t);
          aim(-10 + 42 * r, 7 + 5 * r, 0.96 + 0.64 * d);
          a.config.cloudiness = 0.77 * (1 - d);
          styleKey('01', '转动星球，找到一片海岸', ramp(0.16, 0.62, t) * (1 - ramp(2.5, 3, t)));
        }
        if (t >= 3.75 && step === 0) {
          step = 1;
          aim(32, 12, 1.6);
          a.config.clouds = false;
          a.updateToggles();
          a.pin(probe);
          setTool('raise', strokes[0]);
          c.action = { kind: 'brush', p: strokes[0].point, started: false };
        }
        if (t >= 3.75 && t < 7) {
          styleKey('02', '沿着海岸，抬起一条山脉', ramp(3.75, 4.1, t));
          const n = Math.floor(strokes.length * ramp(4.22, 6.88, t));
          while (sample < n) {
            const s = strokes[sample++];
            c.apply(s.point, s.amount);
          }
          const next = strokes[Math.min(strokes.length - 1, n)];
          v.brush(next.point, next.radius, next.mode);
          if (a.surfaceDirty && render) {
            a.surfaceDirty = false;
            v.surface(a.world.bed, a.world.env, a.scorch);
          }
        }
        if (t >= 7 && step === 1) {
          while (sample < strokes.length) {
            const s = strokes[sample++];
            c.apply(s.point, s.amount);
          }
          c.finish();
          v.brush(null);
          await wait();
          verify(0);
          step = 2;
        }
        if (t >= 7 && t < 9.6) {
          styleKey(
            '02',
            '山脊上的气温从 ' +
              baseTemp.toFixed(1) +
              ' °C 降至 ' +
              a.state.temp[probe].toFixed(1).replace('-', '−') +
              ' °C',
            ramp(7, 7.22, t)
          );
          aim(32, 12, 1.6 + 0.16 * ramp(7, 9.5, t));
        }
        if (t >= 9.6 && step === 2) {
          setTool('probe');
          a.windToggle();
          step = 3;
        }
        if (t >= 9.6 && t < 12.9) {
          styleKey('03', '沿风向看，降水集中在迎风坡');
          const d = document.querySelector('.section-plot'),
            b = d.getBoundingClientRect();
          d.dispatchEvent(
            new PointerEvent('pointermove', {
              clientX: b.left + b.width * (0.046 + 0.908 * ramp(9.9, 12.62, t)),
              clientY: b.top + 25,
            })
          );
        }
        if (t >= 12.9 && step === 3) {
          a.clearProfile();
          a.unpin();
          a.forest.settle();
          a.refreshForest();
          a.setLayer(5);
          a.toggleCompare();
          await wait();
          step = 4;
        }
        if (t >= 12.9 && t < 15.65) {
          styleKey('04', '拖动分界线，对比山脉两侧的植被');
          a.compareX = 0.69 - 0.37 * ramp(13.1, 14.52, t) + 0.22 * ramp(14.61, 15.51, t);
        }
        if (t >= 15.65 && step === 4) {
          a.endCompare();
          a.setLayer(0);
          a.undo(false);
          await wait();
          setTool('impact', collision);
          v.brush(collision.point, collision.radius, 'impact');
          step = 5;
        }
        if (t >= 15.65 && t < 18.85) {
          const d = ramp(15.65, 16.8, t);
          aim(32 + 3 * d, 12 + 2 * d, 1.76 + 0.17 * d);
          styleKey('05', '撤回山脉，在同一地点落下一颗陨石');
        }
        if (t >= 16.82 && step === 5) {
          c.action = { kind: 'brush', p: collision.point, started: false };
          c.apply(collision.point, collision.amount, true);
          c.finish();
          v.brush(null);
          await wait();
          verify(1);
          riverIndex = riverSource();
          depth = Math.round(a.state.water[probe] * 1000);
          console.log('Lake depth', depth, 'river source', riverIndex);
          step = 6;
        }
        if (t >= 18.85 && step === 6) {
          setTool('probe');
          a.pin(probe);
          step = 7;
        }
        if (t >= 18.85 && t < 21.32) {
          styleKey('05', '雨水汇入环形山，形成深 ' + depth.toLocaleString('en-US') + ' 米的湖泊');
          aim(35, 14, 1.93 + 0.42 * ramp(18.85, 21.29, t));
        }
        if (t >= 21.32 && step === 7) {
          a.pin(riverIndex);
          a.traceToggle();
          step = 8;
        }
        if (t >= 21.32 && t < 23.92) {
          styleKey('06', '探针沿着新河道，追踪水的去向');
          const d = ramp(21.42, 23.6, t);
          aim(35, 14, 2.35 - 0.76 * d);
          const el = document.querySelector('.section-plot');
          if (el) {
            const rc = el.getBoundingClientRect();
            el.dispatchEvent(
              new PointerEvent('pointermove', { clientX: rc.left + d * rc.width, clientY: rc.top + 25 })
            );
          }
        }
        if (t >= 23.92 && step === 8) {
          a.unpin();
          a.setLayer(0);
          setTool('rotate');
          const dt = new DataTransfer();
          dt.items.add(new File([island], '双月列岛.xingrang', { type: 'application/json' }));
          window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt }));
          const end = Date.now() + 10000;
          while (a.world.preset !== 5) {
            if (Date.now() > end) throw Error('gallery import failed');
            await new Promise((r) => setTimeout(r, 20));
          }
          await wait();
          step = 9;
          a.config.clouds = true;
          a.config.cloudiness = 0.26;
          a.updateToggles();
        }
        if (t >= 23.92) {
          const d = ramp(23.92, 28, t);
          styleKey('07', '从一片浅海，造出双月列岛', 1 - ramp(27.3, 27.88, t));
          aim(-18 + 22 * d, 16 - 9 * d, 1.32 - 0.32 * d);
        }
        if (a.forest.step(1 / fps)) a.refreshForest();
        if (v.clock - v.lastImpact < 7) {
          for (let i = 0; i < a.scorch.length; i++) a.scorch[i] *= Math.exp(-0.45 / fps);
          v.marks(a.scorch, v.basin);
        }
        const dip = (t) => 1 - ramp(0, 0.235, Math.abs(t));
        curtain.style.opacity = Math.max(
          1 - ramp(0, 0.42, t),
          dip(t - 15.65),
          dip(t - 23.92),
          ramp(27.6, 28, t)
        );
        if (render) {
          a.overlay();
          v.frame(v.clock, a.config, a.comparing ? a.split : null);
          await new Promise((r) => requestAnimationFrame(r));
        }
      };
    },
    { island, strokes: ridgeStrokes(), collision, expected, fps }
  );
  if (!proof) {
    pipe = spawn(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-vcodec',
        'mjpeg',
        '-i',
        'pipe:0',
        '-an',
        '-vf',
        'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
        '-colorspace',
        'bt709',
        '-color_trc',
        'bt709',
        '-color_primaries',
        'bt709',
        '-c:v',
        'libx264',
        '-crf',
        '16',
        '-preset',
        'fast',
        '-threads',
        '4',
        '-movflags',
        '+faststart',
        out,
      ],
      { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true }
    );
    exit = once(pipe, 'exit');
  }
  for (let i = 0; i < fps * seconds; i++) {
    const key = proofFrames.has(i);
    await p.evaluate(([i, render]) => window.renderAt(i, render), [i, key || !proof]);
    if (!key && proof) continue;
    const data = await p.screenshot({ type: 'jpeg', quality: 95 });
    if (key) await writeFile('.qa/film-' + i + '.jpg', data);
    if (pipe && !pipe.stdin.write(data)) await once(pipe.stdin, 'drain');
    if (key) console.log('shot', i);
  }
  if (pipe) {
    pipe.stdin.end();
    const [rc] = await exit;
    assert.equal(rc, 0);
  }
  assert.deepEqual(logs, []);
} finally {
  if (pipe && !pipe.stdin.writableEnded) pipe.stdin.end();
  await B.close();
}
