import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(process.argv[2] ?? 'http://127.0.0.1:5173/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
await page.waitForTimeout(600);
const r = await page.evaluate(() => {
  const g = window.__game;
  const out = { mats: [], meshes: [], interiorKids: 0 };
  const model = g.car.model;
  model.root.traverse((o) => {
    if (o.isMesh) {
      const m = o.material;
      if (out.mats.length < 8) out.mats.push(`${o.name}: side=${m.side} type=${m.type} color=${m.color?.getHexString()} map=${!!m.map} transparent=${m.transparent} depthWrite=${m.depthWrite}`);
      if (out.meshes.length < 14) out.meshes.push(`${o.name} parent=${o.parent?.name} pos=${o.position.toArray().map((v) => +v.toFixed(2))}`);
    }
  });
  out.interiorKids = model.interior.children.length;
  out.dims = model.dims;
  out.specInterior = model.spec.interior;
  return out;
});
console.log(JSON.stringify(r, null, 1));
await browser.close();
