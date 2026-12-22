import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(process.argv[2] ?? 'http://127.0.0.1:5173/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
await page.waitForTimeout(500);
const r = await page.evaluate(() => {
  const g = window.__game;
  const c = g.cam ?? g.camera;
  const samples = g.road.samples.slice(0, 6).map((s) => ({ s: s.s.toFixed(0), x: s.x.toFixed(1), y: s.y.toFixed(1), z: s.z.toFixed(1), k: s.k.toFixed(3), surf: s.surf }));
  const cam = g.camera.position;
  const h1 = g.road.nearest(cam.x, cam.z, 9);
  const f14 = g.road.frameAt(14);
  return {
    samples,
    carPos: [g.car.pos.x.toFixed(1), g.car.pos.y.toFixed(1), g.car.pos.z.toFixed(1)],
    cam: [cam.x.toFixed(1), cam.y.toFixed(1), cam.z.toFixed(1)],
    camNearest: h1 ? { dist: h1.dist.toFixed(2), y: h1.y.toFixed(1), idx: h1.index } : null,
    camRaw: g.terrain.rawHeight(cam.x, cam.z).toFixed(1),
    camHeight: g.terrain.height(cam.x, cam.z).toFixed(1),
    f14: { x: f14.x.toFixed(1), y: f14.y.toFixed(1), z: f14.z.toFixed(1) },
    carGroundAt: g.road.groundAt(g.car.pos.x, g.car.pos.z),
    startX: g.road.samples[0].x,
    trees: Object.entries(g.scenery.pools).filter(([k]) => k.startsWith('tree_')).map(([k, p]) => k + ':' + p.count).join(' '),
    roadChunks: g.scenery.roadChunks.size,
    scatter: g.scenery.scatterChunks.size,
    land: g.scenery.landmarks.map((l) => `${l.label}@${l.s.toFixed(0)}`),
  };
});
console.log(JSON.stringify(r, null, 1).slice(0, 3500));
await browser.close();
