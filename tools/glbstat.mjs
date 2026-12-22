// Inspect GLB scenes: per-material names, total triangle count, bounds (applying node transforms & scales)
import fs from 'node:fs';

function mat4Identity() { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
function trs(n) {
  let m = mat4Identity();
  if (n.matrix) return n.matrix;
  const t = n.translation ?? [0,0,0], r = n.rotation ?? [0,0,0,1], s = n.scale ?? [1,1,1];
  const [x,y,z,w] = r;
  const x2=x+x,y2=y+y,z2=z+z, xx=x*x2, xy=x*y2, xz=x*z2, yy=y*y2, yz=y*z2, zz=z*z2, wx=w*x2, wy=w*y2, wz=w*z2;
  const rm = [1-(yy+zz), xy+wz, xz-wy, 0, xy-wz, 1-(xx+zz), yz+wx, 0, xz+wy, yz-wx, 1-(xx+yy), 0, 0,0,0,1];
  const sm = [s[0],0,0,0, 0,s[1],0,0, 0,0,s[2],0, 0,0,0,1];
  const tm = [1,0,0,0, 0,1,0,0, 0,0,1,0, t[0],t[1],t[2],1];
  // glTF matrices are column-major; our mul expects column-major flat with translation in 12..14
  return mul(tm, mul(rm, sm));
}
for (const f of process.argv.slice(2)) {
  const buf = fs.readFileSync(f);
  const jl = buf.readUInt32LE(12);
  const json = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
  const nodes = json.nodes ?? [];
  const scene = json.scenes[json.scene ?? 0];
  const mats = new Map();
  let min = [1e9,1e9,1e9], max = [-1e9,-1e9,-1e9];
  let tris = 0;
  const walk = (ni, parent) => {
    const n = nodes[ni];
    const m = mul(parent, trs(n));
    if (n.mesh !== undefined) {
      for (const p of json.meshes[n.mesh].primitives) {
        const acc = json.accessors[p.attributes.POSITION];
        const idx = p.indices !== undefined ? json.accessors[p.indices].count / 3 : acc.count / 3;
        tris += idx;
        const matName = json.materials?.[p.material]?.name ?? '?';
        mats.set(matName, (mats.get(matName) ?? 0) + Math.round(idx));
        // transform 8 corners of aabb
        for (let c = 0; c < 8; c++) {
          const pt = [c & 1 ? acc.max[0] : acc.min[0], c & 2 ? acc.max[1] : acc.min[1], c & 4 ? acc.max[2] : acc.min[2]];
          const w = [m[0]*pt[0]+m[4]*pt[1]+m[8]*pt[2]+m[12], m[1]*pt[0]+m[5]*pt[1]+m[9]*pt[2]+m[13], m[2]*pt[0]+m[6]*pt[1]+m[10]*pt[2]+m[14]];
          for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], w[k]); max[k] = Math.max(max[k], w[k]); }
        }
      }
    }
    for (const ch of n.children ?? []) walk(ch, m);
  };
  for (const r of scene.nodes) walk(r, mat4Identity());
  console.log(`${f.split(/[\\/]/).pop().padEnd(26)} tris=${String(tris).padStart(5)} size=[${(max[0]-min[0]).toFixed(2)}, ${(max[1]-min[1]).toFixed(2)}, ${(max[2]-min[2]).toFixed(2)}] y=[${min[1].toFixed(2)}, ${max[1].toFixed(2)}] mats: ${[...mats.keys()].join(',')}`);
}
