import assert from 'node:assert/strict';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { launch, enter, ready, shot, logs } from './browser.mjs';
import validator from 'gltf-validator';
const report = { passed: [], screenshots: [], timings: {}, errors: logs };
const check = (title, ok, extra = null) => {
  assert.ok(ok, title + ' ' + JSON.stringify(extra));
  console.log('PASS', title);
  report.passed.push(title);
};
let page;
const image = async (name) => {
  await page.evaluate(async () => {
    const d = document.querySelector('dialog');
    if (d.open) await Promise.all(d.getAnimations().map((a) => a.finished.catch(() => {})));
  });
  await shot(page, name);
  report.screenshots.push(name);
};
const click = async (s) => page.locator(s).click({ timeout: 7500 });
const tool = (k) => click('[data-tool="' + k + '"]');
const layer = (i) => click('[data-layer="' + i + '"]');
const idle = async () => {
  await ready(page);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
};
async function range(id, value) {
  await page.locator('#' + id).evaluate((el, v) => {
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, String(value));
}
async function snapshot() {
  return page.evaluate(() => {
    const a = window.__lab,
      g = a.grid,
      w = a.world,
      s = a.state;
    const bytes = new Uint32Array(w.bed.buffer);
    let hash = 0;
    for (let i = 0; i < g.count; i++) hash = (Math.imul(hash, 33) ^ bytes[i]) >>> 0;
    return {
      preset: w.preset,
      seed: w.seed,
      env: w.env,
      sum: hash,
      stats: s.stats,
      budget: s.budget,
      probe: a.probe,
      tool: a.controls.mode,
      layer: a.config.layer,
      spin: a.config.spin,
      zoom: a.orbit.zoom,
      rotation: a.orbit.q.toArray(),
      cloud: a.config.clouds,
      diurnal: a.config.diurnal,
      hidden: a.hidden,
      comparing: a.comparing,
      split: a.split,
      path: a.view.path.length,
      trace: a.tracing,
      wind: a.wind,
      history: [a.history.past.length, a.history.future.length],
      engine: !!a.engine.worker,
      software: !!a.view.software,
      graph: document.querySelector('#profile').hidden,
      status: document.querySelector('#live').textContent,
      screen: { cx: a.orbit.cx, cy: a.orbit.cy, r: a.orbit.radius },
    };
  });
}
async function place(lat, lon) {
  return page.evaluate(
    ([lat, lon]) => {
      const a = __lab,
        r = Math.PI / 180;
      const p = [
        Math.cos(lat * r) * Math.sin(lon * r),
        Math.sin(lat * r),
        Math.cos(lat * r) * Math.cos(lon * r),
      ];
      return a.orbit.screen(p).slice(0, 2).map(Math.round);
    },
    [lat, lon]
  );
}
async function mustBeReachable(selectors) {
  return page.evaluate(
    (sels) =>
      sels.flatMap((sel) =>
        [...document.querySelectorAll(sel)]
          .filter((el) => {
            if (el.disabled || el.offsetWidth === 0) return false;
            const b = el.getBoundingClientRect();
            return (
              b.left < -0.1 ||
              b.top < -0.1 ||
              b.right > innerWidth + 0.1 ||
              b.bottom > innerHeight + 0.1 ||
              !el.contains(document.elementFromPoint(b.left + b.width * 0.5, b.top + b.height * 0.5))
            );
          })
          .map((el) => [el.id || el.textContent.trim(), JSON.stringify(el.getBoundingClientRect())])
      ),
    selectors
  );
}
async function saveDownload(locator, path) {
  const dl = page.waitForEvent('download');
  await click(locator);
  const d = await dl;
  await d.saveAs('.qa/' + path);
  const f = await stat('.qa/' + path);
  return { size: f.size, name: d.suggestedFilename() };
}
async function testCore(B) {
  const then = Date.now();
  page = await enter(B, 1440, 900, { offline: true, acceptDownloads: true });
  report.timings.bootMs = Date.now() - then;
  const original = await snapshot();
  report.start = original;
  check(
    'offline file boots with a worker and native WebGL 2',
    original.engine && !original.software,
    original
  );
  check(
    'initial world has continents, ocean, rivers and forests',
    original.stats.ocean > 0.25 &&
      original.stats.ocean < 0.8 &&
      original.stats.rivers > 100 &&
      original.stats.green > 0.15,
    original.stats
  );
  await image('desktop');
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [880, 680],
    [768, 1024],
    [390, 844],
    [360, 740],
    [740, 360],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(255);
    const bad = await mustBeReachable([
      '#bar button',
      '#toolDock button',
      '#layers button',
      '#display button',
      '#zoom button',
    ]);
    check(width + ' × ' + height + ' toolbar hit targets', bad.length === 0, bad);
    if (width === 390 || width === 740) await image('layout-' + width);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(375);
  const { cx, cy } = original.screen;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 110, cy - 38, { steps: 10 });
  await page.mouse.up();
  const rotated = await snapshot();
  check(
    'actual drag rotates planet and is not an edit',
    Math.abs(rotated.rotation[1] - original.rotation[1]) > 0.07 && rotated.history[0] === 0,
    rotated
  );
  await page.mouse.wheel(0, -410);
  await page.waitForFunction(() => __lab.orbit.zoom > 1.27);
  check('wheel zooms', (await snapshot()).zoom > 1.25);
  await click('#home');
  check('camera reset restores starting pose', (await snapshot()).zoom === 1);
  await click('#clouds');
  await click('#spin');
  await click('#diurnal');
  let changed = await snapshot();
  check('display switches are independent', !changed.cloud && changed.spin && changed.diurnal);
  await click('#spin');
  await click('#diurnal');
  await click('#home');
  await click('#clean');
  check('clean view hides HUD', (await snapshot()).hidden);
  await page.keyboard.press('Escape');
  await click('#hidePanel');
  check('collapsed panel frees space', !(await page.locator('#panel').isVisible()));
  await click('#showPanel');
  for (let i = 1; i <= 5; i++) {
    await layer(i);
    await page.waitForTimeout(245);
    const s = await snapshot();
    check(
      'layer ' + i + ' shows legend without changing land',
      s.layer === i && s.sum === original.sum && (await page.locator('#legend').isVisible())
    );
    if (i === 4) await image('waterways');
  }
  await layer(0);
  await tool('probe');
  const site = await place(14, 35);
  await page.mouse.click(...site);
  let pinned = await snapshot();
  check('click pins a physical cell', pinned.probe !== null && (await page.locator('#probe').isVisible()));
  await click('#windProfile');
  await page.waitForTimeout(440);
  changed = await snapshot();
  check(
    'wind profile spans both sides of probe',
    changed.layer === 3 && changed.wind && changed.path > 32 && !changed.graph,
    changed
  );
  await page.locator('.section-plot').hover({ position: { x: 42, y: 24 } });
  await page.waitForTimeout(145);
  check('graph cursor highlights a second location', await page.locator('#dotCursor').isVisible());
  await image('rain-profile');
  await click('#trace');
  await page.waitForTimeout(340);
  changed = await snapshot();
  check(
    'watershed trace is downhill on finite path',
    changed.layer === 4 && changed.trace && changed.path > 1 && !changed.graph,
    changed
  );
  await image('runoff-profile');
  await click('#closeProfile');
  await layer(0);
  await tool('raise');
  const start = await place(23, 35),
    end = await place(4, 35);
  const editStart = Date.now();
  await page.mouse.move(...start);
  await page.mouse.down();
  await page.mouse.move(...end, { steps: 24 });
  await page.mouse.up();
  await idle();
  report.timings.ridgeMs = Date.now() - editStart;
  changed = await snapshot();
  check(
    'a complete stroke is one undo point and changes climate and vegetation',
    changed.sum !== original.sum &&
      changed.history[0] === 1 &&
      changed.stats.green !== original.stats.green &&
      changed.stats.meanRain !== original.stats.meanRain,
    changed
  );
  check(
    'pin retains its cell and shows deltas',
    changed.probe === pinned.probe && (await page.locator('#sample em').count()) >= 2
  );
  await page.waitForTimeout(390);
  await image('ridge');
  await click('#compare');
  await idle();
  const left = await snapshot();
  check('before state opens with same pose', left.comparing && left.split > 400);
  await layer(3);
  await page.locator('#grip').hover();
  await page.mouse.down();
  await page.mouse.move(cx + 117, cy, { steps: 7 });
  await page.mouse.up();
  await page.waitForTimeout(210);
  check('split handle and coordinated map layers', (await snapshot()).split > left.split + 85);
  await image('comparison');
  await page.keyboard.press('Escape');
  await layer(0);
  await page.keyboard.press('Control+z');
  await idle();
  check('undo reconstructs every height', (await snapshot()).sum === original.sum);
  await page.keyboard.press('Control+y');
  await idle();
  check('redo roundtrip', (await snapshot()).sum === changed.sum);
  await tool('smooth');
  await page.mouse.click(...site);
  await idle();
  const softened = await snapshot();
  check('smoothing changes terrain', softened.sum !== changed.sum);
  await tool('lower');
  await page.mouse.click(...site);
  await idle();
  check('lowering changes terrain', (await snapshot()).sum !== softened.sum);
  await click('#undo');
  await click('#undo');
  await click('#undo');
  await idle();
  check('rapid undo invalidates old worker replies', (await snapshot()).sum === original.sum);
  await tool('impact');
  await page.mouse.click(...site);
  await page.waitForTimeout(290);
  await image('collision');
  await idle();
  await page.waitForTimeout(1280);
  const crater = await snapshot();
  check(
    'impact reshapes land and hydrology, invalidates redo',
    crater.sum !== original.sum && crater.history[1] === 0 && crater.stats.lakes !== original.stats.lakes,
    crater
  );
  await tool('probe');
  await page.mouse.click(...site);
  check(
    'inland crater contains a lake, not an ocean',
    await page.evaluate(() => __lab.state.water[__lab.probe] > 0.01 && !__lab.state.ocean[__lab.probe]),
    await page.locator('#sample').textContent()
  );
  await image('crater-lake');
  await click('#unpin');
  await tool('rotate');
  await range('heat', 17);
  await range('vapor', 45);
  await range('sea', 750);
  await click('[data-season="270"]');
  await idle();
  const altered = await snapshot();
  check(
    'successive environment jobs resolve to the latest inputs',
    altered.env.sea === 0.75 &&
      altered.env.heat === 17 &&
      altered.env.vapor === 0.45 &&
      altered.env.season === 270 &&
      altered.stats.meanT > crater.stats.meanT + 10
  );
  await click('#resetEnv');
  await idle();
  check(
    'environment reset preserves crater and exactly restores climate',
    (await snapshot()).stats.meanT === crater.stats.meanT
  );
  await click('#erode');
  await idle();
  const evolved = await snapshot();
  check(
    'erosion runs to completion and releases edit lock',
    evolved.sum !== crater.sum && ['已稳定', '演替中 »'].includes(evolved.status)
  );
  if (evolved.status === '演替中 »') await click('#live');
  check(
    'can advance growth to full equilibrium',
    await page.evaluate(
      () => !__lab.forest.running && Math.abs(__lab.state.stats.green - __lab.forest.fraction) < 1e-6
    )
  );
  await click('#archives');
  await click('[data-store="1"]');
  check('manual save slot is readable', await page.locator('[data-read="1"]').isEnabled());
  const file = await saveDownload('#export', 'world.xingrang');
  check('save download has expected payload', file.size > 400000 && file.name.endsWith('.xingrang'), file);
  await page.keyboard.press('Escape');
  await click('#worlds');
  await image('worlds');
  await click('[data-preset="5"]');
  await click('#generate');
  await idle();
  let sea = await snapshot();
  check('blank world starts with no land', sea.preset === 5 && sea.stats.land < 0.0001);
  await tool('raise');
  await page.mouse.click(cx, cy);
  await idle();
  check('lift an island from open water', (await snapshot()).stats.land > 0.00001);
  await click('#archives');
  await click('[data-read="1"]');
  await idle();
  check('manual slot load restores world', (await snapshot()).sum === evolved.sum);
  await click('#worlds');
  await click('[data-preset="2"]');
  await page.fill('#seed', 'oak');
  await click('#generate');
  check('illegal seed rejected', !!(await page.locator('#warning').textContent()));
  await page.fill('#seed', '4321');
  await click('#generate');
  await idle();
  check('seeded world generation succeeds', (await snapshot()).seed === 4321);
  await click('#archives');
  await page.locator('#loadFile').setInputFiles({
    name: 'invalid.xingrang',
    mimeType: 'application/json',
    buffer: Buffer.from('{"format":"bad"}'),
  });
  await page.waitForFunction(() => !!document.querySelector('#warning')?.textContent);
  check('bad archive leaves current world untouched', (await snapshot()).seed === 4321);
  await page.keyboard.press('Escape');
  await click('#spin');
  await click('#archives');
  await page.locator('#loadFile').setInputFiles('.qa/world.xingrang');
  await page.waitForFunction(() => !document.querySelector('dialog').open);
  await idle();
  check('export/import bitwise terrain roundtrip', (await snapshot()).sum === evolved.sum);
  check(
    'loading a saved view stops spin and camera inertia',
    await page.evaluate(() => !__lab.config.spin && !__lab.orbit.velocity && !__lab.orbit.rotation)
  );
  await click('#photo');
  await image('photo-dialog');
  const pic = await saveDownload('#savePhoto', 'photo.png');
  const dimensions = async (file) => {
    const png = await readFile(file);
    return [png.readUInt32BE(16), png.readUInt32BE(20)];
  };
  check(
    '2K snapshot exported',
    pic.size > 100000 && (await dimensions('.qa/photo.png')).join(',') === '2048,2048',
    pic
  );
  await click('#photo');
  await click('[data-format="atlas"]');
  await page.waitForTimeout(170);
  await image('atlas-dialog');
  const atlas = await saveDownload('#savePhoto', 'map.png');
  check(
    'global atlas exported',
    atlas.size > 100000 && (await dimensions('.qa/map.png')).join(',') === '2720,1602',
    atlas
  );
  await click('#photo');
  await click('[data-format="height"]');
  await image('height-dialog');
  const dem = await saveDownload('#savePhoto', 'elevation.png');
  const heightBits = (await readFile('.qa/elevation.png'))[24];
  check(
    '16-bit heightmap exported',
    heightBits === 16 && (await dimensions('.qa/elevation.png')).join(',') === '2048,1024',
    dem
  );
  await click('#photo');
  await click('[data-format="glb"]');
  const glb = await saveDownload('#savePhoto', 'planet.glb');
  const ok = await validator.validateBytes(new Uint8Array(await readFile('.qa/planet.glb')), {
    maxIssues: 24,
  });
  report.glb = ok;
  check(
    'GLB validates with embedded texture and 154880 triangles',
    ok.issues.numErrors === 0 &&
      ok.issues.numWarnings === 0 &&
      ok.info.totalTriangleCount === 154880 &&
      glb.name.endsWith('.glb'),
    ok
  );
  await page.reload();
  await idle();
  check('reload auto-resumes latest edited sphere', (await snapshot()).sum === evolved.sum);
  await click('#help');
  await image('help');
  await page.keyboard.press('Escape');
  await page.context().close();
}
async function testMobile(B) {
  page = await enter(B, 390, 844, {
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1.5,
    offline: true,
  });
  const s = await snapshot();
  await page.locator('[data-tool="impact"]').tap();
  await page.touchscreen.tap(230, 355);
  await idle();
  check('single touch impact edits terrain', (await snapshot()).sum !== s.sum);
  await page.locator('#undo').tap();
  await idle();
  check('touch undo exact', (await snapshot()).sum === s.sum);
  await page.locator('[data-layer="3"]').tap();
  await image('mobile-rain');
  const bad = await mustBeReachable(['#toolDock button', '#layers button', '#brush input', '#windToggle']);
  check('portrait brush and wind controls reachable', bad.length === 0, bad);
  await page.locator('#menu').tap();
  await page.locator('[data-trigger="home"]').tap();
  await page.locator('[data-tool="probe"]').tap();
  await page.touchscreen.tap(250, 350);
  await page.waitForTimeout(150);
  check('mobile probe sheet opens', await page.locator('#probe').isVisible());
  await image('mobile-probe');
  await page.locator('#panelDone').tap();
  await page.locator('[data-tool="raise"]').tap();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, coords) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: coords.map(([x, y], i) => ({ x, y, id: i + 1 })),
    });
  await touch('touchStart', [
    [151, 381],
    [230, 381],
  ]);
  await touch('touchMove', [
    [123, 381],
    [256, 381],
  ]);
  await touch('touchEnd', []);
  await page.waitForTimeout(500);
  const pinched = await snapshot();
  check(
    'two-finger pinch resizes with no stray stamp',
    pinched.sum === s.sum && pinched.zoom > 1.18,
    pinched
  );
  await page.context().close();
}
async function testFallback() {
  const b = await launch({ args: ['--disable-webgl'] });
  try {
    page = await enter(b, 1120, 768, { offline: true, reducedMotion: 'reduce' });
    const before = await snapshot();
    check('software fallback reached when GPU unavailable', before.software);
    await image('software');
    await tool('raise');
    await page.mouse.click(435, 316);
    await idle();
    const after = await snapshot();
    check(
      'software rendering preserves full solver and brushes',
      after.sum !== before.sum && after.stats.green !== before.stats.green
    );
    await click('#compare');
    await idle();
    await image('software-compare');
    check('software split view available', (await snapshot()).comparing);
    await click('#compExit button');
    await tool('impact');
    await page.mouse.click(435, 316);
    await idle();
    check(
      'reduced motion impact preserves crater without permanent scorch',
      (await snapshot()).sum !== after.sum && (await page.evaluate(() => __lab.scorch.every((x) => !x)))
    );
    await page.context().close();
  } finally {
    await b.close();
  }
}
const B = await launch();
try {
  const phase = process.argv[2] || 'all';
  if (phase === 'all' || phase === 'core') await testCore(B);
  if (phase === 'all' || phase === 'mobile') await testMobile(B);
  if (phase === 'all' || phase === 'fallback') await testFallback();
  check('no external requests or browser errors', logs.length === 0, logs);
  report.ok = true;
} catch (e) {
  report.ok = false;
  report.failure = e.stack;
  if (page && !page.isClosed()) await image('failed').catch(() => {});
  throw e;
} finally {
  await writeFile('.qa/check-' + (process.argv[2] || 'all') + '.json', JSON.stringify(report, null, 2));
  await B.close();
}
