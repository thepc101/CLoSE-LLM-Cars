import * as THREE from 'three';
import { patchMaterial } from '../render/shaders.ts';
import { GLSL_COMMON } from '../render/shaders.ts';
import { HALF_W, SHOULDER_W, DS, type Road, type RoadSample } from './road.ts';
import { WeatherU } from './terrainMesh.ts';

const ROAD_CHUNK = 128; // metres of road per mesh

export function roadMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.0,
  });
  patchMaterial(mat, {
    key: 'road-v3',
    uniforms: {
      uWetness: WeatherU.uWetness,
      uSnowCover: WeatherU.uSnowCover,
    },
    vertexPars: /* glsl */ `
      attribute float aSurf;
      attribute float aBridgeType;
      varying vec2 vRoadUV;
      varying vec2 vRoadInfo;
    `,
    vertexMain: /* glsl */ `
      vRoadUV = uv;
      vRoadInfo = vec2(aSurf, aBridgeType);
    `,
    fragmentPars: /* glsl */ `
      varying vec2 vRoadUV;
      varying vec2 vRoadInfo;
      uniform float uWetness;
      uniform float uSnowCover;
      float kr = 0.9;
      float km = 0.0;
      ${GLSL_COMMON}
      vec3 sc(vec3 c) { return pow(c, vec3(2.2)); }
    `,
    fragmentColor: /* glsl */ `
      {
        float lat = vRoadUV.x;
        float sPos = vRoadUV.y;
        float surf = vRoadInfo.x;
        float btype = vRoadInfo.y;
        float aLat = abs(lat);
        float W = ${HALF_W.toFixed(2)};
        float n1 = k_noise(vec2(lat * 0.9, sPos * 0.9));
        float n2 = k_noise(vec2(lat * 3.7 + 3.0, sPos * 3.1));
        float n3 = k_noise(vec2(lat * 0.23, sPos * 0.19));
        float grain = n1 * 0.55 + n2 * 0.45;
        vec3 col;
        float rough;
        float metal = 0.0;
        float snowAllowed = 1.0;
        float puddleMul = 1.0;

        if (surf < 0.5) {
          // ── asphalt ──────────────────────────────────────────────
          col = mix(sc(vec3(0.30, 0.315, 0.345)), sc(vec3(0.36, 0.375, 0.405)), grain);
          // large soft tonal patches (resurfaced strips)
          float patchN = smoothstep(0.58, 0.70, k_noise(vec2(sPos * 0.035 + 4.0, lat * 0.09)));
          col = mix(col, sc(vec3(0.335, 0.35, 0.38)), patchN * 0.6);
          // wheel polish tracks
          float track = exp(-pow((aLat - 0.95) / 0.42, 2.0)) + exp(-pow((aLat - 2.65) / 0.42, 2.0));
          track = clamp(track, 0.0, 1.0);
          col *= 1.0 - 0.07 * track * (0.5 + grain);
          rough = 0.86 - 0.08 * track;
          // markings
          float dash = step(fract(sPos / 10.0), 0.5);
          float center = (1.0 - smoothstep(0.065, 0.09, aLat)) * dash;
          float edge = smoothstep(W - 0.32, W - 0.30, aLat) * (1.0 - smoothstep(W - 0.155, W - 0.135, aLat));
          float wear = smoothstep(0.22, 0.6, n1 * 0.55 + n3 * 0.55);
          vec3 paint = sc(vec3(0.93, 0.91, 0.84));
          col = mix(col, paint * (0.86 + 0.14 * grain), center * wear * 0.92);
          col = mix(col, paint * (0.86 + 0.14 * grain), edge * wear * 0.88);
          rough = mix(rough, 0.6, clamp(center + edge, 0.0, 1.0) * wear);
        } else if (surf < 1.5) {
          // ── gravel trail ─────────────────────────────────────────
          vec3 g1 = sc(vec3(0.62, 0.52, 0.43));
          vec3 g2 = sc(vec3(0.72, 0.61, 0.50));
          vec3 g3 = sc(vec3(0.50, 0.42, 0.35));
          float peb = k_noise(vec2(lat * 4.5, sPos * 4.1));
          col = mix(g1, g2, grain);
          col = mix(col, g3, smoothstep(0.55, 0.8, peb) * 0.35);
          // compacted wheel tracks (two lanes)
          float tr = exp(-pow((aLat - 1.05) / 0.45, 2.0)) + exp(-pow((aLat - 2.6) / 0.45, 2.0));
          tr = clamp(tr, 0.0, 1.0);
          col = mix(col, sc(vec3(0.60, 0.50, 0.42)) * (0.9 + 0.2 * grain), tr * 0.55);
          // grassy centre strip + soft edges
          float centreG = exp(-pow(lat / 0.38, 2.0)) * smoothstep(0.3, 0.7, k_noise(vec2(sPos * 0.17, 2.0)));
          col = mix(col, sc(vec3(0.42, 0.47, 0.27)), centreG * 0.55);
          float edgeT = smoothstep(W - 0.35, W + 0.55, aLat);
          col = mix(col, sc(vec3(0.46, 0.42, 0.30)), edgeT * 0.6);
          rough = 0.95 - 0.06 * tr;
          puddleMul = 0.35;
        } else {
          // ── timber deck ──────────────────────────────────────────
          float plankF = sPos / 0.26;
          float plankId = floor(plankF);
          float pf = fract(plankF);
          float gap = smoothstep(0.0, 0.08, pf) * (1.0 - smoothstep(0.92, 1.0, pf));
          float rnd = k_hash11(plankId * 1.731);
          vec3 wood = mix(sc(vec3(0.60, 0.43, 0.28)), sc(vec3(0.72, 0.55, 0.38)), rnd);
          float grainW = k_noise(vec2(lat * 1.3 + rnd * 7.0, plankId * 3.3));
          wood *= 0.84 + 0.3 * grainW;
          col = wood * mix(0.22, 1.0, gap);
          // dark steel edge beams
          float beam = smoothstep(W + 0.28, W + 0.34, aLat);
          col = mix(col, sc(vec3(0.16, 0.17, 0.19)), beam);
          rough = mix(0.88, 0.38, beam);
          metal = mix(0.0, 0.75, beam);
          snowAllowed = 0.85;
          puddleMul = 0.3;
        }

        // shoulder outside the carriageway
        float shT = smoothstep(W + 0.06, W + 0.6, aLat);
        if (btype > 0.5) {
          // bridge: slate kerb + dark gap instead of dirt
          col = mix(col, sc(vec3(0.20, 0.21, 0.23)), shT * (surf < 1.5 ? 1.0 : 0.0));
          rough = mix(rough, 0.55, shT * (surf < 1.5 ? 1.0 : 0.0));
        } else {
          vec3 shoulderCol = mix(sc(vec3(0.52, 0.47, 0.36)), sc(vec3(0.62, 0.58, 0.46)), grain);
          if (surf > 0.5 && surf < 1.5) shoulderCol = mix(sc(vec3(0.56, 0.50, 0.38)), sc(vec3(0.66, 0.60, 0.46)), grain);
          col = mix(col, shoulderCol, shT);
          rough = mix(rough, 0.96, shT);
          puddleMul = mix(puddleMul, 0.15, shT);
        }

        // ── snow accumulation ────────────────────────────────────
        float rut = exp(-pow((aLat - 1.05) / 0.36, 2.0)) + exp(-pow((aLat - 2.62) / 0.36, 2.0));
        rut = clamp(rut, 0.0, 1.0);
        float nSnow = k_noise(vec2(lat * 1.9, sPos * 1.3)) * 0.55 + k_noise(vec2(lat * 6.0, sPos * 4.4)) * 0.45;
        float cov = uSnowCover * snowAllowed;
        float baseSnow = smoothstep(0.05, 0.55, cov + (nSnow - 0.5) * 0.35 * cov);
        float snowT = clamp(baseSnow * (1.0 - 0.88 * rut * smoothstep(0.15, 0.6, cov)), 0.0, 1.0);
        if (surf > 1.5) snowT *= 0.85;
        // snow on shoulder is deeper
        snowT = max(snowT, smoothstep(0.15, 0.7, cov) * shT * 0.9);
        vec3 snowCol = sc(vec3(0.93, 0.95, 0.98)) * (0.9 + 0.1 * nSnow);
        col = mix(col, snowCol, snowT);
        rough = mix(rough, 0.72, snowT);
        metal = mix(metal, 0.0, snowT);

        // ── rain wetness & puddles ───────────────────────────────
        float wetEff = uWetness * (1.0 - snowT);
        col *= mix(1.0, 0.72, wetEff);
        rough = mix(rough, max(0.06, rough * 0.3), wetEff);
        float pn = k_noise(vec2(lat * 0.42 + 7.0, sPos * 0.11)) * 0.62 + k_noise(vec2(lat * 1.05, sPos * 0.27 + 2.0)) * 0.38;
        float puddle = smoothstep(0.585, 0.665, pn + shT * 0.0) * smoothstep(0.38, 0.8, uWetness) * (1.0 - snowT) * puddleMul * (1.0 - shT * 0.7);
        puddle *= smoothstep(W + 0.3, W - 0.25, aLat);
        col = mix(col, col * 0.42 + sc(vec3(0.05, 0.07, 0.09)) * 0.25, puddle);
        rough = mix(rough, 0.035, puddle);
        metal = mix(metal, 0.0, puddle);

        diffuseColor.rgb = col;
        kr = clamp(rough, 0.03, 1.0);
        km = metal;
      }
    `,
    fragmentRoughness: /* glsl */ `
      roughnessFactor = kr;
    `,
    replace: {
      '#include <metalnessmap_fragment>': '#include <metalnessmap_fragment>\nmetalnessFactor = km;',
    },
  });
  return mat;
}

interface RoadChunkRec {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
}

/** Streams road ribbon meshes along s as the player drives. */
export class RoadMesh {
  private road: Road;
  private group = new THREE.Group();
  private mat: THREE.MeshStandardMaterial;
  private chunks = new Map<number, RoadChunkRec>();

  constructor(scene: THREE.Scene, road: Road, material?: THREE.MeshStandardMaterial) {
    this.road = road;
    this.mat = material ?? roadMaterial();
    this.group.name = 'road';
    scene.add(this.group);
  }

  /** Area of the carriageway reserved for driving */
  get material(): THREE.MeshStandardMaterial {
    return this.mat;
  }

  /** Build/destroy road chunks around the player's arc length s. */
  update(s: number): void {
    this.road.ensure(s + 560);
    const c0 = Math.floor((s - 420) / ROAD_CHUNK);
    const c1 = Math.floor((s + 540) / ROAD_CHUNK);
    for (const [idx, rec] of this.chunks) {
      if (idx < c0 || idx > c1) {
        this.group.remove(rec.mesh);
        rec.geo.dispose();
        this.chunks.delete(idx);
      }
    }
    for (let c = Math.max(0, c0); c <= c1; c++) {
      if (!this.chunks.has(c)) this.chunks.set(c, this.buildChunk(c));
    }
  }

  private buildChunk(chunkIdx: number): RoadChunkRec {
    const road = this.road;
    const samples = road.samples;
    const sStart = chunkIdx * ROAD_CHUNK;
    const i0 = Math.floor(sStart / DS);
    const i1 = Math.min(samples.length - 1, Math.floor((sStart + ROAD_CHUNK) / DS));
    if (i1 <= i0) {
      const empty = new THREE.BufferGeometry();
      const mesh = new THREE.Mesh(empty, this.mat);
      this.group.add(mesh);
      return { mesh, geo: empty };
    }
    const cols = [-HALF_W - SHOULDER_W, -HALF_W - 0.12, -HALF_W * 0.5, 0, HALF_W * 0.5, HALF_W + 0.12, HALF_W + SHOULDER_W];
    const nC = cols.length;
    const nS = i1 - i0 + 1;
    const pos = new Float32Array(nS * nC * 3);
    const nor = new Float32Array(nS * nC * 3);
    const uv = new Float32Array(nS * nC * 2);
    const aSurf = new Float32Array(nS * nC);
    const aBridge = new Float32Array(nS * nC);
    const idx: number[] = [];

    for (let k = 0; k < nS; k++) {
      const sm: RoadSample = samples[i0 + k];
      // tangent with grade
      const tx = sm.tx;
      const ty = sm.grade;
      const tz = sm.tz;
      const tl = Math.hypot(tx, ty, tz) || 1;
      const fx = tx / tl;
      const fy = ty / tl;
      const fz = tz / tl;
      // right vector (horizontal)
      const rx = sm.nx;
      const rz = sm.nz;
      // up = f × r
      let ux = fy * rz - fz * 0;
      let uy = fz * rx - fx * rz;
      let uz = fx * 0 - fy * rx;
      let ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul;
      uy /= ul;
      uz /= ul;

      for (let c = 0; c < nC; c++) {
        const lat = cols[c];
        const crown = 0.055 * (1 - Math.min(1, (lat / HALF_W) ** 2));
        const vi = k * nC + c;
        pos[vi * 3] = sm.x + rx * lat;
        pos[vi * 3 + 1] = sm.y + crown;
        pos[vi * 3 + 2] = sm.z + rz * lat;
        // crown tilts the normal slightly
        const tilt = (lat > 0 ? -1 : 1) * 0.012 * Math.min(1, Math.abs(lat) / HALF_W);
        nor[vi * 3] = ux + rx * -tilt;
        nor[vi * 3 + 1] = uy;
        nor[vi * 3 + 2] = uz + rz * -tilt;
        uv[vi * 2] = lat;
        uv[vi * 2 + 1] = sm.s;
        aSurf[vi] = sm.surf;
        aBridge[vi] = sm.bridgeType;
      }
    }
    for (let k = 0; k < nS - 1; k++) {
      for (let c = 0; c < nC - 1; c++) {
        const a = k * nC + c;
        const b = (k + 1) * nC + c;
        const d = k * nC + c + 1;
        const e = (k + 1) * nC + c + 1;
        // winding for +Y normal: a, b, d / d, b, e
        idx.push(a, b, d, d, b, e);
      }
    }
    // end caps at chunk boundaries to avoid cracks on curves
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('aSurf', new THREE.BufferAttribute(aSurf, 1));
    geo.setAttribute('aBridgeType', new THREE.BufferAttribute(aBridge, 1));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    geo.boundingSphere!.radius += 4;

    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    this.group.add(mesh);
    return { mesh, geo };
  }

  dispose(): void {
    for (const rec of this.chunks.values()) {
      this.group.remove(rec.mesh);
      rec.geo.dispose();
    }
    this.chunks.clear();
    this.group.removeFromParent();
    this.mat.dispose();
  }
}
