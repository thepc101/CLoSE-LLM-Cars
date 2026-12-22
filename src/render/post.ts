import * as THREE from 'three';
import type { ResolvedLook } from './sky.ts';

const QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** 13-tap downsample (Jimenez, Call of Duty: Advanced Warfare) */
const DOWN_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
vec3 s(vec2 o) { return texture2D(tSrc, vUv + o * uTexel).rgb; }
void main() {
  vec3 a = s(vec2(-2.0, -2.0)), b = s(vec2(0.0, -2.0)), c = s(vec2(2.0, -2.0));
  vec3 d = s(vec2(-2.0, 0.0)), e = s(vec2(0.0, 0.0)), f = s(vec2(2.0, 0.0));
  vec3 g = s(vec2(-2.0, 2.0)), h = s(vec2(0.0, 2.0)), i = s(vec2(2.0, 2.0));
  vec3 j = s(vec2(-1.0, -1.0)), k = s(vec2(1.0, -1.0));
  vec3 l = s(vec2(-1.0, 1.0)), m = s(vec2(1.0, 1.0));
  vec3 col = e * 0.125;
  col += (a + c + g + i) * 0.03125;
  col += (b + d + f + h) * 0.0625;
  col += (j + k + l + m) * 0.125;
  gl_FragColor = vec4(col, 1.0);
}
`;

/** 9-tap tent upsample */
const UP_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uRadius;
vec3 s(vec2 o) { return texture2D(tSrc, vUv + o * uTexel * uRadius).rgb; }
void main() {
  vec3 col = s(vec2(0.0)) * 4.0;
  col += (s(vec2(-1.0, 0.0)) + s(vec2(1.0, 0.0)) + s(vec2(0.0, -1.0)) + s(vec2(0.0, 1.0))) * 2.0;
  col += s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0, 1.0));
  gl_FragColor = vec4(col / 16.0, 1.0);
}
`;

/** Bloom prefilter: soft-knee threshold + firefly clamp */
const PREFILTER_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
vec3 fetch(vec2 uv) {
  vec3 c = texture2D(tSrc, uv).rgb;
  c = min(c, vec3(24.0));
  return c;
}
void main() {
  vec2 t = uTexel * 0.5;
  vec3 c = (fetch(vUv + vec2(-t.x, -t.y)) + fetch(vUv + vec2(t.x, -t.y)) + fetch(vUv + vec2(-t.x, t.y)) + fetch(vUv + vec2(t.x, t.y))) * 0.25;
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-5);
  float contrib = max(soft, br - uThreshold) / max(br, 1e-5);
  gl_FragColor = vec4(c * contrib, 1.0);
}
`;

const COMPOSITE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform vec2 uResolution;
uniform float uTime;
uniform float uExposure;
uniform float uBloomStrength;
uniform float uSaturation;
uniform float uContrast;
uniform float uTintStrength;
uniform float uVignette;
uniform float uGrain;
uniform float uChroma;
uniform vec3 uShadowTint;
uniform vec3 uHighlightTint;

vec3 ACESFilm(vec3 color) {
  // Stephen Hill's ACES fit (sRGB -> ACEScg-ish -> tonemap)
  const mat3 inputMat = mat3(
    vec3(0.59719, 0.07600, 0.02840),
    vec3(0.35458, 0.90834, 0.13383),
    vec3(0.04823, 0.01566, 0.83777)
  );
  const mat3 outputMat = mat3(
    vec3(1.60475, -0.10208, -0.00327),
    vec3(-0.53108, 1.10813, -0.07276),
    vec3(-0.07367, -0.00605, 1.07602)
  );
  color = inputMat * color;
  vec3 a = color * (color + 0.0245786) - 0.000090537;
  vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
  color = a / b;
  color = outputMat * color;
  return clamp(color, 0.0, 1.0);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 linearToSRGB(vec3 c) {
  c = max(c, vec3(0.0));
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

void main() {
  vec2 uv = vUv;
  vec2 d = uv - 0.5;
  float r2 = dot(d, d);

  // subtle lens chromatic aberration (only noticeable toward the corners)
  vec2 ca = d * r2 * uChroma;
  vec3 col;
  col.r = texture2D(tScene, uv - ca).r;
  col.g = texture2D(tScene, uv).g;
  col.b = texture2D(tScene, uv + ca).b;

  vec3 bloom = texture2D(tBloom, uv).rgb;
  col += bloom * uBloomStrength;
  col *= uExposure;

  col = ACESFilm(col);
  // colour grade
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, uSaturation);
  col = (col - 0.5) * uContrast + 0.5;
  // split-toning
  float sh = 1.0 - smoothstep(0.02, 0.45, luma);
  float hi = smoothstep(0.5, 0.98, luma);
  col = mix(col, col * uShadowTint * 1.9, sh * uTintStrength);
  col = mix(col, col * uHighlightTint * 1.04, hi * uTintStrength * 1.3);

  // vignette
  float vig = smoothstep(0.18, 0.95, r2 * 1.9);
  col *= 1.0 - uVignette * vig;

  col = clamp(col, 0.0, 1.0);
  col = linearToSRGB(col);

  // film grain + dithering
  float n = hash12(gl_FragCoord.xy + fract(uTime) * 173.0);
  col += (n - 0.5) * (uGrain * (0.75 + 0.25 * (1.0 - luma)));
  // tiny blue-noise dither to kill 8-bit banding in gradients
  col += (hash12(gl_FragCoord.xy * 1.37 + 11.0) - 0.5) / 255.0;

  gl_FragColor = vec4(col, 1.0);
}
`;

interface Pass {
  mat: THREE.ShaderMaterial;
  rt: THREE.WebGLRenderTarget | null;
  w: number;
  h: number;
}

const MAX_BLOOM_LEVELS = 6;

export class PostPipeline {
  private renderer: THREE.WebGLRenderer;
  private sceneRT: THREE.WebGLRenderTarget;
  private down: Pass[] = [];
  private up: Pass[] = [];
  private prefilter: Pass;
  private composite: Pass;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private width = 1;
  private height = 1;
  private msaa = 4;
  private time = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    const geo = new THREE.PlaneGeometry(2, 2);
    this.quad = new THREE.Mesh(geo, undefined as unknown as THREE.Material);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    const mk = (frag: string, uniforms: Record<string, THREE.IUniform>): Pass => ({
      mat: new THREE.ShaderMaterial({
        vertexShader: QUAD_VERT,
        fragmentShader: frag,
        uniforms,
        depthTest: false,
        depthWrite: false,
        fog: false,
      }),
      rt: null,
      w: 0,
      h: 0,
    });

    this.sceneRT = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      samples: 4,
    });

    this.prefilter = mk(PREFILTER_FRAG, {
      tSrc: { value: null },
      uTexel: { value: new THREE.Vector2() },
      uThreshold: { value: 1 },
      uKnee: { value: 0.5 },
    });
    for (let i = 0; i < MAX_BLOOM_LEVELS; i++) {
      this.down.push(
        mk(DOWN_FRAG, {
          tSrc: { value: null },
          uTexel: { value: new THREE.Vector2() },
        }),
      );
      this.up.push(
        mk(UP_FRAG, {
          tSrc: { value: null },
          uTexel: { value: new THREE.Vector2() },
          uRadius: { value: 1.0 },
        }),
      );
    }
    this.composite = mk(COMPOSITE_FRAG, {
      tScene: { value: null },
      tBloom: { value: null },
      uResolution: { value: new THREE.Vector2() },
      uTime: { value: 0 },
      uExposure: { value: 1 },
      uBloomStrength: { value: 0.4 },
      uSaturation: { value: 1 },
      uContrast: { value: 1 },
      uTintStrength: { value: 0.1 },
      uVignette: { value: 0.3 },
      uGrain: { value: 0.03 },
      uChroma: { value: 0.02 },
      uShadowTint: { value: new THREE.Color() },
      uHighlightTint: { value: new THREE.Color() },
    });
  }

  setSize(width: number, height: number, msaa: number): void {
    this.width = Math.max(2, Math.floor(width));
    this.height = Math.max(2, Math.floor(height));
    const samples = msaa;
    if (samples !== this.msaa) {
      this.msaa = samples;
      this.sceneRT.dispose();
      this.sceneRT = new THREE.WebGLRenderTarget(this.width, this.height, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
        samples,
      });
    } else {
      this.sceneRT.setSize(this.width, this.height);
    }

    const rtOpts = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };
    let w = Math.max(2, Math.floor(this.width / 2));
    let h = Math.max(2, Math.floor(this.height / 2));
    for (let i = 0; i < MAX_BLOOM_LEVELS; i++) {
      const d = this.down[i];
      d.rt?.dispose();
      d.rt = new THREE.WebGLRenderTarget(w, h, rtOpts);
      d.w = w;
      d.h = h;
      const u = this.up[i];
      u.rt?.dispose();
      if (i < MAX_BLOOM_LEVELS - 1) {
        u.rt = new THREE.WebGLRenderTarget(w, h, rtOpts);
        u.w = w;
        u.h = h;
      } else {
        u.rt = null;
      }
      w = Math.max(2, Math.floor(w / 2));
      h = Math.max(2, Math.floor(h / 2));
    }
    this.composite.mat.uniforms.uResolution.value.set(this.width, this.height);
  }

  private blit(pass: Pass, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = pass.mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, look: ResolvedLook, dt: number): void {
    const r = this.renderer;
    this.time += dt;
    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(scene, camera);

    // bloom chain
    const pre = this.prefilter;
    pre.mat.uniforms.tSrc.value = this.sceneRT.texture;
    (pre.mat.uniforms.uTexel.value as THREE.Vector2).set(1 / this.width, 1 / this.height);
    pre.mat.uniforms.uThreshold.value = look.bloomThreshold;
    pre.mat.uniforms.uKnee.value = Math.max(0.05, look.bloomThreshold * 0.55);
    this.blit(pre, this.down[0].rt);

    const levels = 5;
    for (let i = 1; i < levels; i++) {
      const src = this.down[i - 1];
      const dst = this.down[i];
      dst.mat.uniforms.tSrc.value = src.rt!.texture;
      (dst.mat.uniforms.uTexel.value as THREE.Vector2).set(1 / src.w, 1 / src.h);
      this.blit(dst, dst.rt);
    }

    // upsample + accumulate
    let accum: THREE.WebGLRenderTarget = this.down[levels - 1].rt!;
    for (let i = levels - 2; i >= 0; i--) {
      const upPass = this.up[i];
      upPass.mat.uniforms.tSrc.value = accum.texture;
      (upPass.mat.uniforms.uTexel.value as THREE.Vector2).set(1 / accum.width, 1 / accum.height);
      upPass.mat.uniforms.uRadius.value = 1.0 + look.bloomRadius * 0.9;
      // additive blend into up target? simpler: accumulate by rendering with autoClear off over a copy
      // Here: render tent of accum into up.rt, then add down[i] via a second additive blit.
      this.blit(upPass, upPass.rt);
      // additive add down[i]
      const addMat = this.addMat;
      addMat.uniforms.tSrc.value = this.down[i].rt!.texture;
      this.quad.material = addMat;
      const prevAutoClear = r.autoClear;
      r.autoClear = false;
      r.setRenderTarget(upPass.rt);
      r.render(this.quadScene, this.quadCam);
      r.autoClear = prevAutoClear;
      accum = upPass.rt!;
    }

    // composite
    const c = this.composite.mat.uniforms;
    c.tScene.value = this.sceneRT.texture;
    c.tBloom.value = accum.texture;
    c.uTime.value = this.time;
    c.uExposure.value = look.exposure;
    c.uBloomStrength.value = look.bloomStrength / levels * 2.2;
    c.uSaturation.value = look.saturation;
    c.uContrast.value = look.contrast;
    c.uTintStrength.value = look.tintStrength;
    c.uVignette.value = look.vignette;
    c.uGrain.value = look.grain;
    (c.uShadowTint.value as THREE.Color).copy(look.shadowTint);
    (c.uHighlightTint.value as THREE.Color).copy(look.highlightTint);
    (c.uChroma.value as number) = 0.012;
    this.blit(this.composite, null);
  }

  private addMat = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERT,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D tSrc;
      void main() { gl_FragColor = vec4(texture2D(tSrc, vUv).rgb, 1.0); }
    `,
    uniforms: { tSrc: { value: null } },
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    transparent: true,
    fog: false,
  });

  get sceneTarget(): THREE.WebGLRenderTarget {
    return this.sceneRT;
  }
}
