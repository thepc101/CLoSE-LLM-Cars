import { chromium } from "playwright-core";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist","--enable-gpu","--use-angle=d3d11","--enable-webgl"] });
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "load" });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
const r = await page.evaluate(() => {
  const g = window.__game; const out = [];
  g.car.model.root.updateWorldMatrix(true, true);
  const box = new (g.car.model.root.position.constructor)();
  g.car.model.root.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry; if (!geo) return;
    const pos = geo.getAttribute("position"); const uv = geo.getAttribute("uv"); const idx = geo.getIndex(); const nor = geo.getAttribute("normal");
    if (!uv || !pos) return;
    const n = (idx ? idx.count : pos.count) / 3;
    const cells = new Map();
    // use local car-space: convert to car root local by ignoring root transform: find mesh world matrix relative to root
    const m = o.matrixWorld.clone(); // world; we just check world y relative to car.pos.y & distance behind car
    const car = g.car;
    for (let t = 0; t < n; t++) {
      const i0 = idx ? idx.getX(t*3) : t*3, i1 = idx ? idx.getX(t*3+1) : t*3+1, i2 = idx ? idx.getX(t*3+2) : t*3+2;
      // rear-facing normal test in world
      const nx = nor.getX(i0)+nor.getX(i1)+nor.getX(i2), ny = nor.getY(i0)+nor.getY(i1)+nor.getY(i2), nz = nor.getZ(i0)+nor.getZ(i1)+nor.getZ(i2);
      const l = Math.hypot(nx, ny, nz) || 1;
      // world forward of car
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
      const facing = (nx*fx + nz*fz)/l; // local +Z forward: world direction of normal = rotate by yaw
      // position in world
      const wx = (pos.getX(i0)+pos.getX(i1)+pos.getX(i2))/3, wy = (pos.getY(i0)+pos.getY(i1)+pos.getY(i2))/3, wz = (pos.getZ(i0)+pos.getZ(i1)+pos.getZ(i2))/3;
      const v = new (car.pos.constructor)(wx, wy, wz).applyMatrix4(m);
      const relX = (v.x - car.pos.x)*(-Math.cos(car.yaw)) + (v.z - car.pos.z)*(Math.sin(car.yaw)); // right negative? just lateral
      const relZ = (v.x - car.pos.x)*fx + (v.z - car.pos.z)*fz;
      if (facing < -0.75 && relZ < -1.4 && v.y - car.pos.y > 1.25 && Math.abs(relX) < 0.6) {
        const u = (uv.getX(i0)+uv.getX(i1)+uv.getX(i2))/3, vv = (uv.getY(i0)+uv.getY(i1)+uv.getY(i2))/3;
        const key = o.name + "|" + Math.floor(u*16) + "," + Math.floor(vv*16) + "|" + (o.material.map ? "map" : o.material.color.getHexString());
        cells.set(key, (cells.get(key) ?? 0) + 1);
      }
    }
    if (cells.size) out.push([...cells.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5).join(" ; "));
  });
  return out;
});
console.log(r.join("\n"));
await browser.close();
