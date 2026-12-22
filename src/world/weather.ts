import * as THREE from 'three';
import { Atmo } from '../render/shaders.ts';
import { SkySystem, type WeatherFx } from '../render/sky.ts';
import type { WeatherKind, ThemeId, Region } from './biomes.ts';
import { WeatherU } from './terrainMesh.ts';
import { WindU } from './vc.ts';
import { mulberry32, hashInts } from '../core/rng.ts';
import type { FirePoint } from './scenery.ts';
import { clamp, lerp } from '../core/math.ts';

export type WeatherMode = 'auto' | 'clear' | 'rain' | 'snow';

interface WeatherTarget extends WeatherFx {
  wetness: number;
  snowCover: number;
}

const PARAMS: Record<WeatherKind, WeatherTarget> = {
  clear: { cloudAdd: -0.07, sunMul: 1.0, fogMul: 0.88, grey: 0, rain: 0, snow: 0, windMul: 0.8, wetness: 0, snowCover: 0 },
  breezy: { cloudAdd: 0.05, sunMul: 0.97, fogMul: 1.0, grey: 0.05, rain: 0, snow: 0, windMul: 1.15, wetness: 0, snowCover: 0 },
  overcast: { cloudAdd: 0.33, sunMul: 0.64, fogMul: 1.3, grey: 0.62, rain: 0, snow: 0, windMul: 1.1, wetness: 0.16, snowCover: 0 },
  mist: { cloudAdd: 0.2, sunMul: 0.74, fogMul: 2.1, grey: 0.42, rain: 0, snow: 0, windMul: 0.5, wetness: 0.25, snowCover: 0 },
  rain: { cloudAdd: 0.42, sunMul: 0.46, fogMul: 1.85, grey: 0.88, rain: 1, snow: 0, windMul: 1.45, wetness: 1.0, snowCover: 0 },
  snow: { cloudAdd: 0.36, sunMul: 0.64, fogMul: 1.5, grey: 0.72, rain: 0, snow: 1, windMul: 0.85, wetness: 0.05, snowCover: 0.95 },
};

const RAIN_VERT = /* glsl */ `
uniform vec3 uCam;
uniform float uTime;
uniform float uAmt;
uniform vec2 uWind;
attribute vec3 aSeed;
attribute float aEnd;
varying float vA;
void main() {
  float box = 30.0;
  float h = 22.0;
  float sp = 17.0 + aSeed.y * 9.0;
  vec3 p;
  p.x = mod(aSeed.x * box + uWind.x * uTime * 4.5, box) - box * 0.5;
  p.z = mod(aSeed.z * box + uWind.y * uTime * 4.5, box) - box * 0.5;
  p.y = mod(aSeed.y * h - uTime * sp, h);
  vec3 vel = vec3(uWind.x * 3.2, -sp, uWind.y * 3.2);
  vec3 dir = normalize(vel);
  float len = 0.55 + aSeed.z * 0.55;
  vec3 wp = vec3(uCam.x + p.x, uCam.y - 5.0 + p.y, uCam.z + p.z) + dir * len * aEnd;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = -mv.z;
  vA = uAmt * (0.35 + 0.65 * smoothstep(34.0, 6.0, dist)) * (1.0 - aEnd * 0.65);
}
`;
const RAIN_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uColor;
varying float vA;
void main() {
  if (vA < 0.01) discard;
  gl_FragColor = vec4(uColor, vA * 0.55);
}
`;

const SNOW_VERT = /* glsl */ `
uniform vec3 uCam;
uniform float uTime;
uniform float uAmt;
uniform vec2 uWind;
uniform float uProjScale;
attribute vec3 aSeed;
varying float vA;
varying float vSeed;
void main() {
  float box = 30.0;
  float h = 20.0;
  float sp = 1.25 + aSeed.x * 1.5;
  vec3 p;
  float sw = sin(uTime * 0.8 + aSeed.z * 45.0) * 1.3;
  p.x = mod(aSeed.x * box + uWind.x * uTime * 1.9 + sw, box) - box * 0.5;
  p.z = mod(aSeed.z * box + uWind.y * uTime * 1.9 + cos(uTime * 0.65 + aSeed.x * 40.0) * 1.3, box) - box * 0.5;
  p.y = mod(aSeed.y * h - uTime * sp, h);
  vec3 wp = vec3(uCam.x + p.x, uCam.y - 5.0 + p.y, uCam.z + p.z);
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(1.0, -mv.z);
  float size = (0.05 + aSeed.z * 0.075) * (0.85 + 0.35 * aSeed.y);
  gl_PointSize = clamp(size * uProjScale / dist, 1.2, 30.0);
  vA = uAmt * (0.5 + 0.5 * smoothstep(32.0, 5.0, dist));
  vSeed = aSeed.x;
}
`;
const SNOW_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uColor;
varying float vA;
varying float vSeed;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  float a = smoothstep(0.5, 0.15, d);
  float core = smoothstep(0.28, 0.0, d) * 0.35;
  gl_FragColor = vec4(uColor * (0.88 + 0.12 * vSeed) + core * 0.2, (a + core) * vA * 0.9);
}
`;

const PETAL_VERT = /* glsl */ `
uniform vec3 uCam;
uniform float uTime;
uniform float uAmt;
uniform vec2 uWind;
uniform float uProjScale;
attribute vec3 aSeed;
attribute float aKind;
varying float vA;
varying float vKind;
varying float vRot;
void main() {
  float box = 24.0;
  float h = 13.0;
  float sp = 0.75 + aSeed.x * 0.9;
  float gust = uTime * (0.5 + uWind.x * 0.7);
  vec3 p;
  float sw = sin(uTime * (0.9 + aSeed.y) + aSeed.z * 50.0);
  p.x = mod(aSeed.x * box + gust * 1.6 + sw * 1.5, box) - box * 0.5;
  p.z = mod(aSeed.z * box + uWind.y * uTime * 1.3 + cos(uTime * 0.8 + aSeed.x * 50.0) * 1.5, box) - box * 0.5;
  p.y = mod(aSeed.y * h - uTime * sp + sin(uTime * 1.5 + aSeed.x * 30.0) * 0.6, h);
  vec3 wp = vec3(uCam.x + p.x, uCam.y - 3.0 + p.y, uCam.z + p.z);
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(1.0, -mv.z);
  float size = 0.085 + aSeed.y * 0.07;
  gl_PointSize = clamp(size * uProjScale / dist, 1.5, 44.0);
  vA = uAmt * (0.4 + 0.6 * smoothstep(26.0, 4.0, dist));
  vKind = aKind;
  vRot = uTime * (1.2 + aSeed.z * 2.5) + aSeed.x * 20.0;
}
`;
const PETAL_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uColorA;
uniform vec3 uColorB;
varying float vA;
varying float vKind;
varying float vRot;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  q = mat2(c, -s, s, c) * q;
  q.x *= 1.75;
  // petal: ellipse with a small notch
  float d = length(q * vec2(1.0, 1.15));
  float a = smoothstep(0.36, 0.2, d);
  if (vA < 0.01) discard;
  vec3 col = mix(uColorA, uColorB, clamp(vKind * 0.65 + (0.5 - q.y), 0.0, 1.0));
  gl_FragColor = vec4(col, a * vA * 0.92);
}
`;

const FLY_VERT = /* glsl */ `
uniform float uTime;
uniform float uProjScale;
attribute float aSeed;
attribute vec3 aPos;
varying float vA;
void main() {
  vec3 p = aPos;
  p.x += sin(uTime * 0.5 + aSeed * 30.0) * 1.6;
  p.z += cos(uTime * 0.43 + aSeed * 41.0) * 1.6;
  p.y += sin(uTime * 0.8 + aSeed * 23.0) * 0.45;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(1.0, -mv.z);
  gl_PointSize = clamp((0.08 + aSeed * 0.04) * uProjScale / dist, 2.0, 22.0);
  float blink = 0.5 + 0.5 * sin(uTime * (1.6 + aSeed * 2.3) + aSeed * 60.0);
  vA = pow(blink, 3.0) * smoothstep(38.0, 8.0, dist) * smoothstep(0.6, 2.5, dist);
}
`;
const FLY_FRAG = /* glsl */ `
precision highp float;
uniform float uAmt;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.05, d);
  float core = smoothstep(0.22, 0.0, d);
  vec3 col = mix(vec3(0.75, 1.0, 0.35), vec3(1.0, 1.0, 0.75), core);
  gl_FragColor = vec4(col * (2.2 + core * 2.0), a * vA * uAmt);
}
`;

function makePoints(geo: THREE.BufferGeometry, vert: string, frag: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending): THREE.Points {
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending,
    fog: false,
  });
  const p = new THREE.Points(geo, mat);
  p.frustumCulled = false;
  p.renderOrder = 10;
  return p;
}

interface FireFx {
  glow: THREE.Sprite;
  smoke: THREE.Sprite[];
  smokeT: number[];
  smokeVel: THREE.Vector3[];
  light?: THREE.PointLight;
  kind: 'campfire' | 'steam' | 'lantern';
}

export class WeatherSystem {
  mode: WeatherMode = 'auto';
  current: WeatherTarget = { ...PARAMS.breezy };
  private target: WeatherTarget = { ...PARAMS.breezy };
  private rain: THREE.LineSegments;
  private snow: THREE.Points;
  private petals: THREE.Points;
  private flies: THREE.Points;
  private flyPos: Float32Array;
  private flyAnchor = new THREE.Vector2(1e9, 1e9);
  private rainUniforms: Record<string, THREE.IUniform>;
  private snowUniforms: Record<string, THREE.IUniform>;
  private petalUniforms: Record<string, THREE.IUniform>;
  private flyUniforms: Record<string, THREE.IUniform>;
  private lastSkyPush = 0;
  private lastEnvPush = 0;
  private appliedKind: WeatherKind | null = null;
  private glowTex: THREE.Texture;
  private smokeTex: THREE.Texture;
  private fireFx = new Map<number, FireFx>();
  private fireLight: THREE.PointLight;
  private terrainHeight: ((x: number, z: number) => number) | null = null;
  private seed: number;
  /** 0..1 petal / leaf amount by theme */
  private petalAmt = 0;
  private petalKind = 0;
  rainColor = new THREE.Color(0.6, 0.68, 0.78);
  private tmp = new THREE.Vector3();

  constructor(private scene: THREE.Scene, private sky: SkySystem, seed: number) {
    this.seed = seed;
    const rng = mulberry32(hashInts(seed, 991));

    // rain lines
    {
      const n = 5200;
      const seeds = new Float32Array(n * 2 * 3);
      const ends = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const x = rng();
        const y = rng();
        const z = rng();
        seeds.set([x, y, z, x, y, z], i * 6);
        ends[i * 2] = 0;
        ends[i * 2 + 1] = 1;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
      geo.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
      this.rainUniforms = {
        uCam: { value: new THREE.Vector3() },
        uTime: { value: 0 },
        uAmt: { value: 0 },
        uWind: { value: new THREE.Vector2(0.3, 0.1) },
        uColor: { value: this.rainColor },
      };
      const mat = new THREE.ShaderMaterial({
        uniforms: this.rainUniforms,
        vertexShader: RAIN_VERT,
        fragmentShader: RAIN_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        fog: false,
      });
      this.rain = new THREE.LineSegments(geo, mat);
      this.rain.frustumCulled = false;
      this.rain.renderOrder = 12;
      this.rain.visible = false;
      scene.add(this.rain);
    }

    // snow
    {
      const n = 5000;
      const seeds = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i++) seeds[i] = rng();
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
      this.snowUniforms = {
        uCam: { value: new THREE.Vector3() },
        uTime: { value: 0 },
        uAmt: { value: 0 },
        uWind: { value: new THREE.Vector2(0.3, 0.1) },
        uProjScale: { value: 1000 },
        uColor: { value: new THREE.Color(0.92, 0.95, 1.0) },
      };
      this.snow = makePoints(geo, SNOW_VERT, SNOW_FRAG, this.snowUniforms, THREE.NormalBlending);
      this.snow.visible = false;
      scene.add(this.snow);
    }

    // petals / leaves
    {
      const n = 700;
      const seeds = new Float32Array(n * 3);
      const kinds = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        seeds[i * 3] = rng();
        seeds[i * 3 + 1] = rng();
        seeds[i * 3 + 2] = rng();
        kinds[i] = rng();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
      geo.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
      this.petalUniforms = {
        uCam: { value: new THREE.Vector3() },
        uTime: { value: 0 },
        uAmt: { value: 0 },
        uWind: { value: new THREE.Vector2(0.3, 0.1) },
        uProjScale: { value: 1000 },
        uColorA: { value: new THREE.Color('#ffb6cd') },
        uColorB: { value: new THREE.Color('#ffe1ea') },
      };
      this.petals = makePoints(geo, PETAL_VERT, PETAL_FRAG, this.petalUniforms, THREE.NormalBlending);
      this.petals.visible = false;
      scene.add(this.petals);
    }

    // fireflies
    {
      const n = 150;
      const seeds = new Float32Array(n);
      this.flyPos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) seeds[i] = rng();
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('aPos', new THREE.BufferAttribute(this.flyPos, 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
      this.flyUniforms = {
        uTime: { value: 0 },
        uProjScale: { value: 1000 },
        uAmt: { value: 0 },
      };
      this.flies = makePoints(geo, FLY_VERT, FLY_FRAG, this.flyUniforms, THREE.AdditiveBlending);
      this.flies.visible = false;
      scene.add(this.flies);
    }

    // sprite textures for fire glow & smoke
    {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const g = c.getContext('2d')!;
      const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, 'rgba(255,240,200,1)');
      grd.addColorStop(0.25, 'rgba(255,180,90,0.85)');
      grd.addColorStop(0.55, 'rgba(255,120,50,0.3)');
      grd.addColorStop(1, 'rgba(255,90,30,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 64, 64);
      this.glowTex = new THREE.CanvasTexture(c);
      const c2 = document.createElement('canvas');
      c2.width = 64;
      c2.height = 64;
      const g2 = c2.getContext('2d')!;
      const grd2 = g2.createRadialGradient(32, 32, 2, 32, 32, 32);
      grd2.addColorStop(0, 'rgba(255,255,255,0.85)');
      grd2.addColorStop(0.5, 'rgba(255,255,255,0.35)');
      grd2.addColorStop(1, 'rgba(255,255,255,0)');
      g2.fillStyle = grd2;
      g2.fillRect(0, 0, 64, 64);
      this.smokeTex = new THREE.CanvasTexture(c2);
    }
    this.fireLight = new THREE.PointLight(0xff9a50, 0, 30, 1.6);
    scene.add(this.fireLight);
  }

  setHeightFn(fn: (x: number, z: number) => number): void {
    this.terrainHeight = fn;
  }

  /** Set desired weather from mode + current region. */
  setTarget(mode: WeatherMode, regionWeather: WeatherKind, biome: ThemeId): void {
    this.mode = mode;
    let kind: WeatherKind = regionWeather;
    if (mode === 'clear') kind = 'clear';
    else if (mode === 'rain') kind = 'rain';
    else if (mode === 'snow') kind = 'snow';
    const p = PARAMS[kind];
    const t: WeatherTarget = { ...p };
    if (kind === 'snow' && biome === 'snow') t.snowCover = 0.95;
    if (biome === 'snow' && mode !== 'rain' && kind !== 'snow') t.snowCover = Math.max(t.snowCover, 0.88);
    if (biome === 'snow' && mode === 'rain') t.snowCover = 0.45;
    if ((mode === 'clear' || mode === 'auto') && biome === 'jungle') t.wetness = Math.max(t.wetness, 0.18);
    this.target = t;
    this.appliedKind = kind;
  }

  update(dt: number, camera: THREE.PerspectiveCamera, renderHeight: number, carX: number, carZ: number, fires: FirePoint[], biome: ThemeId, region: Region | undefined, time: number, paused: boolean): void {
    // ── blend current toward target ───────────────────────────────────────
    const c = this.current;
    const t = this.target;
    const k = 1 - Math.exp(-0.55 * dt);
    c.cloudAdd += (t.cloudAdd - c.cloudAdd) * k;
    c.sunMul += (t.sunMul - c.sunMul) * k;
    c.fogMul += (t.fogMul - c.fogMul) * k;
    c.grey += (t.grey - c.grey) * k;
    c.rain += (t.rain - c.rain) * k;
    c.snow += (t.snow - c.snow) * k;
    c.windMul += (t.windMul - c.windMul) * k;
    c.wetness += (t.wetness - c.wetness) * k;
    c.snowCover += (t.snowCover - c.snowCover) * k;

    // push into shared shader uniforms
    WeatherU.uWetness.value = c.wetness;
    WeatherU.uSnowCover.value = c.snowCover;
    WeatherU.uRain.value = c.rain;
    WeatherU.uSnow.value = c.snow;
    const windAmt = 0.16 * c.windMul;
    WindU.uWindStrength.value = windAmt;
    WeatherU.uWindXZ.value.set(0.6 * c.windMul, 0.2 * c.windMul);

    // sky/atmosphere sync (throttled)
    const skyDiff =
      Math.abs(this.sky.weather.grey - c.grey) +
      Math.abs(this.sky.weather.cloudAdd - c.cloudAdd) +
      Math.abs(this.sky.weather.sunMul - c.sunMul) +
      Math.abs(this.sky.weather.fogMul - c.fogMul) * 0.2 +
      Math.abs(this.sky.weather.rain - c.rain) +
      Math.abs(this.sky.weather.snow - c.snow);
    if (skyDiff > 0.015 && time - this.lastSkyPush > 0.18) {
      this.lastSkyPush = time;
      const env = time - this.lastEnvPush > 1.1 || skyDiff > 0.5;
      if (env) this.lastEnvPush = time;
      this.sky.weather = { cloudAdd: c.cloudAdd, sunMul: c.sunMul, fogMul: c.fogMul, grey: c.grey, rain: c.rain, snow: c.snow, windMul: c.windMul };
      // apply() needs a renderer only when regenerating the environment; pass a stored one
      if (this.renderer) this.sky.apply(this.sky.preset.id, this.renderer, env);
    }

    // ── particles ─────────────────────────────────────────────────────────
    const fovScale = renderHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const windX = 0.55 * c.windMul + 0.15;
    const windZ = 0.2 * c.windMul;
    const camPos = camera.position;
    const night = Atmo.uNight.value;

    const rainAmt = clamp(c.rain * 1.15, 0, 1);
    this.rain.visible = rainAmt > 0.02;
    if (this.rain.visible) {
      this.rainUniforms.uCam.value.copy(camPos);
      this.rainUniforms.uTime.value = time;
      this.rainUniforms.uAmt.value = rainAmt;
      (this.rainUniforms.uWind.value as THREE.Vector2).set(windX * 0.35, windZ * 0.35);
      this.rainColor.setRGB(lerp(0.62, 0.3, night), lerp(0.7, 0.37, night), lerp(0.8, 0.52, night));
    }
    const snowAmt = clamp(c.snow * 1.1, 0, 1);
    this.snow.visible = snowAmt > 0.02;
    if (this.snow.visible) {
      this.snowUniforms.uCam.value.copy(camPos);
      this.snowUniforms.uTime.value = time;
      this.snowUniforms.uAmt.value = snowAmt;
      this.snowUniforms.uProjScale.value = fovScale;
      (this.snowUniforms.uWind.value as THREE.Vector2).set(windX, windZ);
      (this.snowUniforms.uColor.value as THREE.Color).setRGB(lerp(0.93, 0.45, night), lerp(0.95, 0.52, night), lerp(1.0, 0.72, night));
    }

    // drifting petals were removed: keep the air calm and readable
    this.petals.visible = false;

    // fireflies (dusk/night, not in snow/rain)
    const flyTarget = clamp((night - 0.15) * 2.2, 0, 1) * (1 - clamp(c.snow + c.rain, 0, 1)) * (biome === 'snow' ? 0.2 : 1);
    this.flyUniforms.uAmt.value += (flyTarget - (this.flyUniforms.uAmt.value as number)) * (1 - Math.exp(-1.5 * dt));
    const flyAmt = this.flyUniforms.uAmt.value as number;
    this.flies.visible = flyAmt > 0.03;
    if (this.flies.visible) {
      this.flyUniforms.uTime.value = time;
      this.flyUniforms.uProjScale.value = fovScale;
      const dx = carX - this.flyAnchor.x;
      const dz = carZ - this.flyAnchor.y;
      if (dx * dx + dz * dz > 12 * 12) {
        this.flyAnchor.set(carX, carZ);
        const rng = mulberry32(hashInts(this.seed, Math.round(carX), Math.round(carZ)));
        const hf = this.terrainHeight;
        for (let i = 0; i < this.flyPos.length / 3; i++) {
          const a = rng() * Math.PI * 2;
          const rr = 3 + Math.sqrt(rng()) * 30;
          const x = carX + Math.cos(a) * rr;
          const z = carZ + Math.sin(a) * rr;
          const h = hf ? hf(x, z) : 0;
          this.flyPos[i * 3] = x;
          this.flyPos[i * 3 + 1] = Math.max(h, 0.2) + 0.4 + rng() * 2.4;
          this.flyPos[i * 3 + 2] = z;
        }
        (this.flies.geometry.getAttribute('aPos') as THREE.BufferAttribute).needsUpdate = true;
      }
    }

    // ── fire / steam sprites ──────────────────────────────────────────────
    this.updateFires(dt, carX, carZ, fires, time, paused);
    void region;
  }

  renderer: THREE.WebGLRenderer | null = null;

  private updateFires(dt: number, carX: number, carZ: number, fires: FirePoint[], time: number, paused: boolean): void {
    // keep only nearby fires
    const active = new Map<number, FirePoint>();
    for (let i = 0; i < fires.length; i++) {
      const f = fires[i];
      const dx = f.x - carX;
      const dz = f.z - carZ;
      if (dx * dx + dz * dz < 170 * 170) active.set(i, f);
    }
    // remove stale
    for (const [id, fx] of this.fireFx) {
      if (!active.has(id)) {
        fx.glow.removeFromParent();
        for (const s of fx.smoke) s.removeFromParent();
        this.fireFx.delete(id);
      }
    }
    // add new
    for (const [id, f] of active) {
      if (this.fireFx.has(id)) continue;
      const isSteam = f.kind === 'steam';
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: isSteam ? 0xbfd8e6 : 0xffa860,
          transparent: true,
          opacity: isSteam ? 0.25 : 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        }),
      );
      glow.position.set(f.x, f.y + (isSteam ? 0.3 : 0.15), f.z);
      glow.scale.setScalar(isSteam ? 3.5 : 2.6);
      glow.renderOrder = 11;
      this.scene.add(glow);
      const smoke: THREE.Sprite[] = [];
      const smokeT: number[] = [];
      const smokeVel: THREE.Vector3[] = [];
      for (let i = 0; i < 9; i++) {
        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.smokeTex,
            color: isSteam ? 0xe8f2f8 : 0xcfc8bd,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            fog: false,
          }),
        );
        sp.renderOrder = 9;
        this.scene.add(sp);
        smoke.push(sp);
        smokeT.push((i / 9) * 3.2);
        smokeVel.push(new THREE.Vector3());
      }
      this.fireFx.set(id, { glow, smoke, smokeT, smokeVel, kind: f.kind });
    }
    // update
    let nearestCamp: FirePoint | null = null;
    let nearestD = 45 * 45;
    for (const [id, fx] of this.fireFx) {
      const f = active.get(id)!;
      const isSteam = fx.kind === 'steam';
      const dayDim = isSteam ? 0.32 : 0.35 + 0.5 * Atmo.uLights.value;
      if (!isSteam) {
        const flick = 0.85 + 0.15 * Math.sin(time * 13 + id * 3) * Math.sin(time * 7.3 + id);
        (fx.glow.material as THREE.SpriteMaterial).opacity = dayDim * 1.9 * flick;
        fx.glow.scale.setScalar(1.9 + 0.5 * flick);
        const dx = f.x - carX;
        const dz = f.z - carZ;
        const d2 = dx * dx + dz * dz;
        if (d2 < nearestD) {
          nearestD = d2;
          nearestCamp = f;
        }
      } else {
        (fx.glow.material as THREE.SpriteMaterial).opacity = 0.1 + 0.08 * Math.sin(time * 0.7 + id);
        fx.glow.scale.setScalar(3.4 + 0.5 * Math.sin(time * 0.5 + id));
      }
      for (let i = 0; i < fx.smoke.length; i++) {
        const sp = fx.smoke[i];
        const mat = sp.material as THREE.SpriteMaterial;
        const lifeSpan = isSteam ? 3.6 : 3.2;
        if (!paused) fx.smokeT[i] += dt;
        if (fx.smokeT[i] > lifeSpan) {
          fx.smokeT[i] -= lifeSpan;
          // respawn near source
          const a = (i / fx.smoke.length) * Math.PI * 2 + id;
          fx.smokeVel[i].set(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12);
        }
        const tt = fx.smokeT[i];
        const u = tt / lifeSpan;
        const baseY = f.y + (isSteam ? -0.1 : 0.15);
        sp.position.set(
          f.x + fx.smokeVel[i].x * tt * 2.2 + Math.sin(tt * 1.3 + i * 2.1) * 0.28 + tt * 0.12 * WindU.uWindStrength.value * 4,
          baseY + tt * (isSteam ? 1.0 : 1.25),
          f.z + fx.smokeVel[i].z * tt * 2.2 + Math.cos(tt * 1.1 + i * 1.7) * 0.28,
        );
        const sc = (isSteam ? 0.7 : 0.45) + u * (isSteam ? 2.6 : 2.1);
        sp.scale.setScalar(sc);
        mat.opacity = Math.sin(Math.min(1, u * 1.15) * Math.PI) * (isSteam ? 0.22 : 0.3);
        mat.rotation = tt * 0.25 + i;
      }
    }
    // point light for the nearest campfire
    if (nearestCamp) {
      const flick = 0.85 + 0.15 * Math.sin(time * 11) * Math.sin(time * 6.7 + 1.3);
      this.fireLight.position.set(nearestCamp.x, nearestCamp.y + 0.6, nearestCamp.z);
      this.fireLight.intensity = (0.4 + 2.4 * Atmo.uLights.value) * 26 * flick;
    } else {
      this.fireLight.intensity = 0;
    }
  }

  dispose(): void {
    this.scene.remove(this.rain, this.snow, this.petals, this.flies, this.fireLight);
    for (const [, fx] of this.fireFx) {
      fx.glow.removeFromParent();
      for (const s of fx.smoke) s.removeFromParent();
    }
    this.fireFx.clear();
    this.glowTex.dispose();
    this.smokeTex.dispose();
  }
}
