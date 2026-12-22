import { chromium } from 'playwright-core';
const views = [
  ['v-golden', ''],
  ['v-snow', '?weather=snow&time=morning&seed=sakura-4821'],
  ['v-rain', '?weather=rain&time=golden&vehicle=yuki&paint=0'],
  ['v-night', '?time=night&weather=auto&vehicle=koma&paint=2&seed=umi-2048'],
  ['v-coast', '?time=morning&weather=clear&vehicle=yuki&paint=4&seed=umi-2048'],
];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 });
const errs = new Set();
page.on('console', (m) => { if (m.type() === 'error') { const t = m.text().slice(0, 180); if (!errs.has(t)) { errs.add(t); console.log('[err]', t); } } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
for (const [name, q] of views) {
  await page.goto('http://127.0.0.1:5173/' + q, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  } catch (e) { console.log(name, 'not ready'); continue; }
  await page.waitForTimeout(2600);
  const info = await page.evaluate(() => { const g = window.__game; return { seed: g.road.seed, biome: g.currentRegion?.biome, weather: g.weather.current.rain + '/' + g.weather.current.snow, fps: +(1000 / g.frameAvgMs).toFixed(0), tris: 0 }; });
  console.log(name, JSON.stringify(info));
  await page.screenshot({ path: `screenshots/${name}.png` });
}
await browser.close();
