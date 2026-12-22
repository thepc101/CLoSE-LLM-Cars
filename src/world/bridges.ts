import * as THREE from 'three';
import { VCBuilder, type Col } from './vc.ts';
import { HALF_W, type Road } from './road.ts';
import type { Terrain } from './terrain.ts';

const _up = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/** Add a box beam between two world points. */
function beam(b: VCBuilder, a: THREE.Vector3, c: THREE.Vector3, w: number, h: number, color: Col, opts?: { colorTop?: Col; r?: number }): void {
  _d.subVectors(c, a);
  const len = _d.length();
  if (len < 0.03) return;
  _mid.addVectors(a, c).multiplyScalar(0.5);
  _q.setFromUnitVectors(_up, _d.normalize());
  _e.setFromQuaternion(_q);
  b.add(new THREE.BoxGeometry(w, len, h), color, [_mid.x, _mid.y, _mid.z], [_e.x, _e.y, _e.z], [1, 1, 1], opts);
}

function pt(road: Road, s: number, lat: number, up: number, out = new THREE.Vector3()): THREE.Vector3 {
  const f = road.frameAt(s);
  return out.set(f.x + f.nx * lat, f.y + up, f.z + f.nz * lat);
}

function polyY(points: Array<[number, number]>, s: number): number {
  for (let i = 0; i < points.length - 1; i++) {
    const [s0, y0] = points[i];
    const [s1, y1] = points[i + 1];
    if (s >= s0 && s <= s1) {
      const t = (s - s0) / Math.max(1e-4, s1 - s0);
      // smooth interpolation with vertical tangents at local extremes approximated by smoothstep
      const ts = t * t * (3 - 2 * t);
      return y0 + (y1 - y0) * (0.5 * t + 0.5 * ts);
    }
  }
  return points[points.length - 1][1];
}

export interface BridgeRange {
  i0: number;
  i1: number;
  type: number;
}

/** Build the whole structural geometry of a bridge span in world coordinates. */
export function buildBridgeGeometry(road: Road, terrain: Terrain, info: BridgeRange): { geo: THREE.BufferGeometry; s0: number; s1: number } | null {
  const samples = road.samples;
  if (samples.length < 2) return null;
  const i0 = Math.max(0, Math.min(samples.length - 1, info.i0));
  const i1 = Math.max(0, Math.min(samples.length - 1, info.i1));
  const s0 = samples[i0].s;
  const s1 = samples[i1].s;
  const span = s1 - s0;
  if (span < 12) return null;
  const W = HALF_W;
  const b = new VCBuilder();
  const a = new THREE.Vector3();
  const c = new THREE.Vector3();

  const steelDark = '#3b3f46';
  const concrete = '#98948b';
  const concreteL = '#b4afa3';

  const railings = (from: number, to: number, step: number, latOff: number, postH: number, postW: number, color: Col, railColor: Col, railStyle: 'two' | 'three'): void => {
    const n = Math.max(1, Math.round((to - from) / step));
    for (let k = 0; k <= n; k++) {
      const s = from + ((to - from) * k) / n;
      for (const side of [-1, 1]) {
        const p = pt(road, s, side * latOff, postH / 2 - 0.02);
        b.box(postW, postH, postW, [p.x, p.y, p.z], color, [0, 0, 0], { r: 0.012 });
      }
    }
    for (const side of [-1, 1]) {
      const segs = Math.max(2, Math.round((to - from) / 4));
      for (let k = 0; k < segs; k++) {
        const sa = from + ((to - from) * k) / segs;
        const sb = from + ((to - from) * (k + 1)) / segs;
        pt(road, sa, side * latOff, postH, a);
        pt(road, sb, side * latOff, postH, c);
        beam(b, a, c, 0.085, 0.075, railColor);
        pt(road, sa, side * latOff, postH * 0.62, a);
        pt(road, sb, side * latOff, postH * 0.62, c);
        beam(b, a, c, 0.055, 0.055, railColor);
        if (railStyle === 'three') {
          pt(road, sa, side * latOff, postH * 0.3, a);
          pt(road, sb, side * latOff, postH * 0.3, c);
          beam(b, a, c, 0.05, 0.05, railColor);
        }
      }
    }
  };

  if (info.type === 1) {
    // ── suspension bridge ────────────────────────────────────────────────
    const tower = '#c14e32';
    const towerD = '#9a3b25';
    const cable = '#2f3338';
    const sT1 = s0 + span * 0.26;
    const sT2 = s0 + span * 0.74;
    const lat = W + 0.62;
    const topUp = 9.4;
    // towers
    for (const sT of [sT1, sT2]) {
      for (const side of [-1, 1]) {
        pt(road, sT, side * lat, 0, a);
        // base block
        b.box(0.95, 1.6, 0.95, [a.x, a.y - 0.55, a.z], concrete, [0, 0, 0], { r: 0.05, colorTop: concreteL });
        // two columns (slightly inward leaning near the top)
        const colH = topUp + 0.9;
        pt(road, sT, side * lat, -0.4 + colH / 2, a);
        b.box(0.46, colH, 0.52, [a.x, a.y, a.z], tower, [0, 0, 0], { r: 0.06, colorTop: towerD });
        // column top cap
        pt(road, sT, side * lat, topUp + 0.55, a);
        b.box(0.62, 0.28, 0.66, [a.x, a.y, a.z], towerD, [0, 0, 0], { r: 0.05 });
      }
      // portal cross beams
      for (const up of [topUp, topUp - 2.9, 3.2]) {
        pt(road, sT, -lat, up, a);
        pt(road, sT, lat, up, c);
        beam(b, a, c, 0.34, 0.4, up > 6 ? tower : towerD);
      }
      // diagonal braces on the portal
      pt(road, sT, -lat, 3.2, a);
      pt(road, sT, lat, topUp - 2.9, c);
      beam(b, a, c, 0.16, 0.2, towerD);
      pt(road, sT, lat, 3.2, a);
      pt(road, sT, -lat, topUp - 2.9, c);
      beam(b, a, c, 0.16, 0.2, towerD);
    }
    // main cables + suspenders + deck girders per side
    for (const side of [-1, 1]) {
      const sA = s0 + 1.5;
      const sB = s1 - 1.5;
      const anchors: Array<[number, number]> = [
        [sA, 0.6],
        [s0 + span * 0.1, 2.1],
        [sT1, topUp + 0.35],
        [sT1 + span * 0.1, 4.7],
        [sT1 + span * 0.24, 2.6],
        [sT2 - span * 0.24, 2.6],
        [sT2 - span * 0.1, 4.7],
        [sT2, topUp + 0.35],
        [s1 - span * 0.1, 2.1],
        [sB, 0.6],
      ];
      // sample smooth cable
      let prev: THREE.Vector3 | null = null;
      const steps = 44;
      for (let k = 0; k <= steps; k++) {
        const s = sA + ((sB - sA) * k) / steps;
        const y = polyY(anchors, s);
        const p = pt(road, s, side * lat, y);
        if (prev) beam(b, prev, p, 0.13, 0.13, cable);
        prev = p.clone();
      }
      // suspenders
      const nSusp = Math.round(span / 5.2);
      for (let k = 1; k < nSusp; k++) {
        const s = s0 + (span * k) / nSusp;
        if (Math.abs(s - sT1) < 1.2 || Math.abs(s - sT2) < 1.2) continue;
        const y = polyY(anchors, s);
        if (y < 0.9) continue;
        pt(road, s, side * lat, y, a);
        pt(road, s, side * lat, 0.92, c);
        beam(b, a, c, 0.04, 0.04, cable);
      }
      // side girder under the deck edge
      const segs = Math.round(span / 4);
      for (let k = 0; k < segs; k++) {
        const sa = s0 + (span * k) / segs;
        const sb = s0 + (span * (k + 1)) / segs;
        pt(road, sa, side * (W + 0.32), -0.12, a);
        pt(road, sb, side * (W + 0.32), -0.12, c);
        beam(b, a, c, 0.22, 0.42, towerD);
        // deck edge kerb
        pt(road, sa, side * (W + 0.36), 0.11, a);
        pt(road, sb, side * (W + 0.36), 0.11, c);
        beam(b, a, c, 0.18, 0.2, steelDark);
      }
      // anchors into abutments
      pt(road, sA, side * lat, 0.7, a);
      b.box(1.1, 1.4, 1.5, [a.x, a.y - 0.55, a.z], concrete, [0, 0, 0], { r: 0.05, colorTop: concreteL });
    }
    // railings
    railings(s0 + 1.2, s1 - 1.2, 4.2, W + 0.36, 1.1, 0.075, towerD, steelDark, 'three');
    // abutments
    for (const sA of [s0 + 0.4, s1 - 0.4]) {
      pt(road, sA, 0, -2.2, a);
      const f = road.frameAt(sA);
      b.box((W + 1.4) * 2, 4.4, 2.0, [a.x, a.y, a.z], concrete, [0, Math.atan2(f.tx, f.tz), 0], { r: 0.08, colorTop: concreteL });
    }
  } else if (info.type === 2 || info.type === 4 || info.type === 3 - 2) {
    // trestle (2) and low timber beam (4) bridges
    const heavy = info.type === 2;
    const timber = '#8a6647';
    const timberL = '#a37c55';
    const timberD = '#6c5039';
    const bentStep = heavy ? 7.0 : 4.6;
    const nb = Math.max(2, Math.floor((span - 4) / bentStep));
    for (let k = 0; k <= nb; k++) {
      const s = s0 + 2.5 + ((span - 5) * k) / nb;
      const f = road.frameAt(s);
      const deckY = f.y;
      // legs
      const legData: Array<{ top: THREE.Vector3; bot: THREE.Vector3; h: number }> = [];
      for (const side of [-1, 1]) {
        const topLat = side * (W + 0.25);
        const botLat = side * (W + (heavy ? 0.85 : 0.4));
        const bx = f.x + f.nx * botLat;
        const bz = f.z + f.nz * botLat;
        const gy = Math.min(terrain.rawHeight(bx, bz), deckY - 1.0);
        const top = new THREE.Vector3(f.x + f.nx * topLat, deckY - 0.36, f.z + f.nz * topLat);
        const bot = new THREE.Vector3(bx, Math.max(gy - 0.8, deckY - 42), bz);
        legData.push({ top, bot, h: top.y - bot.y });
        beam(b, bot, top, 0.3, 0.3, timber, { colorTop: timberL });
        // foot block
        b.box(0.7, 0.5, 0.7, [bot.x, bot.y + 0.1, bot.z], concrete, [0, 0, 0], { r: 0.04 });
      }
      // cap beam across the legs
      const capL = pt(road, s, -(W + 0.95), -0.32);
      const capR = pt(road, s, W + 0.95, -0.32);
      beam(b, capL, capR, 0.34, 0.36, timberD);
      // braces between legs at fractions of height
      const fracs = heavy ? [0.3, 0.62] : [0.45];
      const lerpLeg = (side: 0 | 1, t: number, out: THREE.Vector3): THREE.Vector3 => {
        const l = legData[side];
        return out.copy(l.bot).lerp(l.top, t);
      };
      const p0 = new THREE.Vector3();
      const p1 = new THREE.Vector3();
      for (const t of fracs) {
        lerpLeg(0, t, p0);
        lerpLeg(1, t, p1);
        beam(b, p0, p1, 0.18, 0.2, timberL);
      }
      if (heavy && legData[0].h > 6) {
        // X braces between the two brace levels
        lerpLeg(0, fracs[0], p0);
        lerpLeg(1, fracs[1], p1);
        beam(b, p0, p1, 0.14, 0.16, timberD);
        lerpLeg(1, fracs[0], p0);
        lerpLeg(0, fracs[1], p1);
        beam(b, p0, p1, 0.14, 0.16, timberD);
      }
      void capL;
    }
    // longitudinal stringers under the deck (both sides + centre)
    const segs = Math.round(span / 4);
    for (const latOff of [-(W - 0.25), W - 0.25, 0]) {
      for (let k = 0; k < segs; k++) {
        const sa = s0 + 1.5 + ((span - 3) * k) / segs;
        const sb = s0 + 1.5 + ((span - 3) * (k + 1)) / segs;
        pt(road, sa, latOff, -0.36, a);
        pt(road, sb, latOff, -0.36, c);
        beam(b, a, c, 0.26, 0.3, latOff === 0 ? timber : timberL);
      }
    }
    // side skirt boards along the deck edges
    for (const side of [-1, 1]) {
      for (let k = 0; k < segs; k++) {
        const sa = s0 + 0.8 + ((span - 1.6) * k) / segs;
        const sb = s0 + 0.8 + ((span - 1.6) * (k + 1)) / segs;
        pt(road, sa, side * (W + 0.3), 0.02, a);
        pt(road, sb, side * (W + 0.3), 0.02, c);
        beam(b, a, c, 0.14, 0.34, timberD);
      }
    }
    railings(s0 + 1.0, s1 - 1.0, heavy ? 3.4 : 2.8, W + 0.34, 1.12, 0.11, timberD, timber, heavy ? 'two' : 'three');
    // stone abutments
    for (const sA of [s0 + 0.4, s1 - 0.4]) {
      pt(road, sA, 0, -2.0, a);
      const f = road.frameAt(sA);
      b.box((W + 1.1) * 2, 3.6, 1.8, [a.x, a.y, a.z], concrete, [0, Math.atan2(f.tx, f.tz), 0], { r: 0.07, colorTop: concreteL });
    }
  } else {
    // ── stone arch bridge (local frame, straight chord) ─────────────────
    const fMid = road.frameAt((s0 + s1) / 2);
    const yaw = Math.atan2(fMid.tx, fMid.tz);
    const baseY = fMid.y;
    // deepest terrain below the span
    let minRel = 0;
    for (let s = s0; s <= s1; s += 4) {
      for (const latOff of [0, W + 0.3]) {
        const p = pt(road, s, latOff, 0);
        const rel = terrain.rawHeight(p.x, p.z) - baseY;
        if (rel < minRel) minRel = rel;
      }
    }
    minRel = Math.max(minRel, -34);
    const loc = new VCBuilder();
    const nArch = Math.max(1, Math.min(3, Math.round(span / 26)));
    const bay = span / nArch;
    const r = bay * 0.36;
    const springY = -0.55 - r;
    const outerBottom = minRel - 2.5 - (nArch > 1 ? 1.5 : 0);
    const holeBottom = Math.max(minRel - 0.5, springY - r - 4);
    const shape = new THREE.Shape();
    shape.moveTo(-span / 2, outerBottom);
    shape.lineTo(span / 2, outerBottom);
    shape.lineTo(span / 2, 0.12);
    shape.lineTo(-span / 2, 0.12);
    shape.closePath();
    for (let k = 0; k < nArch; k++) {
      const cx = -span / 2 + bay * (k + 0.5);
      const hole = new THREE.Path();
      hole.moveTo(cx - r, holeBottom);
      hole.lineTo(cx + r, holeBottom);
      hole.lineTo(cx + r, springY);
      hole.absarc(cx, springY, r, 0, Math.PI, false);
      hole.lineTo(cx - r, holeBottom);
      hole.closePath();
      shape.holes.push(hole);
    }
    const wallMat = (thickX: number, xOff: number): void => {
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: false, curveSegments: 14, steps: 1 });
      // shape x -> local Z, extrude z -> local X
      g.rotateY(Math.PI / 2);
      // after rotate: (x=extrudeZ, y, z=shapeX)
      g.translate(-0.3 + xOff, 0, 0);
      void thickX;
      loc.add(g, '#928d83', [0, 0, 0], [0, 0, 0], [1, 1, 1], { colorTop: '#b7b1a5' });
    };
    wallMat(0.6, W + 0.24);
    wallMat(0.6, -(W + 0.24));
    // inner filled spandrel core so you can't see through between walls
    loc.box(W * 2, 0.5, span - 0.4, [0, -0.06, 0], '#8c877d');
    // voussoir rings (lighter stone band around each arch)
    for (let k = 0; k < nArch; k++) {
      const cx = -span / 2 + bay * (k + 0.5);
      const N = 14;
      for (let i = 0; i <= N; i++) {
        const a0 = (i / N) * Math.PI;
        const a1 = ((i + 1) / N) * Math.PI;
        const rIn = r;
        const rOut = r + 0.55;
        const p0 = new THREE.Vector3(0, springY + Math.sin(a0) * rOut, cx + Math.cos(a0) * rOut);
        const p1 = new THREE.Vector3(0, springY + Math.sin(a1) * rOut, cx + Math.cos(a1) * rOut);
        for (const sx of [-1, 1]) {
          const q0 = p0.clone();
          const q1 = p1.clone();
          q0.x = sx * (W + 0.56);
          q1.x = sx * (W + 0.56);
          beam(loc, q0, q1, 0.22, 0.5, '#b5afa2');
        }
        void rIn;
      }
    }
    // piers reaching down below
    for (let k = 0; k <= nArch; k++) {
      const z = -span / 2 + bay * k + (k === 0 ? 0.35 : k === nArch ? -0.35 : 0);
      const pw = k === 0 || k === nArch ? 1.2 : bay - 2 * r - 0.4;
      if (pw <= 0.05) continue;
      const hh = 0.12 - outerBottom;
      loc.box((W + 0.55) * 2, hh, pw, [0, outerBottom + hh / 2, z], '#89847a', [0, 0, 0], { colorTop: '#a39d91' });
    }
    // parapets + coping stones
    const pSegs = Math.max(4, Math.round(span / 4));
    for (const sx of [-1, 1]) {
      for (let k = 0; k < pSegs; k++) {
        const z0 = -span / 2 + (span * k) / pSegs;
        const zl = span / pSegs;
        loc.box(0.34, 0.78, zl + 0.03, [sx * (W + 0.26), 0.5, z0 + zl / 2], '#9c978c', [0, 0, 0], { colorTop: '#b9b3a6' });
        loc.box(0.48, 0.12, zl + 0.04, [sx * (W + 0.26), 0.95, z0 + zl / 2], '#c3bdb0', [0, 0, 0], { r: 0.03 });
      }
      // end newel posts
      for (const zz of [-span / 2 + 0.25, span / 2 - 0.25]) {
        loc.box(0.55, 1.25, 0.55, [sx * (W + 0.26), 0.6, zz], '#a29c90', [0, 0, 0], { r: 0.04, colorTop: '#c1bbae' });
        loc.sphere(0.22, [sx * (W + 0.26), 1.34, zz], '#b7b1a4', [1, 0.8, 1], { detail: 0 });
      }
    }
    // merge local into world
    const midX = fMid.x;
    const midZ = fMid.z;
    b.merge(loc, [midX, baseY, midZ], [0, yaw, 0]);
  }
  return { geo: b.build(), s0, s1 };
}
