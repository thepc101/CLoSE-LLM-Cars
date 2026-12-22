// Scripted playtest: title -> drive -> steer -> cockpit -> pause. Saves screenshots.
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/';
const out = process.argv[3] ?? 'screenshots';
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--enable-webgl', '--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const seen = new Set();
page.on('console', (m) => {
  const t = m.text();
  if (m.type() === 'error' || m.type() === 'warning' || t.startsWith('[16]')) {
    const key = t.slice(0, 220);
    if (!seen.has(key)) {
      seen.add(key);
      console.log('[console]', m.type(), key);
    }
  }
});
page.on('pageerror', (e) => console.log('[pageerror]', e.message, (e.stack ?? '').split('\n').slice(0, 4).join(' | ')));
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
await page.waitForTimeout(1600);
await page.screenshot({ path: `${out}/p1-title.png` });

const info = async (label) => {
  const r = await page.evaluate(() => {
    const g = window.__game;
    return {
      state: g.state,
      car: [g.car.pos.x.toFixed(1), g.car.pos.y.toFixed(1), g.car.pos.z.toFixed(1)],
      yaw: g.car.yaw.toFixed(2),
      vf: g.car.vf.toFixed(1),
      onRoad: g.car.onRoad,
      arcS: g.car.arcS.toFixed(0),
      roadY: g.road.frameAt(g.car.arcS).y.toFixed(1),
      region: g.currentRegion?.name,
      avgMs: g.frameAvgMs?.toFixed(1),
      fps: (1000 / g.frameAvgMs).toFixed(0),
      cam: g.camera.position.toArray().map((v) => v.toFixed(1)),
      tris: g.renderer.info.render.triangles,
      calls: g.renderer.info.render.calls,
    };
  });
  console.log(label, JSON.stringify(r));
};

await page.click('#btn-drive');
await page.waitForTimeout(400);
await info('after-drive');
await page.screenshot({ path: `${out}/p2-drive.png` });

// drive forward
await page.keyboard.down('KeyW');
await page.waitForTimeout(3200);
await info('after-W-3.2s');
await page.screenshot({ path: `${out}/p3-forward.png` });

// steer right
await page.keyboard.down('KeyD');
await page.waitForTimeout(1100);
await page.keyboard.up('KeyD');
await info('after-D');
await page.screenshot({ path: `${out}/p4-right.png` });

// steer left back
await page.keyboard.down('KeyA');
await page.waitForTimeout(700);
await page.keyboard.up('KeyA');
await page.keyboard.up('KeyW');
await page.waitForTimeout(300);

// reverse test: stop, then hold brake/reverse
await page.keyboard.down('KeyS');
await page.waitForTimeout(900);
await page.keyboard.up('KeyS');
await info('reverse-1');
await page.waitForTimeout(900);
await info('reverse-2');
await page.keyboard.up('KeyW');
await page.keyboard.down('KeyW');
await page.keyboard.down('KeyS');
await page.waitForTimeout(500);
await info('brake');
await page.keyboard.up('KeyS');
await page.waitForTimeout(1200);
await info('reverse-3');
await page.keyboard.up('KeyW');

// cockpit view
await page.keyboard.press('KeyC');
await page.keyboard.down('KeyW');
await page.waitForTimeout(1500);
await page.keyboard.up('KeyW');
await info('cockpit');
await page.screenshot({ path: `${out}/p5-cockpit.png` });

// pause
await page.keyboard.press('Escape');
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/p6-pause.png` });
await browser.close();
