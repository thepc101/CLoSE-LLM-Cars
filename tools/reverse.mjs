import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errs.push(e.message));
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
await page.waitForTimeout(800);
await page.click('#btn-drive');
await page.waitForTimeout(300);
const st = async (tag) => {
  const r = await page.evaluate(() => { const g = window.__game; return { vf: +g.car.vf.toFixed(2), gear: g.car.status().gear, y: +g.car.pos.y.toFixed(2), onRoad: g.car.onRoad, arcS: +g.car.arcS.toFixed(0), fps: +(1000 / g.frameAvgMs).toFixed(0) }; });
  console.log(tag, JSON.stringify(r));
};
await st('start');
await page.keyboard.down('KeyS');
await page.waitForTimeout(1500);
await st('after-S-1.5s');
await page.waitForTimeout(1500);
await st('after-S-3s');
await page.keyboard.up('KeyS');
// forward jitter probe
await page.keyboard.down('KeyW');
await page.waitForTimeout(2500);
const jit = await page.evaluate(async () => {
  const g = window.__game;
  const ys = [];
  for (let i = 0; i < 60; i++) { ys.push(g.camera.position.y); await new Promise((r) => requestAnimationFrame(r)); }
  let d = 0; for (let i = 1; i < ys.length; i++) d = Math.max(d, Math.abs(ys[i] - ys[i - 1]));
  let dd = 0; for (let i = 2; i < ys.length; i++) dd = Math.max(dd, Math.abs(ys[i] - 2 * ys[i - 1] + ys[i - 2]));
  return { camYRange: +(Math.max(...ys) - Math.min(...ys)).toFixed(3), maxStep: +d.toFixed(3), maxAccel: +dd.toFixed(3), fps: +(1000 / g.frameAvgMs).toFixed(0) };
});
console.log('jitter', JSON.stringify(jit));
await page.screenshot({ path: 'screenshots/reverse-forward.png' });
await page.keyboard.up('KeyW');
if (errs.length) console.log('ERRORS', errs.slice(0, 5));
await browser.close();
