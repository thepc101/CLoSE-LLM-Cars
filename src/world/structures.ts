import * as THREE from 'three';
import { VCBuilder } from './vc.ts';
import { Rng } from '../core/rng.ts';

// ── Small instanced prop templates ───────────────────────────────────────────

/** Vermilion torii sized to straddle the road. */
export function toriiTemplate(): THREE.BufferGeometry {
  const b = new VCBuilder();
  const red = '#cf4429';
  const redD = '#b5381f';
  const black = '#26262b';
  const px = 4.55;
  for (const sx of [-1, 1]) {
    b.cyl(0.24, 0.29, 6.4, [sx * px, 3.2, 0], red, [0, 0, sx * 0.035], 12, { colorTop: redD });
    b.cyl(0.36, 0.4, 0.5, [sx * px, 0.25, 0], '#3b3c40', [0, 0, 0], 12);
    b.cyl(0.34, 0.34, 0.18, [sx * px, 1.05, 0], black, [0, 0, 0], 12);
  }
  // nuki (lower tie beam) protruding past pillars
  b.box(11.4, 0.34, 0.24, [0, 5.15, 0], red, [0, 0, 0], { colorTop: redD });
  for (const sx of [-1, 1]) b.box(0.5, 0.44, 0.24, [sx * 5.78, 5.15, 0], black);
  // shimaki + kasagi (curved top lintel, built from segments)
  b.box(10.6, 0.24, 0.34, [0, 6.18, 0], red);
  const segs: Array<[number, number, number]> = [
    [0, 3.5, 6.56],
    [3.35, 1.55, 6.5],
    [4.55, 0.9, 6.38],
  ];
  for (const [sx, w, y] of segs) {
    for (const s of [-1, 1]) {
      const tilt = sx === 0 ? 0 : s * (0.045 + (w < 1 ? 0.09 : 0.02));
      b.box(w, 0.3, 0.5, [s * sx, y, 0], black, [0, 0, tilt], { r: 0.02 });
      b.box(w, 0.24, 0.4, [s * sx, y - 0.26, 0], red, [0, 0, tilt]);
    }
  }
  // centre plaque
  b.box(0.5, 0.7, 0.1, [0, 5.72, 0.14], '#2c2a29');
  b.box(0.38, 0.56, 0.12, [0, 5.72, 0.15], '#d8b25c');
  b.box(0.26, 0.42, 0.13, [0, 5.72, 0.16], '#2c2a29');
  return b.build();
}

/** Stone garden lantern (toro) with a warm glowing fire box. */
export function lanternTemplate(): THREE.BufferGeometry {
  const b = new VCBuilder();
  const stone = '#9a958c';
  const stoneD = '#7d7a73';
  b.cyl(0.3, 0.36, 0.16, [0, 0.08, 0], stoneD, [0, 0, 0], 6);
  b.cyl(0.13, 0.17, 0.85, [0, 0.58, 0], stone, [0, 0, 0], 8, { colorTop: stoneD });
  b.cyl(0.34, 0.26, 0.12, [0, 1.06, 0], stoneD, [0, 0, 0], 6);
  // fire box with glowing windows
  b.box(0.4, 0.36, 0.4, [0, 1.3, 0], '#ffd9a0', [0, 0, 0], { glow: 1.0 });
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    b.box(0.07, 0.38, 0.07, [sx * 0.18, 1.3, sz * 0.18], stoneD);
  }
  // roof cap + finial
  b.cyl(0.06, 0.42, 0.26, [0, 1.63, 0], stone, [0, 0, 0], 6);
  b.sphere(0.08, [0, 1.82, 0], stoneD, [1, 1.2, 1], { detail: 0 });
  return b.build();
}

/** Japanese vending machine — glowing rows of drinks at night. */
export function vendingTemplate(bodyColor = '#e8e4da', accent = '#d0452f'): THREE.BufferGeometry {
  const b = new VCBuilder();
  b.box(0.95, 1.8, 0.72, [0, 0.9, 0], bodyColor, [0, 0, 0], { r: 0.04 });
  b.box(0.99, 0.1, 0.76, [0, 0.05, 0], '#2c2e33');
  b.box(0.99, 0.22, 0.76, [0, 1.7, 0], accent, [0, 0, 0], { glow: 0.35 });
  // display window (bright, glowing)
  b.box(0.8, 0.86, 0.03, [0, 1.14, 0.365], '#f2efe6', [0, 0, 0], { glow: 1.05 });
  // drink rows
  const cols = ['#d8432f', '#3f7fc4', '#4ba05a', '#e8b33c', '#e8e1cf', '#8e56a8'];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 6; c++) {
      const x = -0.32 + c * 0.128;
      const y = 0.86 + r * 0.27;
      b.box(0.085, 0.19, 0.035, [x, y + 0.02, 0.385], cols[(r * 6 + c) % cols.length], [0, 0, 0], { glow: 0.7 });
    }
    b.box(0.78, 0.03, 0.05, [0, 0.75 + r * 0.27, 0.39], '#cbcfd4');
  }
  // coin slot panel + pickup slot
  b.box(0.1, 0.3, 0.03, [0.34, 0.5, 0.37], '#33363c');
  b.box(0.6, 0.16, 0.04, [-0.05, 0.28, 0.365], '#1e2024');
  b.box(0.76, 0.05, 0.035, [0, 0.62, 0.37], accent);
  return b.build();
}

export function delineatorTemplate(): THREE.BufferGeometry {
  const b = new VCBuilder();
  b.cyl(0.045, 0.05, 0.95, [0, 0.475, 0], '#e9e7e0', [0, 0, 0], 6);
  b.cyl(0.052, 0.052, 0.13, [0, 0.78, 0], '#e8742c', [0, 0, 0], 6, { glow: 0.4 });
  b.cyl(0.052, 0.052, 0.06, [0, 0.6, 0], '#e8742c', [0, 0, 0], 6, { glow: 0.4 });
  return b.build();
}

export function mirrorTemplate(): THREE.BufferGeometry {
  const b = new VCBuilder();
  const orange = '#e2702e';
  b.cyl(0.045, 0.055, 3.0, [0, 1.5, 0], orange, [0, 0, 0], 8);
  b.box(0.5, 0.06, 0.06, [0.2, 2.95, 0], orange);
  b.cyl(0.36, 0.36, 0.1, [0.48, 2.86, 0.02], orange, [Math.PI / 2, 0, 0.25], 20);
  b.cyl(0.3, 0.3, 0.11, [0.48, 2.855, 0.035], '#b9c9d4', [Math.PI / 2, 0, 0.25], 20);
  return b.build();
}

/** Small wooden shelter bench + roof for rest stops. */
export function benchTemplate(): THREE.BufferGeometry {
  const b = new VCBuilder();
  const wood = '#8a6444';
  b.box(1.7, 0.08, 0.46, [0, 0.48, 0], wood, [0, 0, 0], { r: 0.02 });
  b.box(1.7, 0.4, 0.07, [0, 0.78, -0.22], wood, [-0.12, 0, 0], { r: 0.02 });
  for (const sx of [-0.7, 0.7]) {
    b.box(0.1, 0.48, 0.42, [sx, 0.24, 0], '#5f4632');
    b.box(0.09, 0.5, 0.09, [sx, 0.74, -0.22], '#5f4632', [-0.12, 0, 0]);
  }
  return b.build();
}

/** A-frame camping tent with an open flap revealing a warm glow. */
export function tentTemplate(color = '#d98c4a', color2 = '#efd8ab'): THREE.BufferGeometry {
  const b = new VCBuilder();
  const w = 2.3;
  const d = 2.7;
  const h = 1.65;
  // roof made of two slanted panels + back wall
  const slope = Math.atan2(h, w / 2);
  const len = Math.hypot(h, w / 2) + 0.12;
  for (const s of [-1, 1]) {
    b.box(len, 0.06, d, [s * (w / 4), h / 2, 0], s > 0 ? color : color2, [0, 0, -s * slope], { r: 0.02 });
  }
  // back triangle wall
  b.extrude(
    [
      [-w / 2, 0],
      [w / 2, 0],
      [0, h],
    ],
    0.05,
    color2,
    [0, h / 2, -d / 2],
    [0, 0, 0],
  );
  // floor & interior glow
  b.box(w * 0.82, 0.06, d * 0.9, [0, 0.03, 0], '#b68552');
  b.box(w * 0.5, 0.5, 0.05, [0, 0.42, d / 2 - 0.15], '#ffd49a', [0, 0, 0], { glow: 0.7 });
  // guy lines + pegs
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      b.cyl(0.012, 0.012, 1.6, [sx * (w / 2 + 0.55), 0.7, sz * (d / 2 + 0.3)], '#e6dfcf', [0, 0, sx * 0.95], 4);
    }
  }
  return b.build();
}

/** Ring of stones + logs + glowing embers for a campfire. */
export function campfireTemplate(): THREE.BufferGeometry {
  const b = new VCBuilder();
  const rng = new Rng(77);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.add(new THREE.IcosahedronGeometry(0.2, 0), '#77726a', [Math.cos(a) * 0.56, 0.1, Math.sin(a) * 0.56], [rng.range(0, 3), rng.range(0, 3), 0], [1, 0.7, 1], { colorTop: '#9b9488' });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    b.cyl(0.07, 0.08, 0.85, [Math.cos(a) * 0.12, 0.22, Math.sin(a) * 0.12], '#4d3a2c', [Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5 + (i % 2 ? 1 : -1) * 0.9], 6);
  }
  b.sphere(0.22, [0, 0.08, 0], '#ff7a2a', [1, 0.5, 1], { glow: 1.4, detail: 1 });
  return b.build();
}

export function logSeatTemplate(): THREE.BufferGeometry {
  const b = new VCBuilder();
  b.cyl(0.19, 0.2, 1.5, [0, 0.2, 0], '#7a5a40', [0, 0, Math.PI / 2], 8, { colorTop: '#96704e' });
  // end rings
  for (const s of [-1, 1]) b.cyl(0.165, 0.165, 0.03, [s * 0.76, 0.2, 0], '#c9a978', [0, 0, Math.PI / 2], 8);
  return b.build();
}

export function crateTemplate(): THREE.BufferGeometry {
  const b = new VCBuilder();
  b.box(0.7, 0.5, 0.5, [0, 0.25, 0], '#a07c50', [0, 0, 0], { r: 0.02 });
  b.box(0.72, 0.07, 0.52, [0, 0.42, 0], '#6f5538');
  b.box(0.72, 0.07, 0.52, [0, 0.1, 0], '#6f5538');
  return b.build();
}

// ── Buildings ────────────────────────────────────────────────────────────────

const WOOD = '#4a372b';
const WOOD_L = '#6d513c';
const PLASTER = '#ece4d2';
const PLASTER_D = '#d8cfba';
const TILE = '#3d4854';
const TILE_L = '#596776';
const TILE_D = '#2b333d';
const STONE = '#918c83';
const STONE_L = '#b1ab9f';
const GLOW = '#ffd59a';

/** Simple gabled roof with ridge cap and optional eave fascia. Ridge runs along X. */
function gableRoof(
  b: VCBuilder,
  w: number,
  d: number,
  yEave: number,
  rise: number,
  overhang = 0.7,
  colors: [string, string, string] = [TILE, TILE_L, TILE_D],
  eaveLift = 0.0,
): void {
  const halfD = d / 2 + overhang;
  const slope = Math.atan2(rise, d / 2);
  const len = Math.hypot(rise, halfD) + 0.1;
  const thick = 0.16;
  for (const s of [-1, 1]) {
    // roof slab: pitched, sloping down from ridge (z=0) toward z = ±halfD
    const zc = (s * halfD) / 2;
    const yc = yEave + rise - (rise / halfD) * (halfD / 2) + thick * 0.4;
    b.box(w + overhang * 2, thick, len, [0, yc, zc], colors[0], [s * slope, 0, 0], { r: 0.03, colorTop: colors[1] });
  }
  // ridge cap
  b.box(w + overhang * 2 + 0.15, 0.26, 0.42, [0, yEave + rise + 0.1, 0], colors[2], [0, 0, 0], { r: 0.05 });
  // ridge end tiles
  for (const s of [-1, 1]) b.box(0.3, 0.42, 0.6, [s * (w / 2 + overhang + 0.06), yEave + rise + 0.12, 0], colors[2], [0, 0, 0], { r: 0.04 });
  // gable triangles (plaster) at both ends
  for (const s of [-1, 1]) {
    b.extrude(
      [
        [-d / 2, 0],
        [d / 2, 0],
        [0, rise],
      ],
      0.16,
      PLASTER_D,
      [s * (w / 2 - 0.08), yEave, 0],
      [0, Math.PI / 2, 0],
    );
  }
  void eaveLift;
}

/** Two-storey machiya townhouse. Faces +Z. */
export function machiyaGeometry(variant = 0, w = 8.4, d = 7.2): THREE.BufferGeometry {
  const b = new VCBuilder();
  const rng = new Rng(1000 + variant * 37);
  const h1 = 2.85;
  const h2 = 2.25;
  const accent = ['#33456b', '#7a2e2a', '#3c5a48', '#6b4a2c'][variant % 4];
  const wall = variant % 2 === 0 ? PLASTER : '#e3d8c2';
  const hw = w / 2;
  const hd = d / 2;
  // stone plinth
  b.box(w + 0.25, 0.45, d + 0.25, [0, 0.225, 0], STONE, [0, 0, 0], { r: 0.04, colorTop: STONE_L });
  // ground floor body (wood)
  b.box(w, h1, d, [0, 0.45 + h1 / 2, 0], WOOD, [0, 0, 0], { r: 0.03, colorTop: WOOD_L });
  // upper floor body (plaster), slightly inset
  b.box(w - 0.1, h2, d - 0.1, [0, 0.45 + h1 + h2 / 2, 0], wall, [0, 0, 0], { r: 0.04, colorTop: '#f5efe0' });
  // timber frame posts at corners + between bays
  const bays = Math.max(3, Math.round(w / 2.6));
  for (let i = 0; i <= bays; i++) {
    const x = -hw + (w * i) / bays;
    b.box(0.16, h1, 0.16, [x, 0.45 + h1 / 2, hd + 0.02], '#3c2d23');
    b.box(0.16, h2, 0.14, [x, 0.45 + h1 + h2 / 2, hd - 0.02], '#3c2d23');
  }
  // ground floor front: dark lattice + glowing shoji + entrance with noren
  const doorBay = variant % bays;
  for (let i = 0; i < bays; i++) {
    const x0 = -hw + (w * i) / bays + 0.12;
    const x1 = -hw + (w * (i + 1)) / bays - 0.12;
    const cx = (x0 + x1) / 2;
    const bw = x1 - x0;
    if (i === doorBay) {
      // recessed doorway with warm interior and noren curtain
      b.box(bw - 0.1, 2.15, 0.06, [cx, 0.45 + 1.1, hd + 0.03], GLOW, [0, 0, 0], { glow: 0.85 });
      b.box(bw - 0.1, 0.52, 0.07, [cx, 2.25, hd + 0.09], accent, [0, 0, 0], { r: 0.02 });
      // curtain slit
      b.box(0.05, 0.5, 0.08, [cx, 2.25, hd + 0.095], '#1e222a');
      b.box(bw + 0.06, 0.14, 0.2, [cx, 2.58, hd + 0.08], '#3c2d23');
    } else {
      // koshi lattice over glowing shoji
      b.box(bw - 0.06, 1.7, 0.05, [cx, 0.45 + 1.42, hd + 0.035], GLOW, [0, 0, 0], { glow: 0.72 });
      const slats = Math.max(4, Math.floor(bw / 0.17));
      for (let s = 0; s < slats; s++) {
        const sx = x0 + 0.12 + ((bw - 0.24) * s) / (slats - 1);
        b.box(0.055, 1.76, 0.07, [sx, 0.45 + 1.42, hd + 0.085], '#3c2d23');
      }
      b.box(bw - 0.02, 0.1, 0.1, [cx, 0.45 + 0.55, hd + 0.07], '#3c2d23');
      b.box(bw - 0.02, 0.1, 0.1, [cx, 0.45 + 2.3, hd + 0.07], '#3c2d23');
      // small lower wooden skirt wall
      b.box(bw, 0.55, 0.06, [cx, 0.45 + 0.3, hd + 0.04], '#503b2d');
    }
  }
  // pent roof between floors (hisashi)
  const prSlope = 0.32;
  b.box(w + 0.5, 0.12, 1.25, [0, 0.45 + h1 + 0.02, hd + 0.55], TILE, [prSlope, 0, 0], { r: 0.03, colorTop: TILE_L });
  b.box(w + 0.56, 0.14, 0.12, [0, 0.45 + h1 - 0.17, hd + 1.14], TILE_D);
  // upper floor shoji windows (glow) + wooden balcony rail
  const winN = Math.max(2, Math.round(w / 3.2));
  for (let i = 0; i < winN; i++) {
    const cx = -hw + (w * (i + 0.5)) / winN;
    b.box(w / winN - 0.85, 1.15, 0.06, [cx, 0.45 + h1 + 1.15, hd - 0.005], GLOW, [0, 0, 0], { glow: 0.78 });
    const bars = 6;
    for (let k = 0; k <= bars; k++) {
      b.box(0.045, 1.18, 0.06, [cx - (w / winN - 0.85) / 2 + ((w / winN - 0.85) * k) / bars, 0.45 + h1 + 1.15, hd + 0.012], '#3c2d23');
    }
    b.box(w / winN - 0.8, 0.05, 0.06, [cx, 0.45 + h1 + 1.15, hd + 0.014], '#3c2d23');
  }
  // balcony rail on upper floor
  b.box(w - 0.2, 0.09, 0.09, [0, 0.45 + h1 + 0.72, hd + 0.42], WOOD_L);
  b.box(w - 0.2, 0.07, 0.07, [0, 0.45 + h1 + 0.36, hd + 0.42], WOOD_L);
  for (let i = 0; i <= bays * 2; i++) {
    const x = -hw + 0.1 + ((w - 0.2) * i) / (bays * 2);
    b.box(0.07, 0.78, 0.07, [x, 0.45 + h1 + 0.36, hd + 0.42], WOOD_L);
  }
  b.box(w - 0.2, 0.07, 0.52, [0, 0.45 + h1 + 0.03, hd + 0.22], WOOD_L);
  // main roof — ridge parallel to the street (X)
  const rise = 1.75 + (variant % 2) * 0.25;
  gableRoof(b, w, d, 0.45 + h1 + h2, rise, 0.85);
  // side wall details: small glowing window + timber beams on visible gable side
  for (const s of [-1, 1]) {
    b.box(0.06, 0.9, 1.0, [s * (hw + 0.02), 0.45 + h1 + 1.2, 0.3 - (variant % 2) * 0.8], GLOW, [0, 0, 0], { glow: 0.6 });
    b.box(0.1, 0.14, d, [s * (hw + 0.01), 0.45 + h1 + 0.05, 0], '#3c2d23');
  }
  void rng;
  return b.build();
}

/** Steep thatched gassho-style farmhouse. Faces +Z. */
export function farmhouseGeometry(seed = 0): THREE.BufferGeometry {
  const b = new VCBuilder();
  const w = 10.2 + (seed % 3) * 0.8;
  const d = 7.4;
  const hw = w / 2;
  const hd = d / 2;
  const wallH = 2.6;
  const ridgeH = 8.4;
  // stone base
  b.box(w + 0.3, 0.5, d + 0.3, [0, 0.25, 0], STONE, [0, 0, 0], { colorTop: STONE_L });
  // walls (lower plaster + dark timber)
  b.box(w, wallH, d, [0, 0.5 + wallH / 2, 0], WOOD, [0, 0, 0], { colorTop: WOOD_L });
  // gable ends (plaster triangles reaching high under the thatch)
  const roofSlope = Math.atan2(ridgeH - wallH, hd + 0.9);
  const eaveY = wallH + 0.5;
  for (const s of [-1, 1]) {
    b.extrude(
      [
        [-d / 2, 0],
        [d / 2, 0],
        [0, ridgeH - wallH],
      ],
      0.2,
      PLASTER,
      [s * (hw - 0.1), wallH + 0.5, 0],
      [0, Math.PI / 2, 0],
    );
    // dark timber beams on the gable
    b.box(0.12, 0.16, d, [s * (hw - 0.0), wallH + 0.5 + (ridgeH - wallH) * 0.38, 0], '#3c2d23');
    b.box(0.12, (ridgeH - wallH) * 0.8, 0.16, [s * (hw - 0.0), wallH + 0.5 + (ridgeH - wallH) * 0.42, 0], '#3c2d23');
    // small glowing window in the gable
    b.box(0.08, 0.9, 0.9, [s * (hw + 0.04), wallH + 1.5, 0], GLOW, [0, 0, 0], { glow: 0.7 });
  }
  // thatched roof slabs
  const len = Math.hypot(ridgeH - wallH, hd + 1.15) + 0.15;
  for (const s of [-1, 1]) {
    b.box(w + 0.9, 0.62, len, [0, eaveY + (ridgeH - wallH) * 0.5 - 0.1, s * ((hd + 1.15) / 2)], '#7c6a4f', [s * roofSlope, 0, 0], { r: 0.12, colorTop: '#b09b78' });
  }
  // ridge thatch bundle
  b.box(w + 1.15, 0.6, 0.95, [0, ridgeH + 0.62, 0], '#5b4c38', [0, 0, 0], { r: 0.16, colorTop: '#8d7a5e' });
  for (const s of [-1, 1]) b.box(0.35, 0.9, 1.2, [s * (hw + 0.35), ridgeH + 0.64, 0], '#4f4232', [0, 0, 0], { r: 0.1 });
  // front facade: glowing shoji panels + engawa veranda
  const panels = 4;
  for (let i = 0; i < panels; i++) {
    const cx = -hw + 1.2 + ((w - 2.4) * (i + 0.5)) / panels;
    if (i === 1) {
      // doorway
      b.box(1.5, 2.0, 0.08, [cx, 0.5 + 1.05, hd + 0.03], '#241d18');
      b.box(1.6, 0.45, 0.09, [cx, 2.3, hd + 0.07], '#5d4a36');
      b.box(0.06, 0.4, 0.1, [cx, 2.3, hd + 0.08], '#c9b58e');
      continue;
    }
    b.box((w - 2.4) / panels - 0.35, 1.65, 0.07, [cx, 0.5 + 1.25, hd + 0.035], GLOW, [0, 0, 0], { glow: 0.75 });
    const bars = 5;
    for (let k = 0; k <= bars; k++) {
      b.box(0.05, 1.7, 0.07, [cx - ((w - 2.4) / panels - 0.35) / 2 + (((w - 2.4) / panels - 0.35) * k) / bars, 0.5 + 1.25, hd + 0.07], '#3c2d23');
    }
    b.box((w - 2.4) / panels - 0.3, 0.06, 0.07, [cx, 0.5 + 1.25, hd + 0.075], '#3c2d23');
  }
  // engawa (veranda) deck + posts + lower eave
  b.box(w - 0.8, 0.14, 1.1, [0, 0.5, hd + 0.62], WOOD_L, [0, 0, 0], { colorTop: '#94714f' });
  for (let i = 0; i <= 4; i++) {
    b.box(0.14, 2.0, 0.14, [-hw + 0.6 + ((w - 1.2) * i) / 4, 1.45, hd + 1.12], '#3c2d23');
  }
  b.box(w - 0.4, 0.12, 1.45, [0, 2.62, hd + 0.74], '#7a6a52', [0.4, 0, 0], { colorTop: '#a8957a' });
  return b.build();
}

/** White plaster storehouse (kura) with heavy tiled roof. */
export function kuraGeometry(): THREE.BufferGeometry {
  const b = new VCBuilder();
  const w = 5.4;
  const d = 6.4;
  const h = 5.4;
  b.box(w + 0.4, 1.0, d + 0.4, [0, 0.5, 0], STONE, [0, 0, 0], { r: 0.04, colorTop: STONE_L });
  b.box(w, h, d, [0, 1.0 + h / 2, 0], '#f3efe4', [0, 0, 0], { r: 0.06, colorTop: '#fbf8f0' });
  // dark timber base band
  b.box(w + 0.06, 1.05, d + 0.06, [0, 1.55, 0], '#4b4a48');
  b.box(w + 0.02, 0.25, d + 0.02, [0, 1.0 + h - 0.2, 0], '#4b4a48');
  // heavy door
  b.box(1.5, 2.3, 0.14, [0, 1.0 + 1.2, d / 2 + 0.03], '#3b2e26', [0, 0, 0], { r: 0.03, colorTop: '#57443a' });
  b.box(0.08, 2.3, 0.16, [0, 1.0 + 1.2, d / 2 + 0.06], '#231b17');
  // small deep-set windows (dark shutters) upper floor
  for (const sx of [-1.5, 1.5]) {
    b.box(0.95, 1.0, 0.16, [sx, 4.45, d / 2 + 0.02], '#3a3632', [0, 0, 0], { r: 0.02 });
    b.box(0.7, 0.75, 0.18, [sx, 4.45, d / 2 + 0.03], '#f7efd9', [0, 0, 0], { glow: 0.35 });
  }
  for (const s of [-1, 1]) {
    b.box(0.16, 1.0, 0.95, [s * (w / 2 + 0.02), 4.45, 0], '#3a3632');
  }
  // roof
  gableRoof(b, w, d, 1.0 + h, 2.15, 0.95, [TILE, TILE_L, TILE_D]);
  // decorative ridge ends
  for (const s of [-1, 1]) b.box(0.24, 0.55, 0.9, [s * (w / 2 + 1.08), 1.0 + h + 2.34, 0], TILE_D, [0, 0, 0], { r: 0.06 });
  return b.build();
}

/** Modern rural house with hip-like tiled roof and carport. Faces +Z. */
export function houseGeometry(variant = 0): THREE.BufferGeometry {
  const b = new VCBuilder();
  const w = 8.6 + (variant % 2) * 1.2;
  const d = 7.0;
  const h = 2.9;
  const walls = ['#e9e0cc', '#ded6c4', '#e6d9c4', '#d9d2c2'][variant % 4];
  b.box(w + 0.3, 0.4, d + 0.3, [0, 0.2, 0], STONE, [0, 0, 0], { colorTop: STONE_L });
  b.box(w, h, d, [0, 0.4 + h / 2, 0], walls, [0, 0, 0], { r: 0.04, colorTop: '#f5f0e3' });
  // wood cladding band
  b.box(w + 0.05, 1.0, d + 0.05, [0, 0.4 + 0.55, 0], '#8a6a4a', [0, 0, 0], { colorTop: '#a58260' });
  // windows + sliding doors (glow)
  const n = 3;
  for (let i = 0; i < n; i++) {
    const cx = -w / 2 + (w * (i + 0.5)) / n;
    if (i === 0) {
      // genkan door
      b.box(1.1, 2.05, 0.08, [cx - 0.7, 0.4 + 1.05, d / 2 + 0.03], '#4e3a2c', [0, 0, 0], { colorTop: '#6d5340' });
      b.box(0.9, 0.5, 0.1, [cx - 0.7, 0.4 + 1.65, d / 2 + 0.05], '#2f3d55', [0, 0, 0], { glow: 0.1 });
      b.box(0.7, 1.15, 0.07, [cx + 0.5, 0.4 + 1.35, d / 2 + 0.03], GLOW, [0, 0, 0], { glow: 0.72 });
      b.box(0.05, 1.2, 0.08, [cx + 0.5, 0.4 + 1.35, d / 2 + 0.05], '#4e3a2c');
    } else {
      b.box(w / n - 1.1, 1.3, 0.07, [cx, 0.4 + 1.45, d / 2 + 0.035], GLOW, [0, 0, 0], { glow: 0.75 });
      b.box(0.06, 1.35, 0.08, [cx, 0.4 + 1.45, d / 2 + 0.05], '#4e3a2c');
      b.box(w / n - 1.0, 0.07, 0.1, [cx, 0.4 + 0.82, d / 2 + 0.06], '#4e3a2c');
      b.box(w / n - 1.0, 0.07, 0.1, [cx, 0.4 + 2.08, d / 2 + 0.06], '#4e3a2c');
    }
  }
  // roof
  gableRoof(b, w, d, 0.4 + h, 1.9, 0.75, [TILE, TILE_L, TILE_D]);
  // carport on the side
  if (variant % 2 === 0) {
    const cx = w / 2 + 1.5;
    b.box(0.12, 2.4, 0.12, [cx + 1.2, 1.2, d / 2 - 0.5], WOOD);
    b.box(0.12, 2.4, 0.12, [cx + 1.2, 1.2, -d / 2 + 0.6], WOOD);
    b.box(3.0, 0.1, d, [cx, 2.44, 0], TILE, [0, 0, -0.14], { r: 0.03, colorTop: TILE_L });
  }
  // small entrance canopy
  b.box(1.9, 0.1, 1.1, [-w / 2 + w / (n * 2) - 0.7, 2.5, d / 2 + 0.5], TILE, [0.3, 0, 0], { colorTop: TILE_L });
  return b.build();
}

/** Open tea-house pavilion with benches, lantern and warm light. */
export function teaHouseGeometry(): THREE.BufferGeometry {
  const b = new VCBuilder();
  const w = 5.6;
  const d = 4.2;
  const h = 2.75;
  // raised floor
  b.box(w + 0.4, 0.28, d + 0.4, [0, 0.14, 0], STONE, [0, 0, 0], { colorTop: STONE_L });
  b.box(w, 0.16, d, [0, 0.4, 0], WOOD_L, [0, 0, 0], { colorTop: '#94714f' });
  // posts
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box(0.22, h, 0.22, [sx * (w / 2 - 0.3), 0.48 + h / 2, sz * (d / 2 - 0.3)], '#4a3629', [0, 0, 0], { colorTop: '#66503f' });
    }
  }
  // back wall with warm shoji
  b.box(w - 0.8, 2.0, 0.1, [0, 0.48 + 1.05, -d / 2 + 0.34], PLASH(), [0, 0, 0]);
  for (const sx of [-1.3, 0, 1.3]) {
    b.box(1.05, 1.4, 0.1, [sx, 0.48 + 1.15, -d / 2 + 0.4], GLOW, [0, 0, 0], { glow: 0.72 });
    for (let k = 0; k <= 4; k++) b.box(0.045, 1.44, 0.06, [sx - 0.5 + (k * 1.0) / 4, 0.48 + 1.15, -d / 2 + 0.425], '#3c2d23');
  }
  // side half walls
  for (const sx of [-1, 1]) b.box(0.1, 1.15, d - 1.0, [sx * (w / 2 - 0.3), 0.48 + 0.62, 0], '#5a4332');
  // beams
  b.box(w - 0.2, 0.22, 0.22, [0, 0.48 + h - 0.1, d / 2 - 0.3], '#4a3629');
  b.box(w - 0.2, 0.22, 0.22, [0, 0.48 + h - 0.1, -d / 2 + 0.3], '#4a3629');
  for (const sx of [-1, 1]) b.box(0.2, 0.2, d - 0.5, [sx * (w / 2 - 0.3), 0.48 + h - 0.1, 0], '#4a3629');
  // hip roof: four slabs
  const topY = 0.48 + h + 0.25;
  const rise = 1.55;
  const eave = 0.85;
  const halfW2 = w / 2 + eave;
  const halfD2 = d / 2 + eave;
  const slopeX = Math.atan2(rise, halfW2 * 0.7);
  const slopeZ = Math.atan2(rise, halfD2 * 0.7);
  const lenX = Math.hypot(rise, halfW2 * 0.7) + 0.15;
  const lenZ = Math.hypot(rise, halfD2 * 0.7) + 0.15;
  for (const s of [-1, 1]) {
    b.box(lenX, 0.15, d + eave * 2, [s * (halfW2 * 0.5), topY + rise * 0.5 - 0.05, 0], TILE, [0, 0, -s * slopeX], { r: 0.03, colorTop: TILE_L });
    b.box(w + eave * 2, 0.15, lenZ, [0, topY + rise * 0.5 - 0.05, s * (halfD2 * 0.5)], TILE, [s * slopeZ, 0, 0], { r: 0.03, colorTop: TILE_L });
  }
  b.box(w * 0.42, 0.28, 0.5, [0, topY + rise + 0.1, 0], TILE_D, [0, 0, 0], { r: 0.06 });
  // hanging lanterns
  for (const sx of [-1.6, 1.6]) {
    b.cyl(0.02, 0.02, 0.35, [sx, 0.48 + h - 0.35, d / 2 - 0.34], '#2a2a2e', [0, 0, 0], 5);
    b.cyl(0.16, 0.16, 0.3, [sx, 0.48 + h - 0.62, d / 2 - 0.34], '#ff5f3a', [0, 0, 0], 10, { glow: 1.2 });
    b.cyl(0.13, 0.13, 0.05, [sx, 0.48 + h - 0.45, d / 2 - 0.34], '#22242a', [0, 0, 0], 10);
    b.cyl(0.13, 0.13, 0.05, [sx, 0.48 + h - 0.79, d / 2 - 0.34], '#22242a', [0, 0, 0], 10);
  }
  // counter + low table + cushions
  b.box(2.2, 0.85, 0.7, [0.6, 0.48 + 0.46, -0.8], '#6a4e38', [0, 0, 0], { colorTop: '#8a6a4e' });
  b.box(1.4, 0.1, 0.8, [-1.1, 0.48 + 0.44, 0.5], WOOD_L);
  for (const sx of [-1.5, -0.7]) b.cyl(0.3, 0.32, 0.12, [sx, 0.48 + 0.06, 1.25], '#b0493a', [0, 0, 0], 10);
  void topY;
  return b.build();
}

function PLASH(): string {
  return '#e8dfcc';
}

/** Five-storey pagoda landmark. */
export function pagodaGeometry(): THREE.BufferGeometry {
  const b = new VCBuilder();
  const red = '#bf4a2f';
  const redD = '#96361f';
  const plaster = '#efe7d5';
  const roofC = '#39434e';
  const roofL = '#5a6877';
  const gold = '#d2a84e';
  // stone platform + steps
  b.box(9.4, 1.4, 9.4, [0, 0.7, 0], STONE, [0, 0, 0], { r: 0.06, colorTop: STONE_L });
  b.box(10.2, 0.5, 10.2, [0, 0.25, 0], STONE, [0, 0, 0], { colorTop: STONE_L });
  for (let s = 0; s < 3; s++) b.box(3.2, 0.24, 0.5, [0, 0.3 + s * 0.3, 5.4 - s * 0.35], STONE_L, [0, 0, 0], { colorTop: STONE_L });
  let y = 1.4;
  const tiers = 5;
  for (let t = 0; t < tiers; t++) {
    const w = 5.6 - t * 0.62;
    const hb = [3.0, 2.35, 2.2, 2.05, 1.95][t];
    // balcony/gallery railing around the body base
    b.box(w + 0.9, 0.16, w + 0.9, [0, y + 0.12, 0], redD, [0, 0, 0], { r: 0.03 });
    // body core
    b.box(w - 0.5, hb, w - 0.5, [0, y + hb / 2 + 0.2, 0], plaster, [0, 0, 0], { r: 0.03, colorTop: '#f6f0e2' });
    // vermilion posts at corners + mid
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        b.box(0.3, hb + 0.3, 0.3, [sx * (w / 2 - 0.2), y + hb / 2 + 0.2, sz * (w / 2 - 0.2)], red, [0, 0, 0], { colorTop: redD });
      }
    }
    for (const s of [-1, 1]) {
      b.box(w - 0.3, 0.28, 0.3, [0, y + hb + 0.1, s * (w / 2 - 0.2)], red, [0, 0, 0], { colorTop: redD });
      b.box(0.3, 0.28, w - 0.3, [s * (w / 2 - 0.2), y + hb + 0.1, 0], red, [0, 0, 0], { colorTop: redD });
      b.box(w * 0.36, hb * 0.55, 0.08, [0, y + hb * 0.5 + 0.2, s * (w / 2 - 0.24)], GLOW, [0, 0, 0], { glow: 0.7 });
      for (let k = -2; k <= 2; k++) b.box(0.06, hb * 0.57, 0.1, [k * w * 0.06, y + hb * 0.5 + 0.2, s * (w / 2 - 0.21)], redD);
    }
    // gallery railing posts
    const rw = w + 0.9;
    for (const s of [-1, 1]) {
      b.box(rw, 0.08, 0.08, [0, y + 0.55, s * rw * 0.48], redD);
      b.box(0.08, 0.08, rw, [s * rw * 0.48, y + 0.55, 0], redD);
      for (let k = -2; k <= 2; k++) {
        b.box(0.1, 0.55, 0.1, [k * rw * 0.24, y + 0.32, s * rw * 0.48], redD);
        b.box(0.1, 0.55, 0.1, [s * rw * 0.48, y + 0.32, k * rw * 0.24], redD);
      }
    }
    // wide eave roof: 4 slabs
    const eaveW = w + 2.3 - t * 0.12;
    const rise = 0.72;
    const slope = Math.atan2(rise, eaveW * 0.32);
    const len = Math.hypot(rise, eaveW * 0.32) + 0.12;
    const roofY = y + hb + 0.22;
    for (const s of [-1, 1]) {
      b.box(len, 0.17, eaveW, [s * eaveW * 0.25, roofY + rise * 0.5, 0], roofC, [0, 0, -s * slope], { r: 0.03, colorTop: roofL });
      b.box(eaveW, 0.17, len, [0, roofY + rise * 0.5, s * eaveW * 0.25], roofC, [s * slope, 0, 0], { r: 0.03, colorTop: roofL });
    }
    y = roofY + rise * 0.72;
  }
  // spire (sorin)
  b.cyl(0.28, 0.36, 1.0, [0, y + 0.4, 0], '#3a3f47', [0, 0, 0], 10);
  for (let i = 0; i < 7; i++) {
    const r = 0.72 - i * 0.06;
    b.cyl(r * 0.62, r, 0.16, [0, y + 1.2 + i * 0.55, 0], gold, [0, 0, 0], 10, { colorTop: '#edc873' });
  }
  b.sphere(0.24, [0, y + 5.45, 0], gold, [1, 1.25, 1], { detail: 1 });
  return b.build();
}

/** Small roadside shrine: stone base, wooden sanctuary, mini torii. */
export function shrineGeometry(): THREE.BufferGeometry {
  const b = new VCBuilder();
  b.box(3.2, 0.45, 2.4, [0, 0.225, 0], STONE, [0, 0, 0], { r: 0.04, colorTop: STONE_L });
  b.box(1.9, 1.55, 1.5, [0, 0.45 + 0.78, -0.1], '#5a4030', [0, 0, 0], { r: 0.03, colorTop: '#73543f' });
  // doors + glow
  b.box(0.9, 1.05, 0.08, [0, 1.3, 0.68], '#3a2a20');
  b.box(0.08, 1.05, 0.1, [0, 1.3, 0.7], '#1f1712');
  for (const sx of [-1, 1]) b.box(0.32, 0.62, 0.09, [sx * 1.35, 1.25, -0.1], GLOW, [0, 0, 0], { glow: 0.65 });
  // roof
  const slope = 0.62;
  for (const s of [-1, 1]) {
    b.box(2.9, 0.12, 1.35, [0, 2.42, s * 0.56 - 0.1], TILE, [s * slope, 0, 0], { r: 0.03, colorTop: TILE_L });
  }
  b.box(3.05, 0.2, 0.3, [0, 2.86, -0.1], TILE_D, [0, 0, 0], { r: 0.05 });
  for (const s of [-1, 1]) b.box(0.28, 0.42, 0.46, [s * 1.55, 2.86, -0.1], TILE_D, [0, 0, 0], { r: 0.04 });
  // offering box
  b.box(0.8, 0.55, 0.45, [0, 0.72, 0.86], '#6d513c', [0, 0, 0], { colorTop: '#8a6b50' });
  // mini torii in front
  const red = '#cf4429';
  for (const sx of [-1, 1]) b.cyl(0.08, 0.095, 2.1, [sx * 1.05, 1.05 + 0.45, 1.55], red, [0, 0, sx * 0.03], 8);
  b.box(2.8, 0.16, 0.14, [0, 2.55, 1.55], red);
  b.box(3.1, 0.18, 0.24, [0, 3.0, 1.55], '#26262b', [0, 0, 0], { r: 0.03 });
  b.box(2.85, 0.13, 0.2, [0, 2.85, 1.55], red);
  return b.build();
}

/** Simple wooden bus stop shelter with bench and sign. */
export function busStopGeometry(): THREE.BufferGeometry {
  const b = new VCBuilder();
  b.box(3.2, 0.14, 1.6, [0, 0.07, 0], STONE, [0, 0, 0], { colorTop: STONE_L });
  for (const sx of [-1, 1]) {
    b.box(0.14, 2.3, 0.14, [sx * 1.45, 1.22, 0.6], WOOD, [0, 0, 0], { colorTop: WOOD_L });
    b.box(0.14, 2.5, 0.14, [sx * 1.45, 1.32, -0.6], WOOD, [0, 0, 0], { colorTop: WOOD_L });
  }
  // roof
  b.box(3.5, 0.12, 2.1, [0, 2.52, 0], TILE, [0.16, 0, 0], { r: 0.03, colorTop: TILE_L });
  // back wall
  b.box(3.0, 1.5, 0.07, [0, 1.25, -0.62], '#6b5340', [0, 0, 0], { colorTop: '#8a6e56' });
  // bench
  b.box(2.4, 0.09, 0.45, [0, 0.5, -0.32], WOOD_L, [0, 0, 0], { colorTop: '#9c7a57' });
  for (const sx of [-0.9, 0.9]) b.box(0.12, 0.46, 0.4, [sx, 0.25, -0.32], WOOD);
  // timetable + sign
  b.box(0.5, 0.65, 0.05, [0.8, 1.55, -0.57], '#f1ebdc');
  b.box(0.5, 0.65, 0.05, [0.8, 1.55, -0.6], '#3f5a7a');
  // bus stop pole with round sign
  b.cyl(0.04, 0.05, 2.4, [2.1, 1.2, 0.4], '#d7d4ca', [0, 0, 0], 6);
  b.cyl(0.34, 0.34, 0.06, [2.1, 2.42, 0.4], '#e8e3d4', [Math.PI / 2, 0, 0], 16);
  b.cyl(0.27, 0.27, 0.07, [2.1, 2.42, 0.41], '#3e7fa8', [Math.PI / 2, 0, 0], 16);
  return b.build();
}
