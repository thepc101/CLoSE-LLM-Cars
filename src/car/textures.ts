import * as THREE from 'three';

/** Japanese-style number plate drawn on a canvas. */
export function makePlateTexture(text = 'KAIDO 300'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4f1e6';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#2f5d46';
  g.lineWidth = 6;
  g.strokeRect(6, 6, 244, 116);
  g.fillStyle = '#2f5d46';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '600 30px "Yu Gothic", "Hiragino Sans", "Noto Sans JP", sans-serif';
  g.fillText('街道 300', 128, 36);
  g.font = '700 52px "Manrope", "Arial", sans-serif';
  g.fillText(text.replace('KAIDO ', '').toLowerCase() + ' · 48-21', 128, 86);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export interface ClusterInfo {
  speed: number;
  gear: string;
  rpm: number; // 0..1
  lights: boolean;
  fourWd: boolean;
  odo: number;
}

export interface Cluster {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  draw(info: ClusterInfo): void;
}

/** Minimal digital instrument cluster shown in first-person view. */
export function makeCluster(): Cluster {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 112;
  const g = c.getContext('2d')!;
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const draw = (info: ClusterInfo): void => {
    const W = c.width;
    const H = c.height;
    g.fillStyle = '#10151a';
    g.fillRect(0, 0, W, H);
    // subtle vignette frame
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, 'rgba(255,255,255,0.05)');
    grad.addColorStop(1, 'rgba(0,0,0,0.25)');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    // speed (left)
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#f2efe4';
    g.font = '700 56px "Manrope", "Arial", sans-serif';
    g.fillText(String(Math.round(info.speed)).padStart(2, ' '), 20, 76);
    g.fillStyle = '#9aa6ad';
    g.font = '600 16px "Manrope", "Arial", sans-serif';
    g.fillText('km/h', 22, 98);

    // gear (center)
    g.textAlign = 'center';
    g.fillStyle = '#ffb45e';
    g.font = '700 58px "Manrope", "Arial", sans-serif';
    g.fillText(info.gear, W * 0.5, 80);
    g.fillStyle = '#7d8a92';
    g.font = '600 12px "Manrope", "Arial", sans-serif';
    g.fillText('GEAR', W * 0.5, 98);

    // rpm bar + 4WD (right)
    const rx = W - 122;
    g.textAlign = 'left';
    g.fillStyle = '#9aa6ad';
    g.font = '600 13px "Manrope", "Arial", sans-serif';
    g.fillText('RPM', rx, 26);
    g.fillStyle = info.fourWd ? '#8fd0c8' : '#4c565c';
    g.textAlign = 'right';
    g.fillText('4WD', W - 16, 26);
    for (let i = 0; i < 14; i++) {
      const on = i / 14 < info.rpm;
      g.fillStyle = on ? (i > 10 ? '#ff7c5c' : '#f2efe4') : '#2a333a';
      g.fillRect(rx + i * 7.4, 36, 4.6, 20);
    }
    g.fillStyle = '#7d8a92';
    g.textAlign = 'left';
    g.font = '600 12px "Manrope", "Arial", sans-serif';
    g.fillText(info.lights ? 'LIGHTS ON' : 'LIGHTS OFF', rx, 78);
    g.textAlign = 'right';
    g.fillText(`ODO ${(info.odo / 1000).toFixed(1)} km`, W - 16, 78);
    g.fillStyle = '#4c565c';
    g.fillRect(rx, 90, 106, 2);
    g.fillStyle = '#ffb45e';
    g.fillRect(rx, 90, 106 * (info.rpm * 0.75 + 0.12), 2);
    texture.needsUpdate = true;
  };
  draw({ speed: 0, gear: 'P', rpm: 0.1, lights: false, fourWd: true, odo: 0 });
  return { canvas: c, texture, draw };
}
