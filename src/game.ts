import * as THREE from 'three';
import { SkySystem, IDENTITY_WEATHER, type TimeId } from './render/sky.ts';
import { PostPipeline } from './render/post.ts';
import { Terrain } from './world/terrain.ts';
import { TerrainManager, HorizonRing, terrainMaterial } from './world/terrainMesh.ts';
import { Water } from './world/water.ts';
import { Road, HALF_W, DS, type RoadOptions } from './world/road.ts';
import { RoadMesh } from './world/roadMesh.ts';
import { Scenery, loadSceneryAssets, type LandmarkInfo, type SceneryAssets } from './world/scenery.ts';
import { WeatherSystem, type WeatherMode } from './world/weather.ts';
import { BIOMES, type Region, type BiomeDef } from './world/biomes.ts';
import { Car } from './car/car.ts';
import { CameraRig } from './car/camera.ts';
import { VEHICLES, loadVehicleAssets, type VehicleId } from './car/vehicles.ts';
import { loadFloraAssets, type FloraAssets } from './world/flora.ts';
import { Input } from './core/input.ts';
import { GameAudio } from './core/audio.ts';
import { clamp, damp, lerp } from './core/math.ts';
import type { Settings, UI } from './ui/ui.ts';

export type GameState = 'loading' | 'title' | 'driving' | 'paused' | 'photo';

const nextFrame = (): Promise<void> => new Promise((res) => requestAnimationFrame(() => res()));

function roadOpts(style: Settings['roadStyle']): RoadOptions {
  if (style === 'gentle') return { curvature: 0.72, hairpinBias: -0.06 };
  if (style === 'winding') return { curvature: 1.18, hairpinBias: 0.12 };
  return { curvature: 1, hairpinBias: 0 };
}

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly sky: SkySystem;
  readonly post: PostPipeline;
  readonly water: Water;
  readonly input = new Input();
  readonly audio = new GameAudio();
  readonly rig = new CameraRig();
  readonly car = new Car();
  readonly weather: WeatherSystem;
  readonly ui: UI;

  settings: Settings;
  state: GameState = 'loading';

  terrain!: Terrain;
  tmat!: THREE.MeshStandardMaterial;
  tm!: TerrainManager;
  horizon!: HorizonRing;
  road!: Road;
  roadMesh!: RoadMesh;
  scenery!: Scenery;

  private envTex: THREE.Texture | null = null;
  private assets: SceneryAssets | null = null;
  private assetsPromise: Promise<void> | null = null;
  private currentRegion: Region | null = null;
  private currentBiome: BiomeDef = BIOMES.sakura;
  private lastRegionIndex = -1;
  private tripOdo = 0;
  private timeSec = 0;
  private titleAngle = 0.6;

  // pointer orbit
  private dragging = false;
  private lastPX = 0;
  private lastPY = 0;

  // sizing / quality
  private cssW = 1;
  private cssH = 1;
  private renderScaleCur = 1;
  private adaptScale = 1;
  private frameAvgMs = 16;
  private adaptTimer = 0;
  private msaa = 4;
  private maxDpr = 1.5;
  private shadowSize = 2048;
  private lastTime = 0;
  private raf = 0;
  private disposed = false;
  private tmpV = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, settings: Settings, ui: UI) {
    this.settings = settings;
    this.ui = ui;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.autoClear = false;

    this.camera = this.rig.camera;
    this.sky = new SkySystem();
    for (const l of [...this.sky.scene.children]) this.scene.add(l);
    this.sky.init(this.renderer);
    this.sky.weather = { ...IDENTITY_WEATHER };
    this.post = new PostPipeline(this.renderer);
    this.water = new Water(this.scene, settings.quality === 'low' ? 384 : 768);
    this.weather = new WeatherSystem(this.scene, this.sky, 1337);
    this.weather.renderer = this.renderer;
    this.scene.add(this.car.root);

    this.sky.onEnv((tex) => {
      this.envTex = tex;
      this.car.setEnvironment(tex);
      if (this.roadMesh) {
        this.roadMesh.material.envMap = tex;
        this.roadMesh.material.needsUpdate = true;
      }
    });

    this.applyGraphics(false);
    this.cssW = Math.max(2, window.innerWidth);
    this.cssH = Math.max(2, window.innerHeight);
    this.resize();
    window.addEventListener('resize', this.onResize);
    this.bindPointer(canvas);
    this.ui.setTouchHandler((k, down) => {
      if (k === 'left') this.input.setSteer(down ? -1 : 0);
      else if (k === 'right') this.input.setSteer(down ? 1 : 0);
      else if (k === 'gas') this.input.setTouch({ throttle: down ? 1 : 0 });
      else if (k === 'brake') this.input.setTouch({ brake: down ? 1 : 0 });
    });
  }

  // ── sizing & quality ───────────────────────────────────────────────────────
  private onResize = (): void => {
    this.resize();
  };

  applyGraphics(apply = true): void {
    const q = this.settings.quality;
    this.msaa = q === 'low' ? 0 : 4;
    this.maxDpr = q === 'low' ? 1 : q === 'medium' ? 1.25 : 1.5;
    this.shadowSize = q === 'low' ? 1024 : 2048;
    this.sky.setShadowQuality(this.shadowSize);
    if (this.scenery) {
      this.scenery.ground.densityScale = q === 'low' ? 0.5 : q === 'medium' ? 0.78 : 1.0;
      this.scenery.forestScale = q === 'low' ? 0.55 : q === 'medium' ? 0.8 : 1.0;
    }
    this.adaptScale = 1;
    if (apply) this.resize();
  }

  resize(): void {
    this.cssW = Math.max(2, window.innerWidth);
    this.cssH = Math.max(2, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    const scale = dpr * this.settings.renderScale * this.adaptScale;
    const bw = Math.max(2, Math.round(this.cssW * scale));
    const bh = Math.max(2, Math.round(this.cssH * scale));
    this.renderer.setSize(bw, bh, false);
    this.post.setSize(bw, bh, this.msaa);
    this.camera.aspect = this.cssW / this.cssH;
    this.camera.updateProjectionMatrix();
    this.renderScaleCur = scale;
  }

  // ── pointer look / zoom ────────────────────────────────────────────────────
  private bindPointer(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e) => {
      if (this.state === 'title' || this.state === 'loading') return;
      this.dragging = true;
      this.lastPX = e.clientX;
      this.lastPY = e.clientY;
      canvas.classList.add('dragging');
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastPX;
      const dy = e.clientY - this.lastPY;
      this.lastPX = e.clientX;
      this.lastPY = e.clientY;
      if (this.state === 'photo') {
        this.rig.orbitYaw = clamp(this.rig.orbitYaw - dx * 0.006, -1.35, 1.35);
        this.rig.orbitPitch = clamp(this.rig.orbitPitch + dy * 0.004, -0.3, 1.15);
      } else if (this.rig.mode === 'chase') {
        // never look back: only a small sideways glance around the car
        this.rig.orbitYaw = clamp(this.rig.orbitYaw - dx * 0.0045, -0.95, 0.95);
        this.rig.orbitPitch = clamp(this.rig.orbitPitch + dy * 0.0035, -0.2, 0.7);
      } else {
        this.rig.orbitYaw = clamp(this.rig.orbitYaw - dx * 0.004, -2.0, 2.0);
        this.rig.orbitPitch = clamp(this.rig.orbitPitch + dy * 0.003, -0.5, 0.6);
      }
    });
    const up = (e: PointerEvent): void => {
      this.dragging = false;
      canvas.classList.remove('dragging');
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.state === 'title' || this.state === 'paused') return;
        e.preventDefault();
        const z = clamp(this.rig.zoom + e.deltaY * 0.0009, this.state === 'photo' ? 0.45 : 0.62, this.state === 'photo' ? 2.6 : 1.75);
        this.rig.zoom = z;
      },
      { passive: false },
    );
  }

  // ── world building ─────────────────────────────────────────────────────────
  private async buildWorld(keepState: boolean): Promise<void> {
    const s = this.settings;
    const t0 = performance.now();
    this.ui.setLoading(0.06);
    await nextFrame();

    // dispose previous world
    if (this.tm) this.tm.dispose();
    if (this.horizon) this.horizon.dispose();
    if (this.scenery) this.scenery.dispose();
    if (this.roadMesh) this.roadMesh.dispose();
    if (this.tmat) this.tmat.dispose();

    this.terrain = new Terrain(s.seed);
    this.tmat = terrainMaterial();
    this.ui.setLoading(0.16);
    await nextFrame();

    this.road = new Road(this.terrain, s.seed, roadOpts(s.roadStyle));
    this.road.ensure(1200);
    this.ui.setLoading(0.3);
    await nextFrame();

    // reset car to the start of the road
    this.car.setVehicle(s.vehicle, VEHICLES[s.vehicle].colors[s.paintIndex % VEHICLES[s.vehicle].colors.length].hex, true);
    this.car.resetOnRoad(this.road, 14);
    this.car.lightsOverride = null;
    this.tripOdo = 0;

    // sky needs to be applied before materials pick up the env map
    this.sky.weather = { ...IDENTITY_WEATHER };
    this.weather.current = { cloudAdd: 0, sunMul: 1, fogMul: 1, grey: 0, rain: 0, snow: 0, windMul: 1, wetness: 0, snowCover: 0 };
    this.sky.apply(s.time, this.renderer, true);
    this.ui.setLoading(0.42);
    await nextFrame();

    this.tm = new TerrainManager(this.scene, this.terrain, this.tmat);
    this.tm.prime(this.car.pos.x, this.car.pos.z, 2);
    this.horizon = new HorizonRing(this.scene, this.terrain, this.tmat);
    this.horizon.update(this.car.pos.x, this.car.pos.z);
    this.ui.setLoading(0.58);
    await nextFrame();

    this.roadMesh = new RoadMesh(this.scene, this.road);
    if (this.envTex) {
      this.roadMesh.material.envMap = this.envTex;
      this.roadMesh.material.needsUpdate = true;
    }
    this.roadMesh.update(this.car.arcS);
    this.ui.setLoading(0.7);
    await nextFrame();

    this.scenery = new Scenery(this.scene, this.terrain, this.road, s.seed, this.assets!);
    this.scenery.ground.densityScale = s.quality === 'low' ? 0.5 : s.quality === 'medium' ? 0.78 : 1.0;
    this.scenery.forestScale = s.quality === 'low' ? 0.55 : s.quality === 'medium' ? 0.8 : 1.0;
    this.scenery.onDiscover = (lm: LandmarkInfo) => {
      if (this.state === 'driving' || this.state === 'photo') {
        this.ui.showToast(lm.label, 'place found');
        this.audio.chirpPublic();
      }
    };
    this.scenery.prime(this.car.pos.x, this.car.pos.z, this.car.arcS);
    this.weather.setHeightFn((x, z) => this.terrain.height(x, z));
    this.ui.setLoading(0.86);
    await nextFrame();

    this.lastRegionIndex = -1;
    this.refreshRegion(true);
    this.ui.setLoading(0.94);
    await nextFrame();

    // warm up: one synchronous render so shaders compile behind the loader
    this.updateCamera(0.016);
    this.updateCamera(0.016);
    try {
      this.post.render(this.scene, this.camera, this.sky.look, 0.016);
    } catch (err) {
      console.error(err);
    }
    void keepState;
    console.info(`[16] world "${s.seed}" built in ${Math.round(performance.now() - t0)} ms`);
  }

  /** Load every real model asset once (vehicles, flora, props, buildings). */
  private loadAssets(): Promise<void> {
    if (this.assets && this.assetsPromise) return this.assetsPromise;
    this.ui.setLoading(0.04);
    this.assetsPromise = (async () => {
      await loadVehicleAssets();
      this.ui.setLoading(0.1);
      const flora: FloraAssets = await loadFloraAssets((f) => this.ui.setLoading(0.1 + f * 0.2));
      const scenery = await loadSceneryAssets(flora, (f) => this.ui.setLoading(0.3 + f * 0.16));
      this.assets = scenery;
    })();
    return this.assetsPromise;
  }

  async init(): Promise<void> {
    await this.loadAssets();
    await this.buildWorld(false);
    this.state = 'title';
    this.input.enabled = false;
    this.ui.setLoading(null);
    this.resize();
    this.rig.snap(this.car);
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  async rebuildWorld(): Promise<void> {
    const wasDriving = this.state === 'driving' || this.state === 'paused';
    this.state = 'loading';
    this.ui.showTitle(false);
    this.ui.showHud(false);
    this.ui.showPause(false);
    this.ui.setLoading(0.02);
    await nextFrame();
    await this.loadAssets();
    await this.buildWorld(wasDriving);
    this.ui.setLoading(null);
    this.state = wasDriving ? 'driving' : 'title';
    this.input.enabled = wasDriving;
    this.ui.showTitle(!wasDriving);
    this.ui.showHud(wasDriving);
    this.rig.setMode(this.settings.camera);
    this.rig.snap(this.car);
    if (this.ui.isTouch()) this.ui.enableTouch(wasDriving);
  }

  // ── settings applied live ──────────────────────────────────────────────────
  setTime(id: TimeId): void {
    this.settings.time = id;
    this.sky.apply(id, this.renderer, true);
  }

  setWeather(mode: WeatherMode): void {
    this.settings.weather = mode;
    if (this.currentRegion) this.weather.setTarget(mode, this.currentRegion.weather, this.currentRegion.biome);
  }

  setVehicle(id: VehicleId, paintIndex: number): void {
    this.settings.vehicle = id;
    this.settings.paintIndex = paintIndex;
    const v = VEHICLES[id];
    this.car.setVehicle(id, v.colors[paintIndex % v.colors.length].hex, true);
    this.rig.snap(this.car);
  }

  setPaint(index: number): void {
    this.settings.paintIndex = index;
    const v = VEHICLES[this.settings.vehicle];
    this.car.setPaint(v.colors[index % v.colors.length].hex);
  }

  setCameraMode(mode: Settings['camera']): void {
    this.settings.camera = mode;
    if (this.state !== 'photo') {
      this.rig.setMode(mode);
      this.rig.snap(this.car);
    }
    this.ui.flashCaption(mode === 'chase' ? 'chase camera' : 'cockpit camera');
  }

  setVolume(v: number, muted: boolean): void {
    this.settings.volume = v;
    this.settings.muted = muted;
    this.audio.setVolume(v, muted);
  }

  setSeedAndStyle(seed: string, style: Settings['roadStyle']): void {
    this.settings.seed = seed;
    this.settings.roadStyle = style;
  }

  // ── state changes ──────────────────────────────────────────────────────────
  startDrive(): void {
    if (this.state !== 'title') return;
    this.state = 'driving';
    this.input.enabled = true;
    this.rig.setMode(this.settings.camera);
    this.rig.snap(this.car);
    this.ui.showTitle(false);
    this.ui.showHud(true);
    this.ui.setHud(0, 0);
    this.refreshRegion(true);
    this.ui.flashCaption('w a s d to drive');
  }

  pause(): void {
    if (this.state !== 'driving') return;
    this.state = 'paused';
    this.input.enabled = false;
    this.ui.showPause(true);
  }

  resume(): void {
    if (this.state !== 'paused') return;
    this.state = 'driving';
    this.input.enabled = true;
    this.ui.showPause(false);
    this.lastTime = performance.now();
  }

  restart(): void {
    this.ui.showPause(false);
    this.car.resetOnRoad(this.road, 14);
    this.car.vf = 0;
    this.car.vr = 0;
    this.car.lightsOverride = null;
    this.tripOdo = 0;
    this.rig.setMode(this.settings.camera);
    this.rig.snap(this.car);
    this.state = 'driving';
    this.input.enabled = true;
    this.ui.showHud(true);
    this.ui.showTitle(false);
    this.refreshRegion(true);
  }

  toTitle(): void {
    this.ui.showPause(false);
    this.ui.showHud(false);
    this.ui.showPhotoHint(false);
    this.state = 'title';
    this.input.enabled = false;
    this.car.resetOnRoad(this.road, 14);
    this.car.vf = 0;
    this.car.vr = 0;
    this.tripOdo = 0;
    this.rig.setMode('chase');
    this.rig.orbitYaw = 0;
    this.rig.orbitPitch = 0;
    this.rig.zoom = 1;
    this.ui.showTitle(true);
    this.refreshRegion(true);
  }

  enterPhoto(): void {
    if (this.state !== 'driving' && this.state !== 'paused') return;
    this.state = 'photo';
    this.input.enabled = false;
    this.ui.showHud(false);
    this.ui.showPause(false);
    this.ui.showPhotoHint(true);
    this.rig.mode = 'chase';
    this.rig.orbitYaw = 0.5;
    this.rig.orbitPitch = 0.08;
    this.rig.zoom = 1;
  }

  exitPhoto(): void {
    if (this.state !== 'photo') return;
    this.state = 'driving';
    this.input.enabled = true;
    this.ui.showPhotoHint(false);
    this.ui.showHud(true);
    this.rig.setMode(this.settings.camera);
    this.rig.snap(this.car);
  }

  toggleLights(): void {
    if (this.state !== 'driving') return;
    const c = this.car;
    if (c.lightsOverride === null) c.lightsOverride = !c.lightsOn;
    else c.lightsOverride = c.lightsOverride ? null : true;
    c.lightsOn = c.lightsOverride === null ? c.envLights > 0.45 : c.lightsOverride;
    c.updateLights();
    this.ui.flashCaption(c.lightsOn ? 'headlights on' : 'headlights off');
  }

  resetCar(): void {
    if (this.state !== 'driving') return;
    const s = this.car.roadDist < 260 && this.car.arcS > 6 ? this.car.arcS : 14;
    this.car.resetOnRoad(this.road, s);
    this.rig.snap(this.car);
    this.ui.flashCaption('back on the road');
  }

  private refreshRegion(force: boolean): void {
    if (!this.road || this.road.regions.length === 0) return;
    const reg = this.road.regionAt(this.car.arcS);
    if (reg.index !== this.lastRegionIndex || force) {
      this.lastRegionIndex = reg.index;
      this.currentRegion = reg;
      this.currentBiome = BIOMES[reg.biome];
      if (this.state === 'driving') this.ui.showRegion(reg.name);
      this.weather.setTarget(this.settings.weather, reg.weather, reg.biome);
    }
  }

  // ── camera ─────────────────────────────────────────────────────────────────
  private updateCamera(dt: number): void {
    const cam = this.camera;
    if (this.state === 'title' || this.state === 'loading') {
      this.titleAngle += dt;
      // stay behind the car, swaying gently, always looking forward down the road
      const sway = Math.sin(this.titleAngle * 0.32) * 0.5;
      const a = this.car.yaw + Math.PI + sway;
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      let dist = 3.4;
      for (let d = 9.2; d >= 3.4; d -= 0.5) {
        const gx = this.car.pos.x + dx * d;
        const gz = this.car.pos.z + dz * d;
        if (this.road.groundAt(gx, gz).y < this.car.pos.y + 2.4) {
          dist = d;
          break;
        }
      }
      const cx = this.car.pos.x + dx * dist;
      const cz = this.car.pos.z + dz * dist;
      const gy = this.road.groundAt(cx, cz).y;
      const cy = Math.max(this.car.pos.y + 2.2 + Math.sin(this.titleAngle * 0.5) * 0.3, gy + 1.0);
      cam.position.set(cx, cy, cz);
      this.tmpV.set(
        this.car.pos.x + Math.sin(this.car.yaw) * 2.6,
        this.car.pos.y + 1.25,
        this.car.pos.z + Math.cos(this.car.yaw) * 2.6,
      );
      cam.lookAt(this.tmpV);
      if (Math.abs(cam.fov - 46) > 0.01) {
        cam.fov = 46;
        cam.updateProjectionMatrix();
      }
      return;
    }
    if (this.rig.mode !== this.settings.camera && this.state !== 'photo') {
      // settings changed while paused
    }
    this.rig.update(dt, this.car, (x, z) => this.road.groundAt(x, z).y);
  }

  // ── HUD map ────────────────────────────────────────────────────────────────
  private updateHud(): void {
    const c = this.car;
    const st = c.status();
    this.ui.setHud(st.speedKmh, this.tripOdo);
    // build the real road ribbon ahead in the car's heading frame
    const cy = Math.cos(c.yaw);
    const sy = Math.sin(c.yaw);
    const s0 = clamp(c.arcS, 0, Math.max(0, this.road.lengthS - 150));
    const left: Array<[number, number]> = [];
    const right: Array<[number, number]> = [];
    let latShift = 0;
    let fwdShift = 0;
    for (let d = 0; d <= 132; d += 4) {
      const f = this.road.frameAt(s0 + d);
      const dx = f.x - c.pos.x;
      const dz = f.z - c.pos.z;
      const cx = -dx * cy + dz * sy;
      const fw = dx * sy + dz * cy;
      if (d === 0) {
        latShift = cx;
        fwdShift = fw;
      }
      const w = HALF_W + 0.35;
      const nl = { x: -f.nx, z: -f.nz };
      const xl = cx + (nl.x * cy + nl.z * sy) * w;
      const xr = cx - (nl.x * cy + nl.z * sy) * w;
      void nl;
      left.push([xl - latShift, fw - fwdShift]);
      right.push([xr - latShift, fw - fwdShift]);
    }
    const lms: Array<[number, number]> = [];
    for (const lm of this.scenery.landmarks) {
      if (lm.s < s0 - 4 || lm.s > s0 + 132) continue;
      const dx = lm.x - c.pos.x;
      const dz = lm.z - c.pos.z;
      const lat = -dx * cy + dz * sy - latShift;
      const ahead = dx * sy + dz * cy - fwdShift;
      if (ahead > 3 && ahead < 132) lms.push([lat, ahead]);
    }
    this.ui.drawRoadMap(left, right, -latShift, lms);
  }

  // ── main loop ──────────────────────────────────────────────────────────────
  private loop = (now: number): void => {
    if (this.disposed) return;
    const rawDt = Math.min(0.1, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const dt = Math.min(0.05, rawDt);
    this.timeSec += dt;

    this.input.update();

    if (this.state === 'driving') {
      this.car.envLights = this.sky.look.lights;
      this.car.update(dt, this.input.state, this.road);
      const col = this.scenery.collide(this.car.pos, 1.02);
      if (col.hit) this.car.bump(this.road, col.nx, col.nz);
      this.tripOdo += Math.abs(this.car.vf) * dt;
      // recenter look offsets gently while driving straight
      if (!this.dragging && Math.abs(this.car.vf) > 2.5) {
        this.rig.orbitYaw = damp(this.rig.orbitYaw, 0, 1.6, dt);
        this.rig.orbitPitch = damp(this.rig.orbitPitch, 0, 1.2, dt);
      }
    } else if (this.state === 'paused' || this.state === 'photo') {
      this.car.envLights = this.sky.look.lights;
      this.car.updateLights();
      this.car.applyPose(0);
    }

    // cockpit view draws the fitted interior; other views keep it hidden
    if (this.car.model) {
      this.car.model.interior.visible = this.rig.mode === 'cockpit' && (this.state === 'driving' || this.state === 'paused');
    }
    this.refreshRegion(false);
    // world streaming
    const cx = this.car.pos.x;
    const cz = this.car.pos.z;
    this.road.ensure(this.car.arcS + 900);
    this.roadMesh.update(this.car.arcS);
    this.tm.update(cx, cz, 3.5);
    this.horizon.update(cx, cz);
    this.scenery.update(cx, cz, this.car.arcS, 3.5);

    this.updateCamera(dt);

    // world systems
    const paused = this.state === 'paused';
    this.sky.update(paused ? 0 : dt, this.camera);
    this.sky.updateShadow(this.tmpV.set(cx, this.car.groundY, cz));
    this.water.update(
      paused ? 0 : dt,
      this.camera.position.x,
      this.camera.position.z,
      this.sky.sunDir,
      this.sky.uniforms.uSunTint.value,
      this.sky.look.night,
      this.weather.current.rain,
      this.currentBiome.id === 'jungle' ? 0.42 : 0.3,
      0.94,
    );
    this.weather.update(paused ? 0 : dt, this.camera, this.renderer.domElement.height, cx, cz, this.scenery.fires, this.currentBiome.id, this.currentRegion ?? undefined, this.timeSec, paused);

    if (this.state === 'driving') {
      this.updateHud();
    }

    // audio
    if (this.audio) {
      const st = this.car.status();
      this.audio.update(paused ? 0 : dt, {
        speed: this.car.vf,
        rpm: st.rpm,
        throttle: this.input.state.throttle,
        onRoad: this.car.onRoad,
        surface: this.car.surface,
        slipping: st.slipping,
        drifting: st.drifting,
        rain: this.weather.current.rain,
        snow: this.weather.current.snow,
        windMul: this.weather.current.windMul,
        night: this.sky.look.night,
        paused: paused || this.state === 'title',
        biome: this.currentBiome.id,
        nearWater: false,
      });
    }

    // render
    this.post.render(this.scene, this.camera, this.sky.look, paused ? 0 : dt);

    // adaptive resolution
    if (this.state === 'driving' || this.state === 'title') {
      const ms = rawDt * 1000;
      this.frameAvgMs = lerp(this.frameAvgMs, ms, 0.04);
      this.adaptTimer += rawDt;
      if (this.adaptTimer > 2.2) {
        this.adaptTimer = 0;
        if (this.frameAvgMs > 25 && this.adaptScale > 0.62) {
          this.adaptScale = Math.max(0.62, this.adaptScale - 0.08);
          this.resize();
        } else if (this.frameAvgMs < 17.5 && this.adaptScale < 1) {
          this.adaptScale = Math.min(1, this.adaptScale + 0.04);
          this.resize();
        }
      }
    }

    this.input.endFrame();
    this.raf = requestAnimationFrame(this.loop);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    if (this.scenery) this.scenery.dispose();
    if (this.roadMesh) this.roadMesh.dispose();
    if (this.tm) this.tm.dispose();
    if (this.horizon) this.horizon.dispose();
    this.weather.dispose();
    this.renderer.dispose();
  }
}
