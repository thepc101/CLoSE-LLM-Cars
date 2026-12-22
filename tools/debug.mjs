// Debug: open the game, inspect state, take screenshots from custom angles.
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--enable-webgl', '--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
page.on('console', (m) => {
  const t = m.text();
  if (m.type() === 'error' || m.type() === 'warning' || t.startsWith('[16]') || t.startsWith('[dbg]')) console.log('[console]', m.type(), t.slice(0, 600));
});
page.on('pageerror', (e) => console.log('[pageerror]', e.message, e.stack?.split('\n').slice(0, 3).join(' | ')));
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
await page.waitForTimeout(1200);

const info = await page.evaluate(() => {
  const g = window.__game;
  const c = g.camera;
  return {
    state: g.state,
    car: { x: g.car.pos.x.toFixed(1), y: g.car.pos.y.toFixed(1), z: g.car.pos.z.toFixed(1), yaw: g.car.yaw.toFixed(2) },
    cam: { x: c.position.x.toFixed(1), y: c.position.y.toFixed(1), z: c.position.z.toFixed(1) },
    groundAtCam: g.road.groundAt(c.position.x, c.position.z).y.toFixed(1),
    regions: g.road.regions.slice(0, 4).map((r) => `${r.biome}:${r.name}(${r.startS}-${r.endS}) lm=${r.landmark} w=${r.weather}`),
    sceneChildren: g.scene.children.length,
    drawCalls: g.renderer.info.render.calls,
    tris: g.renderer.info.render.triangles,
    lights: g.sky.sunLight.intensity,
    fps: g.frameAvgMs,
  };
});
console.log('DBG', JSON.stringify(info, null, 1));
await page.screenshot({ path: process.argv[3] ?? 'screenshots/dbg-title.png' });
await browser.close();
