import { Rng, hashString, makeSimplex2, type Noise2D } from '../core/rng.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { Terrain, type RoadField, type RoadHit } from './terrain.ts';
import {
  BIOMES,
  pickTheme,
  pickLandmark,
  pickWeather,
  regionName,
  type BiomeDef,
  type Region,
  type ThemeId,
} from './biomes.ts';

export const DS = 4; // metres between road samples
export const HALF_W = 3.7; // half width of the carriageway
export const SHOULDER_W = 0.75;

export interface RoadSample {
  i: number;
  s: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  k: number;
  grade: number;
  /** 0 asphalt, 1 gravel, 2 timber deck */
  surf: number;
  /** 0..1 carving suppression factor near bridges (1 = no carving) */
  bridge: number;
  /** 0 none, 1 suspension, 2 trestle, 3 stone arch, 4 timber beam */
  bridgeType: number;
  bridgeId: number;
  /** 0..1 position along the bridge span */
  bridgeU: number;
  region: number;
  halfW: number;
}

export interface RoadFrame {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  k: number;
  grade: number;
  surf: number;
  bridge: number;
  bridgeType: number;
  bridgeId: number;
  bridgeU: number;
  region: number;
  s: number;
}

interface Maneuver {
  kind: string;
  length: number;
  angle: number;
  ramp: number;
  done: number;
}

export interface RoadOptions {
  startX?: number;
  startZ?: number;
  /** scales curve angles (gentle < 1 < winding) */
  curvature?: number;
  /** extra hairpin probability weight */
  hairpinBias?: number;
}

const CELL = 24;

function cellKey(cx: number, cz: number): number {
  return (cx + 32768) * 65536 + (cz + 32768);
}

/**
 * Procedural road: an endless ribbon of two-lane road, gravel trails and bridges
 * winding through the terrain. Samples are generated lazily ahead of the player.
 */
export class Road implements RoadField {
  readonly terrain: Terrain;
  readonly seed: string;
  readonly samples: RoadSample[] = [];
  readonly regions: Region[] = [];
  /** surface type per region */
  readonly regionSurf: number[] = [];

  private rng: Rng;
  private noiseA: Noise2D;
  private noiseB: Noise2D;

  // generation state
  private theta = 0;
  private curX = 0;
  private curZ = 0;
  private curY = 0;
  private rawF = 0;
  private maneuver: Maneuver | null = null;
  private pending: Maneuver[] = [];
  private bridgeLeft = 0;
  private bridgeLen = 0;
  private bridgeHoldY = 0;
  private bridgeGrade = 0;
  private bridgeType = 0;
  private bridgeId = 0;
  private bridgeCooldown = 0;
  private nextBridgeId = 1;
  private curRegion = -1;
  private regionEndS = 0;
  private bridgeStartI = 0;
  /** sample index ranges of completed bridge spans, keyed by bridgeId */
  readonly bridgeRanges = new Map<number, { i0: number; i1: number; type: number }>();

  private cells = new Map<number, number[]>();
  private hitCache: RoadHit | null = null;

  readonly startX: number;
  readonly startZ: number;
  readonly startY: number;

  private curvScale: number;
  private hairpinBias: number;

  constructor(terrain: Terrain, seed: string, opts: RoadOptions = {}) {
    this.terrain = terrain;
    this.seed = seed;
    this.curvScale = opts.curvature ?? 1;
    this.hairpinBias = opts.hairpinBias ?? 0;
    this.rng = new Rng(hashString(seed) ^ 0x5a17c0de);
    this.noiseA = makeSimplex2(hashString(seed) ^ 0x1111aaaa);
    this.noiseB = makeSimplex2(hashString(seed) ^ 0x2222bbbb);

    const startX = opts.startX;
    const startZ = opts.startZ;
    const st = startX !== undefined && startZ !== undefined ? { x: startX, z: startZ } : chooseStart(terrain, this.rng);
    this.startX = st.x;
    this.startZ = st.z;
    this.curX = st.x;
    this.curZ = st.z;

    // choose an initial heading with a nice open outlook
    this.theta = chooseHeading(terrain, this.curX, this.curZ, this.rng);
    this.rawF = terrain.rawHeight(this.curX, this.curZ);
    this.curY = Math.max(this.rawF, 2.8);
    this.startY = this.curY;

    terrain.road = this;
    this.ensure(700);
  }

  get lengthS(): number {
    return this.samples.length * DS;
  }

  /** Generate samples until the road extends to at least sMax metres. */
  ensure(sMax: number): void {
    while (this.samples.length * DS < sMax) this.generateOne();
  }

  private generateOne(): void {
    const i = this.samples.length;
    const s = i * DS;

    // ── curvature ──────────────────────────────────────────────────────────
    if (!this.maneuver || this.maneuver.done >= this.maneuver.length) {
      const next = this.pending.shift() ?? this.planManeuver(s);
      this.maneuver = next;
    }
    const m = this.maneuver;
    let k = 0;
    if (m.length > 1) {
      const u = clamp(m.done / m.length, 0, 1);
      const a = m.ramp;
      const shape = smoothstep(0, a, u) - smoothstep(1 - a, 1, u);
      const kPeak = m.angle / (m.length * (1 - a));
      k = kPeak * shape;
      // gentle natural waviness so straights are never dead straight
      k += this.noiseA(s * 0.006, 3.7) * 0.0022;
    }
    m.done += DS;

    // integrate position (midpoint rule for stability)
    const thetaMid = this.theta + k * DS * 0.5;
    this.theta += k * DS;
    const sinT = Math.sin(thetaMid);
    const cosT = Math.cos(thetaMid);
    const px = this.curX + sinT * DS;
    const pz = this.curZ + cosT * DS;

    // ── elevation ──────────────────────────────────────────────────────────
    const raw = this.terrain.rawHeight(px, pz);
    this.rawF += (raw - this.rawF) * 0.075;
    let y: number;
    let bridgeFac = 0;
    let bridgeType = 0;
    let bridgeU = 0;
    let bridgeId = 0;
    let surf = this.surfForRegion(this.curRegion, s);

    if (this.bridgeLeft > 0) {
      // in a bridge span: hold elevation with a tiny grade
      const u = 1 - this.bridgeLeft / this.bridgeLen;
      y = this.bridgeHoldY + this.bridgeGrade * (this.bridgeLen * u);
      bridgeU = clamp(u, 0, 1);
      bridgeId = this.bridgeId;
      bridgeType = this.bridgeType;
      const edge = Math.min(u * this.bridgeLen, (1 - u) * this.bridgeLen);
      bridgeFac = smoothstep(0, 10, edge);
      this.bridgeLeft -= DS;
      if (this.bridgeLeft <= 0) {
        this.bridgeLeft = 0;
        this.bridgeCooldown = 110;
        this.bridgeRanges.set(this.bridgeId, { i0: this.bridgeStartI, i1: i + 1, type: this.bridgeType });
      }
    } else {
      const target = Math.max(this.rawF, 2.7);
      const maxStep = 0.092 * DS;
      const dy = clamp((target - this.curY) * 0.2, -maxStep, maxStep);
      y = Math.max(this.curY + dy, 2.45);
      this.bridgeCooldown -= DS;

      // start a bridge span? check terrain ahead along the current heading
      if (s > 200 && this.bridgeCooldown <= 0) {
        const lookA = this.terrain.rawHeight(px + sinT * 56, pz + cosT * 56);
        const lookB = this.terrain.rawHeight(px + sinT * 110, pz + cosT * 110);
        const drop = y - Math.min(lookA, lookB);
        const water = lookA < -1.5 || lookB < -1.5;
        const def = BIOMES[this.regionBiome(this.curRegion)];
        const wantRandom = this.rng.float() < def.bridgeChance * 0.085 && drop > 2.2;
        if ((drop > 8.5 || (water && drop > 5.2) || wantRandom) && Math.abs(k) < 0.022) {
          const len = Math.round((58 + this.rng.float() * 96) / DS) * DS;
          this.bridgeLeft = len;
          this.bridgeLen = len;
          this.bridgeHoldY = y;
          this.bridgeGrade = this.rng.range(-0.012, 0.012);
          this.bridgeId = this.nextBridgeId++;
          this.bridgeStartI = i;
          this.bridgeType = this.chooseBridgeType(def, len);
          bridgeFac = 0; // first sample at abutment
        }
      }
    }

    // ── region ─────────────────────────────────────────────────────────────
    if (this.curRegion < 0 || s >= this.regionEndS) {
      this.startRegion(s, px, pz, this.theta);
      if (this.bridgeLeft <= 0) surf = this.surfForRegion(this.curRegion, s);
    }

    const sample: RoadSample = {
      i,
      s,
      x: px,
      y,
      z: pz,
      tx: sinT,
      tz: cosT,
      nx: cosT,
      nz: -sinT,
      k,
      grade: 0,
      surf,
      bridge: bridgeFac,
      bridgeType,
      bridgeId,
      bridgeU,
      region: this.curRegion,
      halfW: HALF_W,
    };
    if (i > 0) sample.grade = (y - this.samples[i - 1].y) / DS;
    this.samples.push(sample);

    // spatial hash
    const key = cellKey(Math.floor(px / CELL), Math.floor(pz / CELL));
    let arr = this.cells.get(key);
    if (!arr) {
      arr = [];
      this.cells.set(key, arr);
    }
    arr.push(i);

    this.curX = px;
    this.curZ = pz;
    this.curY = y;
  }

  private regionBiome(idx: number): ThemeId {
    return this.regions[Math.max(0, idx)]?.biome ?? 'sakura';
  }

  private surfForRegion(regionIdx: number, s: number): number {
    const def = BIOMES[this.regionBiome(regionIdx)];
    if (def.surface === 0) return 0;
    if (def.surface === 1) return 1;
    // mixed: alternate paved / gravel chunks
    return Math.floor(s / 260) % 2 === 0 ? 0 : 1;
  }

  private chooseBridgeType(def: BiomeDef, len: number): number {
    const r = this.rng.float();
    if (len > 118) {
      if (def.id === 'village' || def.id === 'farm') return r < 0.5 ? 3 : 1;
      return r < 0.62 ? 1 : 2;
    }
    if (len > 82) {
      if (def.id === 'mountain' || def.id === 'cedar' || def.id === 'snow' || def.id === 'highland') return r < 0.6 ? 2 : 1;
      return r < 0.45 ? 1 : r < 0.8 ? 2 : 3;
    }
    if (def.id === 'coast') return r < 0.4 ? 4 : r < 0.72 ? 2 : 3;
    return r < 0.38 ? 3 : r < 0.72 ? 4 : 2;
  }

  private planManeuver(s: number): Maneuver {
    const biome = this.regionBiome(this.curRegion);
    const def = BIOMES[biome];
    const rng = this.rng;
    const w = def.curve;
    // pull toward straighter lines inside settlements
    const ww = [w[0], w[1], w[2], w[3] * (1 + this.hairpinBias * 1.6) + this.hairpinBias * 0.08, w[4]];
    const total = ww[0] + ww[1] + ww[2] + ww[3] + ww[4];
    let r = rng.float() * total;
    let kind = 0;
    for (let j = 0; j < 5; j++) {
      r -= ww[j];
      if (r <= 0) {
        kind = j;
        break;
      }
    }
    const sign = rng.sign();
    const cs = this.curvScale;
    switch (kind) {
      case 0: {
        const len = rng.range(36, 120);
        return { kind: 'straight', length: len, angle: 0, ramp: 0.35, done: 0 };
      }
      case 1: {
        const len = rng.range(80, 190);
        const ang = rng.range(22, 68) * (Math.PI / 180) * sign * cs;
        return { kind: 'sweeper', length: len, angle: ang, ramp: 0.42, done: 0 };
      }
      case 2: {
        const len = rng.range(34, 72);
        const ang = rng.range(42, 105) * (Math.PI / 180) * sign * cs;
        return { kind: 'curve', length: len, angle: ang, ramp: 0.34, done: 0 };
      }
      case 3: {
        // hairpin: keep radius drivable (≥ 13 m)
        const angDeg = rng.range(128, 172);
        const ang = angDeg * (Math.PI / 180) * sign * Math.min(1, cs + 0.05);
        const rMin = rng.range(13, 19);
        const len = Math.max(38, (rMin * Math.abs(ang)) / 0.7);
        return { kind: 'hairpin', length: len, angle: ang, ramp: 0.3, done: 0 };
      }
      default: {
        // esses: queue a second opposite curve (after a short straight)
        const ang1 = rng.range(35, 62) * (Math.PI / 180) * sign * cs;
        const len1 = rng.range(34, 52);
        const ang2 = rng.range(35, 62) * (Math.PI / 180) * -sign * cs;
        const len2 = rng.range(34, 52);
        this.pending.push({ kind: 'curve', length: len2, angle: ang2, ramp: 0.34, done: 0 });
        // a tiny breather between the two curves
        this.pending.push({ kind: 'straight', length: rng.range(10, 22), angle: 0, ramp: 0.3, done: 0 });
        this.pending.reverse();
        return { kind: 'curve', length: len1, angle: ang1, ramp: 0.34, done: 0 };
      }
    }
  }

  private startRegion(s: number, px: number, pz: number, theta: number): void {
    const terrain = this.terrain;
    const rng = new Rng(hashString(this.seed) ^ ((this.regions.length + 1) * 0x9e3779b1));
    const height = terrain.rawHeight(px, pz);
    let maxNear = height;
    let waterNear = false;
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2 + theta;
      for (const dist of [150, 320]) {
        const h = terrain.rawHeight(px + Math.sin(ang) * dist, pz + Math.cos(ang) * dist);
        if (h > maxNear) maxNear = h;
        if (h < 0.4) waterNear = true;
      }
    }
    const prev = this.curRegion >= 0 ? this.regions[this.curRegion].biome : null;
    const prev2 = this.curRegion >= 1 ? this.regions[this.curRegion - 1].biome : null;
    let biome = pickTheme({
      height,
      maxNearHeight: maxNear,
      waterNear,
      moisture: terrain.moisture(px, pz),
      snowLine: terrain.snowLine,
      prev,
      prev2,
      s,
      rng,
    });
    if (this.curRegion < 0) biome = 'sakura';
    const def = BIOMES[biome];
    let length = rng.range(300, 560);
    if (biome === 'village') length = rng.range(250, 380);
    if (biome === 'mountain') length = rng.range(360, 600);
    const index = this.regions.length;
    const allowLandmark = index === 0 ? true : rng.float() < (biome === 'village' || biome === 'sakura' ? 0.7 : 0.5);
    let landmark = pickLandmark(biome, rng, allowLandmark);
    if (index === 0 && !landmark) landmark = rng.float() < 0.5 ? 'torii-path' : 'tea-house';
    const weather = pickWeather(def, rng, height, terrain.snowLine);
    const region: Region = {
      index,
      biome,
      name: def.label,
      kana: def.jp,
      startS: s,
      endS: s + length,
      weather,
      landmark,
      seed: rng.int(0, 0x7fffffff),
      surface: 0,
    };
    this.regions.push(region);
    this.regionSurf.push(def.surface);
    this.curRegion = index;
    this.regionEndS = s + length;
  }

  /** Region index covering arc length s (clamped). */
  regionAt(s: number): Region {
    const regs = this.regions;
    if (regs.length === 0) throw new Error('road not initialised');
    if (s < regs[0].startS) return regs[0];
    let lo = 0;
    let hi = regs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (regs[mid].startS <= s) lo = mid;
      else hi = mid - 1;
    }
    return regs[lo];
  }

  // ── queries ────────────────────────────────────────────────────────────────

  private makeHit(i: number, x: number, z: number): RoadHit {
    const sm = this.samples;
    let a = sm[i];
    // project onto the segment that contains the point so height is continuous across sample boundaries
    const alongA = (x - a.x) * a.tx + (z - a.z) * a.tz;
    let seg = i;
    if (alongA < 0 && i > 0) seg = i - 1;
    a = sm[seg];
    const b = sm[Math.min(seg + 1, sm.length - 1)];
    const sdx = b.x - a.x;
    const sdz = b.z - a.z;
    const slen2 = sdx * sdx + sdz * sdz;
    const t = slen2 > 1e-6 ? clamp(((x - a.x) * sdx + (z - a.z) * sdz) / slen2, 0, 1) : 0;
    const bx = a.x + sdx * t;
    const by = a.y + (b.y - a.y) * t;
    const bz = a.z + sdz * t;
    let btx = a.tx + (b.tx - a.tx) * t;
    let btz = a.tz + (b.tz - a.tz) * t;
    const tl = Math.hypot(btx, btz) || 1;
    btx /= tl;
    btz /= tl;
    const bnx = btz;
    const bnz = -btx;
    let bsurf = t > 0.5 ? b.surf : a.surf;
    let bbridge = Math.max(a.bridge, b.bridge);
    let btype = a.bridgeType;
    let bid = a.bridgeId;
    let bu = a.bridgeU;
    let bhalfW = t > 0.5 ? b.halfW : a.halfW;
    if (a.bridgeId === b.bridgeId) {
      bu = a.bridgeU + (b.bridgeU - a.bridgeU) * t;
    } else {
      // crossing an abutment: take the value from the side we are on
      if (t > 0.5) {
        btype = b.bridgeType;
        bid = b.bridgeId;
        bu = b.bridgeU;
        bbridge = b.bridge;
      } else {
        bbridge = a.bridge;
      }
    }
    void bsurf;
    const lateral = (x - bx) * bnx + (z - bz) * bnz;
    let hit = this.hitCache;
    if (!hit) {
      hit = { index: 0, y: 0, dist: 0, lateral: 0, bridge: 0, surf: 0 };
      this.hitCache = hit;
    }
    hit.index = seg;
    hit.y = by;
    hit.dist = Math.abs(lateral);
    hit.lateral = lateral;
    hit.bridge = bbridge;
    hit.surf = bsurf;
    // extra fields (not in interface, handy for callers who know the concrete type)
    const hx = hit as RoadHit & {
      tx: number;
      tz: number;
      nx: number;
      nz: number;
      cx: number;
      cz: number;
      bridgeType: number;
      bridgeId: number;
      bridgeU: number;
      halfW: number;
      grade: number;
    };
    hx.tx = btx;
    hx.tz = btz;
    hx.nx = bnx;
    hx.nz = bnz;
    hx.bridgeType = btype;
    hx.bridgeId = bid;
    hx.bridgeU = bu;
    hx.halfW = bhalfW;
    hx.grade = a.grade;
    return hit;
  }

  nearest(x: number, z: number, maxDist: number): RoadHit | null {
    if (this.samples.length === 0) return null;
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const rad = Math.ceil(maxDist / CELL);
    let best = -1;
    let bestD = (maxDist + DS) * (maxDist + DS);
    for (let dz = -rad; dz <= rad; dz++) {
      for (let dx = -rad; dx <= rad; dx++) {
        const arr = this.cells.get(cellKey(cx + dx, cz + dz));
        if (!arr) continue;
        for (let k = 0; k < arr.length; k++) {
          const i = arr[k];
          const s = this.samples[i];
          const ddx = x - s.x;
          const ddz = z - s.z;
          const d2 = ddx * ddx + ddz * ddz;
          if (d2 < bestD) {
            bestD = d2;
            best = i;
          }
        }
      }
    }
    if (best < 0) return null;
    const hit = this.makeHit(best, x, z);
    if (hit.dist > maxDist) return null;
    return hit;
  }

  collectRect(minX: number, minZ: number, maxX: number, maxZ: number): number[] {
    const out: number[] = [];
    const cx0 = Math.floor(minX / CELL);
    const cx1 = Math.floor(maxX / CELL);
    const cz0 = Math.floor(minZ / CELL);
    const cz1 = Math.floor(maxZ / CELL);
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const arr = this.cells.get(cellKey(cx, cz));
        if (!arr) continue;
        for (let k = 0; k < arr.length; k++) out.push(arr[k]);
      }
    }
    return out;
  }

  nearestAmong(indices: number[], x: number, z: number, maxDist: number): RoadHit | null {
    const sm = this.samples;
    let best = -1;
    let bestD = (maxDist + DS) * (maxDist + DS);
    const lim = maxDist * maxDist + DS * 2 * maxDist;
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k];
      const s = sm[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD) {
        bestD = d2;
        best = i;
      }
    }
    if (best < 0) return null;
    // early reject far candidates (avoid trig on misses)
    if (bestD > lim * 1.6) return null;
    const hit = this.makeHit(best, x, z);
    if (hit.dist > maxDist) return null;
    return hit;
  }

  /** Interpolated road frame at arc length s. */
  frameAt(s: number): RoadFrame {
    const f = clamp(s / DS, 0, this.samples.length - 1.0001);
    const i = Math.floor(f);
    const t = f - i;
    const a = this.samples[i];
    const b = this.samples[Math.min(i + 1, this.samples.length - 1)];
    let tx = lerp(a.tx, b.tx, t);
    let tz = lerp(a.tz, b.tz, t);
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    return {
      x: lerp(a.x, b.x, t),
      y: lerp(a.y, b.y, t),
      z: lerp(a.z, b.z, t),
      tx,
      tz,
      nx: tz,
      nz: -tx,
      k: lerp(a.k, b.k, t),
      grade: lerp(a.grade, b.grade, t),
      surf: t > 0.5 ? b.surf : a.surf,
      bridge: Math.max(a.bridge, b.bridge),
      bridgeType: a.bridgeId === b.bridgeId ? a.bridgeType : b.bridgeType,
      bridgeId: a.bridgeId === b.bridgeId ? a.bridgeId : b.bridgeId,
      bridgeU: a.bridgeId === b.bridgeId ? lerp(a.bridgeU, b.bridgeU, t) : b.bridgeU,
      region: t > 0.5 ? b.region : a.region,
      s,
    };
  }

  /** Surface height for driving: road deck if on the carriageway, otherwise terrain. */
  groundAt(x: number, z: number): { y: number; surf: number; onRoad: boolean; nx: number; ny: number; nz: number; hit: RoadHit | null } {
    const hit = this.nearest(x, z, 9);
    if (hit && hit.dist <= (hit as RoadHit & { halfW: number }).halfW + SHOULDER_W) {
      // gentle crown: centre slightly higher than edges
      const crown = 0.05 * (1 - Math.min(1, (hit.lateral / HALF_W) ** 2));
      return { y: hit.y + crown, surf: hit.surf, onRoad: true, nx: 0, ny: 1, nz: 0, hit };
    }
    const y = this.terrain.height(x, z);
    return { y, surf: 3, onRoad: false, nx: 0, ny: 1, nz: 0, hit };
  }
}

/** Pick a starting spot with varied, attractive surroundings. */
export function chooseStart(terrain: Terrain, rng: Rng): { x: number; z: number } {
  let best = { x: 0, z: 0 };
  let bestScore = -1e9;
  for (let k = 0; k < 28; k++) {
    const ang = rng.float() * Math.PI * 2;
    const rad = 120 + rng.float() * 880;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const h = terrain.rawHeight(x, z);
    if (h < 3.5 || h > 40) continue;
    let maxH = 0;
    let minH = h;
    let rough = 0;
    for (let a = 0; a < 8; a++) {
      const aa = (a / 8) * Math.PI * 2;
      for (const d of [120, 280, 520]) {
        const hh = terrain.rawHeight(x + Math.cos(aa) * d, z + Math.sin(aa) * d);
        if (hh > maxH) maxH = hh;
        if (hh < minH) minH = hh;
      }
      rough += Math.abs(terrain.rawHeight(x + Math.cos(aa) * 28, z + Math.sin(aa) * 28) - h);
    }
    let score = 0;
    score += clamp((maxH - 70) / 60, 0, 2.2); // mountains in view
    score += minH < 0.4 ? 1.0 : 0; // water nearby
    score += clamp((h - 4) * 0.06, 0, 1); // above sea, not in a hole
    score -= clamp((rough - 10) * 0.06, 0, 1.2); // not too rugged at start
    score += rng.float() * 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = { x, z };
    }
  }
  return best;
}

/** Pick a heading where the road runs over relatively level ground. */
export function chooseHeading(terrain: Terrain, x: number, z: number, rng: Rng): number {
  let bestTheta = rng.float() * Math.PI * 2;
  let bestScore = 1e9;
  const h0 = terrain.rawHeight(x, z);
  for (let a = 0; a < 12; a++) {
    const th = (a / 12) * Math.PI * 2;
    let score = 0;
    for (const d of [30, 70, 120, 180, 260]) {
      const hh = terrain.rawHeight(x + Math.sin(th) * d, z + Math.cos(th) * d);
      score += Math.abs(hh - h0) + Math.max(0, hh - h0 - 12) * 0.8;
    }
    score += rng.float() * 3;
    if (score < bestScore) {
      bestScore = score;
      bestTheta = th;
    }
  }
  return bestTheta;
}
