import * as THREE from 'three';
import { Terrain } from './terrain.ts';
import { Road, DS, HALF_W, type RoadSample } from './road.ts';
import { BIOMES, type BiomeDef, type TreeKind, type Region, type LandmarkId } from './biomes.ts';
import { InstPool, InstanceBag } from './instpool.ts';
import { VCBuilder, structMaterial, sharedStructMaterial, type Col } from './vc.ts';
import type { FloraAssets, FloraTemplate } from './flora.ts';
import { loadGLB, bakeModel } from '../assets/glb.ts';
import * as S from './structures.ts';
import { buildBridgeGeometry } from './bridges.ts';
import { GroundCover } from './grass.ts';
import { hashInts, hash01, Rng, hashString } from '../core/rng.ts';
import { clamp, lerp, smoothstep, TAU } from '../core/math.ts';

/** World-space models baked from CC0 glTF assets (Quaternius). */
export interface BakedAsset {
  geo: THREE.BufferGeometry;
  size: THREE.Vector3;
}

export interface SceneryAssets {
  flora: FloraAssets;
  props: Record<string, BakedAsset>;
  buildings: Record<string, BakedAsset>;
}

const lift = (name: string, base: THREE.Color): THREE.Color => {
  const c = base.clone();
  if (name === 'Snow') return c.set('#f4f6f9');
  if (name === 'Windows') return c.set('#2a3a4a');
  if (name === 'Fire') return c.set('#ff8a3a');
  return c.multiplyScalar(1.34);
};

async function bakeProp(file: string, targetHeight: number): Promise<BakedAsset> {
  const gltf = await loadGLB('/models/' + file + '.glb');
  const baked = bakeModel(gltf.scene, { targetHeight, recolor: lift });
  const b = baked.geo.boundingBox!;
  return { geo: baked.geo, size: new THREE.Vector3().subVectors(b.max, b.min) };
}

/** Load all glTF props & buildings used by the scenery. */
export async function loadSceneryAssets(flora: FloraAssets, onProgress?: (f: number) => void): Promise<SceneryAssets> {
  const propDefs: Array<[string, string, number]> = [
    ['tent', 'props/Tent', 2.3],
    ['campfire', 'props/Bonfire_Fire', 1.05],
    ['log', 'props/WoodLog', 0.46],
    ['backpack', 'props/Backpack', 0.55],
    ['bench', 'village/Bench_1', 0.56],
    ['crate', 'village/Crate', 0.62],
    ['barrel', 'village/Barrel', 0.86],
    ['market', 'village/MarketStand_1', 2.35],
    ['market2', 'village/MarketStand_2', 2.35],
    ['hay', 'village/Hay', 1.35],
    ['well', 'village/Well', 2.0],
    ['gazebo', 'village/Gazebo', 3.1],
    ['cart', 'village/Cart', 1.45],
  ];
  const bldDefs: Array<[string, string, number]> = [
    ['house1', 'village/House_1', 6.2],
    ['house2', 'village/House_2', 6.6],
    ['house3', 'village/House_3', 4.6],
    ['inn', 'village/Inn', 8.2],
  ];
  const total = propDefs.length + bldDefs.length;
  let done = 0;
  const tick = (): void => {
    done++;
    onProgress?.(done / total);
  };
  const props: Record<string, BakedAsset> = {};
  const buildings: Record<string, BakedAsset> = {};
  await Promise.all([
    ...propDefs.map(async ([key, file, h]) => {
      try {
        props[key] = await bakeProp(file, h);
      } catch (e) {
        console.error('[16] prop load failed', file, e);
      }
      tick();
    }),
    ...bldDefs.map(async ([key, file, h]) => {
      try {
        buildings[key] = await bakeProp(file, h);
      } catch (e) {
        console.error('[16] building load failed', file, e);
      }
      tick();
    }),
  ]);
  return { flora, props, buildings };
}

export interface LandmarkInfo {
  regionIndex: number;
  type: Exclude<LandmarkId, null>;
  x: number;
  y: number;
  z: number;
  s: number;
  label: string;
  jp: string;
  discovered: boolean;
}

export interface FirePoint {
  x: number;
  y: number;
  z: number;
  kind: 'campfire' | 'steam' | 'lantern';
}

interface Collider {
  x: number;
  z: number;
  r: number;
}

interface ScatterChunk {
  key: number;
  cx: number;
  cz: number;
  bag: InstanceBag;
  colliders: Collider[];
}

interface RoadChunk {
  index: number;
  group: THREE.Group;
  bag: InstanceBag;
  colliders: Collider[];
  builder: VCBuilder;
  builderMesh: THREE.Mesh | null;
}

interface BuildingTemplate {
  geo: THREE.BufferGeometry;
  w: number;
  d: number;
  label: string;
  jp: string;
}

const CHUNK = 128;
const SCATTER_R = 3;

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);

function pickWeighted(weights: Partial<Record<TreeKind, number>>, rng: Rng): TreeKind {
  let tot = 0;
  for (const k in weights) tot += weights[k as TreeKind]!;
  let r = rng.float() * tot;
  for (const k in weights) {
    r -= weights[k as TreeKind]!;
    if (r <= 0) return k as TreeKind;
  }
  return 'broadleaf';
}

export class Scenery {
  readonly scene: THREE.Scene;
  readonly terrain: Terrain;
  readonly road: Road;
  readonly seedStr: string;
  readonly seed: number;

  readonly structMat: THREE.MeshStandardMaterial;
  readonly foliageMat: THREE.MeshStandardMaterial;
  readonly grassMat: THREE.MeshStandardMaterial;
  readonly flowerMat: THREE.MeshStandardMaterial;
  readonly floraTemplates: Record<TreeKind, FloraTemplate[]>;
  readonly assets: SceneryAssets;
  readonly pools: Record<string, InstPool> = {};
  readonly ground: GroundCover;
  /** tree density multiplier from the graphics preset */
  forestScale = 1;

  landmarks: LandmarkInfo[] = [];
  fires: FirePoint[] = [];
  onDiscover?: (lm: LandmarkInfo) => void;

  private scatterChunks = new Map<number, ScatterChunk>();
  private roadChunks = new Map<number, RoadChunk>();
  private bridgeMeshes = new Map<number, { mesh: THREE.Mesh; s0: number; s1: number }>();
  private colliderCells = new Map<number, Collider[]>();
  private buildingCache = new Map<string, BuildingTemplate>();
  private toriiCache = new Map<number, number[]>();
  private regionLandmarkBuilt = new Set<number>();
  private scatterQueue: Array<{ cx: number; cz: number; d: number }> = [];
  private roadQueue: Array<{ index: number; d: number }> = [];
  private lastScx = 1e9;
  private lastScz = 1e9;
  private lastRoadC0 = 1e9;
  private lastRoadC1 = 1e9;
  private currentBiome: BiomeDef = BIOMES.sakura;

  constructor(scene: THREE.Scene, terrain: Terrain, road: Road, seedStr: string, assets: SceneryAssets) {
    this.scene = scene;
    this.terrain = terrain;
    this.road = road;
    this.seedStr = seedStr;
    this.seed = hashString(seedStr);
    this.assets = assets;

    this.structMat = sharedStructMaterial();
    this.foliageMat = structMaterial({ wind: true, key: 'foliage', roughness: 0.9 });
    this.grassMat = structMaterial({ wind: true, key: 'grass', roughness: 0.94, side: THREE.DoubleSide });
    this.flowerMat = structMaterial({ wind: true, key: 'flower', roughness: 0.88, side: THREE.DoubleSide });
    this.floraTemplates = assets.flora.trees;

    // ── instance pools: one per tree variant (real models) ────────────────
    const capsPerVariant: Record<TreeKind, number> = {
      sugi: 520,
      sakura: 200,
      pine: 220,
      maple: 240,
      bamboo: 200,
      bush: 560,
      palm: 200,
      broadleaf: 300,
      birch: 240,
    };
    for (const kind of Object.keys(this.floraTemplates) as TreeKind[]) {
      const variants = this.floraTemplates[kind];
      variants.forEach((tpl, vi) => {
        const p = new InstPool(tpl.geo, this.foliageMat, capsPerVariant[kind], true, true);
        this.pools[`tree_${kind}_${vi}`] = p;
        scene.add(p.mesh);
      });
    }
    const addPool = (name: string, geo: THREE.BufferGeometry, cap: number, cast = true, receive = true): InstPool => {
      const p = new InstPool(geo, this.structMat, cap, cast, receive);
      this.pools[name] = p;
      scene.add(p.mesh);
      return p;
    };
    assets.flora.rocks.forEach((geo, i) => addPool('rock' + i, geo, 260));
    addPool('torii', S.toriiTemplate(), 80);
    addPool('lantern', S.lanternTemplate(), 260);
    addPool('vending', S.vendingTemplate(), 48);
    addPool('delineator', S.delineatorTemplate(), 900, false, true);
    addPool('mirror', S.mirrorTemplate(), 56);
    const propCaps: Record<string, number> = {
      tent: 36,
      campfire: 32,
      log: 60,
      backpack: 40,
      bench: 90,
      crate: 60,
      barrel: 50,
      market: 28,
      market2: 28,
      hay: 36,
      well: 12,
      gazebo: 12,
      cart: 20,
    };
    for (const key of Object.keys(propCaps)) {
      const a = assets.props[key];
      if (a) addPool(key, a.geo, propCaps[key]);
    }
    this.ground = new GroundCover(scene, assets.flora.grass, assets.flora.flower, this.grassMat, this.flowerMat, this.seed);
  }

  // ── colliders ──────────────────────────────────────────────────────────────

  private ckey(cx: number, cz: number): number {
    return (cx + 32768) * 65536 + (cz + 32768);
  }

  private addCollider(list: Collider[], x: number, z: number, r: number): void {
    const c: Collider = { x, z, r };
    list.push(c);
    const k = this.ckey(Math.floor(x / 16), Math.floor(z / 16));
    let arr = this.colliderCells.get(k);
    if (!arr) {
      arr = [];
      this.colliderCells.set(k, arr);
    }
    arr.push(c);
  }

  private removeColliders(list: Collider[]): void {
    for (const c of list) {
      const k = this.ckey(Math.floor(c.x / 16), Math.floor(c.z / 16));
      const arr = this.colliderCells.get(k);
      if (!arr) continue;
      const i = arr.indexOf(c);
      if (i >= 0) arr.splice(i, 1);
    }
    list.length = 0;
  }

  /** Resolve circular collisions. Returns push vector (nx, nz) and whether anything was hit. */
  collide(pos: THREE.Vector3, radius: number): { hit: boolean; nx: number; nz: number } {
    const cx = Math.floor(pos.x / 16);
    const cz = Math.floor(pos.z / 16);
    let hit = false;
    let nx = 0;
    let nz = 0;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const arr = this.colliderCells.get(this.ckey(cx + dx, cz + dz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          const ox = pos.x - c.x;
          const oz = pos.z - c.z;
          const rr = radius + c.r;
          const d2 = ox * ox + oz * oz;
          if (d2 < rr * rr && d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const push = rr - d;
            const ux = ox / d;
            const uz = oz / d;
            pos.x += ux * push;
            pos.z += uz * push;
            nx += ux;
            nz += uz;
            hit = true;
          }
        }
      }
    }
    return { hit, nx, nz };
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  /** Nearest road sample index (coarse scan, then local refine). */
  nearestSampleIndex(x: number, z: number): number {
    const sm = this.road.samples;
    if (sm.length === 0) return -1;
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < sm.length; i += 8) {
      const dx = x - sm[i].x;
      const dz = z - sm[i].z;
      const d = dx * dx + dz * dz;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    for (let i = Math.max(0, best - 10); i < Math.min(sm.length, best + 11); i++) {
      const dx = x - sm[i].x;
      const dz = z - sm[i].z;
      const d = dx * dx + dz * dz;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  biomeAt(x: number, z: number): BiomeDef {
    const i = this.nearestSampleIndex(x, z);
    if (i < 0) return BIOMES.cedar;
    const reg = this.road.regions[this.road.samples[i].region];
    return BIOMES[reg ? reg.biome : 'sakura'];
  }

  private groundAt(x: number, z: number): number {
    return this.terrain.height(x, z);
  }

  // ── public update ──────────────────────────────────────────────────────────

  update(carX: number, carZ: number, carS: number, budgetMs = 4): void {
    const t0 = performance.now();
    // scatter window
    const scx = Math.floor(carX / CHUNK);
    const scz = Math.floor(carZ / CHUNK);
    if (scx !== this.lastScx || scz !== this.lastScz) {
      this.lastScx = scx;
      this.lastScz = scz;
      this.planScatter(scx, scz);
    }
    // road feature window
    const c0 = Math.floor((carS - 360) / CHUNK);
    const c1 = Math.floor((carS + 500) / CHUNK);
    if (c0 !== this.lastRoadC0 || c1 !== this.lastRoadC1) {
      this.lastRoadC0 = c0;
      this.lastRoadC1 = c1;
      this.planRoad(c0, c1);
    }
    // bridges
    this.updateBridges(carS);
    // process queues within budget
    while (this.scatterQueue.length && performance.now() - t0 < budgetMs) {
      const item = this.scatterQueue.shift()!;
      const key = chunkKey(item.cx, item.cz);
      if (!this.scatterChunks.has(key)) this.buildScatterChunk(item.cx, item.cz);
      if (performance.now() - t0 > budgetMs * 2.5) break;
    }
    while (this.roadQueue.length && performance.now() - t0 < budgetMs) {
      const item = this.roadQueue.shift()!;
      if (!this.roadChunks.has(item.index)) this.buildRoadChunk(item.index);
      if (performance.now() - t0 > budgetMs * 2.5) break;
    }
    // biome & grass
    const si = this.nearestSampleIndex(carX, carZ);
    const reg = si >= 0 ? this.road.regions[this.road.samples[si].region] : null;
    const def = reg ? BIOMES[reg.biome] : BIOMES.cedar;
    this.currentBiome = def;
    this.ground.update(carX, carZ, def, this.terrain, this.road, 2);

    // landmark discovery
    for (const lm of this.landmarks) {
      if (lm.discovered) continue;
      const dx = lm.x - carX;
      const dz = lm.z - carZ;
      if (dx * dx + dz * dz < 44 * 44) {
        lm.discovered = true;
        this.onDiscover?.(lm);
      }
    }
  }

  /** Build a good chunk of the world synchronously (used on load / reset). */
  prime(carX: number, carZ: number, carS: number): void {
    const scx = Math.floor(carX / CHUNK);
    const scz = Math.floor(carZ / CHUNK);
    this.lastScx = scx;
    this.lastScz = scz;
    this.planScatter(scx, scz);
    for (;;) {
      const item = this.scatterQueue.shift();
      if (!item) break;
      const r = Math.max(Math.abs(item.cx - scx), Math.abs(item.cz - scz));
      if (r > 2) {
        this.scatterQueue.unshift(item);
        break;
      }
      this.buildScatterChunk(item.cx, item.cz);
    }
    const c0 = Math.floor((carS - 360) / CHUNK);
    const c1 = Math.floor((carS + 500) / CHUNK);
    this.lastRoadC0 = c0;
    this.lastRoadC1 = c1;
    this.planRoad(c0, c1);
    const keep: typeof this.roadQueue = [];
    for (const item of this.roadQueue) {
      if (Math.abs(item.index - Math.floor(carS / CHUNK)) <= 1) this.buildRoadChunk(item.index);
      else keep.push(item);
    }
    this.roadQueue = keep;
    this.updateBridges(carS);
  }

  private planScatter(scx: number, scz: number): void {
    const wanted = new Set<number>();
    const q: Array<{ cx: number; cz: number; d: number }> = [];
    for (let dz = -SCATTER_R; dz <= SCATTER_R; dz++) {
      for (let dx = -SCATTER_R; dx <= SCATTER_R; dx++) {
        const cx = scx + dx;
        const cz = scz + dz;
        const key = chunkKey(cx, cz);
        wanted.add(key);
        if (!this.scatterChunks.has(key)) q.push({ cx, cz, d: dx * dx + dz * dz });
      }
    }
    for (const [key, rec] of this.scatterChunks) {
      if (!wanted.has(key)) {
        rec.bag.removeAll();
        this.removeColliders(rec.colliders);
        this.scatterChunks.delete(key);
      }
    }
    // drop queued items no longer wanted
    this.scatterQueue = this.scatterQueue.filter((i) => wanted.has(chunkKey(i.cx, i.cz)) && !this.scatterChunks.has(chunkKey(i.cx, i.cz)));
    const have = new Set(this.scatterQueue.map((i) => chunkKey(i.cx, i.cz)));
    for (const item of q) if (!have.has(chunkKey(item.cx, item.cz))) this.scatterQueue.push(item);
    this.scatterQueue.sort((a, b) => a.d - b.d);
  }

  private planRoad(c0: number, c1: number): void {
    const wanted = new Set<number>();
    for (let c = Math.max(0, c0); c <= c1; c++) wanted.add(c);
    for (const [idx, rc] of this.roadChunks) {
      if (!wanted.has(idx)) this.disposeRoadChunk(idx, rc);
    }
    this.roadChunks.forEach((_, idx) => {});
    // remove bridges no longer wanted
    for (const [id, b] of this.bridgeMeshes) {
      if (b.s1 < c0 * CHUNK - 60 || b.s0 > c1 * CHUNK + 60) {
        b.mesh.removeFromParent();
        b.mesh.geometry.dispose();
        this.bridgeMeshes.delete(id);
      }
    }
    const mid = (c0 + c1) / 2;
    this.roadQueue = this.roadQueue.filter((i) => wanted.has(i.index) && !this.roadChunks.has(i.index));
    const have = new Set(this.roadQueue.map((i) => i.index));
    for (const c of wanted) {
      if (!this.roadChunks.has(c) && !have.has(c)) this.roadQueue.push({ index: c, d: Math.abs(c - mid) });
    }
    this.roadQueue.sort((a, b) => a.d - b.d);
  }

  private disposeRoadChunk(idx: number, rc: RoadChunk): void {
    rc.bag.removeAll();
    this.removeColliders(rc.colliders);
    // allow region landmarks inside this chunk to be rebuilt if the player returns
    const cs0 = idx * CHUNK;
    const cs1 = cs0 + CHUNK;
    for (const region of this.road.regions) {
      if (region.endS >= cs0 - 70 && region.startS <= cs1 + 70) this.regionLandmarkBuilt.delete(region.index);
    }
    rc.group.removeFromParent();
    rc.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.userData.owned) m.geometry.dispose();
    });
    this.roadChunks.delete(idx);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SCATTER CHUNKS (trees, bushes, rocks)
  // ══════════════════════════════════════════════════════════════════════════

  private buildScatterChunk(cx: number, cz: number): void {
    const terrain = this.terrain;
    const road = this.road;
    const key = chunkKey(cx, cz);
    const bag = new InstanceBag();
    const colliders: Collider[] = [];
    const x0 = cx * CHUNK - CHUNK / 2;
    const z0 = cz * CHUNK - CHUNK / 2;
    const rng = new Rng(hashInts(this.seed, cx * 73856093, cz * 19349663));

    // biome by nearest road region
    const si = this.nearestSampleIndex(x0 + 64, z0 + 64);
    const reg: Region | undefined = si >= 0 ? road.regions[road.samples[si].region] : undefined;
    const def: BiomeDef = reg ? BIOMES[reg.biome] : BIOMES.cedar;
    const list = road.collectRect(x0 - 24, z0 - 24, x0 + CHUNK + 24, z0 + CHUNK + 24);
    const clearR = def.buildings > 0.15 ? 15.5 : 8.4;

    const tryGround = (x: number, z: number, maxDist = 58): { h: number; raw: number; ok: boolean; roadDist: number } => {
      const raw = terrain.rawHeight(x, z);
      const hit = road.nearestAmong(list, x, z, maxDist);
      const ok = !hit || hit.dist >= clearR;
      const h = hit ? terrain.carve(raw, hit) : raw;
      return { h, raw, ok, roadDist: hit ? hit.dist : 999 };
    };

    // ── trees ──────────────────────────────────────────────────────────────
    const cells = 8;
    const cell = CHUNK / cells;
    for (let iz = 0; iz < cells; iz++) {
      for (let ix = 0; ix < cells; ix++) {
        const x = x0 + (ix + rng.float()) * cell;
        const z = z0 + (iz + rng.float()) * cell;
        // forest patchiness
        const patch = terrain.moisture(x * 0.75 + 13, z * 0.75 - 7);
        const dens = def.forest * this.forestScale * clamp((patch - 0.3) * 2.6, 0.08, 1.15);
        if (rng.float() > dens * 0.58) continue;
        const g = tryGround(x, z);
        if (!g.ok || g.raw < 1.3) continue;
        if (g.raw > terrain.snowLine + 28) continue;
        // slope check
        const sx = terrain.rawHeight(x + 2, z) - terrain.rawHeight(x - 2, z);
        const sz = terrain.rawHeight(x, z + 2) - terrain.rawHeight(x, z - 2);
        const slope = Math.hypot(sx, sz) / 4;
        if (slope > 0.82) continue;
        const kind = pickWeighted(def.trees, rng);
        const variants = this.floraTemplates[kind];
        if (!variants || variants.length === 0) continue;
        const vi = Math.floor(rng.float() * variants.length) % variants.length;
        const pool = this.pools[`tree_${kind}_${vi}`];
        const tpl = variants[vi];
        if (!pool || !tpl) continue;
        const sc = (kind === 'bush' ? 0.8 : 0.82) + rng.float() * (kind === 'sugi' ? 0.36 : 0.34);
        const sy = sc * (0.9 + rng.float() * 0.24);
        const tint = 0.9 + rng.float() * 0.2;
        const hue = 0.95 + rng.float() * 0.1;
        const idx = pool.add(
          bag.list(pool),
          x,
          g.h - 0.06,
          z,
          rng.float() * TAU,
          sc,
          sy,
          sc,
          0,
          0,
          tint * hue,
          tint,
          tint * (2 - hue),
        );
        if (idx >= 0 && tpl.collision > 0) this.addCollider(colliders, x, z, tpl.collision * sc);
      }
    }

    // ── rocks ──────────────────────────────────────────────────────────────
    const nRocks = 2 + Math.floor(rng.float() * 3);
    for (let k = 0; k < nRocks; k++) {
      const x = x0 + rng.float() * CHUNK;
      const z = z0 + rng.float() * CHUNK;
      const g = tryGround(x, z, 12);
      if (!g.ok || g.raw < 0.6) continue;
      const sx = terrain.rawHeight(x + 2, z) - terrain.rawHeight(x - 2, z);
      const sz = terrain.rawHeight(x, z + 2) - terrain.rawHeight(x, z - 2);
      const slope = Math.hypot(sx, sz) / 4;
      if (slope < 0.18 && rng.float() > 0.3) continue;
      const rockNames = Object.keys(this.pools).filter((n) => n.startsWith('rock'));
      if (rockNames.length === 0) continue;
      const pool = this.pools[rockNames[k % rockNames.length]];
      const sc = 0.6 + rng.float() * 1.9;
      const tint = 0.88 + rng.float() * 0.22;
      const idx = pool.add(bag.list(pool), x, g.h - sc * 0.22, z, rng.float() * TAU, sc, sc * (0.8 + rng.float() * 0.4), sc, 0, 0, tint, tint, tint);
      if (idx >= 0 && sc > 0.9) this.addCollider(colliders, x, z, sc * 0.6);
    }

    // ── extra bushes in open meadows ───────────────────────────────────────
    if (def.forest < 0.7) {
      const variants = this.floraTemplates.bush;
      const n = Math.floor(def.forest * 7 * this.forestScale + rng.float() * 3);
      for (let k = 0; k < n && variants.length; k++) {
        const x = x0 + rng.float() * CHUNK;
        const z = z0 + rng.float() * CHUNK;
        const g = tryGround(x, z);
        if (!g.ok || g.raw < 1.4) continue;
        const vi = Math.floor(rng.float() * variants.length) % variants.length;
        const bush = this.pools[`tree_bush_${vi}`];
        const sc = 0.85 + rng.float() * 0.8;
        const tint = 0.9 + rng.float() * 0.22;
        bush.add(bag.list(bush), x, g.h - 0.05, z, rng.float() * TAU, sc, sc, sc, 0, 0, tint, tint, tint);
      }
    }

    this.scatterChunks.set(key, { key, cx, cz, bag, colliders });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ROAD FEATURE CHUNKS
  // ══════════════════════════════════════════════════════════════════════════

  private toriiPositionsFor(region: Region): number[] {
    let arr = this.toriiCache.get(region.index);
    if (arr) return arr;
    arr = [];
    const def = BIOMES[region.biome];
    const rng = new Rng(hashInts(this.seed, region.seed, 31));
    const roll = rng.float();
    const tunnelRoll = rng.float();
    const start = region.startS + 20 + rng.float() * 14;
    const forceTunnel = region.landmark === 'torii-path';
    if (forceTunnel || (roll < def.torii && tunnelRoll < 0.4)) {
      const n = rng.int(6, 9);
      const gap = rng.range(5.4, 6.8);
      for (let k = 0; k < n; k++) arr.push(start + k * gap);
    } else if (roll < def.torii) {
      arr.push(start);
      if (rng.float() < 0.35) arr.push(start + 120 + rng.float() * 90);
    }
    // limit to region
    arr = arr.filter((s) => s < region.endS - 12);
    this.toriiCache.set(region.index, arr);
    return arr;
  }

  /** Deterministic building slot decision shared by placement & neighbour checks. */
  private slotInfo(region: Region, slotIdx: number): { kind: string; variant: number; side: number } | null {
    const def = BIOMES[region.biome];
    if (def.buildings <= 0) return null;
    const h = hash01(this.seed ^ 0x51ab, region.seed, slotIdx * 7 + 3);
    const isVillage = region.biome === 'village';
    const chance = def.buildings * (isVillage ? 0.8 : 0.46);
    if (h > chance) return null;
    const side = hash01(this.seed ^ 0x77cc, region.seed, slotIdx * 7 + 5) < 0.5 ? -1 : 1;
    const hv = hash01(this.seed ^ 0x1f3d, region.seed, slotIdx * 7 + 9);
    let kind = 'house1';
    switch (region.biome) {
      case 'village':
        kind = hv < 0.4 ? 'house1' : hv < 0.66 ? 'house2' : hv < 0.86 ? 'inn' : 'house3';
        break;
      case 'farm':
        kind = hv < 0.55 ? 'house1' : hv < 0.8 ? 'house3' : 'inn';
        break;
      case 'sakura':
        kind = hv < 0.45 ? 'house1' : hv < 0.8 ? 'house3' : 'house2';
        break;
      case 'coast':
        kind = hv < 0.6 ? 'house1' : hv < 0.85 ? 'house3' : 'inn';
        break;
      case 'highland':
        kind = hv < 0.65 ? 'house1' : 'house3';
        break;
      case 'snow':
        kind = hv < 0.55 ? 'house2' : hv < 0.85 ? 'house1' : 'inn';
        break;
      default:
        kind = 'house3';
        break;
    }
    return { kind, variant: 0, side };
  }

  private getBuilding(kind: string): BuildingTemplate | null {
    const cached = this.buildingCache.get(kind);
    if (cached) return cached;
    const a = this.assets.buildings[kind] ?? this.assets.buildings.house1;
    if (!a) return null;
    const t: BuildingTemplate = { geo: a.geo, w: a.size.x, d: a.size.z, label: kind, jp: '' };
    this.buildingCache.set(kind, t);
    return t;
  }

  private buildRoadChunk(index: number): void {
    const road = this.road;
    const terrain = this.terrain;
    const s0 = index * CHUNK;
    const s1 = s0 + CHUNK;
    road.ensure(s1 + 220);
    const bag = new InstanceBag();
    const colliders: Collider[] = [];
    const group = new THREE.Group();
    const builder = new VCBuilder();
    const rec: RoadChunk = { index, group, bag, colliders, builder, builderMesh: null };

    const sm = road.samples;
    const i0 = Math.max(0, Math.floor(s0 / DS));
    const i1 = Math.min(sm.length - 1, Math.floor(s1 / DS));
    if (i1 <= i0) {
      this.roadChunks.set(index, rec);
      return;
    }

    const groundSafe = (x: number, z: number): number => {
      const hit = road.nearest(x, z, 9);
      if (hit && hit.dist < HALF_W + 0.5) return hit.y;
      return terrain.height(x, z);
    };

    // ── guardrails + delineators ───────────────────────────────────────────
    const railColor = '#e7e4da';
    const railDark = '#c9c6bc';
    for (const side of [-1, 1]) {
      let runStart = -1;
      let prevPoint: THREE.Vector3 | null = null;
      const flush = (endI: number): void => {
        if (runStart >= 0 && endI - runStart >= 2 && prevPoint) {
          // nothing extra: beams were added incrementally
        }
        runStart = -1;
        prevPoint = null;
      };
      for (let i = i0; i <= i1; i++) {
        const s = sm[i];
        const edgeX = s.x + s.nx * side * (HALF_W + 0.62);
        const edgeZ = s.z + s.nz * side * (HALF_W + 0.62);
        const onBridge = s.bridgeType > 0 && s.bridge > 0.25;
        const outX = s.x + s.nx * side * (HALF_W + 3.0);
        const outZ = s.z + s.nz * side * (HALF_W + 3.0);
        const drop = s.y - terrain.rawHeight(outX, outZ);
        const curve = Math.abs(s.k);
        const want = !onBridge && (drop > 2.2 || (curve > 0.015 && drop > 1.1) || (curve > 0.026 && drop > 0.5));
        if (want) {
          if (runStart < 0) {
            runStart = i;
            prevPoint = new THREE.Vector3(edgeX, s.y + 0.62, edgeZ);
            // start post
            builder.box(0.1, 0.78, 0.1, [edgeX, s.y + 0.39, edgeZ], railDark, [0, 0, 0], { r: 0.012 });
          }
          const p = new THREE.Vector3(edgeX, s.y + 0.62, edgeZ);
          if (prevPoint) {
            // rail beam
            const mid = prevPoint.clone().add(p).multiplyScalar(0.5);
            const dir = p.clone().sub(prevPoint);
            const len = dir.length();
            if (len > 0.05) {
              const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
              const e = new THREE.Euler().setFromQuaternion(q);
              builder.add(new THREE.BoxGeometry(0.075, len + 0.02, 0.3), railColor, [mid.x, mid.y, mid.z], [e.x, e.y, e.z], [1, 1, 1], { colorTop: '#f2f0e8' });
            }
          }
          prevPoint = p;
          if (i % 2 === 0) {
            builder.box(0.1, 0.8, 0.1, [edgeX, s.y + 0.38, edgeZ], railDark, [0, 0, 0], { r: 0.012 });
            this.addCollider(colliders, edgeX, edgeZ, 0.42);
          }
        } else {
          flush(i);
          // delineator posts on curves / small drops
          if (!onBridge && i % 4 === 0 && (curve > 0.008 || drop > 1.2)) {
            const dx = s.x + s.nx * side * (HALF_W + 0.95);
            const dz = s.z + s.nz * side * (HALF_W + 0.95);
            const pool = this.pools.delineator;
            pool.add(bag.list(pool), dx, s.y - 0.02, dz, 0, 1, 1, 1, 0, 0, 1, 1, 1);
          }
        }
      }
      flush(i1);
    }

    // ── utility poles + wires ──────────────────────────────────────────────
    const poleStart = Math.floor((s0 - 19) / 38);
    const poleEnd = Math.floor((s1 + 19) / 38);
    for (let p = poleStart; p <= poleEnd; p++) {
      const sPole = p * 38 + 19;
      if (sPole < s0 || sPole >= s1 || sPole < 6) continue;
      const f = road.frameAt(sPole);
      const reg = road.regions[f.region];
      const def = reg ? BIOMES[reg.biome] : def_fallback();
      const wantsPoles = def.buildings > 0.12 || reg?.biome === 'coast' || reg?.biome === 'sakura' || reg?.biome === 'highland' || reg?.biome === 'autumn';
      if (!wantsPoles) continue;
      if (f.bridge > 0.1) continue;
      const side = hash01(this.seed, p, 3) < 0.72 ? -1 : 1;
      const lat = side * (HALF_W + 2.15);
      const px = f.x + f.nx * lat;
      const pz = f.z + f.nz * lat;
      const py = Math.min(groundSafe(px, pz), f.y + 0.4) - 0.05;
      const yaw = Math.atan2(f.tx, f.tz);
      const pole = '#8f8c85';
      builder.cyl(0.11, 0.17, 8.8, [px, py + 4.4, pz], pole, [0, 0, 0], 7, { colorTop: '#a8a59d' });
      // crossarms perpendicular to road
      const armY1 = py + 8.1;
      const armY2 = py + 7.45;
      const armW = 1.8;
      _q.setFromEuler(new THREE.Euler(0, yaw, 0));
      const addArm = (y: number, w: number): void => {
        builder.add(new THREE.BoxGeometry(w, 0.1, 0.1), '#6f6c66', [px, y, pz], [0, yaw, 0]);
        for (const off of [-w * 0.42, 0, w * 0.42]) {
          const wx = px + f.nx * off;
          const wz = pz + f.nz * off;
          builder.cyl(0.055, 0.07, 0.16, [wx, y + 0.12, wz], '#d8d4c8', [0, 0, 0], 6);
        }
      };
      addArm(armY1, armW);
      addArm(armY2, armW * 0.76);
      if (p % 3 === 0) {
        // transformer drum
        builder.cyl(0.3, 0.3, 0.78, [px - f.tx * 0.42, py + 6.5, pz - f.tz * 0.42], '#86837d', [0, 0, 0], 10);
        builder.cyl(0.32, 0.32, 0.1, [px - f.tx * 0.42, py + 6.93, pz - f.tz * 0.42], '#6f6c66', [0, 0, 0], 10);
      }
      this.addCollider(colliders, px, pz, 0.42);
      // wires to the next pole
      const sNext = sPole + 38;
      const fn = road.frameAt(sNext - 0.5);
      if (fn.s === sNext - 0.5) {
        const nlat = (hash01(this.seed, p + 1, 3) < 0.72 ? -1 : 1) * (HALF_W + 2.15);
        const npx = fn.x + fn.nx * nlat;
        const npz = fn.z + fn.nz * nlat;
        const npy = Math.min(groundSafe(npx, npz), fn.y + 0.4) - 0.05;
        if (Math.hypot(npx - px, npz - pz) < 52) {
          const attaches: Array<[number, number]> = [
            [-0.74, armY1 + 0.16],
            [0, armY1 + 0.16],
            [0.74, armY1 + 0.16],
            [-0.55, armY2 + 0.16],
            [0.55, armY2 + 0.16],
          ];
          for (const [off, ay] of attaches) {
            const ax = px + f.nx * off;
            const az = pz + f.nz * off;
            const bx = npx + fn.nx * off;
            const bz = npz + fn.nz * off;
            const by = ay - py + npy;
            const segs = 6;
            let prevX = ax;
            let prevY = ay;
            let prevZ = az;
            for (let k = 1; k <= segs; k++) {
              const t = k / segs;
              const cx = lerp(ax, bx, t);
              const cz = lerp(az, bz, t);
              const cy = lerp(ay, by, t) - Math.sin(t * Math.PI) * 0.85;
              _v.set(prevX, prevY, prevZ);
              _v2.set(cx, cy, cz);
              addThinBeam(builder, _v, _v2, '#2c2e33');
              prevX = cx;
              prevY = cy;
              prevZ = cz;
            }
          }
        }
      }
    }

    // ── torii gates ────────────────────────────────────────────────────────
    for (const region of road.regions) {
      if (region.endS < s0 || region.startS > s1) continue;
      for (const sT of this.toriiPositionsFor(region)) {
        if (sT < s0 || sT >= s1) continue;
        const f = road.frameAt(sT);
        if (f.bridge > 0.15) continue;
        const yaw = Math.atan2(f.tx, f.tz);
        const y = groundSafe(f.x, f.z) - 0.03;
        const pool = this.pools.torii;
        pool.add(bag.list(pool), f.x, y, f.z, yaw, 1, 1.02, 1, 0, 0, 1, 1, 1);
        this.addCollider(colliders, f.x + f.nx * 4.55, f.z + f.nz * 4.55, 0.5);
        this.addCollider(colliders, f.x - f.nx * 4.55, f.z - f.nz * 4.55, 0.5);
      }
    }

    // ── buildings, vending machines, bus stops ─────────────────────────────
    this.placeBuildings(rec, s0, s1);

    // ── curve mirrors ──────────────────────────────────────────────────────
    for (let i = i0; i <= i1; i += 6) {
      const s = sm[i];
      if (Math.abs(s.k) < 0.016 || (s.bridgeType > 0 && s.bridge > 0.2)) continue;
      if (hash01(this.seed, i, 71) > 0.5) continue;
      const side = s.k > 0 ? -1 : 1; // outer side of the bend
      const lat = side * (HALF_W + 1.0);
      const x = s.x + s.nx * lat;
      const z = s.z + s.nz * lat;
      const y = Math.min(groundSafe(x, z), s.y + 0.3) - 0.02;
      const yaw = Math.atan2(s.tx, s.tz) + (side > 0 ? 0.9 : Math.PI - 0.9);
      const pool = this.pools.mirror;
      pool.add(bag.list(pool), x, y, z, yaw, 1, 1, 1, 0, 0, 1, 1, 1);
      this.addCollider(colliders, x, z, 0.25);
    }

    // ── landmarks tied to regions ──────────────────────────────────────────
    for (const region of road.regions) {
      if (region.endS < s0 - 60 || region.startS > s1 + 60) continue;
      this.tryBuildLandmark(rec, region, s0, s1);
    }

    // finalize merged static mesh
    if (builder.vertexCount > 0) {
      const geo = builder.build();
      const mesh = new THREE.Mesh(geo, this.structMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.userData.owned = true;
      group.add(mesh);
      rec.builderMesh = mesh;
    }
    this.scene.add(group);
    this.roadChunks.set(index, rec);
  }

  private placeBuildings(rec: RoadChunk, s0: number, s1: number): void {
    const road = this.road;
    const terrain = this.terrain;
    const slotLen = 9.5;
    const k0 = Math.floor(s0 / slotLen);
    const k1 = Math.floor(s1 / slotLen);
    for (let k = k0; k <= k1; k++) {
      const s = k * slotLen + 4.5;
      if (s < s0 || s >= s1 || s < 30) continue;
      const f = road.frameAt(s);
      if (f.bridge > 0.02) continue;
      const region = road.regions[f.region];
      if (!region) continue;
      const info = this.slotInfo(region, k);
      if (!info) continue;
      // enforce spacing: skip if the previous slot on the same side was also occupied
      const prev = this.slotInfo(region, k - 1);
      if (prev && prev.side === info.side) continue;
      const tpl = this.getBuilding(info.kind);
      if (!tpl) continue;
      const side = info.side;
      const jitter = hash01(region.seed, k, 13) * 0.7;
      const centerLat = side * (HALF_W + 1.55 + tpl.d / 2 + jitter);
      const cx = f.x + f.nx * centerLat;
      const cz = f.z + f.nz * centerLat;
      const yaw0 = Math.atan2(f.tx, f.tz);
      const yawB = yaw0 - side * (Math.PI / 2) + (hash01(region.seed, k, 17) - 0.5) * 0.1;
      // ground fit
      const sy = Math.sin(yawB);
      const cy = Math.cos(yawB);
      let hMin = Infinity;
      let hMax = -Infinity;
      let water = false;
      for (const [ox, oz] of [
        [0, 0],
        [-tpl.w / 2, -tpl.d / 2],
        [tpl.w / 2, -tpl.d / 2],
        [-tpl.w / 2, tpl.d / 2],
        [tpl.w / 2, tpl.d / 2],
      ] as Array<[number, number]>) {
        const wx = cx + ox * cy + oz * sy;
        const wz = cz - ox * sy + oz * cy;
        const h = terrain.rawHeight(wx, wz);
        if (h < 0.4) water = true;
        if (h < hMin) hMin = h;
        if (h > hMax) hMax = h;
      }
      if (water || hMax - hMin > 2.8) continue;
      const baseY = hMin + 0.06;
      const mesh = new THREE.Mesh(tpl.geo, this.structMat);
      mesh.position.set(cx, baseY, cz);
      mesh.rotation.y = yawB;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      rec.group.add(mesh);
      const cr = Math.max(tpl.w, tpl.d) * 0.42;
      this.addCollider(rec.colliders, cx, cz, cr);
      // occasional vending machine in front (toward the road side)
      const vh = hash01(region.seed, k, 23);
      const hasVending = info.kind !== 'house3' && vh < 0.28;
      if (hasVending) {
        const lat = side * (HALF_W + 1.25);
        const vx = f.x + f.nx * lat;
        const vz = f.z + f.nz * lat;
        const vy = Math.min(this.groundAt(vx, vz), f.y + 0.15);
        const yawV = Math.atan2(-f.nx * side, -f.nz * side);
        const pool = this.pools.vending;
        pool.add(rec.bag.list(pool), vx, vy, vz, yawV, 1, 1, 1, 0, 0, 1, 1, 1);
        this.addCollider(rec.colliders, vx, vz, 0.55);
      }
    }
    // bus stop shelters replaced by market stalls near villages
    for (const region of this.road.regions) {
      if (region.endS < s0 - 20 || region.startS > s1 + 20) continue;
      if (region.biome !== 'village' && region.biome !== 'farm') continue;
      const bh = hash01(this.seed, region.seed, 91);
      if (bh > 0.4) continue;
      const sStop = region.startS + (region.endS - region.startS) * (0.35 + bh);
      if (sStop < s0 || sStop >= s1) continue;
      const f = road.frameAt(sStop);
      if (f.bridge > 0.05) continue;
      const side = bh > 0.2 ? 1 : -1;
      const lat = side * (HALF_W + 2.6);
      const bx = f.x + f.nx * lat;
      const bz = f.z + f.nz * lat;
      const by = this.groundAt(bx, bz);
      const yaw0 = Math.atan2(f.tx, f.tz);
      const yawB = yaw0 - side * (Math.PI / 2);
      const pool = this.pools[bh > 0.1 ? 'market' : 'market2'];
      if (!pool) continue;
      pool.add(rec.bag.list(pool), bx, by - 0.03, bz, yawB, 1, 1, 1, 0, 0, 1, 1, 1);
      this.addCollider(rec.colliders, bx, bz, 1.1);
    }
  }

  // ── landmarks ──────────────────────────────────────────────────────────────

  private tryBuildLandmark(rec: RoadChunk, region: Region, s0: number, s1: number): void {
    if (!region.landmark) return;
    const type = region.landmark;
    if (type === 'torii-path') {
      // torii positions handle it; register the landmark at region start
      if (this.regionLandmarkBuilt.has(region.index)) return;
      const s = region.startS + 24;
      if (s < s0 || s >= s1) return;
      const f = this.road.frameAt(s);
      this.regionLandmarkBuilt.add(region.index);
      const jp = this.road.samples[Math.min(this.road.samples.length - 1, Math.floor(s / DS))];
      if (!jp) return;
      // pick a sample safely inside the generated road
      const f2 = this.road.frameAt(Math.min(s, this.road.lengthS - 4));
      this.addLandmark({ regionIndex: region.index, type, x: f2.x, y: f2.y, z: f2.z, s, label: 'Torii path', jp: '鳥居', discovered: false });
      return;
    }
    if (this.regionLandmarkBuilt.has(region.index)) return;
    const len = region.endS - region.startS;
    const s = region.startS + len * 0.45;
    if (s < s0 + 8 || s >= s1 - 8) return;
    const f = this.road.frameAt(s);
    if (f.bridge > 0.05) return;
    const yaw0 = Math.atan2(f.tx, f.tz);
    const rng = new Rng(hashInts(this.seed, region.seed, 77));
    const side = rng.float() < 0.5 ? -1 : 1;
    const road = this.road;

    // find a decent flat lateral spot
    const findSpot = (startLat: number, endLat: number): { x: number; z: number; y: number; lat: number } | null => {
      let best: { x: number; z: number; y: number; lat: number } | null = null;
      let bestSpread = 1e9;
      for (let latAbs = startLat; latAbs <= endLat; latAbs += 1.2) {
        const lat = side * latAbs;
        const x = f.x + f.nx * lat;
        const z = f.z + f.nz * lat;
        let hMin = Infinity;
        let hMax = -Infinity;
        for (const [ox, oz] of [[0, 0], [1.8, 1.8], [-1.8, 1.8], [1.8, -1.8], [-1.8, -1.8]] as Array<[number, number]>) {
          const h = this.terrain.rawHeight(x + ox, z + oz);
          if (h < hMin) hMin = h;
          if (h > hMax) hMax = h;
        }
        if (hMin < 0.9) continue;
        const spread = hMax - hMin;
        const away = Math.abs(latAbs - (startLat + endLat) * 0.5) * 0.12;
        const score = spread + away + (latAbs - startLat) * 0.05;
        if (score < bestSpread) {
          bestSpread = score;
          best = { x, z, y: (hMin + hMax) / 2, lat };
        }
      }
      return best;
    };

    const addMesh = (geo: THREE.BufferGeometry, x: number, y: number, z: number, yaw: number, scale = 1, owned = false): void => {
      const mesh = new THREE.Mesh(geo, this.structMat);
      mesh.position.set(x, y, z);
      mesh.rotation.y = yaw;
      mesh.scale.setScalar(scale);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      if (owned) mesh.userData.owned = true;
      rec.group.add(mesh);
    };
    const addPool = (name: string, x: number, y: number, z: number, yaw: number, scale = 1): void => {
      const pool = this.pools[name];
      pool.add(rec.bag.list(pool), x, y, z, yaw, scale, scale, scale, 0, 0, 1, 1, 1);
    };

    if (type === 'camp') {
      const spot = findSpot(HALF_W + 4.6, HALF_W + 8.5);
      if (!spot) return;
      this.regionLandmarkBuilt.add(region.index);
      const { x, z, y } = spot;
      const face = yaw0 - side * (Math.PI / 2) + Math.PI + rng.range(-0.4, 0.4);
      addPool('tent', x, y - 0.02, z, face, 1.0);
      this.addCollider(rec.colliders, x, z, 2.1);
      const fx = x + Math.sin(yaw0) * 3.6;
      const fz = z + Math.cos(yaw0) * 3.6;
      const fy = this.groundAt(fx, fz);
      addPool('campfire', fx, fy - 0.02, fz, rng.float() * 6, 1);
      addPool('log', fx + 1.3, fy - 0.02, fz + 0.7, 0.5, 1.15);
      addPool('log', fx - 1.1, fy - 0.02, fz + 1.0, 1.9, 1.15);
      addPool('lantern', fx - 1.8, fy - 0.03, fz - 1.6, 0.3, 0.85);
      addPool('backpack', x - 1.0, y, z + 1.1, 0.6, 1);
      addPool('crate', x + 1.4, y, z + 1.0, 0.4, 1);
      this.addCollider(rec.colliders, fx, fz, 0.8);
      this.fires.push({ x: fx, y: fy + 0.35, z: fz, kind: 'campfire' });
      this.addLandmark({ regionIndex: region.index, type, x: fx, y: fy, z: fz, s, label: 'Campsite', jp: '焚き火', discovered: false });
    } else if (type === 'tea-house') {
      const spot = findSpot(HALF_W + 4.6, HALF_W + 8.0);
      if (!spot) return;
      this.regionLandmarkBuilt.add(region.index);
      const face = yaw0 - side * (Math.PI / 2);
      addPool('gazebo', spot.x, spot.y - 0.06, spot.z, face, 1.35);
      this.addCollider(rec.colliders, spot.x, spot.z, 1.9);
      // market stall beside it + vending machine + bench
      const mx = spot.x - f.tx * 3.5 - f.nx * side * 0.6;
      const mz = spot.z - f.tz * 3.5 - f.nz * side * 0.6;
      addPool('market', mx, this.groundAt(mx, mz), mz, face, 1.0);
      this.addCollider(rec.colliders, mx, mz, 1.1);
      const vx = spot.x + f.tx * 3.2;
      const vz = spot.z + f.tz * 3.2;
      const vy = this.groundAt(vx, vz);
      addPool('vending', vx, vy, vz, face, 1);
      this.addCollider(rec.colliders, vx, vz, 0.55);
      const bx = spot.x + f.tx * 5.0;
      const bz = spot.z + f.tz * 5.0;
      addPool('bench', bx, this.groundAt(bx, bz), bz, face, 1);
      addPool('lantern', bx + f.nx * side * 1.0, this.groundAt(bx + f.nx * side * 1.0, bz + f.nz * side * 1.0), bz + f.nz * side * 1.0, 0, 1);
      this.addLandmark({ regionIndex: region.index, type, x: spot.x, y: spot.y, z: spot.z, s, label: 'Tea house', jp: '茶屋', discovered: false });
    } else if (type === 'onsen') {
      const spot = findSpot(HALF_W + 5.2, HALF_W + 9.5);
      if (!spot) return;
      this.regionLandmarkBuilt.add(region.index);
      const { x, z, y } = spot;
      // rock-rimmed pool
      for (let k = 0; k < 11; k++) {
        const a = (k / 11) * TAU + rng.range(-0.1, 0.1);
        const rr = 2.3 + rng.range(-0.15, 0.2);
        const rp = this.pools['rock' + (k % 6)];
        if (!rp) continue;
        rp.add(rec.bag.list(rp), x + Math.cos(a) * rr, y - 0.22, z + Math.sin(a) * rr, rng.float() * TAU, 0.75 + rng.float() * 0.3, 0.6, 0.75, 0, 0, 1, 1, 1);
      }
      // water surface
      const waterGeo = new THREE.CylinderGeometry(2.15, 2.15, 0.16, 20);
      const wb = new VCBuilder();
      wb.add(waterGeo, '#5fa9ad', [x, y - 0.06, z], [0, 0, 0], [1, 1, 1], { colorTop: '#8fd0cf' });
      const wmesh = new THREE.Mesh(wb.build(), this.structMat);
      wmesh.receiveShadow = true;
      wmesh.matrixAutoUpdate = false;
      wmesh.updateMatrix();
      wmesh.userData.owned = true;
      rec.group.add(wmesh);
      // small fence behind
      const fb = new VCBuilder();
      for (let k = 0; k < 5; k++) {
        const a = (k - 2) * 0.42;
        const fx = x + (Math.cos(a) * 3.2) * side;
        const fz = z + Math.sin(a) * 3.2 + 1.0;
        const fy = this.groundAt(fx, fz);
        fb.box(0.13, 1.05, 0.13, [fx, fy + 0.5, fz], '#6b5039', [0, 0, 0], { colorTop: '#8a6b4e' });
        if (k > 0) {
          const pa = (k - 3) * 0.42;
          const px2 = x + (Math.cos(pa) * 3.2) * side;
          const pz2 = z + Math.sin(pa) * 3.2 + 1.0;
          const py2 = this.groundAt(px2, pz2);
          addThinBeam(fb, new THREE.Vector3(px2, py2 + 0.82, pz2), new THREE.Vector3(fx, fy + 0.82, fz), '#7a5c42', 0.07, 0.1);
          addThinBeam(fb, new THREE.Vector3(px2, py2 + 0.45, pz2), new THREE.Vector3(fx, fy + 0.45, fz), '#7a5c42', 0.06, 0.09);
        }
      }
      const fmesh = new THREE.Mesh(fb.build(), this.structMat);
      fmesh.castShadow = true;
      fmesh.receiveShadow = true;
      fmesh.matrixAutoUpdate = false;
      fmesh.updateMatrix();
      fmesh.userData.owned = true;
      rec.group.add(fmesh);
      addPool('lantern', x + 2.9 * side, this.groundAt(x + 2.9 * side, z + 2.4), z + 2.4, 0, 1);
      this.fires.push({ x, y: y + 0.4, z, kind: 'steam' });
      this.addCollider(rec.colliders, x, z, 2.5);
      this.addLandmark({ regionIndex: region.index, type, x, y, z, s, label: 'Hot spring', jp: '温泉', discovered: false });
    } else if (type === 'pagoda-view') {
      const spot = findSpot(HALF_W + 8.5, HALF_W + 13);
      if (!spot) return;
      this.regionLandmarkBuilt.add(region.index);
      const geo = this.getPagoda();
      addMesh(geo, spot.x, spot.y - 0.35, spot.z, yaw0 - side * (Math.PI / 2) + Math.PI * 0.25, 1);
      this.addCollider(rec.colliders, spot.x, spot.z, 5.4);
      addPool('lantern', spot.x + f.tx * 6.5, this.groundAt(spot.x + f.tx * 6.5, spot.z + f.tz * 6.5), spot.z + f.tz * 6.5, 0, 1.1);
      this.addLandmark({ regionIndex: region.index, type, x: spot.x, y: spot.y, z: spot.z, s, label: 'Pagoda', jp: '五重塔', discovered: false });
    } else if (type === 'shrine') {
      const spot = findSpot(HALF_W + 4.0, HALF_W + 6.5);
      if (!spot) return;
      this.regionLandmarkBuilt.add(region.index);
      const face = yaw0 - side * (Math.PI / 2);
      const geo = this.getShrine();
      addMesh(geo, spot.x, spot.y - 0.12, spot.z, face);
      this.addCollider(rec.colliders, spot.x, spot.z, 2.1);
      // flanking lanterns
      const ly = Math.cos(face);
      const lx = Math.sin(face);
      for (const sgn of [-1, 1]) {
        const px = spot.x + lx * 1.8 * sgn + Math.sin(face) * 0.35;
        const pz = spot.z + ly * 1.8 * sgn + Math.cos(face) * 0.35;
        addPool('lantern', px, this.groundAt(px, pz), pz, 0, 1.05);
      }
      this.addLandmark({ regionIndex: region.index, type, x: spot.x, y: spot.y, z: spot.z, s, label: 'Shrine', jp: '神社', discovered: false });
    } else if (type === 'lookout') {
      const spot = findSpot(HALF_W + 5.0, HALF_W + 9.0);
      if (!spot) return;
      this.regionLandmarkBuilt.add(region.index);
      const { x, z, y } = spot;
      const face = yaw0 - side * (Math.PI / 2);
      const lb = new VCBuilder();
      const wood = '#7d5f44';
      const woodL = '#a37f5b';
      const cy = Math.cos(face);
      const sy = Math.sin(face);
      const hw = 2.0;
      const deckH = 2.6;
      // deck
      lb.box(hw * 2, 0.18, hw * 2, [x, y + deckH, z], woodL, [0, face, 0], { r: 0.03, colorTop: '#b8936c' });
      for (const [ox, oz] of [[-hw + 0.2, -hw + 0.2], [hw - 0.2, -hw + 0.2], [-hw + 0.2, hw - 0.2], [hw - 0.2, hw - 0.2]] as Array<[number, number]>) {
        const px = x + ox * cy + oz * sy;
        const pz = z - ox * sy + oz * cy;
        const gy = this.groundAt(px, pz);
        const topY = y + deckH + 1.05;
        lb.box(0.16, topY - gy + 0.4, 0.16, [px, (topY + gy - 0.4) / 2, pz], wood, [0, 0, 0], { colorTop: woodL });
        this.addCollider(rec.colliders, px, pz, 0.3);
      }
      // railings
      for (const [ax, az, bx, bz] of [[-hw, -hw, hw, -hw], [hw, -hw, hw, hw], [hw, hw, -hw, hw], [-hw, hw, -hw, -hw]] as Array<[number, number, number, number]>) {
        const p1 = new THREE.Vector3(x + ax * cy + az * sy, y + deckH + 1.0, z - ax * sy + az * cy);
        const p2 = new THREE.Vector3(x + bx * cy + bz * sy, y + deckH + 1.0, z - bx * sy + bz * cy);
        addThinBeam(lb, p1, p2, wood, 0.09, 0.09);
        const p3 = p1.clone();
        const p4 = p2.clone();
        p3.y -= 0.45;
        p4.y -= 0.45;
        addThinBeam(lb, p3, p4, wood, 0.06, 0.06);
      }
      // small pitched roof
      const roofY = y + deckH + 2.5;
      for (const sgn of [-1, 1]) {
        const cxp = x + (sgn * hw * 0.55) * cy;
        const czp = z - (sgn * hw * 0.55) * sy;
        lb.box(2.9, 0.12, hw * 2 + 0.7, [cxp, roofY - 0.25, czp], '#3e4954', [0, face, sgn * 0.42], { r: 0.03, colorTop: '#5b6a7a' });
      }
      const rm = new THREE.Mesh(lb.build(), this.structMat);
      rm.castShadow = true;
      rm.receiveShadow = true;
      rm.matrixAutoUpdate = false;
      rm.updateMatrix();
      rm.userData.owned = true;
      rec.group.add(rm);
      addPool('bench', x - sy * 0.8, y + deckH + 0.1, z - cy * 0.8, face, 0.9);
      addPool('lantern', x + cy * 2.8, this.groundAt(x + cy * 2.8, z - sy * 2.8), z - sy * 2.8, 0, 1);
      this.addLandmark({ regionIndex: region.index, type, x, y: y + 1.5, z, s, label: 'Lookout', jp: '展望台', discovered: false });
    }
  }

  /** Register a landmark once per region (keeps discovery state across chunk reloads). */
  private addLandmark(lm: LandmarkInfo): void {
    const existing = this.landmarks.find((l) => l.regionIndex === lm.regionIndex);
    if (existing) return;
    this.landmarks.push(lm);
  }

  private pagodaGeo: THREE.BufferGeometry | null = null;
  private getPagoda(): THREE.BufferGeometry {
    if (!this.pagodaGeo) this.pagodaGeo = S.pagodaGeometry();
    return this.pagodaGeo;
  }
  private shrineGeo: THREE.BufferGeometry | null = null;
  private getShrine(): THREE.BufferGeometry {
    if (!this.shrineGeo) this.shrineGeo = S.shrineGeometry();
    return this.shrineGeo;
  }

  // ── bridges ────────────────────────────────────────────────────────────────

  private updateBridges(carS: number): void {
    const road = this.road;
    for (const [id, range] of road.bridgeRanges) {
      if (this.bridgeMeshes.has(id)) continue;
      const s0 = road.samples[Math.min(range.i0, road.samples.length - 1)].s;
      const s1 = road.samples[Math.min(range.i1, road.samples.length - 1)].s;
      if (s1 < carS - 520 || s0 > carS + 640) continue;
      const res = buildBridgeGeometry(road, this.terrain, range);
      if (!res) continue;
      const mesh = new THREE.Mesh(res.geo, this.structMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.scene.add(mesh);
      this.bridgeMeshes.set(id, { mesh, s0: res.s0, s1: res.s1 });
    }
  }

  /** positions of active fires/steam close to a point (used by the FX system) */
  nearSources(x: number, z: number, maxDist: number): FirePoint[] {
    const out: FirePoint[] = [];
    const md = maxDist * maxDist;
    for (const f of this.fires) {
      const dx = f.x - x;
      const dz = f.z - z;
      if (dx * dx + dz * dz < md) out.push(f);
    }
    return out;
  }

  dispose(): void {
    for (const [, rec] of this.scatterChunks) {
      rec.bag.removeAll();
      this.removeColliders(rec.colliders);
    }
    this.scatterChunks.clear();
    for (const [idx, rec] of [...this.roadChunks]) this.disposeRoadChunk(idx, rec);
    for (const [, b] of this.bridgeMeshes) {
      b.mesh.removeFromParent();
      b.mesh.geometry.dispose();
    }
    this.bridgeMeshes.clear();
    for (const key in this.pools) {
      this.pools[key].dispose();
    }
    this.ground.dispose();
    this.buildingCache.clear();
    if (this.pagodaGeo) this.pagodaGeo.dispose();
    if (this.shrineGeo) this.shrineGeo.dispose();
    this.structMat.dispose();
    this.foliageMat.dispose();
    this.grassMat.dispose();
    this.flowerMat.dispose();
    this.colliderCells.clear();
  }
}

function def_fallback(): BiomeDef {
  return BIOMES.village;
}

function chunkKey(cx: number, cz: number): number {
  return (cx + 131072) * 262144 + (cz + 131072);
}

function addThinBeam(b: VCBuilder, a: THREE.Vector3, c: THREE.Vector3, col: Col, w = 0.035, h = 0.035): void {
  const dx = c.x - a.x;
  const dy = c.y - a.y;
  const dz = c.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.02) return;
  _v.set(dx / len, dy / len, dz / len);
  _q.setFromUnitVectors(_up, _v);
  _e.setFromQuaternion(_q);
  b.add(new THREE.BoxGeometry(w, len, h), col, [(a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2], [_e.x, _e.y, _e.z]);
}

const _e = new THREE.Euler();
