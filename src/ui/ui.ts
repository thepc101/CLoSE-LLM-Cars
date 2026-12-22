import { VEHICLES, VEHICLE_ORDER, type VehicleId } from '../car/vehicles.ts';
import { TIME_ORDER, type TimeId, type SkyPreset } from '../render/sky.ts';
import type { WeatherMode } from '../world/weather.ts';

export interface Settings {
  seed: string;
  time: TimeId;
  weather: WeatherMode;
  vehicle: VehicleId;
  paintIndex: number;
  camera: 'chase' | 'cockpit';
  quality: 'low' | 'medium' | 'high';
  renderScale: number;
  volume: number;
  muted: boolean;
  roadStyle: 'gentle' | 'normal' | 'winding';
}

export const DEFAULT_SETTINGS: Settings = {
  seed: 'sakura-4821',
  time: 'golden',
  weather: 'auto',
  vehicle: 'taro',
  paintIndex: 0,
  camera: 'chase',
  quality: 'high',
  renderScale: 1,
  volume: 0.8,
  muted: false,
  roadStyle: 'normal',
};

export interface UIActions {
  drive(): void;
  set<K extends keyof Settings>(key: K, value: Settings[K], rebuild?: boolean): void;
  rebuild(): void;
  resume(): void;
  restart(): void;
  quit(): void;
  photo(): void;
  openSettings(tab?: SettingsTab): void;
  closeSettings(): void;
  toggleSound(): void;
  loadSettings(): Settings;
}

type SettingsTab = 'gameplay' | 'graphics' | 'audio' | 'controls';

const SVG = {
  sunrise:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 18h18M6 21h12"/><path d="M7 18a5 5 0 0 1 10 0"/><path d="M12 5v3M4.6 9.6l2 2M19.4 9.6l-2 2"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/></svg>',
  dusk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 16h18M5 19.5h14"/><path d="M7.5 16a4.5 4.5 0 0 1 9 0"/><path d="M12 5v3.2M5.6 8.2l1.6 1.6M18.4 8.2l-1.6 1.6"/><path d="M4 22h16" opacity=".4"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/></svg>',
  auto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 0 1 13.6-5.7L20 8.5"/><path d="M20 4.5v4h-4"/><path d="M20 12a8 8 0 0 1-13.6 5.7L4 15.5"/><path d="M4 19.5v-4h4"/></svg>',
  clear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7"/></svg>',
  rain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 15.5a4 4 0 0 1 .5-8 5.5 5.5 0 0 1 10.6 1.6A3.3 3.3 0 0 1 17.5 15.5z"/><path d="M8.5 18.5l-.9 2.3M12.5 18.5l-.9 2.3M16.5 18.5l-.9 2.3"/></svg>',
  snow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"/><path d="M9.4 4.6L12 6.8l2.6-2.2M9.4 19.4L12 17.2l2.6 2.2"/></svg>',
  soundOn:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/><path d="M15.5 9.2a4 4 0 0 1 0 5.6M18 7a7.2 7.2 0 0 1 0 10"/></svg>',
  soundOff:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8"/></svg>',
  camera:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3.5 8.5h3l1.4-2.2h8.2l1.4 2.2h3v10h-17z"/><circle cx="12" cy="13.2" r="3.2"/></svg>',
  carKoma:
    '<svg viewBox="0 0 52 34" fill="none"><rect x="11" y="12" width="27" height="10" rx="1.6" fill="currentColor"/><rect x="15.5" y="5.5" width="16" height="8.5" rx="1.4" fill="currentColor"/><rect x="17.5" y="7.5" width="5.2" height="4.2" rx=".6" fill="#1d2025"/><rect x="24" y="7.5" width="5.6" height="4.2" rx=".6" fill="#1d2025"/><circle cx="17.5" cy="23" r="4.6" fill="currentColor"/><circle cx="17.5" cy="23" r="2" fill="#1d2025"/><circle cx="32.5" cy="23" r="4.6" fill="currentColor"/><circle cx="32.5" cy="23" r="2" fill="#1d2025"/></svg>',
  carTaro:
    '<svg viewBox="0 0 52 34" fill="none"><rect x="6" y="12.5" width="35" height="9.5" rx="1.6" fill="currentColor"/><rect x="6" y="15" width="7" height="5.5" rx="1.2" fill="currentColor"/><rect x="22" y="5.5" width="14.5" height="8.5" rx="1.4" fill="currentColor"/><rect x="24" y="7.5" width="4.6" height="4.2" rx=".6" fill="#1d2025"/><rect x="29.6" y="7.5" width="4.8" height="4.2" rx=".6" fill="#1d2025"/><circle cx="15" cy="23" r="4.8" fill="currentColor"/><circle cx="15" cy="23" r="2.1" fill="#1d2025"/><circle cx="34" cy="23" r="4.8" fill="currentColor"/><circle cx="34" cy="23" r="2.1" fill="#1d2025"/></svg>',
  carYuki:
    '<svg viewBox="0 0 52 34" fill="none"><rect x="5" y="12" width="39" height="10" rx="1.6" fill="currentColor"/><rect x="10.5" y="5.5" width="27.5" height="8.5" rx="1.4" fill="currentColor"/><rect x="12.5" y="7.5" width="5" height="4.2" rx=".6" fill="#1d2025"/><rect x="19" y="7.5" width="5" height="4.2" rx=".6" fill="#1d2025"/><rect x="25.5" y="7.5" width="5" height="4.2" rx=".6" fill="#1d2025"/><rect x="32" y="7.5" width="4.4" height="4.2" rx=".6" fill="#1d2025"/><circle cx="14.5" cy="23" r="4.9" fill="currentColor"/><circle cx="14.5" cy="23" r="2.1" fill="#1d2025"/><circle cx="36" cy="23" r="4.9" fill="currentColor"/><circle cx="36" cy="23" r="2.1" fill="#1d2025"/></svg>',
};

const TIME_LABELS: Record<TimeId, string> = { morning: 'morning', golden: 'golden hour', dusk: 'dusk', night: 'night' };
const TIME_ICONS: Record<TimeId, string> = { morning: SVG.sunrise, golden: SVG.sun, dusk: SVG.dusk, night: SVG.moon };
const WEATHER_LABELS: Record<WeatherMode, string> = { auto: 'auto', clear: 'clear', rain: 'rain', snow: 'snow' };
const WEATHER_ICONS: Record<WeatherMode, string> = { auto: SVG.auto, clear: SVG.clear, rain: SVG.rain, snow: SVG.snow };
const ROAD_LABELS: Record<Settings['roadStyle'], string> = { gentle: 'gentle', normal: 'normal', winding: 'winding' };

function el(html: string): HTMLElement {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
}

export class UI {
  readonly root: HTMLElement;
  settings: Settings;
  private actions: UIActions;
  private activeTab: 'world' | 'style' | 'vehicle' = 'style';
  private dockContent!: HTMLElement;
  private tabsEl!: HTMLElement;
  private hud!: HTMLElement;
  private title!: HTMLElement;
  private pause!: HTMLElement;
  private settingsLayer!: HTMLElement;
  private loadingLayer!: HTMLElement;
  private loadBar!: HTMLElement;
  private hudSpeed!: HTMLElement;
  private hudDist!: HTMLElement;
  private hudRegion!: HTMLElement;
  private hudToast!: HTMLElement;
  private hudCaption!: HTMLElement;
  private hudRoad!: HTMLCanvasElement;
  private btnSound!: HTMLButtonElement;
  private hudCorners!: HTMLElement;
  private settingsTab: SettingsTab = 'gameplay';
  private settingsBody!: HTMLElement;
  private settingsTabsEl!: HTMLElement;
  private regionTimer = 0;
  private toastTimer = 0;
  private captionTimer = 0;
  private touchEl!: HTMLElement;
  private touchMode = false;
  private onTouch: ((k: 'left' | 'right' | 'gas' | 'brake' | 'none', down: boolean) => void) | null = null;

  constructor(root: HTMLElement, settings: Settings, actions: UIActions) {
    this.root = root;
    this.settings = settings;
    this.actions = actions;
    this.build();
  }

  private build(): void {
    this.root.innerHTML = `
      <div id="loading" class="layer"><div class="loading-inner"><div class="brand">16</div><div class="load-track"><div class="load-bar" id="load-bar"></div></div></div></div>
      <div id="hud" class="layer hidden">
        <div id="hud-region" class="hud-region"></div>
        <div id="hud-toast" class="hud-toast"><span class="t1"></span><span class="t2"></span></div>
        <div class="hud-bottom">
          <div class="hud-metric left"><span id="hud-dist" class="hud-num">0.0</span><span class="hud-label">kilometers</span></div>
          <canvas id="hud-road" width="260" height="126"></canvas>
          <div class="hud-metric right"><span id="hud-speed" class="hud-num">0</span><span class="hud-label">kilometers per hour</span></div>
        </div>
        <div id="hud-caption" class="hud-caption"></div>
        <div id="hud-corners" class="hud-corners">
          <button class="icon-btn" id="hud-cam" title="camera (c)">${SVG.camera}</button>
          <button class="icon-btn" id="hud-gear" title="pause (esc)">${SVG.gear}</button>
        </div>
      </div>
      <div id="title" class="layer">
        <div class="title-center">
          <h1 class="brand">16</h1>
          <button id="btn-drive" class="drive-btn">drive</button>
        </div>
        <div class="title-hint">w a s d  drive&nbsp;&nbsp;&nbsp;space  handbrake&nbsp;&nbsp;&nbsp;c  camera&nbsp;&nbsp;&nbsp;r  reset&nbsp;&nbsp;&nbsp;esc  menu</div>
        <div class="dock">
          <div class="dock-content" id="dock-content"></div>
          <div class="tabbar">
            <div class="tabs" id="tabs">
              <button class="tab" data-tab="world">world</button>
              <button class="tab" data-tab="style">style</button>
              <button class="tab" data-tab="vehicle">vehicle</button>
            </div>
            <div class="tab-icons">
              <button class="icon-btn" id="btn-sound" title="sound">${SVG.soundOn}</button>
              <button class="icon-btn" id="btn-settings" title="settings">${SVG.gear}</button>
            </div>
          </div>
        </div>
      </div>
      <div id="pause" class="layer hidden">
        <div class="pause-panel">
          <div class="pause-title">paused</div>
          <button class="pause-btn" id="p-resume">resume</button>
          <button class="pause-btn" id="p-restart">restart drive</button>
          <button class="pause-btn" id="p-settings">settings</button>
          <div class="pause-sep"></div>
          <button class="pause-btn" id="p-quit">quit to title</button>
        </div>
      </div>
      <div id="settings" class="layer hidden">
        <div class="settings-panel">
          <div class="settings-head"><span class="brand-small">16</span><button class="text-btn" id="settings-close">close</button></div>
          <div class="settings-tabs" id="settings-tabs"></div>
          <div class="settings-body" id="settings-body"></div>
        </div>
      </div>
      <div id="touch"><button class="touch-btn" id="t-left">left</button><button class="touch-btn" id="t-right">right</button><button class="touch-btn" id="t-brake">brake</button><button class="touch-btn" id="t-gas">drive</button><button class="touch-btn" id="t-cam">cam</button></div>
    `;
    this.loadingLayer = this.root.querySelector('#loading')!;
    this.loadBar = this.root.querySelector('#load-bar')!;
    this.hud = this.root.querySelector('#hud')!;
    this.title = this.root.querySelector('#title')!;
    this.pause = this.root.querySelector('#pause')!;
    this.settingsLayer = this.root.querySelector('#settings')!;
    this.dockContent = this.root.querySelector('#dock-content')!;
    this.tabsEl = this.root.querySelector('#tabs')!;
    this.hudSpeed = this.root.querySelector('#hud-speed')!;
    this.hudDist = this.root.querySelector('#hud-dist')!;
    this.hudRegion = this.root.querySelector('#hud-region')!;
    this.hudToast = this.root.querySelector('#hud-toast')!;
    this.hudCaption = this.root.querySelector('#hud-caption')!;
    this.hudRoad = this.root.querySelector('#hud-road') as HTMLCanvasElement;
    this.btnSound = this.root.querySelector('#btn-sound') as HTMLButtonElement;
    this.hudCorners = this.root.querySelector('#hud-corners')!;
    this.settingsBody = this.root.querySelector('#settings-body')!;
    this.settingsTabsEl = this.root.querySelector('#settings-tabs')!;
    this.touchEl = this.root.querySelector('#touch')!;

    // drive
    this.root.querySelector('#btn-drive')!.addEventListener('click', () => this.actions.drive());
    // dock tabs
    this.tabsEl.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) => {
      b.addEventListener('click', () => {
        this.activeTab = b.dataset.tab as typeof this.activeTab;
        this.renderDock();
      });
    });
    this.btnSound.addEventListener('click', () => this.actions.toggleSound());
    this.root.querySelector('#btn-settings')!.addEventListener('click', () => this.actions.openSettings());
    // pause
    this.root.querySelector('#p-resume')!.addEventListener('click', () => this.actions.resume());
    this.root.querySelector('#p-restart')!.addEventListener('click', () => this.actions.restart());
    this.root.querySelector('#p-settings')!.addEventListener('click', () => this.actions.openSettings());
    this.root.querySelector('#p-quit')!.addEventListener('click', () => this.actions.quit());
    this.root.querySelector('#hud-gear')!.addEventListener('click', () => this.actions.openSettings());
    this.root.querySelector('#hud-cam')!.addEventListener('click', () => this.toggleCamera());
    this.root.querySelector('#settings-close')!.addEventListener('click', () => this.actions.closeSettings());
    // touch buttons
    const bindTouch = (id: string, k: 'left' | 'right' | 'gas' | 'brake' | 'cam' | 'none'): void => {
      const b = this.root.querySelector('#' + id) as HTMLElement;
      const down = (e: Event): void => {
        e.preventDefault();
        if (k === 'cam') {
          this.toggleCamera();
          return;
        }
        b.classList.add('down');
        this.onTouch?.(k, true);
      };
      const up = (e: Event): void => {
        e.preventDefault();
        b.classList.remove('down');
        if (k !== 'cam') this.onTouch?.(k, false);
      };
      b.addEventListener('pointerdown', down);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
    };
    bindTouch('t-left', 'left');
    bindTouch('t-right', 'right');
    bindTouch('t-gas', 'gas');
    bindTouch('t-brake', 'brake');
    bindTouch('t-cam', 'cam');
    this.renderDock();
    this.syncSoundIcon();
  }

  get cornerEl(): HTMLElement {
    return this.hudCorners;
  }

  isTouch(): boolean {
    return (navigator.maxTouchPoints ?? 0) > 0 && window.matchMedia('(pointer: coarse)').matches;
  }

  setTouchHandler(fn: (k: 'left' | 'right' | 'gas' | 'brake' | 'none', down: boolean) => void): void {
    this.onTouch = fn;
  }

  enableTouch(on: boolean): void {
    this.touchMode = on;
    this.touchEl.classList.toggle('on', on);
  }

  private toggleCamera(): void {
    const next = this.settings.camera === 'chase' ? 'cockpit' : 'chase';
    this.actions.set('camera', next, false);
  }

  // ── layers ────────────────────────────────────────────────────────────────
  setLoading(progress: number | null): void {
    if (progress === null) {
      this.loadingLayer.classList.add('hidden');
    } else {
      this.loadingLayer.classList.remove('hidden');
      this.loadBar.style.width = `${Math.round(Math.max(0.04, Math.min(1, progress)) * 100)}%`;
    }
  }
  showTitle(on: boolean): void {
    this.title.classList.toggle('hidden', !on);
    if (on) this.renderDock();
  }
  showHud(on: boolean): void {
    this.hud.classList.toggle('hidden', !on);
  }
  showPause(on: boolean): void {
    this.pause.classList.toggle('hidden', !on);
  }
  showPhotoHint(_on: boolean): void {}
  showSettings(on: boolean, tab?: SettingsTab): void {
    this.settingsLayer.classList.toggle('hidden', !on);
    if (on) {
      if (tab) this.settingsTab = tab;
      this.renderSettings();
    }
  }
  get settingsOpen(): boolean {
    return !this.settingsLayer.classList.contains('hidden');
  }

  syncSoundIcon(): void {
    this.btnSound.innerHTML = this.settings.muted ? SVG.soundOff : SVG.soundOn;
  }

  // ── dock ──────────────────────────────────────────────────────────────────
  renderDock(): void {
    this.tabsEl.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === this.activeTab);
    });
    const s = this.settings;
    let html = '';
    if (this.activeTab === 'world') {
      html = `
        <div class="group">
          <div class="group-label">seed</div>
          <div class="seed-row">
            <input id="seed-input" class="seed-input" type="text" maxlength="24" spellcheck="false" value="${escapeAttr(s.seed)}" />
            <button class="tile text seed-btn" id="seed-new" title="new seed">new</button>
          </div>
        </div>
        <div class="group">
          <div class="group-label">road</div>
          <div class="group-row">
            ${(['gentle', 'normal', 'winding'] as const)
              .map((r) => `<button class="tile text wide ${s.roadStyle === r ? 'active' : ''}" data-road="${r}">${ROAD_LABELS[r]}</button>`)
              .join('')}
          </div>
        </div>`;
    } else if (this.activeTab === 'style') {
      html = `
        <div class="group">
          <div class="group-label">time</div>
          <div class="group-row">
            ${TIME_ORDER.map((t) => `<button class="tile ${s.time === t ? 'active' : ''}" data-time="${t}" title="${TIME_LABELS[t]}">${TIME_ICONS[t]}</button>`).join('')}
          </div>
        </div>
        <div class="group">
          <div class="group-label">weather</div>
          <div class="group-row">
            ${(['auto', 'clear', 'rain', 'snow'] as const)
              .map((w) => `<button class="tile ${s.weather === w ? 'active' : ''}" data-weather="${w}" title="${WEATHER_LABELS[w]}">${WEATHER_ICONS[w]}</button>`)
              .join('')}
          </div>
        </div>`;
    } else {
      const v = VEHICLES[s.vehicle];
      const color = v.colors[s.paintIndex % v.colors.length];
      html = `
        <div class="group">
          <div class="group-label">type</div>
          <div class="group-row">
            ${VEHICLE_ORDER.map(
              (id) =>
                `<button class="tile ${s.vehicle === id ? 'active' : ''}" data-vehicle="${id}" title="${VEHICLES[id].name}">${id === 'koma' ? SVG.carKoma : id === 'taro' ? SVG.carTaro : SVG.carYuki}</button>`,
            ).join('')}
          </div>
          <div class="group-caption" id="vname">${v.name}</div>
        </div>
        <div class="group">
          <div class="group-label">colour</div>
          <div class="swatches">
            ${v.colors
              .map(
                (c, i) => `<button class="swatch ${s.paintIndex % v.colors.length === i ? 'active' : ''}" data-color="${i}" title="${c.name}" style="background:${c.hex}"></button>`,
              )
              .join('')}
          </div>
          <div class="group-caption">${color.name}</div>
        </div>`;
    }
    this.dockContent.innerHTML = html;

    // bind
    const seedInput = this.dockContent.querySelector<HTMLInputElement>('#seed-input');
    if (seedInput) {
      const commit = (): void => {
        const v = seedInput.value.trim() || 'sakura-4821';
        if (v !== this.settings.seed) this.actions.set('seed', v, true);
      };
      seedInput.addEventListener('change', commit);
      seedInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          seedInput.blur();
          commit();
        }
        e.stopPropagation();
      });
    }
    const newBtn = this.dockContent.querySelector('#seed-new');
    if (newBtn) {
      newBtn.addEventListener('click', () => {
        const words = ['sakura', 'kumo', 'kaze', 'yama', 'umi', 'hoshi', 'mori', 'tani', 'hana', 'yuki', 'sora', 'kawa', 'nagi', 'shiro', 'aka', 'midori'];
        const seed = `${words[Math.floor(Math.random() * words.length)]}-${Math.floor(1000 + Math.random() * 9000)}`;
        this.actions.set('seed', seed, true);
      });
    }
    this.dockContent.querySelectorAll<HTMLButtonElement>('[data-road]').forEach((b) => {
      b.addEventListener('click', () => {
        const v = b.dataset.road as Settings['roadStyle'];
        if (v !== this.settings.roadStyle) this.actions.set('roadStyle', v, true);
      });
    });
    this.dockContent.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((b) => {
      b.addEventListener('click', () => {
        const v = b.dataset.time as TimeId;
        if (v !== this.settings.time) {
          this.settings.time = v;
          this.actions.set('time', v, false);
          this.renderDock();
          this.flashCaption(TIME_LABELS[v]);
        }
      });
    });
    this.dockContent.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((b) => {
      b.addEventListener('click', () => {
        const v = b.dataset.weather as WeatherMode;
        if (v !== this.settings.weather) {
          this.settings.weather = v;
          this.actions.set('weather', v, false);
          this.renderDock();
          this.flashCaption(WEATHER_LABELS[v]);
        }
      });
    });
    this.dockContent.querySelectorAll<HTMLButtonElement>('[data-vehicle]').forEach((b) => {
      b.addEventListener('click', () => {
        const v = b.dataset.vehicle as VehicleId;
        if (v !== this.settings.vehicle) {
          this.settings.paintIndex = 0;
          this.actions.set('vehicle', v, false);
          this.renderDock();
        }
      });
    });
    this.dockContent.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((b) => {
      b.addEventListener('click', () => {
        const i = Number(b.dataset.color);
        this.actions.set('paintIndex', i, false);
        this.renderDock();
      });
    });
  }

  /** refresh dock if seed/road/vehicle changed from outside */
  refresh(s: Settings): void {
    this.settings = s;
    this.syncSoundIcon();
    if (!this.title.classList.contains('hidden')) this.renderDock();
    if (this.settingsOpen) this.renderSettings();
  }

  flashCaption(text: string): void {
    this.hudCaption.textContent = text;
    this.hudCaption.style.opacity = '0.9';
    window.clearTimeout(this.captionTimer);
    this.captionTimer = window.setTimeout(() => {
      this.hudCaption.style.opacity = '0.4';
    }, 1600);
  }

  // ── settings modal ────────────────────────────────────────────────────────
  private renderSettings(): void {
    const tabs: Array<[SettingsTab, string]> = [
      ['gameplay', 'gameplay'],
      ['graphics', 'graphics'],
      ['audio', 'audio'],
      ['controls', 'controls'],
    ];
    this.settingsTabsEl.innerHTML = tabs
      .map(([id, label]) => `<button class="stab ${this.settingsTab === id ? 'active' : ''}" data-stab="${id}">${label}</button>`)
      .join('');
    this.settingsTabsEl.querySelectorAll<HTMLButtonElement>('.stab').forEach((b) => {
      b.addEventListener('click', () => {
        this.settingsTab = b.dataset.stab as SettingsTab;
        this.renderSettings();
      });
    });
    const s = this.settings;
    let html = '';
    if (this.settingsTab === 'gameplay') {
      html = `
        <div class="settings-section"><span>general</span></div>
        <div class="srow"><span class="slabel">Camera</span>
          <div class="stepper" data-stepper="camera"><button data-dir="-1">&#8249;</button><span class="sval">${s.camera}</span><button data-dir="1">&#8250;</button></div>
        </div>
        <div class="srow"><span class="slabel">Road character</span>
          <div class="stepper" data-stepper="roadStyle"><button data-dir="-1">&#8249;</button><span class="sval">${s.roadStyle}</span><button data-dir="1">&#8250;</button></div>
        </div>
        <div class="srow"><span class="slabel">Seed</span>
          <div class="stepper" style="background:none;color:#f2efe7;opacity:.85;min-width:150px;justify-content:flex-end"><span class="sval" style="text-align:right;text-transform:none">${escapeHtml(s.seed)}</span></div>
        </div>
        <div class="settings-section"><span>display</span></div>
        <div class="srow"><span class="slabel">Fullscreen</span><button class="checkbox ${document.fullscreenElement ? 'on' : ''}" data-check="fullscreen"></button></div>
        <div class="keys-grid">
          <div class="k">low</div><div class="v">Fastest. Lower grass density and shadows.</div>
          <div class="k">medium</div><div class="v">Balanced for most laptops.</div>
          <div class="k">high</div><div class="v">Full grass, denser scenery, higher resolution shadows.</div>
        </div>`;
    } else if (this.settingsTab === 'audio') {
      const volPct = Math.round(s.volume * 100);
      html = `
        <div class="settings-section"><span>sound</span></div>
        <div class="srow"><span class="slabel">Master volume</span>
          <div class="slider-wrap"><input class="srange" type="range" min="0" max="100" step="5" value="${volPct}" data-range="volume"/><span class="snum">${volPct}%</span></div>
        </div>
        <div class="srow"><span class="slabel">Mute all</span><button class="checkbox ${s.muted ? 'on' : ''}" data-check="muted"></button></div>
        <div class="keys-grid">
          <div class="k">engine</div><div class="v">Soft four cylinder hum that follows revs and load.</div>
          <div class="k">road</div><div class="v">Tyre hiss changes with speed and surface. Gravel is louder than tarmac.</div>
          <div class="k">weather</div><div class="v">Rain, wind, birds and night insects follow the climate around you.</div>
        </div>`;
    } else {
      html = `
        <div class="settings-section"><span>driving</span></div>
        <div class="keys-grid">
          <div class="k">w a s d / arrows</div><div class="v">Throttle, brake, reverse and steering</div>
          <div class="k">space</div><div class="v">Handbrake</div>
          <div class="k">c</div><div class="v">Switch between chase and cockpit view</div>
          <div class="k">h</div><div class="v">Toggle headlights</div>
          <div class="k">r</div><div class="v">Reset to the nearest road</div>
        </div>
        <div class="settings-section"><span>camera and photo</span></div>
        <div class="keys-grid">
          <div class="k">mouse drag</div><div class="v">Look around</div>
          <div class="k">scroll</div><div class="v">Zoom the chase camera</div>
          <div class="k">p</div><div class="v">Photo mode</div>
          <div class="k">esc</div><div class="v">Pause menu</div>
        </div>`;
    }
    this.settingsBody.innerHTML = html;

    // bind controls
    this.settingsBody.querySelectorAll<HTMLElement>('.stepper[data-stepper]').forEach((box) => {
      const key = box.dataset.stepper as keyof Settings;
      box.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          const dir = Number(btn.dataset.dir);
          if (key === 'camera') {
            this.actions.set('camera', s.camera === 'chase' ? 'cockpit' : 'chase', false);
          } else if (key === 'quality') {
            const order: Settings['quality'][] = ['low', 'medium', 'high'];
            const i = Math.max(0, Math.min(2, order.indexOf(s.quality) + dir));
            this.actions.set('quality', order[i], false);
          } else if (key === 'roadStyle') {
            const order: Settings['roadStyle'][] = ['gentle', 'normal', 'winding'];
            const i = Math.max(0, Math.min(2, order.indexOf(s.roadStyle) + dir));
            this.actions.set('roadStyle', order[i], true);
          }
          this.settings = this.actions.loadSettings();
          this.renderSettings();
          this.renderDock();
        });
      });
    });
    this.settingsBody.querySelectorAll<HTMLInputElement>('input[data-range]').forEach((inp) => {
      const key = inp.dataset.range as 'renderScale' | 'volume';
      inp.addEventListener('input', () => {
        const v = Number(inp.value);
        const val = key === 'renderScale' ? v / 100 : v / 100;
        const num = inp.parentElement?.querySelector('.snum');
        if (num) num.textContent = `${v}%`;
        this.actions.set(key, val, false);
      });
    });
    this.settingsBody.querySelectorAll<HTMLButtonElement>('[data-check]').forEach((btn) => {
      const key = btn.dataset.check;
      btn.addEventListener('click', () => {
        if (key === 'muted') {
          btn.classList.toggle('on');
          this.actions.set('muted', !s.muted, false);
        } else if (key === 'fullscreen') {
          if (document.fullscreenElement) void document.exitFullscreen();
          else void document.documentElement.requestFullscreen().catch(() => {});
          btn.classList.toggle('on');
        }
      });
    });
  }

  // ── HUD ───────────────────────────────────────────────────────────────────
  setHud(speedKmh: number, odoMetres: number): void {
    this.hudSpeed.textContent = String(Math.round(speedKmh));
    const km = odoMetres / 1000;
    this.hudDist.textContent = km < 10 ? km.toFixed(1) : km.toFixed(0);
  }

  showRegion(label: string): void {
    this.hudRegion.textContent = label;
    this.hudRegion.classList.add('show');
    window.clearTimeout(this.regionTimer);
    this.regionTimer = window.setTimeout(() => this.hudRegion.classList.remove('show'), 4200);
  }

  showToast(title: string, sub: string): void {
    const t1 = this.hudToast.querySelector('.t1')!;
    const t2 = this.hudToast.querySelector('.t2')!;
    t1.textContent = title;
    t2.textContent = sub;
    this.hudToast.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.hudToast.classList.remove('show'), 5200);
  }

  /** Draw the real road ribbon ahead. left/right are edge points [lateral, ahead] in metres. */
  drawRoadMap(left: Array<[number, number]>, right: Array<[number, number]>, carLat: number, landmarks: Array<[number, number]>): void {
    const c = this.hudRoad;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = 260;
    const H = 126;
    if (c.width !== W * dpr || c.height !== H * dpr) {
      c.width = W * dpr;
      c.height = H * dpr;
    }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    if (left.length < 2) return;
    // adaptive scale so bends stay inside the widget while showing the full 135 m
    let maxAhead = 1;
    let maxLat = 1;
    for (const p of left) { maxAhead = Math.max(maxAhead, p[1]); maxLat = Math.max(maxLat, Math.abs(p[0])); }
    for (const p of right) { maxAhead = Math.max(maxAhead, p[1]); maxLat = Math.max(maxLat, Math.abs(p[0])); }
    for (const p of landmarks) { maxLat = Math.max(maxLat, Math.abs(p[0])); }
    const scale = Math.min(106 / 135, 104 / maxAhead, 102 / (2 * maxLat));
    const cx = W / 2;
    const baseY = H - 12;
    const X = (lat: number): number => cx + lat * scale;
    const Y = (ahead: number): number => baseY - Math.max(0, ahead) * scale;

    // ribbon polygon
    const trace = (): void => {
      g.beginPath();
      left.forEach((p, i) => {
        const x = X(p[0]);
        const y = Y(p[1]);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      for (let i = right.length - 1; i >= 0; i--) g.lineTo(X(right[i][0]), Y(right[i][1]));
      g.closePath();
    };
    g.save();
    g.shadowColor = 'rgba(255,255,255,0.55)';
    g.shadowBlur = 12;
    g.fillStyle = 'rgba(250,250,248,0.9)';
    trace();
    g.fill();
    g.restore();
    // centre guide ticks
    g.strokeStyle = 'rgba(30,34,40,0.35)';
    g.lineWidth = 1;
    g.setLineDash([4, 6]);
    g.beginPath();
    for (let i = 0; i < left.length; i++) {
      const x = X((left[i][0] + right[i][0]) / 2);
      const y = Y((left[i][1] + right[i][1]) / 2);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    g.setLineDash([]);

    // landmarks: small dark pin with a white ring
    for (const [lat, ahead] of landmarks) {
      const x = X(lat);
      const y = Y(ahead);
      g.beginPath();
      g.arc(x, y, 3.2, 0, Math.PI * 2);
      g.fillStyle = 'rgba(22,25,30,0.92)';
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = 'rgba(255,255,255,0.95)';
      g.stroke();
    }

    // car marker (sits in its own lane)
    const px = X(carLat);
    const py = baseY;
    g.beginPath();
    g.arc(px, py, 4.4, 0, Math.PI * 2);
    g.fillStyle = 'rgba(20,23,28,0.95)';
    g.fill();
    g.beginPath();
    g.arc(px, py, 2.6, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,255,255,0.98)';
    g.fill();
  }
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escapeHtml(s: string): string {
  return escapeAttr(s);
}
