import { makeSimplex2, fbm, ridged, hashString, type Noise2D } from '../core/rng.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';

/** A query against the road network for terrain carving / physics. */
export interface RoadHit {
  index: number;
  /** road surface height at the nearest sample */
  y: number;
  /** planar distance from the query point to the road centre line */
  dist: number;
  /** signed lateral offset (positive = right of travel direction) */
  lateral: number;
  /** 0..1, 1 = full bridge (no terrain carving), 0 = normal road */
  bridge: number;
  /** surface: 0 asphalt, 1 gravel/dirt, 2 timber bridge deck */
  surf: number;
}

export interface RoadField {
  nearest(x: number, z: number, maxDist: number): RoadHit | null;
  /** optional batch helpers for terrain chunk building */
  collectRect?(minX: number, minZ: number, maxX: number, maxZ: number): number[];
  nearestAmong?(indices: number[], x: number, z: number, maxDist: number): RoadHit | null;
}

export const WATER_LEVEL = 0;

/**
 * The shape of the world: large coastal lowlands, hills, and ridged mountain ranges.
 * Height is in metres; sea level is 0.
 */
export class Terrain {
  readonly seed: string;
  readonly seedNum: number;
  road: RoadField | null = null;
  readonly snowLine: number;

  private nWarp: Noise2D;
  private nCont: Noise2D;
  private nMount: Noise2D;
  private nHill: Noise2D;
  private nRidge: Noise2D;
  private nDetail: Noise2D;
  private nMoist: Noise2D;
  private nColor: Noise2D;
  private nLake: Noise2D;

  constructor(seed: string) {
    this.seed = seed;
    this.seedNum = hashString(seed);
    const s = this.seedNum;
    this.nWarp = makeSimplex2(s ^ 0x1a2b3c4d);
    this.nCont = makeSimplex2(s ^ 0x2b3c4d5e);
    this.nMount = makeSimplex2(s ^ 0x3c4d5e6f);
    this.nHill = makeSimplex2(s ^ 0x4d5e6f70);
    this.nRidge = makeSimplex2(s ^ 0x5e6f7081);
    this.nDetail = makeSimplex2(s ^ 0x6f708192);
    this.nMoist = makeSimplex2(s ^ 0x708192a3);
    this.nColor = makeSimplex2(s ^ 0x8192a3b4);
    this.nLake = makeSimplex2(s ^ 0x92a3b4c5);
    this.snowLine = 172 + (s % 1000) / 1000 * 18;
  }

  /** Terrain height ignoring the road (what the land would be without us). */
  rawHeight(x: number, z: number): number {
    const nWarp = this.nWarp;
    const w1 = nWarp(x * 0.00075, z * 0.00075);
    const w2 = nWarp(x * 0.00075 + 41.3, z * 0.00075 - 27.9);
    const wx = x + 85 * w1;
    const wz = z + 85 * w2;

    const cont = fbm(this.nCont, wx * 0.00027, wz * 0.00027, 4) + 0.07;
    const land = clamp(cont, -0.3, 1.05) * 64;

    const mRaw = fbm(this.nMount, wx * 0.0004 + 11.3, wz * 0.0004 - 5.9, 3) + cont * 0.32;
    const mMask = smoothstep(0.0, 0.34, mRaw);

    const hill = fbm(this.nHill, x * 0.0021, z * 0.0021, 4) * (3.2 + 14 * mMask);
    const r = ridged(this.nRidge, wx * 0.0008, wz * 0.0008, 6);
    const mtn = mMask * (Math.pow(r, 1.12) * 235 + 8);

    // Tarns and lakes: shallow dips on lowland basins
    const basin = fbm(this.nLake, x * 0.0011 + 9.7, z * 0.0011 - 4.1, 3);
    const lake = smoothstep(0.16, 0.36, basin) * 7 * (1 - mMask);

    const detail = fbm(this.nDetail, x * 0.011, z * 0.011, 3) * (0.55 + 1.15 * mMask);

    return land + hill + mtn + detail - lake;
  }

  /** Final terrain height including road cuts, fills and embankments. */
  height(x: number, z: number): number {
    const raw = this.rawHeight(x, z);
    const road = this.road;
    if (!road) return raw;
    const hit = road.nearest(x, z, 58);
    if (!hit) return raw;
    return this.carve(raw, hit);
  }

  /** Apply a road hit to a raw height (exported logic so chunk builders can batch). */
  carve(raw: number, hit: RoadHit, extraFlat = 0): number {
    if (hit.bridge >= 0.999) return raw;
    const d = hit.dist;
    const halfW = 4.6;
    const flatW = halfW + 0.9 + extraFlat;
    const diff = Math.abs(hit.y - raw);
    const slopeW = clamp(diff * 1.65 + extraFlat * 0.5, 2.5, 60);
    const t = smoothstep(flatW, flatW + slopeW, d);
    // keep the carved bed safely below the road deck so coarse LOD never pokes through
    const target = hit.y - 0.14;
    const carved = lerp(target, raw, t);
    return lerp(raw, carved, 1 - hit.bridge);
  }

  /** Fast slope estimate (0 = flat, 1 = 45deg) using raw height. */
  rawSlope(x: number, z: number, eps = 2): number {
    const hx = this.rawHeight(x + eps, z) - this.rawHeight(x - eps, z);
    const hz = this.rawHeight(x, z + eps) - this.rawHeight(x, z - eps);
    const g = Math.sqrt(hx * hx + hz * hz) / (2 * eps);
    return g / (1 + g);
  }

  moisture(x: number, z: number): number {
    return fbm(this.nMoist, x * 0.0016, z * 0.0016, 3) * 0.5 + 0.5;
  }

  colorNoise(x: number, z: number): number {
    return this.nColor(x * 0.0009, z * 0.0009) * 0.5 + 0.5;
  }

  /**
   * Ground colour (sRGB components 0..1) for terrain vertices.
   * slope in 0..1 (see rawSlope), nearRoad 0..1.
   */
  groundColor(
    x: number,
    z: number,
    h: number,
    slope: number,
    nearRoad: number,
    out: [number, number, number],
  ): void {
    const moist = this.moisture(x, z);
    const cn = this.colorNoise(x, z) * 0.5 + 0.5;
    const micro = this.nColor(x * 0.02, z * 0.02) * 0.5 + 0.5;

    // base grass / meadow tone varies with moisture & a slow colour drift
    let r = lerp(0.42, 0.32, moist * 0.6 + cn * 0.4);
    let g = lerp(0.54, 0.48, moist * 0.7 + cn * 0.3);
    let b = lerp(0.25, 0.22, cn);

    // dry / autumnish patches
    const dry = smoothstep(0.55, 0.85, cn) * (1 - moist * 0.6);
    r = lerp(r, 0.68, dry * 0.5);
    g = lerp(g, 0.62, dry * 0.5);
    b = lerp(b, 0.38, dry * 0.5);

    // forest floor darkening on lower mountain slopes
    const forest = smoothstep(0.02, 0.2, slope) * smoothstep(18, 70, h);
    r = lerp(r, 0.30, forest * 0.5);
    g = lerp(g, 0.41, forest * 0.5);
    b = lerp(b, 0.23, forest * 0.5);

    // rock on steep slopes
    const rockT = smoothstep(0.34, 0.62, slope + (micro - 0.5) * 0.12);
    const rr = lerp(0.53, 0.63, cn);
    const rg = lerp(0.49, 0.59, cn);
    const rb = lerp(0.44, 0.53, cn);
    r = lerp(r, rr, rockT);
    g = lerp(g, rg, rockT);
    b = lerp(b, rb, rockT);

    // high alpine: pale scree then snow
    const alpine = smoothstep(110, 170, h);
    r = lerp(r, 0.66, alpine * 0.6 * (1 - rockT * 0.4));
    g = lerp(g, 0.64, alpine * 0.6 * (1 - rockT * 0.4));
    b = lerp(b, 0.60, alpine * 0.6 * (1 - rockT * 0.4));
    const snowT = smoothstep(this.snowLine, this.snowLine + 34, h) * (1 - smoothstep(0.55, 0.85, slope));
    r = lerp(r, 0.92, snowT);
    g = lerp(g, 0.94, snowT);
    b = lerp(b, 0.97, snowT);

    // shoreline sand & pebbles
    const sandT = 1 - smoothstep(0.7, 2.6, h);
    r = lerp(r, 0.80, sandT);
    g = lerp(g, 0.72, sandT);
    b = lerp(b, 0.56, sandT);
    // wet band just above the waterline
    const wetT = 1 - smoothstep(0.05, 0.7, h);
    r = lerp(r, 0.56, wetT * 0.6);
    g = lerp(g, 0.51, wetT * 0.6);
    b = lerp(b, 0.42, wetT * 0.6);

    // dirt shoulder next to road
    const shoulder = smoothstep(0.0, 0.85, nearRoad);
    r = lerp(r, 0.63, shoulder * 0.8);
    g = lerp(g, 0.56, shoulder * 0.8);
    b = lerp(b, 0.44, shoulder * 0.8);

    out[0] = clamp(r, 0, 1);
    out[1] = clamp(g, 0, 1);
    out[2] = clamp(b, 0, 1);
  }
}
