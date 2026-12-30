import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
export const url = pathToFileURL(resolve('星壤.html')).href + '?qa';
export async function launch(options = {}) {
  await mkdir('.qa', { recursive: true });
  const args = options.args || [];
  if (process.env.BROWSER === 'installed') return chromium.launch({ args });
  for (const channel of [process.env.BROWSER || 'chrome', 'msedge', null]) {
    try {
      return await chromium.launch({ ...(channel ? { channel } : {}), args });
    } catch (e) {
      if (!channel) throw e;
    }
  }
}
export const logs = [];
export async function enter(browser, width = 1440, height = 900, options = {}) {
  const context = await browser.newContext({ viewport: { width, height }, ...options });
  const p = await context.newPage();
  p.setDefaultTimeout(25000);
  p.on('pageerror', (e) => {
    logs.push(e.stack);
    console.error('ERROR', e.stack);
  });
  p.on('console', (m) => {
    if (m.type() === 'error') logs.push(m.text());
    if (m.type() !== 'debug') console.log('browser', m.text().slice(0, 1500));
  });
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) logs.push('network ' + r.url());
  });
  const then = Date.now();
  await p.goto(url);
  console.log('DOM', Date.now() - then, await p.locator('#bootText').textContent());
  await ready(p);
  console.log('ready', Date.now() - then);
  return p;
}
export async function ready(page) {
  await page.waitForFunction(
    () =>
      window.__lab?.state && !__lab.engine.busy && !__lab.locked && document.querySelector('#boot').hidden
  );
}
export const shot = (p, id) => p.screenshot({ path: '.qa/' + id + '.jpg', quality: 94 });
