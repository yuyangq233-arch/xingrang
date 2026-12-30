import { launch, enter, logs } from './browser.mjs';
const browser = await launch();
try {
  const p = await enter(browser, 1440, 900);
  const result = await p.evaluate(async () => {
    const lab = window.__lab;
    const out = { software: !!lab.view.software },
      frame = () => new Promise((r) => requestAnimationFrame(r));
    async function measure(name, n = 45) {
      const a = performance.now(),
        times = [];
      let prev = a;
      for (let i = 0; i < n; i++) {
        lab.invalidate();
        await frame();
        times.push(performance.now() - prev);
        prev = performance.now();
      }
      times.sort((a, b) => a - b);
      out[name] = [
        (n * 1e3) / (performance.now() - a),
        times[Math.floor(n * 0.5)],
        times[Math.floor(n * 0.9)],
      ].map((k) => +k.toFixed(1));
    }
    lab.toggle('spin');
    await measure('spin');
    lab.toggle('clouds');
    await measure('clear');
    lab.setLayer(4);
    await measure('rivers');
    lab.setLayer(0);
    lab.toggle('clouds');
    lab.orbit.zoom = lab.orbit.targetZoom = 3;
    await measure('zoom');
    lab.orbit.zoom = lab.orbit.targetZoom = 1;
    let t = performance.now();
    for (let i = 0; i < 12; i++) lab.view.surface(lab.world.bed, lab.world.env, lab.scorch);
    out.surfaceMs = (performance.now() - t) / 12;
    t = performance.now();
    lab.recalculate(true);
    while (lab.engine.busy) await frame();
    out.solveMs = performance.now() - t;
    return out;
  });
  console.log(result, logs);
} finally {
  await browser.close();
}
