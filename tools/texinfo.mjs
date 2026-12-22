import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
await page.goto('http://127.0.0.1:5173/favicon.svg');
const cells = await page.evaluate(async () => {
  const img = new Image();
  img.src = '/models/cars/Textures/colormap.png';
  await img.decode();
  return { w: img.width, h: img.height };
});
console.log(cells);
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
const r = await page.evaluate(async () => {
  const g = window.__game;
  const model = g.car.model;
  const tex = model.mats.paint.map;
  const src = tex.image;
  let texInfo = null;
  try {
    const c2 = document.createElement('canvas');
    c2.width = src.width; c2.height = src.height;
    const gg = c2.getContext('2d');
    gg.drawImage(src, 0, 0);
    const samp = (cx, cy) => Array.from(gg.getImageData(cx * 32 + 16, cy * 32 + 16, 1, 1).data).slice(0, 3);
    texInfo = { w: src.width, h: src.height, flipY: tex.flipY, cell_7_10: samp(7, 10), cell_13_10: samp(13, 10), cell_5_10: samp(5, 10), cell_7_6: samp(7, 6) };
  } catch (e) { texInfo = String(e); }
  return { pick: g.car.specId, texInfo, wheels: model.wheels.length, dims: model.dims };
});
console.log(JSON.stringify(r));
await browser.close();
