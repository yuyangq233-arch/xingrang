import { launch, ready, enter, logs } from './browser.mjs';
import { writeFile } from 'node:fs/promises';
const browser = await launch();
const covers = [];
try {
  const p = await enter(browser, 960, 710);
  for (let i = 0; i < 6; i++) {
    if (i) {
      await p.click('#worlds');
      await p.click('[data-preset="' + i + '"]');
      await p.click('#generate');
      await ready(p);
    }
    const data = await p.evaluate(() => {
      const app = window.__lab;
      const tmp = document.createElement('canvas');
      tmp.width = tmp.height = 480;
      const ctx = tmp.getContext('2d');
      app.view.renderPhoto(ctx, 480, app.view.clock, { ...app.config, time: 0, cloudiness: 0.56 }, 1.08);
      const small = document.createElement('canvas');
      small.width = small.height = 205;
      const g = small.getContext('2d');
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(tmp, 0, 0, 205, 205);
      return small.toDataURL('image/webp', 0.91);
    });
    if (data.length < 1800) throw Error('Missing cover ' + i);
    console.log('Generated', i, data.length);
    covers.push(data);
  }
  if (logs.length) throw Error(logs.join(', '));
  await writeFile('src/covers.json', JSON.stringify(covers, null, 2) + '\n');
} finally {
  await browser.close();
}
