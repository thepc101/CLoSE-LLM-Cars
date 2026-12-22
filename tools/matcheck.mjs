import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist','--enable-gpu','--use-angle=d3d11','--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
page.on('console', (m) => { if (m.type() === 'error') console.log('[err]', m.text().slice(0, 300)); });
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
const r = await page.evaluate(() => {
  const g = window.__game; const out = { glass: 0, mats: new Set(), meshes: [] };
  g.car.model.root.traverse((o) => { if (o.isMesh) { out.meshes.push(o.name + ':' + o.material.type + ':' + (o.material.color ? o.material.color.getHexString() : '')); if (o.name === 'glass') out.glass++; } });
  out.meshes = out.meshes.slice(0, 12);
  return out;
});
console.log(JSON.stringify(r));
await browser.close();
