// Verify the unmodified, file:// deliverable with real file input and downloads.
// No QA query string, live server or application internals.
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './browser.mjs';

const root = resolve(process.argv[2] || '.');
const html = pathToFileURL(join(root, '星壤.html')).href;
const sample = join(root, '示例星球', '03 双月列岛.xingrang');
const expected = JSON.parse(await readFile(sample, 'utf8'));
assert.match(await readFile(join(root, '启动星壤.cmd'), 'utf8'), /start "" "%~dp0星壤\.html"/);
for (const path of ['README.md', 'docs/模型说明.md']) {
  const file = join(root, path);
  const md = await readFile(file, 'utf8');
  for (const [, url] of md.matchAll(/\]\(([^)]+)\)/g)) {
    const target = resolve(dirname(file), decodeURIComponent(url));
    assert.ok((await stat(target)).size || (await stat(target)).isDirectory(), url);
  }
}

const browser = await launch();
try {
  for (const restricted of [false, true]) {
    const context = await browser.newContext({
      offline: true,
      acceptDownloads: true,
      viewport: { width: 1366, height: 768 },
      reducedMotion: restricted ? 'reduce' : 'no-preference',
    });
    const issues = [];
    context.on('request', (r) => {
      if (!/^(file|data|blob):/.test(r.url())) issues.push(r.url());
    });
    if (restricted)
      await context.addInitScript(() => {
        Object.defineProperty(window, 'Worker', { value: undefined });
        Object.defineProperty(window, 'localStorage', {
          get() {
            throw new DOMException('Storage disabled', 'SecurityError');
          },
        });
      });
    const page = await context.newPage();
    page.setDefaultTimeout(35000);
    page.on('pageerror', (err) => issues.push(err.stack));
    page.on('console', (msg) => {
      if (msg.type() === 'error') issues.push(msg.text());
    });
    await page.goto(html);
    await page.locator('#boot').waitFor({ state: 'hidden' });
    const info = await page.evaluate(() => ({
      offline: !navigator.onLine,
      client: navigator.userAgent.match(/(Edg|(?:Headless)?Chrome)\/\S+/g),
      exposed: '__lab' in window,
      workers: typeof Worker === 'function',
    }));
    console.log(restricted ? 'Workers and storage blocked' : 'Standard browser', info);
    assert.ok(info.offline && !info.exposed && info.workers !== restricted);
    assert.equal(await page.title(), '星壤 · XINGRANG');
    assert.equal(await page.locator('#worldName').innerText(), '苍屿');
    assert.equal(await page.locator('#undo').isDisabled(), true);
    const click = (selector) => page.locator(selector).click();
    const settled = () => page.waitForFunction(() => !document.querySelector('#photo').disabled);
    await click('[data-tool="impact"]');
    await page.mouse.click(711, 329);
    await page.waitForFunction(() => !document.querySelector('#compare').disabled);
    await click('#undo');
    await settled();
    assert.ok(await page.locator('#redo').isEnabled());
    await click('#archives');
    if (restricted) assert.ok(await page.locator('[data-store="1"]').isDisabled());
    await page.locator('#loadFile').setInputFiles(sample);
    await page.waitForFunction(() => document.querySelector('#worldName').textContent === '初海');
    await settled();
    assert.match(await page.locator('#statSea').innerText(), /87\.1/);
    assert.equal(await page.locator('[data-tool="rotate"]').getAttribute('aria-pressed'), 'true');
    await click('#archives');
    const event = page.waitForEvent('download');
    await click('#export');
    const file = await event;
    assert.match(file.suggestedFilename(), /\.xingrang$/);
    const saved = JSON.parse(await readFile(await file.path(), 'utf8'));
    assert.ok(saved.height === expected.height, 'saved island lost terrain data');
    assert.deepEqual(saved.env, expected.env);
    await page.keyboard.press('Escape');
    await page.reload();
    await page.locator('#boot').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#worldName').innerText(), restricted ? '苍屿' : '初海');
    await context.close();
    assert.deepEqual(issues, []);
    console.log('PASS offline launch, impact, undo, file import, exact height roundtrip and reload');
  }
} finally {
  await browser.close();
}
