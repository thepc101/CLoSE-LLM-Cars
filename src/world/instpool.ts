import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

interface BackRef {
  list: number[];
  pos: number;
}

/** A global instanced mesh pool with swap-remove support (for streamed chunks). */
export class InstPool {
  readonly mesh: THREE.InstancedMesh;
  count = 0;
  readonly capacity: number;
  private backref: Array<BackRef | null>;
  private colAttr: THREE.InstancedBufferAttribute;
  private matAttr: THREE.InstancedBufferAttribute;

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, capacity: number, castShadow = true, receiveShadow = true) {
    this.capacity = capacity;
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = receiveShadow;
    this.mesh.matrixAutoUpdate = false;
    const mats = new Float32Array(capacity * 16);
    const cols = new Float32Array(capacity * 3);
    cols.fill(1);
    this.matAttr = new THREE.InstancedBufferAttribute(mats, 16);
    this.matAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.InstancedBufferAttribute(cols, 3);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceMatrix = this.matAttr;
    this.mesh.instanceColor = this.colAttr;
    this.backref = new Array(capacity).fill(null);
  }

  /** Add one instance, registering it in `list`. Returns index or -1 if full. */
  add(
    list: number[],
    px: number,
    py: number,
    pz: number,
    ry = 0,
    sx = 1,
    sy = sx,
    sz = sx,
    tiltX = 0,
    tiltZ = 0,
    cr = 1,
    cg = 1,
    cb = 1,
  ): number {
    if (this.count >= this.capacity) return -1;
    const idx = this.count++;
    _e.set(tiltX, ry, tiltZ, 'YXZ');
    _q.setFromEuler(_e);
    _p.set(px, py, pz);
    _s.set(sx, sy, sz);
    _m.compose(_p, _q, _s);
    this.matAttr.set(_m.elements, idx * 16);
    // slight color variation multiplies the baked vertex colours
    this.colAttr.setXYZ(idx, cr, cg, cb);
    this.matAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.mesh.count = this.count;
    this.backref[idx] = { list, pos: list.length };
    list.push(idx);
    return idx;
  }

  private copySlot(from: number, to: number): void {
    const m = this.matAttr.array as Float32Array;
    const src = from * 16;
    const dst = to * 16;
    for (let i = 0; i < 16; i++) m[dst + i] = m[src + i];
    const c = this.colAttr.array as Float32Array;
    c[to * 3] = c[from * 3];
    c[to * 3 + 1] = c[from * 3 + 1];
    c[to * 3 + 2] = c[from * 3 + 2];
  }

  private removeAt(idx: number): void {
    const last = this.count - 1;
    if (last < 0) return;
    if (idx !== last) {
      this.copySlot(last, idx);
      const br = this.backref[last];
      this.backref[idx] = br;
      if (br) {
        // the swapped element inherited the removed slot
        br.list[br.pos] = idx;
      }
    }
    this.backref[last] = null;
    this.count = last;
    this.mesh.count = this.count;
    this.matAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  /** Remove every instance registered in `list`. */
  removeList(list: number[]): void {
    while (list.length > 0) {
      const idx = list[list.length - 1];
      // detach backref first so removeAt won't write past the popped slot
      this.backref[idx] = null;
      list.pop();
      if (idx < this.count) this.removeAt(idx);
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
  }
}

/** A bag of instance indices per pool, owned by one chunk / feature. */
export class InstanceBag {
  readonly lists = new Map<InstPool, number[]>();
  list(pool: InstPool): number[] {
    let l = this.lists.get(pool);
    if (!l) {
      l = [];
      this.lists.set(pool, l);
    }
    return l;
  }
  removeAll(): void {
    for (const [pool, list] of this.lists) pool.removeList(list);
    this.lists.clear();
  }
}

export function tintColor(rng: () => number, amt = 0.08): THREE.Color {
  const v = 1 + (rng() - 0.5) * 2 * amt;
  const h = 1 + (rng() - 0.5) * amt * 1.2;
  return _c.setRGB(v * h, v, v * (2 - h)).clone();
}
