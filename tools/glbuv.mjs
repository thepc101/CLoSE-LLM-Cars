// Histogram of colormap palette cells used by each mesh node in a GLB.
import fs from 'node:fs';
const f = process.argv[2];
const buf = fs.readFileSync(f);
const jl = buf.readUInt32LE(12);
const json = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const binStart = 20 + jl + 8;
const bin = buf.slice(binStart);
function readAcc(i) {
  const a = json.accessors[i];
  const bv = json.bufferViews[a.bufferView];
  const off = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const Arr = a.componentType === 5126 ? Float32Array : a.componentType === 5123 ? Uint16Array : a.componentType === 5121 ? Uint8Array : Uint32Array;
  return new Arr(bin.buffer, bin.byteOffset + off, a.count * comps);
}
for (const n of json.nodes ?? []) {
  if (n.mesh === undefined) continue;
  const cells = new Map();
  for (const p of json.meshes[n.mesh].primitives) {
    if (p.attributes.TEXCOORD_0 === undefined) continue;
    const uv = readAcc(p.attributes.TEXCOORD_0);
    for (let i = 0; i < uv.length; i += 2) {
      const x = Math.floor(uv[i] * 16) % 16;
      const y = Math.floor(uv[i + 1] * 16) % 16;
      const key = `${x},${y}`;
      cells.set(key, (cells.get(key) ?? 0) + 1);
    }
  }
  console.log(n.name.padEnd(20), [...cells.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k}:${v}`).join(' '));
}
