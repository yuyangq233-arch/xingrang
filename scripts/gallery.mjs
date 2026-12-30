import { launch, enter, ready, logs } from './browser.mjs';
import { readFile, readdir, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const b = await launch();
try {
  const p = await enter(b, 1536, 960, { offline: true, reducedMotion: 'reduce' });
  await mkdir('docs', { recursive: true });
  const capture = async (name) => {
    await p.evaluate(() => {
      document.getElementById('hint').hidden = true;
    });
    await p.waitForTimeout(320);
    await p.screenshot({ path: 'docs/' + name + '.jpg', quality: 95, animations: 'disabled' });
  };
  await capture('星壤');
  const list = (await readdir('示例星球')).filter((n) => n.endsWith('.xingrang')).sort();
  let i = 0;
  for (const name of list) {
    const raw = await readFile('示例星球/' + name, 'utf8');
    await p.evaluate(
      ({ name, raw }) => {
        const d = new DataTransfer();
        d.items.add(new File([raw], name, { type: 'application/json' }));
        const el = document.querySelector('#globe');
        el.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: d }));
        el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d }));
      },
      { name, raw }
    );
    await p.waitForFunction((n) => __lab.history.past.length === n, ++i);
    await ready(p);
    assert.equal(
      await p.evaluate(() =>
        btoa(
          Array.from(new Uint8Array(__lab.world.bed.buffer))
            .map((v) => String.fromCharCode(v))
            .join('')
        )
      ),
      JSON.parse(raw).height
    );
    await p.evaluate(() => {
      const a = __lab;
      a.config.clouds = false;
      a.setLayer(0);
      a.unpin();
      a.config.winds = true;
      a.invalidate();
      document.querySelector('#toast').classList.remove('on');
    });
    await capture(name.split('.')[0]);
    if (i === 1) {
      await p.evaluate(() => {
        __lab.pin(61251);
        __lab.windToggle();
      });
      await capture('风雨剖面');
    }
    if (i === 2) {
      await p.evaluate(() => __lab.pin(61251));
      await capture('探针');
    }
    console.log(name, 'imported');
  }
  assert.equal(logs.length, 0);
} finally {
  await b.close();
}
