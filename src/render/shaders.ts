import * as THREE from 'three';

/**
 * Shared atmosphere uniforms. Every patched material references these exact objects
 * (not copies), so updating them once per frame updates the whole world.
 */
export const Atmo = {
  uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.2).normalize() },
  uSunColor: { value: new THREE.Color(1, 0.95, 0.85) },
  uFogColor: { value: new THREE.Color(0.72, 0.78, 0.86) },
  uFogSunColor: { value: new THREE.Color(1.0, 0.86, 0.7) },
  /** x: height fog density, y: height falloff, z: base haze density, w: unused */
  uFogParams: { value: new THREE.Vector4(0.0009, 0.0042, 0.00025, 0) },
  uTime: { value: 0 },
  /** 0 = day, 1 = deep night. Drives lit windows, lamps, fireflies. */
  uNight: { value: 0 },
  /** 0..1 how strongly lamps / windows are lit (dusk onwards). */
  uLights: { value: 0 },
};

/** Shared GLSL: hashing, value noise, fbm and the atmosphere fog function. */
export const GLSL_COMMON = /* glsl */ `
float k_hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float k_hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 k_hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float k_noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(k_hash21(i), k_hash21(i + vec2(1.0, 0.0)), u.x),
             mix(k_hash21(i + vec2(0.0, 1.0)), k_hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float k_fbm(vec2 p) {
  float a = 0.5; float s = 0.0; float n = 0.0;
  for (int i = 0; i < 4; i++) { s += a * k_noise(p); n += a; p = p * 2.03 + vec2(17.3, 9.1); a *= 0.5; }
  return s / n;
}
`;

export const GLSL_FOG_PARS = /* glsl */ `
varying vec3 vWPos;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec3 uFogSunColor;
uniform vec4 uFogParams;
vec3 kaidoApplyFog(vec3 col, vec3 worldPos) {
  vec3 ray = worldPos - cameraPosition;
  float dist = length(ray);
  vec3 dir = ray / max(dist, 1e-4);
  float a = uFogParams.x;
  float b = uFogParams.y;
  float base = uFogParams.z;
  float y0 = max(cameraPosition.y, 0.0);
  float dy = ray.y;
  float k = b * dy;
  float f = abs(k) < 1e-3 ? 1.0 : (1.0 - exp(-k)) / k;
  float od = a * exp(-b * y0) * f * dist + base * dist;
  float fogAmt = clamp(1.0 - exp(-od), 0.0, 1.0);
  float sunAmt = pow(max(dot(dir, uSunDir), 0.0), 5.0);
  vec3 fogCol = mix(uFogColor, uFogSunColor, sunAmt);
  return mix(col, fogCol, fogAmt);
}
`;

export const GLSL_FOG_VERTEX_PARS = /* glsl */ `
varying vec3 vWPos;
`;
export const GLSL_FOG_VERTEX_MAIN = /* glsl */ `
vWPos = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;
`;

export interface PatchOptions {
  /** unique key so shaders with different injections don't share a program */
  key: string;
  vertexPars?: string;
  vertexMain?: string;
  fragmentPars?: string;
  /** injected right after #include <color_fragment> */
  fragmentColor?: string;
  /** injected right after #include <roughnessmap_fragment> */
  fragmentRoughness?: string;
  /** injected right after #include <normal_fragment_maps> */
  fragmentNormal?: string;
  /** injected right after #include <emissivemap_fragment> */
  fragmentEmissive?: string;
  /** extra uniforms */
  uniforms?: Record<string, { value: unknown }>;
  /** Replacements applied to both shaders after the standard injections */
  replace?: Record<string, string>;
  /** disable fog (e.g. additive glows) */
  noFog?: boolean;
  /** skip the automatic world-position varying + fog */
  raw?: boolean;
}

/** Patch any built-in lit material (standard / lambert / basic) with world pos + atmosphere fog + custom GLSL. */
export function patchMaterial<T extends THREE.Material>(mat: T, opts: PatchOptions): T {
  const prev = mat.onBeforeCompile;
  (mat as THREE.Material & { fog?: boolean }).fog = false;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prev) (prev as (s: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => void)(shader, renderer);
    if (!opts.raw) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${GLSL_FOG_VERTEX_PARS}\n${opts.vertexPars ?? ''}`)
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>\n${GLSL_FOG_VERTEX_MAIN}\n${opts.vertexMain ?? ''}`,
        );
      if (!opts.noFog) {
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>\n${GLSL_FOG_PARS}\n${opts.fragmentPars ?? ''}`)
          .replace('#include <dithering_fragment>', `gl_FragColor.rgb = kaidoApplyFog(gl_FragColor.rgb, vWPos);\n#include <dithering_fragment>`);
      } else {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vWPos;\n${opts.fragmentPars ?? ''}`,
        );
      }
    }
    if (opts.uniforms) Object.assign(shader.uniforms, opts.uniforms);
    if (opts.fragmentColor) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${opts.fragmentColor}`);
    }
    if (opts.fragmentRoughness) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>\n${opts.fragmentRoughness}`,
      );
    }
    if (opts.fragmentNormal) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>\n${opts.fragmentNormal}`,
      );
    }
    if (opts.fragmentEmissive) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n${opts.fragmentEmissive}`,
      );
    }
    if (opts.replace) {
      for (const [k, v] of Object.entries(opts.replace)) {
        shader.vertexShader = shader.vertexShader.split(k).join(v);
        shader.fragmentShader = shader.fragmentShader.split(k).join(v);
      }
    }
    // always bind shared atmosphere uniforms
    shader.uniforms.uSunDir = Atmo.uSunDir;
    shader.uniforms.uFogColor = Atmo.uFogColor;
    shader.uniforms.uFogSunColor = Atmo.uFogSunColor;
    shader.uniforms.uFogParams = Atmo.uFogParams;
  };
  mat.customProgramCacheKey = () => opts.key;
  return mat;
}

/** Convenience: a MeshStandardMaterial patched with extra GLSL. */
export function shaderMaterial(
  params: THREE.MeshStandardMaterialParameters,
  opts: PatchOptions,
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial(params);
  return patchMaterial(m, opts);
}
