import '@fontsource-variable/manrope';
import './style.css';
import { UI, DEFAULT_SETTINGS, type Settings, type UIActions } from './ui/ui.ts';
import { Game } from './game.ts';
import type { TimeId } from './render/sky.ts';
import type { WeatherMode } from './world/weather.ts';
import type { VehicleId } from './car/vehicles.ts';

const STORAGE_KEY = 'sixteen.settings.v1';

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const p = JSON.parse(raw) as Partial<Settings>;
    const s: Settings = { ...DEFAULT_SETTINGS, ...p };
    if (!['morning', 'golden', 'dusk', 'night'].includes(s.time)) s.time = DEFAULT_SETTINGS.time;
    if (!['auto', 'clear', 'rain', 'snow'].includes(s.weather)) s.weather = DEFAULT_SETTINGS.weather;
    if (!['chase', 'cockpit'].includes(s.camera)) s.camera = DEFAULT_SETTINGS.camera;
    if (!['low', 'medium', 'high'].includes(s.quality)) s.quality = DEFAULT_SETTINGS.quality;
    if (!['gentle', 'normal', 'winding'].includes(s.roadStyle)) s.roadStyle = DEFAULT_SETTINGS.roadStyle;
    if (!['koma', 'taro', 'yuki'].includes(s.vehicle)) s.vehicle = DEFAULT_SETTINGS.vehicle;
    s.renderScale = Math.min(1, Math.max(0.5, Number(s.renderScale) || 1));
    s.volume = Math.min(1, Math.max(0, Number(s.volume ?? 0.8)));
    s.seed = String(s.seed || DEFAULT_SETTINGS.seed).slice(0, 24);
    s.paintIndex = Math.max(0, Math.floor(Number(s.paintIndex) || 0));
    return s;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* private mode, ignore */
  }
}

const settings: Settings = loadSettings();
// URL overrides are handy for sharing a specific drive (and for automated screenshots)
{
  const q = new URLSearchParams(location.search);
  const seed = q.get('seed');
  const time = q.get('time');
  const weather = q.get('weather');
  const vehicle = q.get('vehicle');
  const style = q.get('style');
  const paint = q.get('paint');
  const quality = q.get('quality');
  if (seed) settings.seed = seed.slice(0, 24);
  if (time && ['morning', 'golden', 'dusk', 'night'].includes(time)) settings.time = time as Settings['time'];
  if (weather && ['auto', 'clear', 'rain', 'snow'].includes(weather)) settings.weather = weather as Settings['weather'];
  if (vehicle && ['koma', 'taro', 'yuki'].includes(vehicle)) settings.vehicle = vehicle as Settings['vehicle'];
  if (style && ['gentle', 'normal', 'winding'].includes(style)) settings.roadStyle = style as Settings['roadStyle'];
  if (paint && !Number.isNaN(Number(paint))) settings.paintIndex = Number(paint);
  if (quality && ['low', 'medium', 'high'].includes(quality)) settings.quality = quality as Settings['quality'];
}
const uiRoot = document.getElementById('ui') as HTMLElement;
const canvas = document.getElementById('gl') as HTMLCanvasElement;
let game: Game | null = null;
let settingsFrom: 'title' | 'pause' = 'title';

async function rebuildAll(): Promise<void> {
  if (!game) return;
  ui.showSettings(false);
  ui.showPause(false);
  await game.rebuildWorld();
  ui.refresh(settings);
}

const actions: UIActions = {
  drive() {
    if (!game) return;
    game.audio.init();
    game.audio.setVolume(settings.volume, settings.muted);
    game.startDrive();
    if (ui.isTouch()) ui.enableTouch(true);
  },
  set(key, value, rebuild) {
    (settings as unknown as Record<string, unknown>)[key] = value;
    saveSettings(settings);
    if (!game) return;
    switch (key) {
      case 'time':
        game.setTime(value as TimeId);
        break;
      case 'weather':
        game.setWeather(value as WeatherMode);
        break;
      case 'vehicle':
        game.setVehicle(value as VehicleId, settings.paintIndex);
        break;
      case 'paintIndex':
        game.setPaint(value as number);
        break;
      case 'camera':
        game.setCameraMode(value as Settings['camera']);
        break;
      case 'quality':
        game.applyGraphics(true);
        break;
      case 'renderScale':
        game.applyGraphics(false);
        game.resize();
        break;
      case 'volume':
      case 'muted':
        game.setVolume(settings.volume, settings.muted);
        break;
      case 'seed':
      case 'roadStyle':
        game.setSeedAndStyle(settings.seed, settings.roadStyle);
        if (rebuild) void rebuildAll();
        break;
    }
    ui.settings = settings;
    ui.syncSoundIcon();
  },
  rebuild() {
    void rebuildAll();
  },
  resume() {
    game?.resume();
  },
  restart() {
    game?.restart();
  },
  quit() {
    game?.toTitle();
  },
  photo() {
    if (!game) return;
    game.audio.init();
    game.enterPhoto();
  },
  openSettings(tab) {
    if (!game) return;
    settingsFrom = game.state === 'paused' ? 'pause' : 'title';
    if (settingsFrom === 'pause') ui.showPause(false);
    ui.showSettings(true, tab);
  },
  closeSettings() {
    ui.showSettings(false);
    if (settingsFrom === 'pause' && game?.state === 'paused') ui.showPause(true);
  },
  toggleSound() {
    settings.muted = !settings.muted;
    saveSettings(settings);
    game?.setVolume(settings.volume, settings.muted);
    ui.syncSoundIcon();
    ui.settings = settings;
    ui.refresh(settings);
  },
  loadSettings() {
    return settings;
  },
};

const ui = new UI(uiRoot, settings, actions);
ui.setLoading(0.02);

game = new Game(canvas, settings, ui);
ui.settings = settings;

// ── global keys ──────────────────────────────────────────────────────────────
window.addEventListener('keydown', (e) => {
  if (!game) return;
  if (e.repeat) return;
  const code = e.code;
  // let inputs inside the UI handle their own keys
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' && code !== 'Escape') return;
  if (ui.settingsOpen) {
    if (code === 'Escape') actions.closeSettings();
    return;
  }
  switch (code) {
    case 'Escape':
      if (game.state === 'photo') game.exitPhoto();
      else if (game.state === 'paused') game.resume();
      else if (game.state === 'driving') game.pause();
      break;
    case 'KeyC':
      if (game.state === 'driving' || game.state === 'paused') {
        const next: Settings['camera'] = settings.camera === 'chase' ? 'cockpit' : 'chase';
        actions.set('camera', next, false);
        ui.refresh(settings);
      }
      break;
    case 'KeyH':
      if (game.state === 'driving') game.toggleLights();
      break;
    case 'KeyR':
      if (game.state === 'driving') game.resetCar();
      break;
    case 'Enter':
      if (game.state === 'title') actions.drive();
      break;
  }
});

window.addEventListener('blur', () => {
  if (game?.state === 'driving') game.pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game?.state === 'driving') game.pause();
});
window.addEventListener('resize', () => ui.refresh(settings));

// expose for debugging / tooling
(window as unknown as { __game: Game | null }).__game = game;

game
  .init()
  .then(() => {
    ui.refresh(settings);
    (window as unknown as { __ready: boolean }).__ready = true;
  })
  .catch((err) => {
    console.error('[16] failed to start', err);
    const el = document.getElementById('load-bar');
    if (el) el.textContent = 'failed to start. reload to try again.';
  });
