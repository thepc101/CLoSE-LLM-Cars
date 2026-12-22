import fs from 'node:fs';
import { chromium } from 'playwright-core';
// 1) cell averages from colormap.png via browser canvas
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
await page.goto('http://127.0.0.1:5173/favicon.svg');
const cells = await page.evaluate(async () => {
  const img = new Image();
  img.src = '/models/cars/Textures/colormap.png';
  await img.decode();
  const c = document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const out = [];
  for (let cy = 0; cy < 16; cy++) {
    const row = [];
    for (let cx = 0; cx < 16; cx++) {
      const d = g.getImageData(cx * 32 + 4, cy * 32 + 16, 24, 1).data;
      let r = 0, gg = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
      const n = d.length / 4;
      row.push([Math.round(r / n), Math.round(gg / n), Math.round(b / n)]);
    }
    out.push(row);
  }
  return out;
});
await browser.close();
for (let r = 0; r < 16; r++) console.log(String(r).padStart(2), cells[r].map((c, i) => `${i}:${c[0]},${c[1]},${c[2]}`).join(' '));
// 2) full UV histogram for the truck-flat body
const buf = fs.readFileSync('public/models/cars/truck-flat.glb');
const jl = buf.readUInt32LE(12);
const json = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const bin = buf.slice(20 + jl + 8);
const readAcc = (i) => { const a = json.accessors[i]; const bv = json.bufferViews[a.bufferView]; const off = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0); const Arr = a.componentType === 5126 ? Float32Array : a.componentType === 5123 ? Uint16Array : Uint8Array; return new Arr(bin.buffer, bin.byteOffset + off, a.count * (a.type === 'VEC2' ? 2 : 1)); };
for (const n of json.nodes) {
  if (n.name !== 'body') continue;
  const p = json.meshes[n.mesh].primitives[0];
  const uv = readAcc(p.attributes.TEXCOORD_0);
  const cells2 = new Map();
  for (let i = 0; i < uv.length; i += 2) { const k = `${Math.floor(uv[i] * 16)},${Math.floor(uv[i + 1] * 16)}`; cells2.set(k, (cells2.get(k) ?? 0) + 1); }
  console.log('body cells:', [...cells2.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' '));
}
