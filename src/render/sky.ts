import * as THREE from 'three';
import { Atmo, GLSL_COMMON } from './shaders.ts';
import { clamp, DEG, lerp, smoothstep } from '../core/math.ts';

export type TimeId = 'morning' | 'golden' | 'dusk' | 'night';

export interface SkyPreset {
  id: TimeId;
  name: string;
  jp: string;
  blurb: string;
  /** degrees above horizon (negative = below) */
  sunElev: number;
  sunAzim: number;
  moonElev: number;
  moonAzim: number;
  /** HDR linear tint for sun glow / disc in the sky */
  sunTint: [number, number, number];
  sunDiscColor: [number, number, number];
  zenith: string;
  mid: string;
  horizon: string;
  horizonWarm: string;
  ground: string;
  cloudLit: string;
  cloudShade: string;
  cloudCover: number;
  cloudOpacity: number;
  fogColor: string;
  fogSunColor: string;
  fogDensity: number;
  fogFalloff: number;
  fogBase: number;
  stars: number;
  night: number;
  lights: number;
  sunLightColor: string;
  sunLightIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  envIntensity: number;
  exposure: number;
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
  saturation: number;
  contrast: number;
  /** colour grading: shadows pushed toward this colour, highlights toward the other */
  shadowTint: string;
  highlightTint: string;
  tintStrength: number;
  vignette: number;
  grain: number;
  windDir: [number, number];
}

export const PRESETS: Record<TimeId, SkyPreset> = {
  morning: {
    id: 'morning',
    name: 'Morning',
    jp: '朝',
    blurb: 'Clear light and fresh air.',
    sunElev: 26,
    sunAzim: 58,
    moonElev: 30,
    moonAzim: -120,
    sunTint: [1.0, 0.9, 0.76],
    sunDiscColor: [10, 8.6, 6.6],
    zenith: '#3c78cc',
    mid: '#7fb0e6',
    horizon: '#d6e7f6',
    horizonWarm: '#ffeccd',
    ground: '#c2d2df',
    cloudLit: '#fffaf0',
    cloudShade: '#a7bcd4',
    cloudCover: 0.44,
    cloudOpacity: 0.9,
    fogColor: '#cbdcea',
    fogSunColor: '#ffe9c8',
    fogDensity: 0.00034,
    fogFalloff: 0.004,
    fogBase: 0.00008,
    stars: 0,
    night: 0,
    lights: 0.1,
    sunLightColor: '#fff3e0',
    sunLightIntensity: 2.5,
    hemiSky: '#d3e4ff',
    hemiGround: '#9b9078',
    hemiIntensity: 1.5,
    envIntensity: 0.9,
    exposure: 0.98,
    bloomStrength: 0.22,
    bloomThreshold: 1.25,
    bloomRadius: 0.55,
    saturation: 1.03,
    contrast: 1.0,
    shadowTint: '#2c4468',
    highlightTint: '#fff2de',
    tintStrength: 0.05,
    vignette: 0.24,
    grain: 0.02,
    windDir: [0.55, 0.2],
  },
  golden: {
    id: 'golden',
    name: 'Golden Hour',
    jp: '夕焼け',
    blurb: 'Warm light across the hills.',
    sunElev: 9.5,
    sunAzim: -32,
    moonElev: 26,
    moonAzim: 128,
    sunTint: [1.0, 0.68, 0.4],
    sunDiscColor: [20, 12, 6],
    zenith: '#3b5fb0',
    mid: '#9e8fc8',
    horizon: '#ffc99a',
    horizonWarm: '#ff9f63',
    ground: '#c79a7c',
    cloudLit: '#ffe0b8',
    cloudShade: '#8d7ea6',
    cloudCover: 0.5,
    cloudOpacity: 0.92,
    fogColor: '#e9b79f',
    fogSunColor: '#ffbf7d',
    fogDensity: 0.0004,
    fogFalloff: 0.0045,
    fogBase: 0.00008,
    stars: 0.04,
    night: 0.05,
    lights: 0.6,
    sunLightColor: '#ffd0a2',
    sunLightIntensity: 2.55,
    hemiSky: '#c2b8e6',
    hemiGround: '#8f7f6c',
    hemiIntensity: 1.45,
    envIntensity: 1.0,
    exposure: 1.0,
    bloomStrength: 0.26,
    bloomThreshold: 1.22,
    bloomRadius: 0.6,
    saturation: 1.05,
    contrast: 1.0,
    shadowTint: '#3a3e72',
    highlightTint: '#ffe0b8',
    tintStrength: 0.06,
    vignette: 0.28,
    grain: 0.025,
    windDir: [0.5, -0.25],
  },
  dusk: {
    id: 'dusk',
    name: 'Dusk',
    jp: '黄昏',
    blurb: 'The last glow fades behind the ridge.',
    sunElev: -2.6,
    sunAzim: -28,
    moonElev: 34,
    moonAzim: 138,
    sunTint: [0.8, 0.36, 0.24],
    sunDiscColor: [3, 1, 0.35],
    zenith: '#1b2a58',
    mid: '#4c4a8c',
    horizon: '#8a659c',
    horizonWarm: '#f08c62',
    ground: '#5a5276',
    cloudLit: '#ef9a86',
    cloudShade: '#333866',
    cloudCover: 0.46,
    cloudOpacity: 0.88,
    fogColor: '#6a6394',
    fogSunColor: '#e08e74',
    fogDensity: 0.00046,
    fogFalloff: 0.0045,
    fogBase: 0.00011,
    stars: 0.5,
    night: 0.45,
    lights: 1.0,
    sunLightColor: '#9aa8f2',
    sunLightIntensity: 1.1,
    hemiSky: '#8488c4',
    hemiGround: '#4a4458',
    hemiIntensity: 1.15,
    envIntensity: 0.8,
    exposure: 1.12,
    bloomStrength: 0.5,
    bloomThreshold: 1.05,
    bloomRadius: 0.66,
    saturation: 1.03,
    contrast: 1.0,
    shadowTint: '#1f2a58',
    highlightTint: '#ffbe96',
    tintStrength: 0.08,
    vignette: 0.32,
    grain: 0.028,
    windDir: [0.45, -0.2],
  },
  night: {
    id: 'night',
    name: 'Night',
    jp: '夜',
    blurb: 'Moonlit ridges and a road lit by two headlights.',
    sunElev: -18,
    sunAzim: -28,
    moonElev: 42,
    moonAzim: -52,
    sunTint: [0.4, 0.2, 0.14],
    sunDiscColor: [0.08, 0.03, 0.01],
    zenith: '#0a1128',
    mid: '#152244',
    horizon: '#27365f',
    horizonWarm: '#2f406e',
    ground: '#161d34',
    cloudLit: '#6a7aac',
    cloudShade: '#131b3a',
    cloudCover: 0.34,
    cloudOpacity: 0.72,
    fogColor: '#1c2748',
    fogSunColor: '#2a3864',
    fogDensity: 0.0005,
    fogFalloff: 0.004,
    fogBase: 0.00012,
    stars: 1.0,
    night: 1.0,
    lights: 1.0,
    sunLightColor: '#a8c0ff',
    sunLightIntensity: 2.3,
    hemiSky: '#5a6ca8',
    hemiGround: '#2a2c3c',
    hemiIntensity: 1.45,
    envIntensity: 0.6,
    exposure: 1.42,
    bloomStrength: 0.7,
    bloomThreshold: 0.95,
    bloomRadius: 0.7,
    saturation: 1.0,
    contrast: 1.0,
    shadowTint: '#14224c',
    highlightTint: '#ffd6a8',
    tintStrength: 0.07,
    vignette: 0.36,
    grain: 0.03,
    windDir: [0.4, -0.15],
  },
};

const _c = new THREE.Color();

export const TIME_ORDER: TimeId[] = ['morning', 'golden', 'dusk', 'night'];

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w; // always at far plane
}
`;

const SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uHorizonWarm;
uniform vec3 uGround;
uniform vec3 uSunTint;
uniform vec3 uSunDisc;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform vec3 uFogColor;
uniform vec3 uFogSunColor;
uniform float uTime;
uniform float uCloudCover;
uniform float uCloudOpacity;
uniform float uStars;
uniform float uMoon;
uniform float uSunVis;
uniform vec2 uWind;
${GLSL_COMMON}

float cloudField(vec2 p) {
  vec2 w = vec2(k_fbm(p * 1.3 + vec2(3.1, 7.7)), k_fbm(p * 1.3 + vec2(11.4, 2.2)));
  float n = k_fbm(p + w * 0.75);
  float detail = k_fbm(p * 3.1 - w * 0.4 + 5.0);
  return n * 0.8 + detail * 0.2;
}

void main() {
  vec3 d = normalize(vDir);
  float up = d.y;
  float h = max(up, 0.0);

  float t1 = pow(1.0 - h, 2.4);
  float t2 = pow(1.0 - h, 6.5);
  vec3 col = mix(uZenith, uMid, t1);
  col = mix(col, uHorizon, t2);

  float sunDot = max(dot(d, uSunDir), 0.0);
  vec2 dAz = normalize(d.xz + vec2(1e-5));
  vec2 sAz = normalize(uSunDir.xz + vec2(1e-5));
  float sunAz = max(dot(dAz, sAz), 0.0);
  float horizonBand = exp(-h * 5.2);
  col = mix(col, uHorizonWarm, pow(sunAz, 2.2) * horizonBand * 0.8);

  // sun glow
  float glow = pow(sunDot, 9.0) * 0.16 + pow(sunDot, 60.0) * 0.3 + pow(sunDot, 420.0) * 0.75;
  col += uSunTint * glow * (0.35 + 0.65 * smoothstep(-0.2, 0.05, uSunDir.y));
  // sun disc
  float disc = smoothstep(0.99990, 0.99996, sunDot);
  col += uSunDisc * disc * uSunVis;

  // moon
  float moonDot = max(dot(d, uMoonDir), 0.0);
  float moonDisc = smoothstep(0.99975, 0.99986, moonDot);
  col += vec3(0.82, 0.88, 1.0) * (moonDisc * 5.5 + pow(moonDot, 160.0) * 0.5 + pow(moonDot, 24.0) * 0.07) * uMoon;

  // stars
  if (uStars > 0.001 && up > -0.05) {
    vec2 sph = vec2(atan(d.z, d.x) * 57.2958, asin(clamp(d.y, -1.0, 1.0)) * 57.2958);
    vec2 cell = floor(sph * vec2(1.5, 1.5));
    vec2 f = fract(sph * vec2(1.5, 1.5));
    float rnd = k_hash21(cell);
    float thr = 0.935;
    vec2 sp = k_hash22(cell + 3.7) * 0.6 + 0.2;
    float star = smoothstep(0.085, 0.0, length(f - sp));
    float bright = step(thr, rnd) * (0.35 + 0.65 * k_hash11(rnd * 71.3));
    float tw = 0.72 + 0.28 * sin(uTime * (1.5 + rnd * 4.0) + rnd * 60.0);
    col += vec3(0.82, 0.9, 1.0) * star * bright * tw * uStars * 3.2 * smoothstep(-0.02, 0.18, up);
  }

  // clouds on a virtual plane
  float cloudMask = 0.0;
  vec3 cloudCol = vec3(0.0);
  if (up > 0.004) {
    vec2 cuv = d.xz / (up + 0.17) * 0.62;
    cuv += uWind * uTime * 0.012;
    float n = (cloudField(cuv) - 0.5) * 1.7 + 0.5;
    float th = mix(0.64, 0.36, uCloudCover);
    float dens = smoothstep(th, th + 0.16, n);
    cloudMask = dens * smoothstep(0.0, 0.13, up) * (1.0 - smoothstep(0.62, 0.98, up) * 0.55);
    cloudMask *= uCloudOpacity;

    // fake lighting: sample density a little toward the light source
    vec2 ldir = normalize(uSunDir.xz + vec2(0.001)) * 0.16;
    float nl = (cloudField(cuv + ldir) - 0.5) * 1.7 + 0.5;
    float lit = clamp(0.5 + (n - nl) * 5.0 + 0.22 * sunDot, 0.0, 1.0);
    vec3 cc = mix(uCloudShade, uCloudLit, lit);
    // warm underside near the horizon on the sun's side
    cc = mix(cc, uHorizonWarm * 0.95, horizonBand * (0.25 + 0.45 * pow(sunAz, 2.0)) * (1.0 - lit * 0.4));
    // silver lining
    cc += uSunTint * pow(sunDot, 14.0) * (1.0 - dens) * 0.55;
    cloudCol = cc;
  }
  col = mix(col, cloudCol, cloudMask);

  // below horizon: dissolve into haze / ground bounce
  if (up < 0.0) {
    vec3 below = mix(mix(uHorizon, uHorizonWarm, pow(sunAz, 2.0) * 0.5), uGround, smoothstep(0.0, -0.32, up));
    col = mix(col, below, smoothstep(0.0, -0.06, up));
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

export interface WeatherFx {
  cloudAdd: number;
  sunMul: number;
  fogMul: number;
  grey: number;
  rain: number;
  snow: number;
  windMul: number;
}

export const IDENTITY_WEATHER: WeatherFx = { cloudAdd: 0, sunMul: 1, fogMul: 1, grey: 0, rain: 0, snow: 0, windMul: 1 };

export interface ResolvedLook {
  exposure: number;
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
  saturation: number;
  contrast: number;
  shadowTint: THREE.Color;
  highlightTint: THREE.Color;
  tintStrength: number;
  vignette: number;
  grain: number;
  night: number;
  lights: number;
  envIntensity: number;
}

export interface SkyUniforms {
  uSunDir: { value: THREE.Vector3 };
  uMoonDir: { value: THREE.Vector3 };
  uZenith: { value: THREE.Color };
  uMid: { value: THREE.Color };
  uHorizon: { value: THREE.Color };
  uHorizonWarm: { value: THREE.Color };
  uGround: { value: THREE.Color };
  uSunTint: { value: THREE.Color };
  uSunDisc: { value: THREE.Color };
  uCloudLit: { value: THREE.Color };
  uCloudShade: { value: THREE.Color };
  uFogColor: { value: THREE.Color };
  uFogSunColor: { value: THREE.Color };
  uTime: { value: number };
  uCloudCover: { value: number };
  uCloudOpacity: { value: number };
  uStars: { value: number };
  uMoon: { value: number };
  uSunVis: { value: number };
  uWind: { value: THREE.Vector2 };
}

export function dirFromAngles(elevDeg: number, azimDeg: number, out = new THREE.Vector3()): THREE.Vector3 {
  const e = elevDeg * DEG;
  const a = azimDeg * DEG;
  return out.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)).normalize();
}

/** Owns sky dome, sun/moon light, hemisphere light and the environment map. */
export class SkySystem {
  readonly scene = new THREE.Scene();
  readonly uniforms: SkyUniforms;
  readonly dome: THREE.Mesh;
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly moonLight: THREE.DirectionalLight;
  preset: SkyPreset = PRESETS.golden;
  weather: WeatherFx = { ...IDENTITY_WEATHER };
  sunDir = new THREE.Vector3();
  moonDir = new THREE.Vector3();
  envMap: THREE.Texture | null = null;
  look: ResolvedLook;

  private pmrem: THREE.PMREMGenerator | null = null;
  private envScene = new THREE.Scene();
  private envMesh: THREE.Mesh | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private envCallbacks: Array<(tex: THREE.Texture) => void> = [];
  private wind: THREE.Vector2;

  constructor() {
    this.uniforms = {
      uSunDir: { value: this.sunDir },
      uMoonDir: { value: this.moonDir },
      uZenith: { value: new THREE.Color() },
      uMid: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uHorizonWarm: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() },
      uSunTint: { value: new THREE.Color() },
      uSunDisc: { value: new THREE.Color() },
      uCloudLit: { value: new THREE.Color() },
      uCloudShade: { value: new THREE.Color() },
      uFogColor: { value: new THREE.Color() },
      uFogSunColor: { value: new THREE.Color() },
      uTime: { value: 0 },
      uCloudCover: { value: 0.5 },
      uCloudOpacity: { value: 0.9 },
      uStars: { value: 0 },
      uMoon: { value: 0 },
      uSunVis: { value: 1 },
      uWind: { value: new THREE.Vector2(1, 0) },
    };
    this.wind = new THREE.Vector2(1, 0);
    const geo = new THREE.SphereGeometry(100, 48, 24);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms as unknown as Record<string, THREE.IUniform>,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    this.dome = new THREE.Mesh(geo, mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1000;
    this.scene.add(this.dome);

    // Sun (or moon at night / dusk), shadows enabled
    this.sunLight = new THREE.DirectionalLight(0xffffff, 3);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 520;
    this.sunLight.shadow.camera.left = -95;
    this.sunLight.shadow.camera.right = 95;
    this.sunLight.shadow.camera.top = 95;
    this.sunLight.shadow.camera.bottom = -95;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.55;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xbfd4ff, 0x6b6450, 0.6);
    this.scene.add(this.hemiLight);

    this.moonLight = new THREE.DirectionalLight(0x9db8ff, 0);
    this.scene.add(this.moonLight);

    this.look = {
      exposure: 1,
      bloomStrength: 0.4,
      bloomThreshold: 1,
      bloomRadius: 0.6,
      saturation: 1,
      contrast: 1,
      shadowTint: new THREE.Color(),
      highlightTint: new THREE.Color(),
      tintStrength: 0,
      vignette: 0.3,
      grain: 0.03,
      night: 0,
      lights: 0,
      envIntensity: 1,
    };
  }

  /** Must be called with the real renderer before apply(). */
  init(renderer: THREE.WebGLRenderer): void {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    const mat = this.dome.material as THREE.ShaderMaterial;
    this.envMesh = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), mat);
    this.envMesh.frustumCulled = false;
    this.envScene.add(this.envMesh);
  }

  onEnv(cb: (tex: THREE.Texture) => void): void {
    this.envCallbacks.push(cb);
    if (this.envMap) cb(this.envMap);
  }

  setShadowQuality(size: number): void {
    if (this.sunLight.shadow.mapSize.x === size) return;
    this.sunLight.shadow.mapSize.set(size, size);
    this.sunLight.shadow.map?.dispose();
    this.sunLight.shadow.map = null as unknown as THREE.WebGLRenderTarget;
  }

  /** Apply a time-of-day preset to sky, lights, atmosphere and grade. */
  apply(id: TimeId, renderer: THREE.WebGLRenderer, regenerateEnv = true): void {
    const p = PRESETS[id];
    this.preset = p;
    const w = this.weather;
    const gw = clamp(w.grey, 0, 1);
    const u = this.uniforms;
    dirFromAngles(p.sunElev, p.sunAzim, this.sunDir);
    dirFromAngles(p.moonElev, p.moonAzim, this.moonDir);

    u.uZenith.value.set(p.zenith);
    u.uMid.value.set(p.mid);
    u.uHorizon.value.set(p.horizon);
    u.uHorizonWarm.value.set(p.horizonWarm);
    u.uGround.value.set(p.ground);
    u.uSunTint.value.setRGB(p.sunTint[0], p.sunTint[1], p.sunTint[2]);
    u.uSunDisc.value.setRGB(p.sunDiscColor[0], p.sunDiscColor[1], p.sunDiscColor[2]);
    u.uCloudLit.value.set(p.cloudLit);
    u.uCloudShade.value.set(p.cloudShade);
    // overcast / rain / snow: wash colours toward cool grey
    if (gw > 0.001) {
      const bright = 0.75 + 0.25 * clamp(w.snow, 0, 1);
      u.uZenith.value.lerp(_c.set('#5f6c7c').multiplyScalar(bright), gw * 0.86);
      u.uMid.value.lerp(_c.set('#818d9a').multiplyScalar(bright), gw * 0.86);
      u.uHorizon.value.lerp(_c.set('#aeb7bf').multiplyScalar(bright), gw * 0.88);
      u.uHorizonWarm.value.lerp(_c.set('#c7c3bd').multiplyScalar(bright), gw * 0.8);
      u.uGround.value.lerp(_c.set('#7e8890').multiplyScalar(bright), gw * 0.8);
      u.uCloudLit.value.lerp(_c.set('#eef0f2').multiplyScalar(bright), gw * 0.8);
      u.uCloudShade.value.lerp(_c.set('#808b96').multiplyScalar(bright), gw * 0.8);
      const dim = 1 - gw * 0.78;
      u.uSunTint.value.multiplyScalar(dim);
      u.uSunDisc.value.multiplyScalar(Math.max(0, 1 - gw * 1.1));
    }
    u.uCloudCover.value = clamp(p.cloudCover + w.cloudAdd, 0, 1);
    u.uCloudOpacity.value = p.cloudOpacity;
    u.uStars.value = p.stars * (1 - gw * 0.9);
    u.uMoon.value = p.night > 0.4 ? smoothstep(0.4, 0.9, p.night) * (1 - gw * 0.8) : id === 'dusk' ? 0.35 * (1 - gw * 0.8) : 0;
    u.uSunVis.value = smoothstep(-4.5, 0.5, p.sunElev) * (1 - gw * 0.9);
    this.wind.set(p.windDir[0], p.windDir[1]);

    // Fog + shared atmosphere
    Atmo.uSunDir.value.copy(this.sunDir);
    Atmo.uSunColor.value.set(p.sunLightColor).multiplyScalar(p.sunLightIntensity * 0.55 * w.sunMul);
    Atmo.uFogColor.value.set(p.fogColor).lerp(_c.set(w.snow > 0.4 ? '#c6cfd8' : '#9aa6b1'), gw * 0.85);
    Atmo.uFogSunColor.value.set(p.fogSunColor).lerp(_c.set(w.snow > 0.4 ? '#d6dde4' : '#b4bcc4'), gw * 0.85);
    Atmo.uFogParams.value.set(p.fogDensity * w.fogMul, p.fogFalloff * (1 - gw * 0.25), p.fogBase * w.fogMul, 0);
    Atmo.uNight.value = p.night;
    Atmo.uLights.value = p.lights;

    // Lights
    this.sunLight.color.set(p.sunLightColor);
    if (gw > 0.001) this.sunLight.color.lerp(_c.set('#c9d2dc'), gw * 0.7);
    this.sunLight.intensity = p.sunLightIntensity * w.sunMul;
    this.hemiLight.color.set(p.hemiSky).lerp(_c.set('#aeb9c6'), gw * 0.75);
    this.hemiLight.groundColor.set(p.hemiGround).lerp(_c.set('#707a84'), gw * 0.6);
    this.hemiLight.intensity = p.hemiIntensity * (1 - gw * 0.1) * (0.85 + 0.15 * w.sunMul);
    const lightDir = id === 'dusk' || id === 'night' ? this.moonDir : this.sunDir;
    // at dusk the key light is low blue twilight; use moon direction from above for usable shadows
    this.moonLight.position.copy(lightDir);
    if (id === 'night' || id === 'dusk') {
      // keep key dir consistent for shadow camera updates
      this.sunDir.copy(lightDir);
    }

    this.look = {
      exposure: p.exposure * (1 + gw * 0.05),
      bloomStrength: p.bloomStrength * (1 - gw * 0.25),
      bloomThreshold: p.bloomThreshold,
      bloomRadius: p.bloomRadius,
      saturation: p.saturation * (1 - gw * 0.14),
      contrast: p.contrast,
      shadowTint: new THREE.Color(p.shadowTint),
      highlightTint: new THREE.Color(p.highlightTint),
      tintStrength: p.tintStrength,
      vignette: p.vignette,
      grain: p.grain,
      night: p.night,
      lights: p.lights,
      envIntensity: p.envIntensity,
    };

    if (regenerateEnv) this.regenerateEnv(renderer);
  }

  regenerateEnv(renderer: THREE.WebGLRenderer): void {
    // cube camera at origin inside the dome → PMREM
    if (!this.pmrem || !this.envMesh) return;
    this.envMesh.position.set(0, 0, 0);
    const prevRT = this.envRT;
    const rt = this.pmrem.fromScene(this.envScene, 0, 1, 400);
    this.envRT = rt;
    this.envMap = rt.texture;
    prevRT?.dispose();
    for (const cb of this.envCallbacks) cb(this.envMap);
  }

  update(dt: number, camera: THREE.Camera): void {
    this.uniforms.uTime.value += dt;
    this.uniforms.uWind.value.copy(this.wind);
    // dome follows camera
    this.dome.position.copy(camera.position);
  }

  /**
   * Point the shadow-casting light at a focus point, snapped to shadow texels to avoid shimmer.
   */
  updateShadow(focus: THREE.Vector3): void {
    const light = this.sunLight;
    const dist = 240;
    const cam = light.shadow.camera;
    const texel = (cam.right - cam.left) / light.shadow.mapSize.x;
    const fx = Math.round(focus.x / texel) * texel;
    const fz = Math.round(focus.z / texel) * texel;
    const fy = Math.round(focus.y / texel) * texel;
    light.target.position.set(fx, fy, fz);
    light.position.set(fx + this.sunDir.x * dist, fy + this.sunDir.y * dist, fz + this.sunDir.z * dist);
    light.target.updateMatrixWorld();
  }
}
