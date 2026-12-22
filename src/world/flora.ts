import * as THREE from 'three';
import { loadGLB, bakeModel, type BakeOptions } from '../assets/glb.ts';
import type { TreeKind } from './biomes.ts';

export interface FloraTemplate {
  kind: TreeKind;
  geo: THREE.BufferGeometry;
  /** overall height in metres */
  height: number;
  /** collision radius at the trunk (0 = drive through) */
  collision: number;
  /** canopy radius (for scatter spacing) */
  spread: number;
}

export interface FloraAssets {
  trees: Record<TreeKind, FloraTemplate[]>;
  grass: THREE.BufferGeometry[];
  flower: THREE.BufferGeometry;
  rocks: THREE.BufferGeometry[];
}

type Palette = {
  leafA: string;
  leafB: string;
  leaf2A?: string;
  leaf2B?: string;
  woodA?: string;
  woodB?: string;
  whiteA?: string;
  whiteB?: string;
  rockA?: string;
  rockB?: string;
};

const _ca = new THREE.Color();
const _cb = new THREE.Color();
const _c = new THREE.Color();

function recolorWith(p: Palette) {
  const a = new THREE.Color(p.leafA);
  const b = new THREE.Color(p.leafB);
  const a2 = new THREE.Color(p.leaf2A ?? p.leafA);
  const b2 = new THREE.Color(p.leaf2B ?? p.leafB);
  const wa = new THREE.Color(p.woodA ?? '#5c4434');
  const wb = new THREE.Color(p.woodB ?? '#7d604a');
  const wha = new THREE.Color(p.whiteA ?? '#ece6d8');
  const whb = new THREE.Color(p.whiteB ?? '#faf7ef');
  const ra = new THREE.Color(p.rockA ?? '#8d867b');
  const rb = new THREE.Color(p.rockB ?? '#b6ad9f');
  return (name: string, base: THREE.Color, y: number): THREE.Color => {
    const t = Math.min(1, Math.max(0, y));
    switch (name) {
      case 'Green':
        return _c.copy(a).lerp(b, t);
      case 'DarkGreen':
        return _c.copy(a2).lerp(b2, t);
      case 'Orange':
        return _c.copy(a2).lerp(b2, t);
      case 'Wood':
        return _c.copy(wa).lerp(wb, t);
      case 'White':
        return _c.copy(wha).lerp(whb, t);
      case 'Black':
        return _c.set('#3a3531');
      case 'Snow':
        return _c.set('#f2f5f8');
      case 'Rock':
        return _c.copy(ra).lerp(rb, t);
      case 'Yellow':
        return _c.copy(a).lerp(b, t);
      case 'Cyan':
        return _c.copy(a).lerp(b, t);
      default:
        return _c.copy(base);
    }
  };
}

const NATURE = '/models/nature/';

interface TreeDef {
  file: string;
  h: number;
  collision: number;
  spread: number;
  pal: Palette;
  sway?: number;
  rotY?: number;
}

const P_SUGI: Palette = { leafA: '#2a5a45', leafB: '#5f9a70', leaf2A: '#234c3b', leaf2B: '#4f8562', woodA: '#5a4030', woodB: '#7a5a44' };
const P_SAKURA: Palette = { leafA: '#f096b4', leafB: '#ffe3ec', leaf2A: '#e988a8', leaf2B: '#ffd6e2', woodA: '#5a453c', woodB: '#7f6456' };
const P_MAPLE: Palette = { leafA: '#cf4428', leafB: '#ffb347', leaf2A: '#b93822', leaf2B: '#f58c3a', woodA: '#5a463c', woodB: '#806351' };
const P_BROAD: Palette = { leafA: '#4d8a3f', leafB: '#a6cf5e', leaf2A: '#3f7a3a', leaf2B: '#8cbb55', woodA: '#644b3a', woodB: '#86664c' };
const P_BIRCH: Palette = { leafA: '#8cb24a', leafB: '#e6df72', leaf2A: '#6f9a48', leaf2B: '#c9cf62', woodA: '#ece7da', woodB: '#fbf8f0', whiteA: '#ece7da', whiteB: '#fbf8f0' };
const P_PINE: Palette = { leafA: '#2f6450', leafB: '#6fa274', leaf2A: '#295848', leaf2B: '#5c9169', woodA: '#80543a', woodB: '#a47353' };
const P_PALM: Palette = { leafA: '#3f8c4e', leafB: '#9cd26e', leaf2A: '#337a45', leaf2B: '#7fbb60', woodA: '#94795a', woodB: '#b59876' };
const P_WILLOW: Palette = { leafA: '#4b8a48', leafB: '#aed06a', leaf2A: '#3f7a42', leaf2B: '#93bd5c', woodA: '#5e4a3a', woodB: '#7f6550' };
const P_BUSH: Palette = { leafA: '#4d8240', leafB: '#a2cb60', leaf2A: '#43753c', leaf2B: '#8ab655', woodA: '#5c4636', woodB: '#7a5e47' };
const P_GRASS: Palette = { leafA: '#47803a', leafB: '#84b257', leaf2A: '#3f7434', leaf2B: '#73a04e', woodA: '#6b5a3c', woodB: '#8d7a50' };

const TREE_DEFS: Record<TreeKind, TreeDef[]> = {
  sugi: [
    { file: 'PineTree_1', h: 13.5, collision: 0.55, spread: 3.2, pal: P_SUGI },
    { file: 'PineTree_2', h: 15.5, collision: 0.55, spread: 3.1, pal: P_SUGI },
    { file: 'PineTree_3', h: 14.2, collision: 0.55, spread: 3.3, pal: P_SUGI },
    { file: 'PineTree_4', h: 12.8, collision: 0.5, spread: 2.6, pal: P_SUGI },
    { file: 'PineTree_5', h: 16.0, collision: 0.55, spread: 2.9, pal: P_SUGI },
  ],
  sakura: [
    { file: 'CommonTree_1', h: 7.4, collision: 0.5, spread: 3.4, pal: P_SAKURA, sway: 0.8 },
    { file: 'CommonTree_2', h: 8.2, collision: 0.5, spread: 3.3, pal: P_SAKURA, sway: 0.8 },
    { file: 'CommonTree_3', h: 7.0, collision: 0.48, spread: 3.2, pal: P_SAKURA, sway: 0.8 },
    { file: 'CommonTree_4', h: 7.8, collision: 0.5, spread: 3.5, pal: P_SAKURA, sway: 0.8 },
    { file: 'Willow_1', h: 7.2, collision: 0.45, spread: 3.2, pal: P_SAKURA, sway: 0.85 },
  ],
  maple: [
    { file: 'CommonTree_Autumn_1', h: 7.4, collision: 0.48, spread: 3.4, pal: P_MAPLE, sway: 0.8 },
    { file: 'CommonTree_Autumn_2', h: 8.0, collision: 0.5, spread: 3.4, pal: P_MAPLE, sway: 0.8 },
    { file: 'CommonTree_Autumn_3', h: 6.8, collision: 0.45, spread: 3.2, pal: P_MAPLE, sway: 0.8 },
    { file: 'CommonTree_Autumn_4', h: 7.6, collision: 0.48, spread: 3.5, pal: P_MAPLE, sway: 0.8 },
  ],
  broadleaf: [
    { file: 'CommonTree_3', h: 8.8, collision: 0.55, spread: 3.8, pal: P_BROAD, sway: 0.8 },
    { file: 'CommonTree_4', h: 9.8, collision: 0.6, spread: 4.0, pal: P_BROAD, sway: 0.8 },
    { file: 'CommonTree_5', h: 9.0, collision: 0.55, spread: 3.7, pal: P_BROAD, sway: 0.8 },
    { file: 'Willow_2', h: 8.6, collision: 0.5, spread: 3.6, pal: P_BROAD, sway: 0.85 },
  ],
  birch: [
    { file: 'BirchTree_1', h: 9.2, collision: 0.34, spread: 2.8, pal: P_BIRCH, sway: 0.75 },
    { file: 'BirchTree_2', h: 8.6, collision: 0.34, spread: 2.7, pal: P_BIRCH, sway: 0.75 },
    { file: 'BirchTree_3', h: 9.8, collision: 0.36, spread: 2.9, pal: P_BIRCH, sway: 0.75 },
    { file: 'BirchTree_Autumn_1', h: 9.0, collision: 0.34, spread: 2.8, pal: { ...P_BIRCH, leafA: '#d9a441', leafB: '#ffe08a', leaf2A: '#c48f3a', leaf2B: '#f3cc6c' }, sway: 0.75 },
  ],
  pine: [
    { file: 'PineTree_1', h: 8.6, collision: 0.5, spread: 3.0, pal: P_PINE, sway: 0.6 },
    { file: 'PineTree_4', h: 9.8, collision: 0.5, spread: 2.8, pal: P_PINE, sway: 0.6 },
    { file: 'PineTree_5', h: 10.5, collision: 0.5, spread: 2.9, pal: P_PINE, sway: 0.6 },
  ],
  palm: [
    { file: 'PalmTree_1', h: 8.2, collision: 0.42, spread: 3.4, pal: P_PALM, sway: 0.7 },
    { file: 'PalmTree_2', h: 7.4, collision: 0.4, spread: 3.2, pal: P_PALM, sway: 0.7 },
    { file: 'PalmTree_3', h: 8.8, collision: 0.42, spread: 3.5, pal: P_PALM, sway: 0.7 },
    { file: 'PalmTree_1', h: 7.8, collision: 0.4, spread: 3.3, pal: P_PALM, sway: 0.7 },
  ],
  bamboo: [
    { file: 'Willow_1', h: 10.5, collision: 0.6, spread: 3.0, pal: P_WILLOW, sway: 0.9 },
    { file: 'Willow_2', h: 11.5, collision: 0.6, spread: 3.1, pal: P_WILLOW, sway: 0.9 },
    { file: 'Willow_1', h: 9.4, collision: 0.55, spread: 2.9, pal: P_WILLOW, sway: 0.9 },
  ],
  bush: [
    { file: 'Bush_1', h: 1.5, collision: 0, spread: 1.4, pal: P_BUSH, sway: 0.3 },
    { file: 'Bush_2', h: 1.3, collision: 0, spread: 1.3, pal: P_BUSH, sway: 0.3 },
    { file: 'BushBerries_1', h: 1.5, collision: 0, spread: 1.4, pal: P_BUSH, sway: 0.3 },
  ],
};

/** Convert texture-free nature glTF into our vertex-coloured instanced geometry. */
async function bakeTree(def: TreeDef, kind: TreeKind): Promise<FloraTemplate> {
  const gltf = await loadGLB(NATURE + def.file + '.glb');
  const opts: BakeOptions = {
    targetHeight: def.h,
    recolor: recolorWith(def.pal),
    sway: def.sway ?? 0.7,
  };
  const baked = bakeModel(gltf.scene, opts);
  return { kind, geo: baked.geo, height: def.h, collision: def.collision, spread: def.spread };
}

/** Small crop of blades baked into one clump geometry. */
async function bakeClump(files: string[], h: number, spread: number, pal: Palette, sway: number): Promise<THREE.BufferGeometry> {
  const geos: THREE.BufferGeometry[] = [];
  let i = 0;
  for (const f of files) {
    const gltf = await loadGLB(NATURE + f + '.glb');
    const baked = bakeModel(gltf.scene, { targetHeight: h, recolor: recolorWith(pal), sway });
    // offset each clump slightly around the origin so a single instance looks like a patch
    const a = (i / files.length) * Math.PI * 2 + 0.6;
    const dx = files.length > 1 ? Math.cos(a) * spread : 0;
    const dz = files.length > 1 ? Math.sin(a) * spread : 0;
    const g = baked.geo;
    g.translate(dx, 0, dz);
    g.rotateY(i * 1.3);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    geos.push(g);
    i++;
  }
  // merge manually keeping the VC attribute layout
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const glow: number[] = [];
  const swayA: number[] = [];
  for (const g of geos) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const c = g.getAttribute('color');
    const gl = g.getAttribute('aGlow');
    const sw = g.getAttribute('aSway');
    for (let k = 0; k < p.count; k++) {
      pos.push(p.getX(k), p.getY(k), p.getZ(k));
      nor.push(n.getX(k), n.getY(k), n.getZ(k));
      col.push(c.getX(k), c.getY(k), c.getZ(k));
      glow.push(gl ? gl.getX(k) : 0);
      swayA.push(sw ? sw.getX(k) : 0);
    }
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(glow, 1));
  geo.setAttribute('aSway', new THREE.Float32BufferAttribute(swayA, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export async function loadFloraAssets(onProgress?: (fraction: number) => void): Promise<FloraAssets> {
  const kinds = Object.keys(TREE_DEFS) as TreeKind[];
  const jobCount = kinds.length + 5;
  let done = 0;
  const tick = (): void => {
    done++;
    onProgress?.(done / jobCount);
  };

  const treePromises: Array<Promise<[TreeKind, FloraTemplate]>> = [];
  for (const kind of kinds) {
    for (const def of TREE_DEFS[kind]) {
      treePromises.push(
        bakeTree(def, kind)
          .then((t) => [kind, t] as [TreeKind, FloraTemplate])
          .catch((err) => {
            console.error('[16] failed to load tree', def.file, err);
            return [kind, null] as unknown as [TreeKind, FloraTemplate];
          }),
      );
    }
  }
  const grassP = bakeClump(['Grass', 'Grass_Short'], 0.5, 0.16, P_GRASS, 0.2).then((g) => (tick(), g));
  const grass2P = bakeClump(['Grass_2', 'Grass'], 0.62, 0.2, P_GRASS, 0.22).then((g) => (tick(), g));
  const grass3P = bakeClump(['Grass_Short', 'Grass_Short', 'Grass'], 0.36, 0.14, { ...P_GRASS, leafA: '#558f3e', leafB: '#a8cd66' }, 0.16).then((g) => (tick(), g));
  const flowerP = bakeClump(['Flowers'], 0.5, 0.1, { leafA: '#548c40', leafB: '#9cc25e', leaf2A: '#ffe9f0', leaf2B: '#ffe0ea' }, 0.18).then((g) => (tick(), g));
  const rockP = (async () => {
    const out: THREE.BufferGeometry[] = [];
    const files = ['Rock_1', 'Rock_2', 'Rock_3', 'Rock_5', 'Rock_Moss_1', 'Rock_Moss_2'];
    for (const f of files) {
      const gltf = await loadGLB(NATURE + f + '.glb');
      const pal: Palette = { leafA: '#5d8a4a', leafB: '#9dc160', leaf2A: '#4f7c40', leaf2B: '#86ad55', rockA: '#8b857b', rockB: '#c0b7a8' };
      out.push(bakeModel(gltf.scene, { targetHeight: 1.0, recolor: recolorWith(pal) }).geo);
    }
    tick();
    return out;
  })();

  const trees: Record<TreeKind, FloraTemplate[]> = {
    sugi: [], sakura: [], pine: [], maple: [], bamboo: [], bush: [], palm: [], broadleaf: [], birch: [],
  };
  const all = await Promise.all(treePromises);
  for (const [kind, tpl] of all) if (tpl) trees[kind].push(tpl);
  const [grass, grass2, grass3, flower, rocks] = await Promise.all([grassP, grass2P, grass3P, flowerP, rockP]);
  // per-kind progress bump
  onProgress?.(1);
  return { trees, grass: [grass, grass2, grass3], flower, rocks };
}
