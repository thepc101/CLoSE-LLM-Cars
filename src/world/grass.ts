import * as THREE from 'three';
import { Rng, hashInts } from '../core/rng.ts';
import { clamp } from '../core/math.ts';
import type { BiomeDef, ThemeId } from './biomes.ts';
import type { Terrain } from './terrain.ts';
import type { Road } from './road.ts';
import { HALF_W } from './road.ts';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

const FLOWER_PALETTES: Partial<Record<ThemeId, string[]>> = {
  sakura: ['#ffd6e0', '#ffe9ef', '#ffb7cc', '#fff6da'],
  farm: ['#ffe27a', '#fff4e0', '#ffd0da'],
  highland: ['#c9b6ff', '#ffe27a', '#fff4e0', '#9fc4ff', '#ffb7cc'],
  autumn: ['#ffcf6a', '#fff0d8', '#e98b5a'],
  jungle: ['#ff8a5c', '#ffd35c', '#ff6f91', '#f4f0e0'],
  village: ['#fff4e0', '#ffc9d8'],
  coast: ['#fff4e0', '#ffe27a'],
  bamboo: ['#f4f0e0', '#e8e2ff'],
  snow: ['#f4f0e0'],
};

/** Grass + wildflower fields that follow the camera, rebuilt in angular sectors. */
export class GroundCover {
  private grassSectors: THREE.InstancedMesh[] = [];
  private flowerSectors: THREE.InstancedMesh[] = [];
  private grassMat: THREE.Material;
  private flowerMat: THREE.Material;
  private N = 8;
  private grassCap = 0;
  private flowerCap = 0;
  private anchorX = 1e9;
  private anchorZ = 1e9;
  private dirty: boolean[] = [];
  private cursor = 0;
  private grassK = 1;
  private flowerK = 1;
  private seed: number;
  /** current biome driving density & flower colours */
  theme: ThemeId = 'sakura';
  radius = 31;
  densityScale = 1;

  constructor(scene: THREE.Scene, grassGeos: THREE.BufferGeometry[], flowerGeo: THREE.BufferGeometry, grassMat: THREE.Material, flowerMat: THREE.Material, seed: number) {
    this.grassMat = grassMat;
    this.flowerMat = flowerMat;
    this.seed = seed;
    this.grassCap = 560;
    this.flowerCap = 70;
    for (let i = 0; i < this.N; i++) {
      const g = new THREE.InstancedMesh(grassGeos[i % grassGeos.length], grassMat, this.grassCap);
      g.count = 0;
      g.frustumCulled = false;
      g.castShadow = false;
      g.receiveShadow = true;
      g.matrixAutoUpdate = false;
      g.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      g.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.grassCap * 3).fill(1), 3);
      scene.add(g);
      this.grassSectors.push(g);
      const f = new THREE.InstancedMesh(flowerGeo, flowerMat, this.flowerCap);
      f.count = 0;
      f.frustumCulled = false;
      f.castShadow = false;
      f.receiveShadow = true;
      f.matrixAutoUpdate = false;
      f.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      f.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.flowerCap * 3).fill(1), 3);
      scene.add(f);
      this.flowerSectors.push(f);
    }
    this.dirty = new Array(this.N).fill(true);
  }

  /** Call every frame. Rebuilds a couple of sectors at most per frame. */
  update(camX: number, camZ: number, def: BiomeDef, terrain: Terrain, road: Road, budget = 2): void {
    const dx = camX - this.anchorX;
    const dz = camZ - this.anchorZ;
    const moved = dx * dx + dz * dz > 6 * 6;
    const themeChanged = this.theme !== def.id;
    if (moved || themeChanged || this.anchorX > 1e8) {
      // snap anchor onto a 6m grid so sectors are stable while stationary
      this.anchorX = Math.round(camX / 6) * 6;
      this.anchorZ = Math.round(camZ / 6) * 6;
      this.theme = def.id;
      this.grassK = def.grass * this.densityScale;
      this.flowerK = Math.min(1.2, def.grass * 0.9 + 0.15) * (def.trees.sakura || def.trees.broadleaf || def.trees.maple ? 1 : 0.5);
      this.dirty.fill(true);
      // rebuild the sectors behind/ahead sensibly: order by proximity of their mid-angle to -travel
      this.cursor = 0;
    }
    let built = 0;
    while (built < budget && this.dirty.some((d) => d)) {
      const i = this.cursor % this.N;
      this.cursor++;
      if (!this.dirty[i]) continue;
      this.dirty[i] = false;
      this.buildSector(i, def, terrain, road);
      built++;
    }
  }

  private buildSector(i: number, def: BiomeDef, terrain: Terrain, road: Road): void {
    const N = this.N;
    const ax = this.anchorX;
    const az = this.anchorZ;
    const R = this.radius;
    const a0 = (i / N) * Math.PI * 2;
    const a1 = ((i + 1) / N) * Math.PI * 2;
    const rng = new Rng(hashInts(this.seed, Math.round(ax * 7), Math.round(az * 13) + i * 7919 + 17));
    const list = road.collectRect(ax - R - 14, az - R - 14, ax + R + 14, az + R + 14);

    // ── grass ─────────────────────────────────────────────────────────────
    const gm = this.grassSectors[i];
    const gcap = gm.instanceMatrix.array as Float32Array;
    const gc = gm.instanceColor!.array as Float32Array;
    let gn = 0;
    const target = Math.floor(this.grassCap * clamp(this.grassK, 0.05, 1.15));
    for (let k = 0; k < target * 3 && gn < this.grassCap; k++) {
      // rejection keeps points inside the sector and disc
      const ang = a0 + rng.float() * (a1 - a0);
      const rr = Math.sqrt(rng.float()) * R;
      const x = ax + Math.cos(ang) * rr;
      const z = az + Math.sin(ang) * rr;
      // density falls off slightly at the outer rim to hide the boundary
      const edge = 1 - clamp((rr - R * 0.72) / (R * 0.28), 0, 1);
      if (rng.float() > 0.35 + edge * 0.65) continue;
      const raw = terrain.rawHeight(x, z);
      const hit = road.nearestAmong(list, x, z, 58);
      if (hit && hit.dist < HALF_W + 0.78) continue;
      const h = hit ? terrain.carve(raw, hit) : raw;
      if (h < 0.35) continue;
      // no grass on steep rock
      const nx = terrain.rawHeight(x + 1.5, z) - terrain.rawHeight(x - 1.5, z);
      const nz = terrain.rawHeight(x, z + 1.5) - terrain.rawHeight(x, z - 1.5);
      const slope = Math.hypot(nx, nz) / 3;
      if (slope > 0.95) continue;
      // clumping noise
      const clump = terrain.moisture(x * 2.1, z * 2.1);
      if (rng.float() > 0.45 + clump * 0.5) continue;
      const sc = 0.78 + rng.float() * 0.42 + clump * 0.12;
      const sy = (0.72 + rng.float() * 0.32) * sc;
      _e.set((rng.float() - 0.5) * 0.25, rng.float() * Math.PI * 2, (rng.float() - 0.5) * 0.25, 'YXZ');
      _q.setFromEuler(_e);
      _p.set(x, h - 0.02, z);
      _s.set(sc, sy, sc);
      _m.compose(_p, _q, _s);
      _m.toArray(gcap, gn * 16);
      // colour: mostly lush green, drifting toward yellowish when dry
      const dry = clamp(terrain.colorNoise(x * 1.3, z * 1.3) * 0.5 + 0.5 + (rng.float() - 0.5) * 0.35, 0, 1);
      const v = 0.78 + rng.float() * 0.22;
      gc[gn * 3] = v * (0.86 + dry * 0.18);
      gc[gn * 3 + 1] = v * (0.9 + dry * 0.05);
      gc[gn * 3 + 2] = v * (0.84 + (1 - dry) * 0.08);
      gn++;
    }
    gm.count = gn;
    gm.instanceMatrix.needsUpdate = true;
    gm.instanceColor!.needsUpdate = true;

    // ── wildflowers ───────────────────────────────────────────────────────
    const fm = this.flowerSectors[i];
    const fcap = fm.instanceMatrix.array as Float32Array;
    const fc = fm.instanceColor!.array as Float32Array;
    let fn = 0;
    const palette = FLOWER_PALETTES[def.id] ?? ['#fff4e0', '#ffe27a'];
    const ftarget = Math.floor(this.flowerCap * clamp(this.flowerK, 0.05, 1));
    const patchNoise = terrain.moisture(ax * 0.9 + 31, az * 0.9 - 17);
    for (let k = 0; k < ftarget * 5 && fn < this.flowerCap; k++) {
      const ang = a0 + rng.float() * (a1 - a0);
      const rr = Math.sqrt(rng.float()) * R * 0.92;
      const x = ax + Math.cos(ang) * rr;
      const z = az + Math.sin(ang) * rr;
      // flowers grow in patches
      const patch = terrain.moisture(x * 1.7 + 5, z * 1.7 - 3);
      if (rng.float() > clamp((patch - 0.45) * 3.2, 0, 1) * (0.5 + patchNoise * 0.5)) continue;
      const raw = terrain.rawHeight(x, z);
      const hit = road.nearestAmong(list, x, z, 58);
      if (hit && hit.dist < HALF_W + 1.1) continue;
      const h = hit ? terrain.carve(raw, hit) : raw;
      if (h < 0.5) continue;
      const sc = 0.8 + rng.float() * 0.7;
      _e.set(0, rng.float() * Math.PI * 2, 0, 'YXZ');
      _q.setFromEuler(_e);
      _p.set(x, h - 0.01, z);
      _s.set(sc, sc, sc);
      _m.compose(_p, _q, _s);
      _m.toArray(fcap, fn * 16);
      // soft tint on the natural flower colours
      const hex = palette[Math.floor(rng.float() * palette.length)];
      const col = new THREE.Color(hex);
      const dim = 0.82 + rng.float() * 0.3;
      fc[fn * 3] = (0.45 + col.r * 0.55) * dim;
      fc[fn * 3 + 1] = (0.45 + col.g * 0.55) * dim;
      fc[fn * 3 + 2] = (0.45 + col.b * 0.55) * dim;
      fn++;
    }
    fm.count = fn;
    fm.instanceMatrix.needsUpdate = true;
    fm.instanceColor!.needsUpdate = true;
  }

  dispose(): void {
    for (const g of this.grassSectors) g.removeFromParent();
    for (const f of this.flowerSectors) f.removeFromParent();
  }
}
