import { launch, enter, shot, ready } from './browser.mjs';
const B = await launch();
try {
  const p = await enter(B);
  console.log(
    await p.evaluate(() => [
      __lab.state.stats,
      __lab.view.dpr,
      __lab.orbit.cx,
      __lab.orbit.radius,
      __lab.view.renderer?.info.render,
    ])
  );
  await shot(p, 'main');
  for (const size of [
    [1280, 720],
    [390, 844],
    [768, 1024],
    [1024, 768],
  ]) {
    await p.setViewportSize({ width: size[0], height: size[1] });
    await p.waitForTimeout(520);
    await shot(p, 'main-' + size.join('-'));
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.waitForTimeout(450);
  await p.click('[data-tool="raise"]');
  await shot(p, 'raise');
  await p.mouse.move(582, 287);
  await p.mouse.down();
  await p.mouse.move(478, 427, { steps: 20 });
  await p.mouse.up();
  await ready(p);
  await p.click('[data-layer="3"]');
  await p.waitForTimeout(1200);
  await shot(p, 'rain');
  await p.click('#compare');
  await ready(p);
  await p.waitForTimeout(300);
  await shot(p, 'compare');
  await p.click('#compExit button');
  await p.click('[data-layer="0"]');
  await p.click('[data-tool="impact"]');
  await p.mouse.click(768, 375);
  await p.waitForTimeout(420);
  await shot(p, 'impact');
  await ready(p);
  await p.waitForTimeout(2400);
  await shot(p, 'crater');
  await p.click('[data-tool="probe"]');
  await p.mouse.click(792, 358);
  await p.waitForTimeout(450);
  await shot(p, 'probe');
} finally {
  await B.close();
}
