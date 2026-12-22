import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

export type V3 = [number, number, number];

/** Collects primitives per material and merges them into a handful of meshes. */
export class Builder {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private keep: THREE.BufferGeometry[] = [];

  add(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: V3 = [0, 0, 0],
    rot: V3 = [0, 0, 0],
    scale: V3 = [1, 1, 1],
    keepOriginal = false,
  ): void {
    let g: THREE.BufferGeometry;
    if (geo.index) g = geo.toNonIndexed();
    else g = geo.clone();
    if (keepOriginal) this.keep.push(geo);
    else geo.dispose();
    _e.set(rot[0], rot[1], rot[2]);
    _q.setFromEuler(_e);
    _v.set(pos[0], pos[1], pos[2]);
    _s.set(scale[0], scale[1], scale[2]);
    _m.compose(_v, _q, _s);
    g.applyMatrix4(_m);
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    }
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    let arr = this.parts.get(mat);
    if (!arr) {
      arr = [];
      this.parts.set(mat, arr);
    }
    arr.push(g);
  }

  /** Rounded box helper */
  box(w: number, h: number, d: number, pos: V3, mat: THREE.Material, rot: V3 = [0, 0, 0], radius = 0.03): void {
    const r = Math.max(0.001, Math.min(radius, Math.min(w, h, d) * 0.48));
    this.add(new RoundedBoxGeometry(w, h, d, 2, r), mat, pos, rot);
  }

  /** Plain sharp box (cheap, for small dark details) */
  sharp(w: number, h: number, d: number, pos: V3, mat: THREE.Material, rot: V3 = [0, 0, 0]): void {
    this.add(new THREE.BoxGeometry(w, h, d), mat, pos, rot);
  }

  /** Cylinder aligned along the Y axis by default. */
  cyl(rTop: number, rBot: number, h: number, pos: V3, mat: THREE.Material, rot: V3 = [0, 0, 0], seg = 16, open = false): void {
    this.add(new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open), mat, pos, rot);
  }

  sphere(r: number, pos: V3, mat: THREE.Material, scale: V3 = [1, 1, 1], seg = 14): void {
    this.add(new THREE.SphereGeometry(r, seg, Math.max(6, Math.floor(seg * 0.7))), mat, pos, [0, 0, 0], scale);
  }

  /** Profile shape extruded along X, centred. Shape is given as [z, y] pairs in car space. */
  extrudeX(points: Array<[number, number]>, width: number, mat: THREE.Material, bevel = 0.05, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]): void {
    const shape = new THREE.Shape();
    // map car z -> shape -x so that rotating +90° about Y lands on car z
    shape.moveTo(-points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) shape.lineTo(-points[i][0], points[i][1]);
    shape.closePath();
    const depth = Math.max(0.01, width - bevel * 2);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 6,
      steps: 1,
    });
    // extrude along +Z -> rotate +90° about Y so +Z becomes +X, shape x=-z becomes car z
    // after rotation: shape x -> -Z? RotY(90): (x,y,z) -> (z, y, -x). shape x=-carZ => carZ = -x = z_after? Let's verify:
    // RotY(+90°) maps vector (x,y,z) to (z, y, -x). Point has (x=-zc, y, z=e) => result (e, y, zc). So extrude z in [0,depth] becomes car x, shape x becomes car z. 
    // Center the extrusion in X: shift -depth/2 - bevel... total width extends from -bevel to depth+bevel; center shift -depth/2.
    this.add(geo, mat, pos, [rot[0], rot[1] + Math.PI / 2, rot[2]], [1, 1, 1]);
    // adjust: we need x centering — handle by caller passing pos.x = -(depth/2) + ...; simpler: bake centering into positions via translate below
  }

  /** Shape extruded along X, centred using geometry.translate before rotation. */
  profileX(points: Array<[number, number]>, width: number, mat: THREE.Material, bevel = 0.05, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]): void {
    const shape = new THREE.Shape();
    shape.moveTo(-points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) shape.lineTo(-points[i][0], points[i][1]);
    shape.closePath();
    const depth = Math.max(0.01, width - bevel * 2);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 6,
      steps: 1,
    });
    // centre the solid (including bevel) along its extrusion axis
    geo.translate(0, 0, -(depth / 2));
    // rotate +90° about Y: (x,y,z) -> (z, y, -x); shape x = -carZ -> result carZ = -x = carZ ✓ ; z -> x
    this.add(geo, mat, pos, [rot[0], rot[1] + Math.PI / 2, rot[2]]);
  }

  /** A patch of glass: a thin box lying on the plane at pos with rotation rot. */
  panel(w: number, h: number, pos: V3, mat: THREE.Material, rot: V3 = [0, 0, 0], thick = 0.016): void {
    this.add(new THREE.BoxGeometry(w, h, thick), mat, pos, rot);
  }

  build(parent: THREE.Object3D, castShadow = true, receiveShadow = true): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    for (const [mat, geos] of this.parts) {
      if (geos.length === 0) continue;
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      for (const g of geos) g.dispose();
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.parts.clear();
    return meshes;
  }
}

/** Partial annulus (wheel arch flare) extruded along X. Angle in radians, 0 = +Z (forward). */
export function makeArchGeometry(innerR: number, outerR: number, width: number, startAngle: number, endAngle: number, segs = 18): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const x0 = -width / 2;
  const x1 = width / 2;
  // Profile in (z, y) plane: ring segment between angles measured from +Z axis going up over the top.
  // We sweep from startAngle to endAngle (0 = +Z horizontal, PI/2 = up, PI = -Z).
  for (let i = 0; i <= segs; i++) {
    const a = startAngle + ((endAngle - startAngle) * i) / segs;
    const cz = Math.cos(a);
    const cy = Math.sin(a);
    const pts: Array<[number, number, number]> = [
      [x0, cy * innerR, cz * innerR],
      [x1, cy * innerR, cz * innerR],
      [x1, cy * outerR, cz * outerR],
      [x0, cy * outerR, cz * outerR],
    ];
    for (const p of pts) pos.push(p[0], p[1], p[2]);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    // faces: inner(0-1), outer(2-3), front side(1-2), back side(3-0)
    const quad = (p0: number, p1: number) => {
      // p0,p1 indices within a ring slice
      idx.push(a + p0, b + p0, a + p1, a + p1, b + p0, b + p1);
      idx.push(a + p0, a + p1, b + p0, a + p1, b + p1, b + p0);
    };
    quad(0, 1);
    quad(2, 3);
    quad(1, 2);
    quad(3, 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
