import fs from "node:fs";
const colors = {}; // fill from palette.mjs output? compute from PNG via chrome quickly is slow; paste table minimal for candidate cells
const buf = fs.readFileSync("public/models/cars/van.glb");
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
  const cells = new Map();
  for (let t = 0; t < tris; t++) {
    const vi = [0,1,2].map((k) => idx ? idx[t*3+k] : t*3+k);
    const x = vi.reduce((s,v)=>s+pos[v*3],0)/3, y = vi.reduce((s,v)=>s+pos[v*3+1],0)/3, z = vi.reduce((s,v)=>s+pos[v*3+2],0)/3;
    const u = vi.reduce((s,v)=>s+uv[v*2],0)/3, vv = vi.reduce((s,v)=>s+uv[v*2+1],0)/3;
    const key = `${Math.floor(u*16)},${Math.floor(vv*16)}`;
    const o = cells.get(key) || { n: 0, y: 0, z: 0 };
    o.n++; o.y += y; o.z += z; cells.set(key, o);
  }
  console.log([...cells.entries()].sort((a,b)=>b[1].n-a[1].n).slice(0,14).map(([k,o]) => `${k}:n=${o.n} y=${(o.y/o.n).toFixed(2)} z=${(o.z/o.n).toFixed(2)}`).join("\n"));
}
