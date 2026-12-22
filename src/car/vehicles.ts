import * as THREE from 'three';
import { loadGLB, sceneBounds } from '../assets/glb.ts';
import { makeCluster, makePlateTexture, type Cluster } from './textures.ts';
import { Builder, type V3 } from './builder.ts';

export type VehicleId = 'taro' | 'koma' | 'yuki';

export interface InteriorSpec {
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  dashZ: number;
  beltY: number;
  roofY: number;
  cabHalfW: number;
  wheelY: number;
  wheelZ: number;
  seatZ: number;
}

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  jp: string;
  tagline: string;
  /** glb file in /models/cars */
  file: string;
  /** world scale applied to the source model */
  scale: number;
  /** palette column that paints the body (rows 4-7 in Kenney's colormap) */
  paintCol: number;
  /** palette columns used for window glass (rows 8-11) */
  winCols: number[];
  colors: { name: string; hex: string }[];
  stats: { power: number; grip: number; speed: number; comfort: number };
  physics: { maxSpeed: number; accel: number; grip: number; brake: number };
  interior: InteriorSpec;
}

export const VEHICLES: Record<VehicleId, VehicleSpec> = {
  koma: {
    id: 'koma',
    name: 'Koma',
    jp: '駒',
    tagline: 'Compact two-door trail runner',
    file: 'suv',
    scale: 1.5,
    paintCol: 7,
    winCols: [7],
    colors: [
      { name: 'Cream', hex: '#efe2c4' },
      { name: 'Sky', hex: '#7fb3cc' },
      { name: 'Coral', hex: '#e56a4c' },
      { name: 'Sage', hex: '#8ea37c' },
      { name: 'Butter', hex: '#e9c65c' },
      { name: 'Ink', hex: '#3a4356' },
    ],
    stats: { power: 0.58, grip: 0.86, speed: 0.56, comfort: 0.62 },
    physics: { maxSpeed: 26, accel: 4.4, grip: 1.1, brake: 12 },
    interior: { eyeX: 0.31, eyeY: 1.58, eyeZ: -0.2, dashZ: 0.6, beltY: 1.12, roofY: 1.88, cabHalfW: 0.74, wheelY: 1.38, wheelZ: 0.22, seatZ: -0.18 },
  },
  taro: {
    id: 'taro',
    name: 'Taro',
    jp: '太郎',
    tagline: 'Boxy retro hatchback',
    file: 'van',
    scale: 1.55,
    paintCol: 15,
    winCols: [7, 13],
    colors: [
      { name: 'Sunset', hex: '#df6f3c' },
      { name: 'Cream', hex: '#eee1c0' },
      { name: 'Forest', hex: '#4d7a5d' },
      { name: 'Sea', hex: '#4e8d99' },
      { name: 'Crimson', hex: '#b8453d' },
      { name: 'Sand', hex: '#d6bb8c' },
    ],
    stats: { power: 0.8, grip: 0.74, speed: 0.72, comfort: 0.68 },
    physics: { maxSpeed: 31, accel: 4.7, grip: 1.0, brake: 12 },
    interior: { eyeX: 0.33, eyeY: 1.68, eyeZ: -0.2, dashZ: 0.72, beltY: 1.22, roofY: 2.02, cabHalfW: 0.78, wheelY: 1.46, wheelZ: 0.3, seatZ: -0.18 },
  },
  yuki: {
    id: 'yuki',
    name: 'Yuki',
    jp: '雪',
    tagline: 'Long wheelbase overland wagon',
    file: 'suv-luxury',
    scale: 1.58,
    paintCol: 9,
    winCols: [7],
    colors: [
      { name: 'Forest', hex: '#3f6b58' },
      { name: 'Sand', hex: '#d7c199' },
      { name: 'Burgundy', hex: '#8c4048' },
      { name: 'Ivory', hex: '#ece6d6' },
      { name: 'Ocean', hex: '#466c8c' },
      { name: 'Ember', hex: '#d9773f' },
    ],
    stats: { power: 0.74, grip: 0.7, speed: 0.76, comfort: 0.9 },
    physics: { maxSpeed: 33, accel: 4.6, grip: 0.96, brake: 12 },
    interior: { eyeX: 0.34, eyeY: 1.76, eyeZ: -0.18, dashZ: 0.8, beltY: 1.28, roofY: 2.1, cabHalfW: 0.82, wheelY: 1.54, wheelZ: 0.34, seatZ: -0.14 },
  },
};

export const VEHICLE_ORDER: VehicleId[] = ['koma', 'taro', 'yuki'];

export interface VehicleMaterials {
  paint: THREE.MeshStandardMaterial;
  lamp: THREE.MeshStandardMaterial;
  tail: THREE.MeshStandardMaterial;
  brake: THREE.MeshStandardMaterial;
  indicator: THREE.MeshStandardMaterial;
  reverse: THREE.MeshStandardMaterial;
  intDark: THREE.MeshStandardMaterial;
  intTan: THREE.MeshStandardMaterial;
  intLight: THREE.MeshStandardMaterial;
  intAccent: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  plate: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  radio: THREE.MeshStandardMaterial;
  cluster: THREE.MeshBasicMaterial;
}

export interface WheelRef {
  steer: THREE.Object3D;
  spin: THREE.Object3D;
  front: boolean;
  side: number;
}

export interface VehicleDims {
  wheelbase: number;
  wheelR: number;
  halfW: number;
  length: number;
  height: number;
  frontZ: number;
  rearZ: number;
}

export interface VehicleModel {
  spec: VehicleSpec;
  root: THREE.Group;
  body: THREE.Group;
  interior: THREE.Group;
  wheels: WheelRef[];
  steering: THREE.Group;
  mats: VehicleMaterials;
  cluster: Cluster;
  headlightPos: V3;
  tailPos: V3;
  dims: VehicleDims;
  dispose(): void;
}

// ── assets ───────────────────────────────────────────────────────────────────

interface CarAsset {
  gltf: Awaited<ReturnType<typeof loadGLB>>;
  center: THREE.Vector3;
  minY: number;
  size: THREE.Vector3;
  frontZ: number;
  rearZ: number;
  wheelR: number;
}

const assets: Partial<Record<VehicleId, CarAsset>> = {};
let paletteImg: HTMLImageElement | null = null;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('image failed: ' + src));
    img.src = src;
  });
}

/** Find the cab from the body mesh silhouette (highest z-span) and fit an interior to it. */
function fitInterior(gltf: Awaited<ReturnType<typeof loadGLB>>, center: THREE.Vector3, minY: number, size: THREE.Vector3, s: number): InteriorSpec {
  const body = gltf.scene.getObjectByName('body');
  const rawBins = 48;
  const top = new Array<number>(rawBins).fill(-Infinity);
  let bMinZ = Infinity;
  let bMaxZ = -Infinity;
  let bMaxY = -Infinity;
  let bMinX = Infinity;
  let bMaxX = -Infinity;
  let bMinY = Infinity;
  gltf.scene.updateWorldMatrix(true, true);
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (o !== body && !(o.parent === body) && body && !body.children.includes(o) && o.name !== 'body') {
      // only the body mesh (wheels excluded)
      if (/(wheel|tire|tyre)/i.test(o.name) || /(wheel|tire|tyre)/i.test(o.parent?.name ?? '')) return;
    }
    const pa = mesh.geometry.getAttribute('position');
    if (!pa) return;
    const v = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) {
      v.set(pa.getX(i), pa.getY(i), pa.getZ(i)).applyMatrix4(mesh.matrixWorld);
      if (v.z < bMinZ) bMinZ = v.z;
      if (v.z > bMaxZ) bMaxZ = v.z;
      if (v.y > bMaxY) bMaxY = v.y;
      if (v.y < bMinY) bMinY = v.y;
      if (v.x < bMinX) bMinX = v.x;
      if (v.x > bMaxX) bMaxX = v.x;
    }
  });
  // top profile along z for the roof span
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (o.name !== 'body' && o.parent?.name !== 'body') return;
    const pa = mesh.geometry.getAttribute('position');
    if (!pa) return;
    const v = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) {
      v.set(pa.getX(i), pa.getY(i), pa.getZ(i)).applyMatrix4(mesh.matrixWorld);
      const bi = Math.max(0, Math.min(rawBins - 1, Math.floor(((v.z - bMinZ) / Math.max(1e-4, bMaxZ - bMinZ)) * rawBins)));
      if (v.y > top[bi]) top[bi] = v.y;
    }
  });
  const hRaw = bMaxY - bMinY;
  const roofThr = bMaxY - hRaw * 0.22;
  let r0 = rawBins;
  let r1 = -1;
  for (let i = 0; i < rawBins; i++) {
    if (top[i] >= roofThr) {
      if (i < r0) r0 = i;
      if (i > r1) r1 = i;
    }
  }
  if (r1 < 0) {
    r0 = 0;
    r1 = rawBins - 1;
  }
  const zRoof0 = bMinZ + ((r0 + 0.5) / rawBins) * (bMaxZ - bMinZ);
  const zRoof1 = bMinZ + ((r1 + 0.5) / rawBins) * (bMaxZ - bMinZ);
  const roofLen = Math.abs(zRoof1 - zRoof0);
  const roofRear = Math.min(zRoof0, zRoof1);
  // driver sits toward the front of the roof span
  const eyeZraw = roofRear + roofLen * 0.36;
  const halfW = ((bMaxX - bMinX) * s) / 2;
  const eyeZ = (eyeZraw - center.z) * s;
  const eyeY = (bMaxY - minY) * s - Math.max(0.32, 0.155 * hRaw * s);
  const cabHalfW = halfW * 0.6;
  return {
    eyeX: Math.max(0.28, halfW * 0.28),
    eyeY,
    eyeZ,
    dashZ: eyeZ + 0.92,
    beltY: eyeY - 0.45,
    roofY: (bMaxY - minY) * s,
    cabHalfW,
    wheelY: eyeY - 0.3,
    wheelZ: eyeZ + 0.52,
    seatZ: eyeZ - 0.14,
  };
}

/** Load the three 4x4 models and the shared palette image. Call once at boot. */
export async function loadVehicleAssets(): Promise<void> {
  if (!paletteImg) paletteImg = await loadImage('/models/cars/Textures/colormap.png');
  await Promise.all(
    VEHICLE_ORDER.map(async (id) => {
      const spec = VEHICLES[id];
      const gltf = await loadGLB('/models/cars/' + spec.file + '.glb');
      gltf.scene.updateMatrixWorld(true);
      const b = sceneBounds(gltf.scene);
      let frontZ = b.max.z * 0.42;
      let rearZ = b.min.z * 0.42;
      let wheelR = 0.3;
      gltf.scene.traverse((o) => {
        const n = o.name.toLowerCase();
        if (n.includes('wheel-front')) {
          frontZ = o.position.z;
          const bb = new THREE.Box3().setFromObject(o);
          wheelR = Math.max(wheelR, (bb.max.y - bb.min.y) / 2);
        }
        if (n.includes('wheel-back-left') || n.includes('wheel-back-right') || n === 'wheel-back') rearZ = o.position.z;
      });
      assets[id] = { gltf, center: b.center.clone(), minY: b.min.y, size: b.size.clone(), frontZ, rearZ, wheelR };
      spec.interior = fitInterior(gltf, b.center, b.min.y, b.size, spec.scale);
    }),
  );
}

const paintTexCache = new Map<string, THREE.CanvasTexture>();

/** Recolour the white paint area of Kenney's palette texture. */
function paintTexture(hex: string, paintCol: number): THREE.CanvasTexture {
  const cacheKey = paintCol + ':' + hex;
  const cached = paintTexCache.get(cacheKey);
  if (cached) return cached;
  const img = paletteImg!;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, c.width, c.height);
  const d = id.data;
  const col = new THREE.Color(hex);
  const srgb = col.clone().convertLinearToSRGB();
  const pr = srgb.r * 255;
  const pg = srgb.g * 255;
  const pb = srgb.b * 255;
  // Each vehicle paints its body with one gradient column (rows 4-7).
  // Only that swatch is recoloured; glass, tyres, chrome and lights keep their palette colours.
  const x0 = Math.floor((c.width * paintCol) / 16);
  const x1 = Math.floor((c.width * (paintCol + 1)) / 16);
  const y0 = Math.floor((c.height * 4) / 16);
  const y1 = Math.floor((c.height * 8) / 16);
  let maxLum = 1;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * c.width + x) * 4;
      const lum = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      if (lum > maxLum) maxLum = lum;
    }
  }
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * c.width + x) * 4;
      const lum = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      const f = 0.5 + 0.52 * (lum / maxLum);
      d[i] = Math.min(255, pr * f);
      d[i + 1] = Math.min(255, pg * f);
      d[i + 2] = Math.min(255, pb * f);
    }
  }
  // the tan swatch (columns 14-15 rows 8-11) paints exhaust / tow trim: make it dark charcoal
  {
    const ex0 = Math.floor((c.width * 14) / 16);
    const ex1 = Math.floor(c.width);
    const ey0 = Math.floor((c.height * 8) / 16);
    const ey1 = Math.floor((c.height * 12) / 16);
    for (let y = ey0; y < ey1; y++) {
      for (let x = ex0; x < ex1; x++) {
        const i = (y * c.width + x) * 4;
        d[i] = 46;
        d[i + 1] = 49;
        d[i + 2] = 55;
      }
    }
  }
  g.putImageData(id, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  paintTexCache.set(cacheKey, tex);
  return tex;
}

function std(p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial(p);
}

// ── cockpit interior ─────────────────────────────────────────────────────────

function buildInterior(spec: VehicleSpec, interior: THREE.Group, mats: VehicleMaterials, steeringOut: { g: THREE.Group | null }): void {
  const I = spec.interior;
  const inn = new Builder();
  const floorY = I.beltY - 0.42;
  const dashZ = I.dashZ;
  const seatZ = I.seatZ;
  const drvX = I.eyeX;
  const intDark = mats.intDark;
  const intTan = mats.intTan;
  const intLight = mats.intLight;
  const intAccent = mats.intAccent;

  // floor + centre tunnel
  inn.box(I.cabHalfW * 2, 0.06, dashZ + 1.6, [0, floorY, dashZ - 0.7], intDark, [0, 0, 0], 0.01);
  // dashboard
  inn.box(I.cabHalfW * 2 - 0.08, 0.22, 0.36, [0, I.beltY + 0.0, dashZ], intDark, [0, 0, 0], 0.05);
  inn.box(I.cabHalfW * 2 - 0.04, 0.085, 0.46, [0, I.beltY + 0.135, dashZ - 0.04], intDark, [0, 0, 0], 0.04);
  inn.box(I.cabHalfW * 2 - 0.3, 0.035, 0.03, [0, I.beltY + 0.05, dashZ - 0.19], intTan, [0, 0, 0], 0.012);
  // binnacle + digital cluster
  inn.box(0.44, 0.16, 0.24, [drvX, I.beltY + 0.12, dashZ - 0.1], intDark, [0, 0, 0], 0.05);
  {
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.094), mats.cluster);
    scr.position.set(drvX, I.beltY + 0.128, dashZ - 0.225);
    scr.rotation.y = Math.PI;
    interior.add(scr);
  }
  // centre vents + radio + passenger grab handle
  for (const vx of [-0.08, 0.08, 0.24]) inn.cyl(0.04, 0.04, 0.03, [vx, I.beltY + 0.075, dashZ - 0.21], intLight, [Math.PI / 2, 0, 0], 12);
  // dashboard radio: faceplate, amber display, two knobs, buttons and a CD slot
  {
    const ry = I.beltY - 0.01;
    const rz = dashZ - 0.205;
    inn.box(0.32, 0.145, 0.035, [-0.05, ry, rz], intDark, [0, 0, 0], 0.018);
    inn.box(0.125, 0.058, 0.02, [-0.115, ry + 0.022, rz - 0.018], mats.radio, [0, 0, 0], 0.008);
    inn.box(0.11, 0.012, 0.022, [-0.115, ry - 0.036, rz - 0.017], intAccent, [0, 0, 0], 0.004);
    for (const kx of [-0.025, 0.025]) {
      inn.cyl(0.024, 0.026, 0.03, [kx, ry + 0.005, rz - 0.022], intAccent, [Math.PI / 2, 0, 0], 12);
      inn.box(0.008, 0.036, 0.034, [kx, ry + 0.005, rz - 0.023], intDark, [0, 0, 0], 0.002);
    }
    for (let k = 0; k < 4; k++) inn.box(0.02, 0.018, 0.02, [-0.145 + k * 0.028, ry - 0.052, rz - 0.016], intAccent, [0, 0, 0], 0.004);
  }
  inn.box(0.24, 0.032, 0.04, [-drvX, I.beltY + 0.1, dashZ - 0.23], intAccent, [0, 0, 0], 0.012);

  // steering column + wheel
  inn.cyl(0.045, 0.055, 0.26, [drvX, I.wheelY - 0.03, I.wheelZ + 0.14], intDark, [Math.PI / 2 - 0.32, 0, 0], 10);
  const tilt = new THREE.Group();
  tilt.position.set(drvX, I.wheelY, I.wheelZ);
  tilt.rotation.x = Math.PI + 0.3;
  interior.add(tilt);
  const steering = new THREE.Group();
  tilt.add(steering);
  {
    const sb = new Builder();
    sb.add(new THREE.TorusGeometry(0.175, 0.021, 10, 26), intDark);
    sb.box(0.14, 0.04, 0.026, [-0.09, 0, 0], intDark, [0, 0, 0], 0.012);
    sb.box(0.14, 0.04, 0.026, [0.09, 0, 0], intDark, [0, 0, 0], 0.012);
    sb.box(0.042, 0.13, 0.026, [0, -0.092, 0], intDark, [0, 0, 0], 0.012);
    sb.cyl(0.056, 0.056, 0.045, [0, 0, 0], intTan, [Math.PI / 2, 0, 0], 14);
    sb.cyl(0.02, 0.02, 0.056, [0, 0, 0], mats.chrome, [Math.PI / 2, 0, 0], 10);
    sb.build(steering, true, false);
  }
  steeringOut.g = steering;

  // seats
  const baseY = floorY + 0.26;
  for (const sx of [-drvX, drvX]) {
    inn.box(0.46, 0.15, 0.5, [sx, baseY, seatZ], intTan, [0, 0, 0], 0.06);
    inn.box(0.34, 0.05, 0.4, [sx, baseY + 0.078, seatZ + 0.01], intAccent, [0, 0, 0], 0.02);
    inn.box(0.45, 0.6, 0.15, [sx, baseY + 0.33, seatZ - 0.27], intTan, [-0.16, 0, 0], 0.06);
    inn.box(0.28, 0.38, 0.05, [sx, baseY + 0.36, seatZ - 0.2], intAccent, [-0.16, 0, 0], 0.02);
    inn.box(0.23, 0.14, 0.1, [sx, baseY + 0.72, seatZ - 0.36], intTan, [-0.12, 0, 0], 0.04);
  }
  // centre console + levers
  inn.box(0.24, 0.3, 0.8, [0, floorY + 0.24, dashZ - 0.62], intDark, [0, 0, 0], 0.045);
  inn.box(0.2, 0.04, 0.46, [0, floorY + 0.4, dashZ - 0.56], intTan, [0, 0, 0], 0.02);
  inn.cyl(0.016, 0.018, 0.25, [0.03, floorY + 0.5, dashZ - 0.56], mats.chrome, [0.18, 0, -0.06], 8);
  inn.sphere(0.04, [0.045, floorY + 0.62, dashZ - 0.585], intDark, [1, 1, 1], 12);
  inn.cyl(0.013, 0.015, 0.17, [-0.06, floorY + 0.46, dashZ - 0.54], mats.chrome, [0.25, 0, 0.1], 8);
  inn.sphere(0.03, [-0.05, floorY + 0.54, dashZ - 0.56], mats.intTan, [1, 1, 1], 10);

  // door cards + armrests
  for (const sx of [-1, 1]) {
    const dx = sx * (I.cabHalfW - 0.035);
    inn.box(0.055, 0.44, 1.75, [dx, floorY + 0.42, dashZ - 0.95], intDark, [0, 0, 0], 0.03);
    inn.box(0.075, 0.06, 1.3, [dx - sx * 0.012, floorY + 0.5, dashZ - 0.8], intTan, [0, 0, 0], 0.025);
    inn.box(0.06, 0.035, 1.9, [dx, I.beltY - 0.03, dashZ - 0.9], intDark, [0, 0, 0], 0.015);
    inn.box(0.03, 0.05, 0.14, [dx - sx * 0.04, floorY + 0.55, dashZ - 0.42], intAccent, [0, 0, 0], 0.015);
  }

  // pillars + header + headliner + mirror
  {
    const ang = Math.atan2(-0.3, I.roofY - I.beltY);
    const len = Math.hypot(0.3, I.roofY - I.beltY);
    for (const sx of [-1, 1]) {
      inn.box(0.062, len + 0.05, 0.085, [sx * (I.cabHalfW - 0.02), (I.beltY + I.roofY) / 2, dashZ - 0.1], intDark, [ang, 0, 0], 0.02);
      inn.box(0.075, I.roofY - I.beltY - 0.04, 0.11, [sx * (I.cabHalfW - 0.04), (I.beltY + I.roofY) / 2, dashZ - 0.78], intDark, [0, 0, 0], 0.025);
      inn.box(0.08, len + 0.05, 0.12, [sx * (I.cabHalfW - 0.04), (I.beltY + I.roofY) / 2, dashZ - 1.55], intDark, [-ang, 0, 0], 0.03);
    }
    inn.box(I.cabHalfW * 2 - 0.06, 0.07, 0.1, [0, I.roofY - 0.07, dashZ - 0.3], intDark, [0, 0, 0], 0.025);
    inn.box(I.cabHalfW * 2 - 0.09, 0.03, 1.35, [0, I.roofY - 0.085, dashZ - 0.98], intLight, [0, 0, 0], 0.02);
    inn.box(0.2, 0.025, 0.11, [0, I.roofY - 0.07, dashZ - 0.86], intAccent, [0, 0, 0], 0.012);
    for (const sx of [-1, 1]) inn.box(0.28, 0.025, 0.13, [sx * 0.28, I.roofY - 0.135, dashZ - 0.38], intLight, [0.25, 0, 0], 0.015);
    inn.box(0.2, 0.052, 0.03, [0, I.roofY - 0.15, dashZ - 0.36], intDark, [0, 0, 0], 0.018);
    inn.box(0.18, 0.038, 0.012, [0, I.roofY - 0.15, dashZ - 0.378], mats.chrome, [0, 0, 0], 0.008);
    inn.cyl(0.011, 0.011, 0.075, [0, I.roofY - 0.1, dashZ - 0.36], intDark, [0.4, 0, 0], 6);
  }
  inn.build(interior, false, false);
  // soft dome light so the cabin is readable at night and in shade
  const dome = new THREE.PointLight(0xffe2c0, 1.1, 3.6, 1.4);
  dome.position.set(0, I.roofY - 0.22, dashZ - 0.7);
  interior.add(dome);
}

// ── vehicle builder ──────────────────────────────────────────────────────────

/** Faces whose texture coordinates fall in the glass swatches become a separate reflective glass mesh. */
function splitWindowFaces(inst: THREE.Object3D, glassMat: THREE.Material, winCols: number[]): void {
  const meshes: THREE.Mesh[] = [];
  inst.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !/wheel/i.test(o.name)) meshes.push(m);
  });
  for (const mesh of meshes) {
    const g = mesh.geometry as THREE.BufferGeometry;
    const uv = g.getAttribute('uv');
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    if (!uv || !pos || !nor) continue;
    const idxAttr = g.getIndex();
    const triCount = (idxAttr ? idxAttr.count : pos.count) / 3;
    g.computeBoundingBox();
    const minZRaw = g.boundingBox ? g.boundingBox.min.z : -1e9;
    const vtx = (t: number, c: number): number => (idxAttr ? idxAttr.getX(t * 3 + c) : t * 3 + c);
    const isWin = (t: number): boolean => {
      const i0 = vtx(t, 0);
      const i1 = vtx(t, 1);
      const i2 = vtx(t, 2);
      const u = (uv.getX(i0) + uv.getX(i1) + uv.getX(i2)) / 3;
      const v = (uv.getY(i0) + uv.getY(i1) + uv.getY(i2)) / 3;
      const cx = Math.floor(u * 16);
      const cy = Math.floor(v * 16);
      // window swatches: the grey-blue gradient columns (rows 8-11) of this vehicle model
      return winCols.includes(cx) && cy >= 8 && cy <= 11;
    };
    // the source models carry a small body-coloured blob under the rear bumper (exhaust cap): drop it
    const isOval = (t: number): boolean => {
      const i0 = vtx(t, 0);
      const i1 = vtx(t, 1);
      const i2 = vtx(t, 2);
      const u = (uv.getX(i0) + uv.getX(i1) + uv.getX(i2)) / 3;
      const v = (uv.getY(i0) + uv.getY(i1) + uv.getY(i2)) / 3;
      const cxCell = Math.floor(u * 16);
      const cyCell = Math.floor(v * 16);
      if (!(cxCell >= 13 && cxCell <= 15 && cyCell >= 8 && cyCell <= 11)) return false;
      const x = (pos.getX(i0) + pos.getX(i1) + pos.getX(i2)) / 3;
      const y = (pos.getY(i0) + pos.getY(i1) + pos.getY(i2)) / 3;
      const z = (pos.getZ(i0) + pos.getZ(i1) + pos.getZ(i2)) / 3;
      return z < minZRaw + 0.16 && Math.abs(x) < 0.24 && y < 0.28;
    };
    const bodyTris: number[] = [];
    const glassTris: number[] = [];
    for (let t = 0; t < triCount; t++) {
      if (isOval(t)) continue;
      (isWin(t) ? glassTris : bodyTris).push(t);
    }
    const build = (tris: number[], keepUv: boolean): THREE.BufferGeometry => {
      const p = new Float32Array(tris.length * 9);
      const n = new Float32Array(tris.length * 9);
      const u = keepUv ? new Float32Array(tris.length * 6) : null;
      tris.forEach((t, k) => {
        for (let c = 0; c < 3; c++) {
          const vi = vtx(t, c);
          const o9 = k * 9 + c * 3;
          p[o9] = pos.getX(vi);
          p[o9 + 1] = pos.getY(vi);
          p[o9 + 2] = pos.getZ(vi);
          n[o9] = nor.getX(vi);
          n[o9 + 1] = nor.getY(vi);
          n[o9 + 2] = nor.getZ(vi);
          if (u) {
            u[k * 6 + c * 2] = uv.getX(vi);
            u[k * 6 + c * 2 + 1] = uv.getY(vi);
          }
        }
      });
      const ng = new THREE.BufferGeometry();
      ng.setAttribute('position', new THREE.BufferAttribute(p, 3));
      ng.setAttribute('normal', new THREE.BufferAttribute(n, 3));
      if (u) ng.setAttribute('uv', new THREE.BufferAttribute(u, 2));
      ng.computeBoundingSphere();
      return ng;
    };
    mesh.geometry = build(bodyTris, true);
    if (glassTris.length > 0) {
      const gm = new THREE.Mesh(build(glassTris, false), glassMat);
      gm.name = 'glass';
      gm.castShadow = false;
      gm.receiveShadow = false;
      gm.renderOrder = 2;
      mesh.add(gm);
    }
    g.dispose();
  }
}

export function buildVehicle(id: VehicleId, paintHex: string, envMap: THREE.Texture | null): VehicleModel {
  const spec = VEHICLES[id];
  const asset = assets[id];
  if (!asset) throw new Error('vehicle assets not loaded');
  const s = spec.scale;
  const root = new THREE.Group();
  root.name = 'vehicle-' + id;
  const body = new THREE.Group();
  root.add(body);
  const interior = new THREE.Group();
  body.add(interior);

  const tex = paintTexture(paintHex, spec.paintCol);
  const mats: VehicleMaterials = {
    paint: std({ map: tex, roughness: 0.5, metalness: 0.2, envMap, envMapIntensity: 0.9, side: THREE.FrontSide }),
    lamp: std({ color: '#f8f2e0', roughness: 0.2, metalness: 0.1, emissive: '#ffedc2', emissiveIntensity: 0.08 }),
    tail: std({ color: '#b3241f', roughness: 0.3, metalness: 0.1, emissive: '#ff2a1a', emissiveIntensity: 0.12 }),
    brake: std({ color: '#c4231c', roughness: 0.3, metalness: 0.1, emissive: '#ff2a1a', emissiveIntensity: 0.2 }),
    indicator: std({ color: '#e8962a', roughness: 0.3, metalness: 0.1, emissive: '#ff9a20', emissiveIntensity: 0.1 }),
    reverse: std({ color: '#e9e6dd', roughness: 0.3, metalness: 0.1, emissive: '#fff6dd', emissiveIntensity: 0.05 }),
    intDark: std({ color: '#41454d', roughness: 0.86, emissive: '#2b2e34', emissiveIntensity: 1 }),
    intTan: std({ color: '#b07e57', roughness: 0.8, emissive: '#573a26', emissiveIntensity: 1 }),
    intLight: std({ color: '#d8d3c5', roughness: 0.86, emissive: '#5c584f', emissiveIntensity: 1 }),
    intAccent: std({ color: '#e6e0d1', roughness: 0.62, metalness: 0.15, emissive: '#55514a', emissiveIntensity: 1 }),
    chrome: std({ color: '#dfe3e8', roughness: 0.18, metalness: 0.9, envMap, envMapIntensity: 1.1, emissive: '#3a3d42', emissiveIntensity: 1 }),
    plate: std({ map: makePlateTexture('KAIDO 300'), roughness: 0.5, metalness: 0.05, emissive: '#2c2a24', emissiveIntensity: 0.5 }),
    glass: std({
      color: '#101a24',
      roughness: 0.22,
      metalness: 0.0,
      envMap,
      envMapIntensity: 0.22,
      transparent: false,
      emissive: '#0d1721',
      emissiveIntensity: 0.75,
      side: THREE.FrontSide,
    }),
    radio: std({ color: '#23262b', roughness: 0.6, metalness: 0.2, emissive: '#ff9c3a', emissiveIntensity: 0.55 }),
    cluster: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
  };
  const cluster = makeCluster();
  mats.cluster.map = cluster.texture;

  // exterior: clone the loaded glTF scene
  const inst = asset.gltf.scene.clone(true);
  inst.scale.setScalar(s);
  inst.position.set(-asset.center.x * s, -asset.minY * s, -asset.center.z * s);
  body.add(inst);

  const wheels: WheelRef[] = [];
  inst.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.material = mats.paint;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  inst.traverse((o) => {
    const n = o.name.toLowerCase();
    if (n.startsWith('wheel-front')) {
      o.rotation.order = 'YXZ';
      wheels.push({ steer: o, spin: o, front: true, side: o.position.x >= 0 ? 1 : -1 });
    } else if (n.startsWith('wheel-back-')) {
      o.rotation.order = 'YXZ';
      wheels.push({ steer: o, spin: o, front: false, side: o.position.x >= 0 ? 1 : -1 });
    }
  });


  // strip the small body-coloured blob under the rear bumper from the source models
  splitWindowFaces(inst, mats.glass, []);

  const dims: VehicleDims = {
    wheelbase: Math.max(1.8, (asset.frontZ - asset.rearZ) * s),
    wheelR: asset.wheelR * s,
    halfW: (asset.size.x * s) / 2,
    length: asset.size.z * s,
    height: asset.size.y * s,
    frontZ: (asset.center.z + asset.size.z / 2) * s - asset.center.z * s,
    rearZ: (asset.center.z - asset.size.z / 2) * s - asset.center.z * s,
  };
  const hlY = dims.height * 0.56;
  const headlightPos: V3 = [0, hlY, dims.length * 0.5];
  const tailPos: V3 = [0, hlY + 0.05, -dims.length * 0.5];

  // real glass panes fitted over the cabin: rear window and both side windows
  {
    const I = spec.interior;
    const bw = I.cabHalfW / 0.6; // body half width (cabHalfW was derived from it)
    const winH = (I.roofY - I.beltY) * 0.68;
    const winY = (I.roofY + I.beltY) / 2 + 0.03;
    // rear window
    const rw = Math.min(dims.halfW * 1.35, bw * 1.35);
    const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(rw, winH), mats.glass);
    rearGlass.position.set(0, winY, -dims.length * 0.5 - 0.014);
    rearGlass.rotation.y = Math.PI;
    body.add(rearGlass);
    // side windows (slightly proud of the body sides)
    const sw = dims.length * 0.3;
    const gSide = new THREE.PlaneGeometry(sw, winH);
    for (const sx of [-1, 1]) {
      const sg = new THREE.Mesh(gSide, mats.glass);
      sg.position.set(sx * (bw + 0.016), winY, I.seatZ + 0.28);
      sg.rotation.y = sx * (Math.PI / 2);
      body.add(sg);
    }
    // windshield hint (thin dark pane at the base of the roof span)
    const fg = new THREE.Mesh(new THREE.PlaneGeometry(rw * 0.94, winH * 0.92), mats.glass);
    fg.position.set(0, winY + 0.01, I.eyeZ + 1.02);
    fg.rotation.x = -0.48;
    body.add(fg);
  }

  // number plates (front and rear)
  {
    const pg = new THREE.PlaneGeometry(0.42, 0.21);
    const pf = new THREE.Mesh(pg, mats.plate);
    pf.position.set(0, dims.height * 0.44, dims.length * 0.5 + 0.012);
    body.add(pf);
    const pr = new THREE.Mesh(pg, mats.plate);
    pr.position.set(0, dims.height * 0.48, -dims.length * 0.5 - 0.012);
    pr.rotation.y = Math.PI;
    body.add(pr);
  }

  // interior is only drawn in cockpit view (from outside its backfaces would leak through open shells)
  interior.visible = false;
  const steeringOut: { g: THREE.Group | null } = { g: null };
  buildInterior(spec, interior, mats, steeringOut);

  const model: VehicleModel = {
    spec,
    root,
    body,
    interior,
    wheels,
    steering: steeringOut.g!,
    mats,
    cluster,
    headlightPos,
    tailPos,
    dims,
    dispose() {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.geometry && (m.userData as { owned?: boolean }).owned) m.geometry.dispose();
      });
      for (const m of Object.values(mats)) (m as THREE.Material).dispose();
      cluster.texture.dispose();
    },
  };
  return model;
}

export function setVehiclePaint(model: VehicleModel, paintHex: string): void {
  const tex = paintTexture(paintHex, model.spec.paintCol);
  model.mats.paint.map = tex;
  model.mats.paint.needsUpdate = true;
}

export function setVehicleEnv(model: VehicleModel, envMap: THREE.Texture | null): void {
  model.mats.paint.envMap = envMap;
  model.mats.paint.needsUpdate = true;
  model.mats.glass.envMap = envMap;
  model.mats.glass.needsUpdate = true;
  model.mats.chrome.envMap = envMap;
  model.mats.chrome.needsUpdate = true;
}
