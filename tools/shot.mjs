// Headless screenshot helper: node tools/shot.mjs <url> <outfile> [w] [h] [waitMs]
import { chromium } from 'playwright-core';

const url = process.argv[2];
const out = process.argv[3];
const w = Number(process.argv[4] ?? 1600);
const h = Number(process.argv[5] ?? 900);
const waitMs = Number(process.argv[6] ?? 900);

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--ignore-gpu-blocklist',
    '--enable-gpu',
    '--use-angle=d3d11',
    '--enable-webgl',
    '--disable-gpu-sandbox',
    '--enable-unsafe-swiftshader',
  ],
});
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
page.on('console', (m) => {
  const t = m.text();
  if (!t.includes('Download the React DevTools')) console.log('[console]', m.type(), t);
});
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
const t0 = Date.now();
await page.goto(url, { waitUntil: 'load' });
try {
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
} catch (e) {
  console.log('not ready:', e.message);
}
await page.waitForTimeout(waitMs);
try {
  const info = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    const gl = c.getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return { renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?', w: c.width, h: c.height };
  });
  console.log('GL', JSON.stringify(info), 'in', Date.now() - t0, 'ms');
} catch (e) {
  console.log('info failed', e.message);
}
await page.screenshot({ path: out });
await browser.close();
