import fs from "node:fs";
for (const f of ["van", "truck-flat"]) {
  const buf = fs.readFileSync(`public/models/cars/${f}.glb`);
  const jl = buf.readUInt32LE(12);
  const json = JSON.parse(buf.slice(20, 20 + jl).toString("utf8"));
  const bin = buf.slice(20 + jl + 8);
  const read = (i) => { const a = json.accessors[i]; const bv = json.bufferViews[a.bufferView]; const off = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0); const comps = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type]; const Arr = a.componentType === 5126 ? Float32Array : a.componentType === 5123 ? Uint16Array : Uint8Array; return new Arr(bin.buffer, bin.byteOffset + off, a.count * comps); };
  for (const n of json.nodes) {
    if (n.name !== "body") continue;
    const p = json.meshes[n.mesh].primitives[0];
    const pos = read(p.attributes.POSITION), uv = read(p.attributes.TEXCOORD_0);
    const idx = p.indices !== undefined ? read(p.indices) : null;
    const tris = (idx ? idx.length : pos.length / 3) / 3;
    // find tris with uv cell 13,10 (paint) in rear-bottom center region
    let mn = [9, 9, 9], mx = [-9, -9, -9], count = 0; const xs = new Set();
    for (let t = 0; t < tris; t++) {
      const vi = [0, 1, 2].map((k) => idx ? idx[t * 3 + k] : t * 3 + k);
      const cx = vi.reduce((s, v) => s + pos[v * 3], 0) / 3, cy = vi.reduce((s, v) => s + pos[v * 3 + 1], 0) / 3, cz = vi.reduce((s, v) => s + pos[v * 3 + 2], 0) / 3;
      const u = vi.reduce((s, v) => s + uv[v * 2], 0) / 3, vv = vi.reduce((s, v) => s + uv[v * 2 + 1], 0) / 3;
      const cellx = Math.floor(u * 16), celly = Math.floor(vv * 16);
      if (Math.abs(cx) < 0.3 && cz < -1.1 && cy < 0.35) {
        if (cellx === 13) { count++; for (let a = 0; a < 3; a++) { const vals = vi.map((v) => pos[v * 3 + a]); mn[a] = Math.min(mn[a], ...vals); mx[a] = Math.max(mx[a], ...vals); } }
      }
    }
    console.log(f, "paint tris rear-bottom:", count, "min", mn.map((v) => +v.toFixed(2)), "max", mx.map((v) => +v.toFixed(2)));
  }
}
