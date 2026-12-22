import * as THREE from 'three';
import type { Terrain, RoadHit } from './terrain.ts';
import { patchMaterial } from '../render/shaders.ts';
import { GLSL_COMMON } from '../render/shaders.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';

/** Shared weather-driven shader values. */
export const WeatherU = {
  uWetness: { value: 0 },
  uSnowCover: { value: 0 },
  uRain: { value: 0 },
  uSnow: { value: 0 },
  /** xz = wind direction * strength */
  uWindXZ: { value: new THREE.Vector2(0.6, 0.2) },
};

const SRGB2LIN_LUT = new Float32Array(1024);
for (let i = 0; i < 1024; i++) {
  const c = i / 1023;
  SRGB2LIN_LUT[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function terrainMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.0,
  });
  patchMaterial(mat, {
    key: 'terrain-v2',
    uniforms: {
      uWetness: WeatherU.uWetness,
      uSnowCover: WeatherU.uSnowCover,
    },
    vertexPars: /* glsl */ `
      attribute vec4 aMat;
      varying vec4 vMat;
      varying float vUp;
    `,
    vertexMain: /* glsl */ `
      vMat = aMat;
      vUp = normal.y;
    `,
    fragmentPars: /* glsl */ `
      varying vec4 vMat;
      varying float vUp;
      uniform float uWetness;
      uniform float uSnowCover;
      float kaidoSnowT = 0.0;
      float kaidoTd1 = 0.0;
      float kaidoSoft = 0.0;
      ${GLSL_COMMON}
    `,
    fragmentColor: /* glsl */ `
      {
        float td1 = k_noise(vWPos.xz * 0.11);
        float td2 = k_noise(vWPos.xz * 0.47 + 7.0);
        float td3 = k_noise(vWPos.xz * 1.9 + 3.0);
        float tdet = td1 * 0.5 + td2 * 0.32 + td3 * 0.18;
        float soft = clamp(vMat.z, 0.0, 1.0);
        // multi-scale breakup of the baked vertex colour
        diffuseColor.rgb *= 0.88 + 0.24 * tdet;
        // rock strata + speckle
        float strata = k_noise(vec2(vWPos.y * 0.21 + tdet * 1.6, (vWPos.x + vWPos.z) * 0.035));
        diffuseColor.rgb *= mix(1.0, 0.86 + 0.28 * strata, vMat.x);
        float speck = k_noise(vWPos.xz * 3.3 + vWPos.y * 2.1);
        diffuseColor.rgb *= 1.0 + (speck - 0.5) * 0.24 * vMat.x;
        // living grass mottling
        float gm = k_noise(vWPos.xz * 0.9);
        diffuseColor.rgb *= 1.0 + (gm - 0.5) * 0.16 * (1.0 - vMat.x);
        // snow: permanent altitude snow + weather accumulation on flat ground
        float altSnow = vMat.y;
        float accSnow = uSnowCover * smoothstep(0.42, 0.90, soft) * (0.55 + 0.45 * td1);
        float snowT = clamp(max(altSnow, accSnow), 0.0, 1.0);
        vec3 snowCol = vec3(0.80, 0.84, 0.91) * (0.86 + 0.14 * td2);
        diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, snowT);
        // rain wetness
        diffuseColor.rgb *= mix(1.0, 0.56, uWetness * (1.0 - snowT * 0.7));
        kaidoSnowT = snowT;
        kaidoTd1 = td1;
        kaidoSoft = soft;
      }
    `,
    fragmentRoughness: /* glsl */ `
      roughnessFactor = mix(roughnessFactor, 0.68, kaidoSnowT);
      roughnessFactor = mix(roughnessFactor, 0.2, uWetness * (1.0 - kaidoSnowT * 0.85) * (0.5 + 0.5 * kaidoTd1));
    `,
  });
  return mat;
}

interface ChunkRec {
  key: number;
  cx: number;
  cz: number;
  lod: number;
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
}

const CHUNK = 128;
const MAX_R = 13;

function lodForRing(r: number): number {
  if (r <= 2) return 64;
  if (r <= 4) return 32;
  if (r <= 6) return 16;
  return 8;
}

/** Streams terrain chunk meshes around the player with 4 LOD rings. */
export class TerrainManager {
  private terrain: Terrain;
  private group = new THREE.Group();
  private mat: THREE.MeshStandardMaterial;
  private chunks = new Map<number, ChunkRec>();
  private queue: Array<{ cx: number; cz: number; lod: number; dist: number }> = [];
  private lastCx = 1e9;
  private lastCz = 1e9;
  private aabb = new THREE.Box3();
  private tmpColor: [number, number, number] = [0, 0, 0];
  /** optional batch list of road sample indices for fast vertex queries */
  private roadList: number[] = [];

  constructor(scene: THREE.Scene, terrain: Terrain, material?: THREE.MeshStandardMaterial) {
    this.terrain = terrain;
    this.mat = material ?? terrainMaterial();
    this.group.name = 'terrain';
    scene.add(this.group);
  }

  /** Update streaming window. Returns true when work remains queued. */
  update(px: number, pz: number, budgetMs: number): boolean {
    const pcx = Math.floor(px / CHUNK);
    const pcz = Math.floor(pz / CHUNK);
    if (pcx !== this.lastCx || pcz !== this.lastCz) {
      this.lastCx = pcx;
      this.lastCz = pcz;
      this.rebuildPlan(pcx, pcz);
    }
    return this.processQueue(budgetMs);
  }

  /** Force the whole window to be built synchronously (loading screen). */
  prime(px: number, pz: number, radius = 3): void {
    const pcx = Math.floor(px / CHUNK);
    const pcz = Math.floor(pz / CHUNK);
    this.rebuildPlan(pcx, pcz);
    // build nearest chunks first synchronously
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const r = Math.max(Math.abs(dx), Math.abs(dz));
        if (r > radius) continue;
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = chunkKey(cx, cz);
        const lod = lodForRing(r);
        const existing = this.chunks.get(key);
        if (existing && existing.lod === lod) continue;
        if (existing) this.removeChunk(key);
        this.buildChunk(cx, cz, lod);
      }
    }
    // drop now-built entries from queue lazily (processQueue skips existing matching)
    this.processQueue(50);
  }

  private rebuildPlan(pcx: number, pcz: number): void {
    const wanted = new Map<number, number>();
    for (let dz = -MAX_R; dz <= MAX_R; dz++) {
      for (let dx = -MAX_R; dx <= MAX_R; dx++) {
        const r = Math.max(Math.abs(dx), Math.abs(dz));
        if (r > MAX_R) continue;
        wanted.set(chunkKey(pcx + dx, pcz + dz), lodForRing(r));
      }
    }
    // remove chunks outside window
    for (const [key, rec] of this.chunks) {
      if (!wanted.has(key)) {
        this.removeChunk(key);
      } else if (wanted.get(key) !== rec.lod) {
        // LOD changed → rebuild
        this.removeChunk(key);
      }
    }
    // queue missing
    const q: typeof this.queue = [];
    for (const [key, lod] of wanted) {
      if (this.chunks.has(key)) continue;
      const cx = keyToCx(key);
      const cz = keyToCz(key);
      const dx = cx - pcx;
      const dz = cz - pcz;
      q.push({ cx, cz, lod, dist: dx * dx + dz * dz });
    }
    q.sort((a, b) => a.dist - b.dist);
    // keep already queued builds that are still needed, prepend new ones
    const existing = this.queue.filter((i) => wanted.has(chunkKey(i.cx, i.cz)) && !this.chunks.has(chunkKey(i.cx, i.cz)));
    const seen = new Set(existing.map((i) => chunkKey(i.cx, i.cz)));
    for (const item of q) {
      const k = chunkKey(item.cx, item.cz);
      if (!seen.has(k)) existing.push(item);
    }
    existing.sort((a, b) => a.dist - b.dist);
    this.queue = existing;
  }

  private processQueue(budgetMs: number): boolean {
    const start = performance.now();
    while (this.queue.length) {
      const item = this.queue[0];
      const key = chunkKey(item.cx, item.cz);
      const cur = this.chunks.get(key);
      if (cur && cur.lod === item.lod) {
        this.queue.shift();
        continue;
      }
      if (performance.now() - start > budgetMs && this.chunks.size > 0) break;
      this.queue.shift();
      if (cur) this.removeChunk(key);
      this.buildChunk(item.cx, item.cz, item.lod);
      if (performance.now() - start > budgetMs * 3) break; // always make progress
    }
    return this.queue.length > 0;
  }

  private removeChunk(key: number): void {
    const rec = this.chunks.get(key);
    if (!rec) return;
    this.group.remove(rec.mesh);
    rec.geo.dispose();
    this.chunks.delete(key);
  }

  /** Build one chunk mesh. lod = number of segments per side (power of two). */
  private buildChunk(cx: number, cz: number, lod: number): void {
    const terrain = this.terrain;
    const N = lod;
    const step = CHUNK / N;
    const x0 = cx * CHUNK - CHUNK / 2;
    const z0 = cz * CHUNK - CHUNK / 2;
    const W = N + 1;
    const HW = N + 3; // padded grid with border for normals

    // padded heights & attributes
    const h = new Float32Array(HW * HW);
    const roadNear = new Float32Array(HW * HW);
    const bridgeV = new Float32Array(HW * HW);

    const road = terrain.road;
    let list: number[] | null = null;
    if (road && road.collectRect) {
      this.roadList = road.collectRect(x0 - step * 2 - 60, z0 - step * 2 - 60, x0 + CHUNK + step * 2 + 60, z0 + CHUNK + step * 2 + 60);
      list = this.roadList;
    }

    // coarser LOD chunks widen the road cut so long triangles never cross above the road deck
    const extraFlat = step <= 2 ? 0 : step <= 4 ? 1.4 : step * 1.35;
    const carveExtra = extraFlat > 0 ? extraFlat : 0.55;
    for (let iz = 0; iz < HW; iz++) {
      const z = z0 + (iz - 1) * step;
      for (let ix = 0; ix < HW; ix++) {
        const x = x0 + (ix - 1) * step;
        const raw = terrain.rawHeight(x, z);
        let hh = raw;
        let near = 0;
        let bridge = 0;
        if (road) {
          const hit: RoadHit | null =
            list && road.nearestAmong ? road.nearestAmong(list, x, z, 62 + extraFlat) : road.nearest(x, z, 62 + extraFlat);
          if (hit) {
            hh = terrain.carve(raw, hit, carveExtra);
            near = 1 - smoothstep(0.0, 8.5 + extraFlat, hit.dist);
            bridge = hit.bridge;
          }
        }
        const idx = iz * HW + ix;
        h[idx] = hh;
        roadNear[idx] = near;
        bridgeV[idx] = bridge;
      }
    }

    // vertex buffers
    const gridVerts = W * W;
    const skirtVerts = 4 * W;
    const total = gridVerts + skirtVerts;
    const positions = new Float32Array(total * 3);
    const normals = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const mats = new Float32Array(total * 4);

    const c: [number, number, number] = this.tmpColor;
    const snowLine = terrain.snowLine;

    // helper writing one grid vertex
    const writeVertex = (vi: number, ix: number, iz: number, yOverride?: number): void => {
      const pi = (iz + 1) * HW + (ix + 1);
      const x = x0 + ix * step;
      const z = z0 + iz * step;
      const y = yOverride ?? h[pi];
      // normal from padded heights
      const hL = h[pi - 1];
      const hR = h[pi + 1];
      const hD = h[pi - HW];
      const hU = h[pi + HW];
      let nx = hL - hR;
      let ny = 2 * step;
      let nz = hD - hU;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      positions[vi * 3] = x;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = z;
      normals[vi * 3] = nx;
      normals[vi * 3 + 1] = ny;
      normals[vi * 3 + 2] = nz;

      // slope
      const g = Math.sqrt(Math.max(0, 1 - ny * ny)) / Math.max(ny, 0.05);
      const slope = g / (1 + g);
      const near = roadNear[pi];
      terrain.groundColor(x, z, y, slope, near, c);
      colors[vi * 3] = SRGB2LIN_LUT[Math.round(clamp(c[0], 0, 1) * 1023)];
      colors[vi * 3 + 1] = SRGB2LIN_LUT[Math.round(clamp(c[1], 0, 1) * 1023)];
      colors[vi * 3 + 2] = SRGB2LIN_LUT[Math.round(clamp(c[2], 0, 1) * 1023)];

      const micro = terrain.colorNoise(x * 3.1, z * 3.1) * 9;
      const rock = smoothstep(0.34, 0.62, slope + micro * 0.012);
      const snow = smoothstep(snowLine, snowLine + 34, y) * (1 - smoothstep(0.55, 0.85, slope));
      mats[vi * 4] = rock;
      mats[vi * 4 + 1] = snow;
      mats[vi * 4 + 2] = clamp(ny, 0, 1);
      mats[vi * 4 + 3] = near;
    };

    for (let iz = 0; iz < W; iz++) {
      for (let ix = 0; ix < W; ix++) {
        writeVertex(iz * W + ix, ix, iz);
      }
    }

    // skirts: drop edges down to hide LOD cracks
    const drop = Math.max(2.5, step * 1.8);
    let sv = gridVerts;
    const writeSkirt = (srcVi: number, yEdge: number): void => {
      positions[sv * 3] = positions[srcVi * 3];
      positions[sv * 3 + 1] = yEdge - drop;
      positions[sv * 3 + 2] = positions[srcVi * 3 + 2];
      normals[sv * 3] = normals[srcVi * 3];
      normals[sv * 3 + 1] = normals[srcVi * 3 + 1];
      normals[sv * 3 + 2] = normals[srcVi * 3 + 2];
      colors[sv * 3] = colors[srcVi * 3];
      colors[sv * 3 + 1] = colors[srcVi * 3 + 1];
      colors[sv * 3 + 2] = colors[srcVi * 3 + 2];
      mats[sv * 4] = mats[srcVi * 4];
      mats[sv * 4 + 1] = mats[srcVi * 4 + 1];
      mats[sv * 4 + 2] = mats[srcVi * 4 + 2];
      mats[sv * 4 + 3] = mats[srcVi * 4 + 3];
    };
    const skirtStarts: number[] = [];
    // north (iz=0), south (iz=N), west (ix=0), east (ix=N)
    skirtStarts.push(sv);
    for (let ix = 0; ix < W; ix++) writeSkirt(ix, positions[ix * 3 + 1]), sv++;
    skirtStarts.push(sv);
    for (let ix = 0; ix < W; ix++) writeSkirt(N * W + ix, positions[(N * W + ix) * 3 + 1]), sv++;
    skirtStarts.push(sv);
    for (let iz = 0; iz < W; iz++) writeSkirt(iz * W, positions[iz * W * 3 + 1]), sv++;
    skirtStarts.push(sv);
    for (let iz = 0; iz < W; iz++) writeSkirt(iz * W + N, positions[(iz * W + N) * 3 + 1]), sv++;

    // indices
    const quadCount = N * N + 4 * N;
    const indices = new Uint32Array(quadCount * 6);
    let ii = 0;
    const gv = (ix: number, iz: number): number => iz * W + ix;
    for (let iz = 0; iz < N; iz++) {
      for (let ix = 0; ix < N; ix++) {
        const a = gv(ix, iz);
        const b = gv(ix, iz + 1);
        const cI = gv(ix + 1, iz);
        const d = gv(ix + 1, iz + 1);
        // winding so that +Y is up
        indices[ii++] = a;
        indices[ii++] = b;
        indices[ii++] = cI;
        indices[ii++] = cI;
        indices[ii++] = b;
        indices[ii++] = d;
      }
    }
    // skirt indices (both windings not needed; outward facing is enough since terrain is opaque above)
    const addSkirtStrip = (edgeStart: number, skirtStart: number, count: number): void => {
      for (let k = 0; k < count - 1; k++) {
        const a = edgeStart + k;
        const b = edgeStart + k + 1;
        const cI = skirtStart + k;
        const d = skirtStart + k + 1;
        indices[ii++] = a;
        indices[ii++] = cI;
        indices[ii++] = b;
        indices[ii++] = b;
        indices[ii++] = cI;
        indices[ii++] = d;
      }
    };
    addSkirtStrip(0, skirtStarts[0], W);
    addSkirtStrip(N * W, skirtStarts[1], W);
    addSkirtStrip(0, skirtStarts[2], W);
    addSkirtStrip(N, skirtStarts[3], W);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aMat', new THREE.BufferAttribute(mats, 4));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(x0 + CHUNK / 2, 0, z0 + CHUNK / 2), CHUNK);
    geo.boundingSphere.radius = CHUNK * 1.2;

    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    // bounding sphere y offset: compute rough vertical center from heights
    let minY = 1e9;
    let maxY = -1e9;
    for (let k = 0; k < gridVerts; k += Math.max(1, Math.floor(gridVerts / 64))) {
      const y = positions[k * 3 + 1];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    geo.boundingSphere.center.y = (minY + maxY) / 2 - drop * 0.5;
    geo.boundingSphere.radius = Math.hypot(CHUNK * 0.75, (maxY - minY) * 0.5 + drop) + 4;

    this.group.add(mesh);
    this.chunks.set(chunkKey(cx, cz), { key: chunkKey(cx, cz), cx, cz, lod, mesh, geo });
  }

  /** Clip height lookup helper for other systems (uses terrain.height). */
  get chunkCount(): number {
    return this.chunks.size;
  }

  dispose(): void {
    for (const key of [...this.chunks.keys()]) this.removeChunk(key);
    this.group.removeFromParent();
    this.mat.dispose();
  }
}

function chunkKey(cx: number, cz: number): number {
  // cx, cz within ±1e5
  return (cx + 131072) * 262144 + (cz + 131072);
}
function keyToCx(key: number): number {
  return Math.floor(key / 262144) - 131072;
}
function keyToCz(key: number): number {
  return (key % 262144) - 131072;
}

/**
 * Very distant horizon silhouette ring. A single coarse mesh (250m cells, 24km wide)
 * that follows the camera (snapped to 500m steps) so the world never visibly ends.
 */
export class HorizonRing {
  readonly mesh: THREE.Mesh;
  private terrain: Terrain;
  private mat: THREE.Material;
  private N = 96;
  private size = 24000;
  private snappedX = 1e9;
  private snappedZ = 1e9;
  private geo: THREE.BufferGeometry;

  constructor(scene: THREE.Scene, terrain: Terrain, material: THREE.Material) {
    this.terrain = terrain;
    this.mat = material;
    this.geo = new THREE.BufferGeometry();
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = false;
    this.mesh.castShadow = false;
    scene.add(this.mesh);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geo.dispose();
  }

  update(px: number, pz: number): void {
    const sx = Math.round(px / 500) * 500;
    const sz = Math.round(pz / 500) * 500;
    if (sx === this.snappedX && sz === this.snappedZ) return;
    this.snappedX = sx;
    this.snappedZ = sz;
    this.rebuild(sx, sz);
  }

  private rebuild(cx: number, cz: number): void {
    const terrain = this.terrain;
    const N = this.N;
    const W = N + 1;
    const step = this.size / N;
    const start = -this.size / 2;
    const pos = new Float32Array(W * W * 3);
    const nor = new Float32Array(W * W * 3);
    const col = new Float32Array(W * W * 3);
    const mat = new Float32Array(W * W * 4);
    const h = new Float32Array(W * W);
    const c: [number, number, number] = [0, 0, 0];
    for (let iz = 0; iz < W; iz++) {
      for (let ix = 0; ix < W; ix++) {
        const x = cx + start + ix * step;
        const z = cz + start + iz * step;
        let y = terrain.rawHeight(x, z);
        // sink the centre under the high-res terrain
        const d = Math.hypot(x - cx, z - cz);
        const sink = 1 - smoothstep(1680, 1950, d);
        y -= sink * 170;
        h[iz * W + ix] = y;
      }
    }
    for (let iz = 0; iz < W; iz++) {
      for (let ix = 0; ix < W; ix++) {
        const i = iz * W + ix;
        const x = cx + start + ix * step;
        const z = cz + start + iz * step;
        const y = h[i];
        const xm = Math.max(0, ix - 1);
        const xp = Math.min(N, ix + 1);
        const zm = Math.max(0, iz - 1);
        const zp = Math.min(N, iz + 1);
        const hL = h[iz * W + xm];
        const hR = h[iz * W + xp];
        const hD = h[zm * W + ix];
        const hU = h[zp * W + ix];
        const dxs = (xp - xm) * step;
        const dzs = (zp - zm) * step;
        let nx = (hL - hR) / dxs;
        let nz = (hD - hU) / dzs;
        let ny = 1;
        const inv = 1 / Math.hypot(nx, ny, nz);
        nx *= inv;
        ny *= inv;
        nz *= inv;
        pos[i * 3] = x;
        pos[i * 3 + 1] = y;
        pos[i * 3 + 2] = z;
        nor[i * 3] = nx;
        nor[i * 3 + 1] = ny;
        nor[i * 3 + 2] = nz;
        // simplified colouring
        const g = Math.sqrt(Math.max(0, 1 - ny * ny)) / Math.max(ny, 0.05);
        const slope = g / (1 + g);
        terrain.groundColor(x * 0.3, z * 0.3, y, slope, 0, c);
        col[i * 3] = SRGB2LIN_LUT[Math.round(clamp(c[0], 0, 1) * 1023)];
        col[i * 3 + 1] = SRGB2LIN_LUT[Math.round(clamp(c[1], 0, 1) * 1023)];
        col[i * 3 + 2] = SRGB2LIN_LUT[Math.round(clamp(c[2], 0, 1) * 1023)];
        const d = Math.hypot(x - cx, z - cz);
        const sink = 1 - smoothstep(1680, 1950, d);
        const rock = smoothstep(0.34, 0.62, slope) * (1 - sink);
        const snow = smoothstep(terrain.snowLine, terrain.snowLine + 34, y) * (1 - smoothstep(0.55, 0.85, slope)) * (1 - sink);
        mat[i * 4] = rock;
        mat[i * 4 + 1] = snow;
        mat[i * 4 + 2] = clamp(ny, 0, 1) * (1 - sink);
        mat[i * 4 + 3] = 0;
      }
    }
    const idx = new Uint32Array(N * N * 6);
    let ii = 0;
    for (let iz = 0; iz < N; iz++) {
      for (let ix = 0; ix < N; ix++) {
        const a = iz * W + ix;
        const b = (iz + 1) * W + ix;
        const cI = iz * W + ix + 1;
        const d = (iz + 1) * W + ix + 1;
        idx[ii++] = a;
        idx[ii++] = b;
        idx[ii++] = cI;
        idx[ii++] = cI;
        idx[ii++] = b;
        idx[ii++] = d;
      }
    }
    this.geo.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aMat', new THREE.BufferAttribute(mat, 4));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo = geo;
    this.mesh.geometry = geo;
  }
}
