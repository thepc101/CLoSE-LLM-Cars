import * as THREE from 'three';
import { Water as ThreeWater } from 'three/addons/objects/Water.js';
import { mulberry32 } from '../core/rng.ts';

/** Tileable procedural water normal map (sum of integer-frequency waves). */
function makeWaterNormals(size = 256, seed = 7): THREE.DataTexture {
  const rng = mulberry32(seed);
  const waves: Array<{ kx: number; ky: number; amp: number; ph: number }> = [];
  for (let i = 0; i < 18; i++) {
    const kx = Math.round((rng() * 2 - 1) * (2 + i * 0.9));
    const ky = Math.round((rng() * 2 - 1) * (2 + i * 0.9));
    if (kx === 0 && ky === 0) continue;
    waves.push({ kx, ky, amp: 1 / Math.pow(Math.hypot(kx, ky), 1.25), ph: rng() * Math.PI * 2 });
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      let gx = 0;
      let gy = 0;
      for (const w of waves) {
        const a = 2 * Math.PI * (w.kx * u + w.ky * v) + w.ph;
        const c = Math.cos(a) * w.amp;
        gx += c * w.kx;
        gy += c * w.ky;
      }
      const str = 0.085;
      let nx = -gx * str;
      let ny = -gy * str;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      const i = (y * size + x) * 4;
      data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const _col = new THREE.Color();

/**
 * Lake and ocean surface built on three.js' own Water shader addon:
 * real planar reflections (mirror pass), sun glitter and animated normals.
 */
export class Water {
  readonly mesh: ThreeWater;
  readonly material: THREE.ShaderMaterial;
  private tmpDir = new THREE.Vector3();

  constructor(scene: THREE.Scene, reflectionSize = 768) {
    const geo = new THREE.PlaneGeometry(9000, 9000, 1, 1);
    const normals = makeWaterNormals(256, 7);
    this.mesh = new ThreeWater(geo, {
      textureWidth: reflectionSize,
      textureHeight: reflectionSize,
      waterNormals: normals,
      sunDirection: new THREE.Vector3(0.4, 0.6, 0.3),
      sunColor: 0xffffff,
      waterColor: 0x1f7a86,
      distortionScale: 1.4,
      fog: false,
    });
    this.material = this.mesh.material as THREE.ShaderMaterial;
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = -0.06;
    this.mesh.renderOrder = 1;
    this.mesh.matrixAutoUpdate = true;
    scene.add(this.mesh);
    const u = this.material.uniforms;
    if (u.size) u.size.value = 3.2;
  }

  /** Called every frame with the current sun/sky state. */
  update(dt: number, camX: number, camZ: number, sunDir: THREE.Vector3, sunTint: THREE.Color, night: number, rain: number, depth: number, alpha: number): void {
    const u = this.material.uniforms;
    u.time.value += dt * (0.55 + rain * 0.45);
    if (u.sunDirection) (u.sunDirection.value as THREE.Vector3).copy(sunDir);
    if (u.sunColor) (u.sunColor.value as THREE.Color).copy(sunTint).multiplyScalar(0.9);
    if (u.waterColor) {
      // deeper, cooler water at night; fresh teal by day
      _col.setRGB(depth, 0.25 + depth * 0.45, 0.31 + depth * 0.5);
      (u.waterColor.value as THREE.Color).copy(_col).multiplyScalar(1 - night * 0.62);
    }
    if (u.distortionScale) u.distortionScale.value = 1.15 + rain * 1.3;
    if (u.alpha) u.alpha.value = alpha;
    // keep the plane centred under the camera (snap to reduce reflection shimmer)
    this.mesh.position.x = Math.round(camX / 64) * 64;
    this.mesh.position.z = Math.round(camZ / 64) * 64;
  }
}
