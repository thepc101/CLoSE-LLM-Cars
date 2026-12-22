import fs from 'node:fs';
for (const f of process.argv.slice(2)) {
  const buf = fs.readFileSync(f);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  const posAcc = new Set();
  for (const m of json.meshes ?? []) for (const p of m.primitives) posAcc.add(p.attributes.POSITION);
  let min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (const i of posAcc) {
    const a = json.accessors[i];
    if (a.min) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], a.min[k]); max[k] = Math.max(max[k], a.max[k]); }
  }
  console.log('==', f.split(/[\\/]/).pop(), 'meshes', json.meshes?.length, 'nodes', json.nodes?.length, 'mats', json.materials?.length, 'imgs', json.images?.length, 'anims', json.animations?.length);
  console.log('  bounds', min.map((v) => +v.toFixed(2)), max.map((v) => +v.toFixed(2)));
  console.log('  nodes:', (json.nodes ?? []).map((n) => n.name + (n.translation ? ' t=' + n.translation.map((v) => +v.toFixed(2)) : '') + (n.scale ? ' s=' + n.scale.map((v) => +v.toFixed(2)) : '') + (n.mesh !== undefined ? ' m' + n.mesh : '')).join(' | ').slice(0, 500));
  console.log('  mats:', (json.materials ?? []).map((m) => `${m.name}${m.pbrMetallicRoughness?.baseColorFactor ? ' c=' + m.pbrMetallicRoughness.baseColorFactor.map((v) => +v.toFixed(2)) : ''}${m.pbrMetallicRoughness?.baseColorTexture ? ' tex' : ''}`).join(' | '));
  console.log('  meshes:', (json.meshes ?? []).map((m) => `${m.name}(${m.primitives.length})`).join(' | ').slice(0, 400));
}
