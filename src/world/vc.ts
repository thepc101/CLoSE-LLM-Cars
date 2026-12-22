import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { patchMaterial, Atmo, GLSL_COMMON } from '../render/shaders.ts';
import { WeatherU } from './terrainMesh.ts';

export type Col = string | number | THREE.Color;
const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _nm = new THREE.Matrix3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();

export const WindU = {
  uWindStrength: { value: 0.16 },
};

/**
 * Vertex-coloured geometry builder for stylised structures, trees and props.
 * Outputs one merged BufferGeometry with position/normal/color/aGlow/aSway.
 */
export class VCBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private glow: number[] = [];
  private sway: number[] = [];

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  /** Add any geometry with transform + colour (optional vertical gradient to colorTop). */
  add(
    geo: THREE.BufferGeometry,
    color: Col,
    pos: [number, number, number] = [0, 0, 0],
    rot: [number, number, number] = [0, 0, 0],
    scale: [number, number, number] = [1, 1, 1],
    opts?: { colorTop?: Col; glow?: number; sway?: number; swayBase?: number; keep?: boolean },
  ): this {
    _c1.set(color as THREE.ColorRepresentation);
    if (opts?.colorTop !== undefined) _c2.set(opts.colorTop as THREE.ColorRepresentation);
    else _c2.copy(_c1);
    _e.set(rot[0], rot[1], rot[2]);
    _q.setFromEuler(_e);
    _v.set(pos[0], pos[1], pos[2]);
    _s.set(scale[0], scale[1], scale[2]);
    _m.compose(_v, _q, _s);
    _nm.getNormalMatrix(_m);

    let g = geo;
    if (g.index) g = g.toNonIndexed();
    const pa = g.attributes.position as THREE.BufferAttribute;
    const na = g.attributes.normal as THREE.BufferAttribute | undefined;
    // vertical range for gradient (in local pre-transform space)
    let minY = Infinity;
    let maxY = -Infinity;
    if (opts?.colorTop !== undefined) {
      g.computeBoundingBox();
      minY = g.boundingBox!.min.y;
      maxY = g.boundingBox!.max.y;
    }
    const invH = maxY > minY ? 1 / (maxY - minY) : 0;
    const glow = opts?.glow ?? 0;
    const swayMode = opts?.sway ?? 0;
    const swayBase = opts?.swayBase ?? 0;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i);
      const y = pa.getY(i);
      const z = pa.getZ(i);
      _v.set(x, y, z).applyMatrix4(_m);
      this.pos.push(_v.x, _v.y, _v.z);
      if (na) {
        _n.set(na.getX(i), na.getY(i), na.getZ(i)).applyMatrix3(_nm).normalize();
        this.nor.push(_n.x, _n.y, _n.z);
      } else this.nor.push(0, 1, 0);
      if (opts?.colorTop !== undefined) {
        const t = (y - minY) * invH;
        this.col.push(_c1.r + (_c2.r - _c1.r) * t, _c1.g + (_c2.g - _c1.g) * t, _c1.b + (_c2.b - _c1.b) * t);
      } else this.col.push(_c1.r, _c1.g, _c1.b);
      this.glow.push(glow);
      // sway weight based on local height above base
      let sw = 0;
      if (swayMode !== 0) sw = Math.max(0, Math.pow(Math.max(0, (y - swayBase) / Math.max(0.01, maxY - swayBase)), 1.4)) * swayMode;
      // if colorTop wasn't requested we still need maxY for sway
      this.sway.push(sw);
    }
    if (g !== geo) g.dispose();
    if (!opts?.keep) geo.dispose();
    return this;
  }

  box(
    w: number,
    h: number,
    d: number,
    pos: [number, number, number],
    color: Col,
    rot: [number, number, number] = [0, 0, 0],
    opts?: { r?: number; colorTop?: Col; glow?: number; sway?: number; keepGeo?: boolean },
  ): this {
    const r = opts?.r ?? 0;
    const geo =
      r > 0.002
        ? new RoundedBoxGeometry(w, h, d, 2, Math.max(0.002, Math.min(r, Math.min(w, h, d) * 0.48)))
        : new THREE.BoxGeometry(w, h, d);
    return this.add(geo, color, pos, rot, [1, 1, 1], opts);
  }

  cyl(
    rTop: number,
    rBot: number,
    h: number,
    pos: [number, number, number],
    color: Col,
    rot: [number, number, number] = [0, 0, 0],
    seg = 10,
    opts?: { colorTop?: Col; glow?: number; sway?: number; open?: boolean; keepGeo?: boolean },
  ): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, opts?.open ?? false), color, pos, rot, [1, 1, 1], opts);
  }

  sphere(
    r: number,
    pos: [number, number, number],
    color: Col,
    scale: [number, number, number] = [1, 1, 1],
    opts?: { colorTop?: Col; glow?: number; sway?: number; detail?: number },
  ): this {
    const det = opts?.detail ?? 1;
    return this.add(new THREE.IcosahedronGeometry(r, det), color, pos, [0, 0, 0], scale, opts);
  }

  /** Extrude a 2D polygon given as [z,y] points along X, centred. */
  profX(
    points: Array<[number, number]>,
    width: number,
    color: Col,
    bevel = 0,
    pos: [number, number, number] = [0, 0, 0],
    rot: [number, number, number] = [0, 0, 0],
    opts?: { colorTop?: Col; glow?: number },
  ): this {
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
      bevelSegments: 2,
      curveSegments: 5,
      steps: 1,
    });
    geo.translate(0, 0, -depth / 2);
    // rotate +90° about Y inside the transform: prepend rotation to user rot is complex, so bake it here
    geo.rotateY(Math.PI / 2);
    const rx = rot[0];
    const ry = rot[1];
    const rz = rot[2];
    return this.add(geo, color, pos, [rx, ry, rz], [1, 1, 1], opts);
  }

  /** Extrude a 2D shape (in XY, ccw) along Z with thickness, centred on Z. */
  extrude(
    pts: Array<[number, number]>,
    thickness: number,
    color: Col,
    pos: [number, number, number] = [0, 0, 0],
    rot: [number, number, number] = [0, 0, 0],
    bevel = 0,
    opts?: { colorTop?: Col; glow?: number; sway?: number },
  ): this {
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.005, thickness - bevel * 2),
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
      curveSegments: 4,
      steps: 1,
    });
    geo.translate(0, 0, -Math.max(0.005, thickness - bevel * 2) / 2);
    return this.add(geo, color, pos, rot, [1, 1, 1], opts);
  }

  /** Copy all geometry from another builder (optionally transformed). */
  merge(other: VCBuilder, pos: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]): this {
    _e.set(rot[0], rot[1], rot[2]);
    _q.setFromEuler(_e);
    _v.set(pos[0], pos[1], pos[2]);
    _s.set(scale[0], scale[1], scale[2]);
    _m.compose(_v, _q, _s);
    _nm.getNormalMatrix(_m);
    const count = other.vertexCount;
    for (let i = 0; i < count; i++) {
      _v.set(other.pos[i * 3], other.pos[i * 3 + 1], other.pos[i * 3 + 2]).applyMatrix4(_m);
      this.pos.push(_v.x, _v.y, _v.z);
      _n.set(other.nor[i * 3], other.nor[i * 3 + 1], other.nor[i * 3 + 2]).applyMatrix3(_nm).normalize();
      this.nor.push(_n.x, _n.y, _n.z);
      this.col.push(other.col[i * 3], other.col[i * 3 + 1], other.col[i * 3 + 2]);
      this.glow.push(other.glow[i]);
      this.sway.push(other.sway[i] * scale[1]);
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1));
    geo.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }

  /** Reset internal buffers (to reuse a builder). */
  clear(): this {
    this.pos.length = 0;
    this.nor.length = 0;
    this.col.length = 0;
    this.glow.length = 0;
    this.sway.length = 0;
    return this;
  }
}

// ── Shared materials ─────────────────────────────────────────────────────────

const STRUCT_PARS = /* glsl */ `
  attribute float aGlow;
  varying float vGlow;
  varying float vUpN;
  uniform float uLights;
`;
const STRUCT_COLOR = /* glsl */ `
  {
    float sn = k_noise(vWPos.xz * 0.9 + vWPos.y * 0.4) * 0.6 + k_noise(vWPos.xy * 3.1) * 0.4;
    diffuseColor.rgb *= 0.9 + 0.2 * sn;
    float snowT = clamp(uSnowCover * smoothstep(0.3, 0.78, vUpN) * (0.55 + 0.45 * sn), 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.84, 0.91), snowT);
    diffuseColor.rgb *= mix(1.0, 0.84, uWetness * (1.0 - snowT));
    vSnowT = snowT;
  }
`;
const STRUCT_EMISSIVE = /* glsl */ `
  totalEmissiveRadiance += diffuseColor.rgb * vGlow * (0.18 + uLights * 2.6) * (1.0 + 0.5 * uNight) * (1.0 - vSnowT * 0.6);
`;

/** Vertex-coloured structure material: subtle variation, snow caps, wet darkening, glowing windows/lanterns. */
export function structMaterial(opts?: { wind?: boolean; key?: string; roughness?: number; side?: THREE.Side }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: opts?.roughness ?? 0.86,
    metalness: 0.0,
    side: opts?.side ?? THREE.FrontSide,
  });
  const key = opts?.key ?? (opts?.wind ? 'struct-wind' : 'struct');
  const wind = opts?.wind === true;
  patchMaterial(mat, {
    key: key + '-v2',
    uniforms: {
      uLights: Atmo.uLights,
      uNight: Atmo.uNight,
      uSnowCover: WeatherU.uSnowCover,
      uWetness: WeatherU.uWetness,
      uTime: Atmo.uTime,
      uWindStrength: WindU.uWindStrength,
    },
    vertexPars: /* glsl */ `
      attribute float aSway;
      uniform float uTime;
      uniform float uWindStrength;
      ${STRUCT_PARS}
    `,
    vertexMain: /* glsl */ `
      vGlow = aGlow;
      vUpN = normal.y;
    `,
    replace: wind
      ? {
          '#include <begin_vertex>': /* glsl */ `
            #include <begin_vertex>
            {
              vec3 ipos = vec3(0.0);
              #ifdef USE_INSTANCING
                ipos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
              #endif
              float ph = ipos.x * 0.21 + ipos.z * 0.17;
              float gust = 0.55 + 0.45 * sin(uTime * 0.37 + ipos.x * 0.013);
              float s1 = sin(uTime * 1.15 + ph) * 0.65 + sin(uTime * 2.3 + ph * 1.7) * 0.35;
              float s2 = cos(uTime * 0.95 + ph * 1.3) * 0.6 + sin(uTime * 1.9 + ph * 0.7) * 0.4;
              transformed.x += s1 * aSway * uWindStrength * gust * 2.4;
              transformed.z += s2 * aSway * uWindStrength * gust * 1.8;
            }
          `,
        }
      : undefined,
    fragmentPars: /* glsl */ `
      varying float vGlow;
      varying float vUpN;
      uniform float uLights;
      uniform float uNight;
      uniform float uSnowCover;
      uniform float uWetness;
      float vSnowT = 0.0;
      ${GLSL_COMMON}
    `,
    fragmentColor: STRUCT_COLOR,
    fragmentEmissive: STRUCT_EMISSIVE,
  });
  return mat;
}

let _structMat: THREE.MeshStandardMaterial | null = null;
export function sharedStructMaterial(): THREE.MeshStandardMaterial {
  if (!_structMat) _structMat = structMaterial();
  return _structMat;
}
