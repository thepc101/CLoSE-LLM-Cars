import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF>>();

export function loadGLB(url: string): Promise<GLTF> {
  let p = cache.get(url);
  if (!p) {
    p = loader.loadAsync(url);
    cache.set(url, p);
  }
  return p;
}

export interface Bounds {
  min: THREE.Vector3;
  max: THREE.Vector3;
  size: THREE.Vector3;
  center: THREE.Vector3;
}

/** World-space bounding box of a loaded glTF scene. */
export function sceneBounds(scene: THREE.Object3D): Bounds {
  scene.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  return { min: box.min, max: box.max, size, center };
}

export interface BakeOptions {
  /** scale factor applied to the model (uniform or per axis) */
  scale?: number | [number, number, number];
  /** height (in final units) the model is scaled to; overrides uniform scale */
  targetHeight?: number;
  /** flatten the base to y = 0 (models are often centered on origin) */
  ground?: boolean;
  /** recolor hook: return a colour for a given material name and vertex height fraction */
  recolor?: (matName: string, base: THREE.Color, yFrac: number) => THREE.Color;
  /** wind sway strength for the top of the model (0 disables) */
  sway?: number;
  /** extra rotation around Y in radians before baking */
  rotateY?: number;
  /** uniform colour multiplier (brightness / saturation tweaks) */
  tint?: THREE.Color;
}

export interface BakedModel {
  geo: THREE.BufferGeometry;
  bounds: Bounds;
}

/**
 * Convert any loaded glTF scene into one vertex-coloured geometry for the Kaido
 * structure material (position / normal / color / aGlow / aSway).
 * Materials are replaced by their base colours, so everything shares one shader.
 */
export function bakeModel(root: THREE.Object3D, opts: BakeOptions = {}): BakedModel {
  root.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  let sc: [number, number, number];
  if (opts.targetHeight) {
    const s = opts.targetHeight / Math.max(1e-5, size.y);
    sc = [s, s, s];
  } else if (Array.isArray(opts.scale)) sc = opts.scale;
  else {
    const s = opts.scale ?? 1;
    sc = [s, s, s];
  }

  // pre-transform matrix: scale about the bottom centre, rotate, drop to ground
  const center = new THREE.Vector3();
  box.getCenter(center);
  const pre = new THREE.Matrix4();
  const rot = new THREE.Matrix4().makeRotationY(opts.rotateY ?? 0);
  const scl = new THREE.Matrix4().makeScale(sc[0], sc[1], sc[2]);
  // translate so that model base sits at origin in XZ centre and ground at y=0
  const baseY = opts.ground === false ? 0 : box.min.y;
  const off = new THREE.Matrix4().makeTranslation(-center.x, -baseY, -center.z);
  pre.multiply(rot).multiply(scl).multiply(off);

  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const glow: number[] = [];
  const sway: number[] = [];
  const tmpV = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  const c = new THREE.Color();

  // final height for sway/yFrac (pre-transform bounds)
  const finalH = size.y * sc[1];

  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const g0 = mesh.geometry as THREE.BufferGeometry;
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    const m = new THREE.Matrix4().multiplyMatrices(pre, mesh.matrixWorld);
    nm.getNormalMatrix(m);
    const pa = g.attributes.position as THREE.BufferAttribute;
    const na = g.attributes.normal as THREE.BufferAttribute | undefined;
    const matName = mat?.name ?? '';
    const base = mat?.color ? c.copy(mat.color) : c.setRGB(0.8, 0.8, 0.8);
    // store base colour components (copy because c is reused)
    const br = base.r;
    const bg = base.g;
    const bb = base.b;
    for (let i = 0; i < pa.count; i++) {
      tmpV.set(pa.getX(i), pa.getY(i), pa.getZ(i)).applyMatrix4(m);
      pos.push(tmpV.x, tmpV.y, tmpV.z);
      if (na) {
        tmpN.set(na.getX(i), na.getY(i), na.getZ(i)).applyMatrix3(nm).normalize();
        nor.push(tmpN.x, tmpN.y, tmpN.z);
      } else nor.push(0, 1, 0);
      const yF = finalH > 1e-5 ? Math.min(1, Math.max(0, tmpV.y / finalH)) : 0;
      if (opts.recolor) {
        const rc = opts.recolor(matName, _base.setRGB(br, bg, bb), yF);
        col.push(rc.r, rc.g, rc.b);
      } else if (opts.tint) {
        col.push(br * opts.tint.r, bg * opts.tint.g, bb * opts.tint.b);
      } else col.push(br, bg, bb);
      glow.push(mat?.emissive && (mat.emissive.r + mat.emissive.g + mat.emissive.b) > 0.05 ? 2.0 : 0);
      const sw = opts.sway ? opts.sway * Math.pow(yF, 1.6) : 0;
      sway.push(sw);
    }
    g.dispose();
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(glow, 1));
  geo.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const b = geo.boundingBox!;
  const nb: Bounds = {
    min: b.min.clone(),
    max: b.max.clone(),
    size: new THREE.Vector3().subVectors(b.max, b.min),
    center: new THREE.Vector3().addVectors(b.min, b.max).multiplyScalar(0.5),
  };
  return { geo, bounds: nb };
}

const _base = new THREE.Color();

/** Merge several baked geometries (e.g. grass clumps) into one. */
export function mergeVC(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(geos, false);
  if (!merged) throw new Error('mergeVC failed');
  for (const g of geos) g.dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
