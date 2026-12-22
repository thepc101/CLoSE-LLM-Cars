// Connected-component (island) analysis of a GLB mesh for finding stray blobs.
import fs from 'node:fs';
const f = process.argv[2];
const nodeName = process.argv[3] ?? 'body';
const buf = fs.readFileSync(f);
const jl = buf.readUInt32LE(12);
const json = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const bin = buf.slice(20 + jl + 8);
const read = (i) => {
  const a = json.accessors[i]; const bv = json.bufferViews[a.bufferView];
  const off = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type];
  const Arr = a.componentType === 5126 ? Float32Array : a.componentType === 5123 ? Uint16Array : a.componentType === 5121 ? Uint8Array : Uint32Array;
  return new Arr(bin.buffer, bin.byteOffset + off, a.count * comps);
};
for (const n of json.nodes) {
  if (n.name !== nodeName) continue;
  const p = json.meshes[n.mesh].primitives[0];
  const pos = read(p.attributes.POSITION);
  const uv = p.attributes.TEXCOORD_0 !== undefined ? read(p.attributes.TEXCOORD_0) : null;
  const idx = p.indices !== undefined ? read(p.indices) : null;
  const triCount = (idx ? idx.length : pos.length / 3) / 3;
  const keyOf = (vi) => `${Math.round(pos[vi * 3] * 200)},${Math.round(pos[vi * 3 + 1] * 200)},${Math.round(pos[vi * 3 + 2] * 200)}`;
  const parent = new Map();
  const find = (a) => { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent.set(a, b); };
  for (let t = 0; t < triCount; t++) {
    const v = [0, 1, 2].map((k) => keyOf(idx ? idx[t * 3 + k] : t * 3 + k));
    for (const k of v) if (!parent.has(k)) parent.set(k, k);
    union(v[0], v[1]); union(v[1], v[2]);
  }
  const isl = new Map();
  for (let t = 0; t < triCount; t++) {
    const vi0 = idx ? idx[t * 3] : t * 3;
    const r = find(keyOf(vi0));
    let o = isl.get(r);
    if (!o) { o = { tris: 0, min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9], cells: new Map() }; isl.set(r, o); }
    o.tris++;
    for (let k = 0; k < 3; k++) {
      const vi = idx ? idx[t * 3 + k] : t * 3 + k;
      for (let a = 0; a < 3; a++) { o.min[a] = Math.min(o.min[a], pos[vi * 3 + a]); o.max[a] = Math.max(o.max[a], pos[vi * 3 + a]); }
    }
    if (uv) { const c = `${Math.floor(uv[vi0 * 2] * 16)},${Math.floor(uv[vi0 * 2 + 1] * 16)}`; o.cells.set(c, (o.cells.get(c) ?? 0) + 1); }
  }
  console.log('islands:', isl.size);
  [...isl.values()].sort((a, b) => a.tris - b.tris).slice(0, 14).forEach((o) => console.log(`tris=${o.tris} min=[${o.min.map((v) => v.toFixed(2))}] max=[${o.max.map((v) => v.toFixed(2))}] cells=${[...o.cells.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => k + ':' + v).join(' ')}`));
}
