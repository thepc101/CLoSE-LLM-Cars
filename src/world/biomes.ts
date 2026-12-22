import { Rng, hashString, hashInts } from '../core/rng.ts';

export type WeatherKind = 'clear' | 'breezy' | 'overcast' | 'rain' | 'snow' | 'mist';

export type ThemeId =
  | 'coast'
  | 'mountain'
  | 'village'
  | 'farm'
  | 'sakura'
  | 'bamboo'
  | 'cedar'
  | 'autumn'
  | 'jungle'
  | 'highland'
  | 'snow';

export type TreeKind = 'sugi' | 'sakura' | 'pine' | 'maple' | 'bamboo' | 'bush' | 'palm' | 'broadleaf' | 'birch';

export interface BiomeDef {
  id: ThemeId;
  label: string;
  jp: string;
  blurb: string;
  /** 0 asphalt, 1 gravel, 2 mixed */
  surface: 0 | 1 | 2;
  /** maneuver weights: straight, sweeper, curve, hairpin, esses */
  curve: [number, number, number, number, number];
  /** chance per maneuver to start a bridge span */
  bridgeChance: number;
  /** relative tree weights per 1000 m² of forest */
  trees: Partial<Record<TreeKind, number>>;
  /** overall tree density multiplier */
  forest: number;
  /** grass tuft density multiplier */
  grass: number;
  /** building slots per 100m along the road (probability) */
  buildings: number;
  /** torii gate frequency 0..1 */
  torii: number;
  /** dominant weather */
  weather: WeatherKind;
  /** occasional alternate weather */
  weatherAlt?: WeatherKind;
  /** colours for water (deeper/shallower) */
  water?: [string, string];
  /** ambient fog tint tweak (hex) */
  fogTint?: string;
}

export const BIOMES: Record<ThemeId, BiomeDef> = {
  coast: {
    id: 'coast',
    label: 'Coast Road',
    jp: '海岸線',
    blurb: 'Salt air, pine ridges and the sea glittering beside the road.',
    surface: 0,
    curve: [0.28, 0.46, 0.2, 0.0, 0.06],
    bridgeChance: 0.22,
    trees: { pine: 0.55, broadleaf: 0.25, bush: 0.2, sakura: 0.04 },
    forest: 0.55,
    grass: 0.7,
    buildings: 0.1,
    torii: 0.05,
    weather: 'breezy',
    weatherAlt: 'clear',
    water: ['#0d4250', '#23909a'],
  },
  mountain: {
    id: 'mountain',
    label: 'Mountain Pass',
    jp: '峠',
    blurb: 'Hairpins climb through cedar ridges toward a wide-open sky.',
    surface: 1,
    curve: [0.08, 0.22, 0.3, 0.26, 0.14],
    bridgeChance: 0.3,
    trees: { sugi: 0.45, maple: 0.22, broadleaf: 0.18, bush: 0.15 },
    forest: 0.85,
    grass: 0.65,
    buildings: 0.02,
    torii: 0.08,
    weather: 'clear',
    weatherAlt: 'mist',
  },
  village: {
    id: 'village',
    label: 'Old Town',
    jp: '宿場町',
    blurb: 'Timber townhouses, paper lanterns and the smell of tea and cedar.',
    surface: 0,
    curve: [0.44, 0.32, 0.18, 0.0, 0.06],
    bridgeChance: 0.18,
    trees: { sakura: 0.35, maple: 0.25, pine: 0.15, bush: 0.25 },
    forest: 0.28,
    grass: 0.45,
    buildings: 0.95,
    torii: 0.14,
    weather: 'clear',
    weatherAlt: 'breezy',
  },
  farm: {
    id: 'farm',
    label: 'Rice Country',
    jp: '田園',
    blurb: 'Mirror-flat paddies, thatched farmhouses and slow country lanes.',
    surface: 0,
    curve: [0.5, 0.34, 0.12, 0.0, 0.04],
    bridgeChance: 0.1,
    trees: { broadleaf: 0.35, sakura: 0.3, pine: 0.1, bush: 0.25 },
    forest: 0.32,
    grass: 0.6,
    buildings: 0.4,
    torii: 0.04,
    weather: 'clear',
    weatherAlt: 'breezy',
  },
  sakura: {
    id: 'sakura',
    label: 'Sakura Avenue',
    jp: '桜並木',
    blurb: 'Petals drift across the road like the last snow of spring.',
    surface: 0,
    curve: [0.36, 0.4, 0.18, 0.0, 0.06],
    bridgeChance: 0.16,
    trees: { sakura: 0.72, broadleaf: 0.14, bush: 0.14 },
    forest: 0.62,
    grass: 0.85,
    buildings: 0.08,
    torii: 0.16,
    weather: 'breezy',
    weatherAlt: 'clear',
  },
  bamboo: {
    id: 'bamboo',
    label: 'Willow Path',
    jp: '柳並木',
    blurb: 'Green light filters down through long trailing willows.',
    surface: 1,
    curve: [0.32, 0.38, 0.22, 0.02, 0.06],
    bridgeChance: 0.12,
    trees: { bamboo: 0.88, broadleaf: 0.06, bush: 0.06 },
    forest: 0.95,
    grass: 0.75,
    buildings: 0.03,
    torii: 0.2,
    weather: 'mist',
    weatherAlt: 'breezy',
  },
  cedar: {
    id: 'cedar',
    label: 'Cedar Forest',
    jp: '杉木立',
    blurb: 'Tall dark sugi, soft trails and the hush of an old forest.',
    surface: 1,
    curve: [0.24, 0.36, 0.26, 0.06, 0.08],
    bridgeChance: 0.2,
    trees: { sugi: 0.78, broadleaf: 0.12, bush: 0.1 },
    forest: 1.05,
    grass: 0.6,
    buildings: 0.02,
    torii: 0.12,
    weather: 'mist',
    weatherAlt: 'overcast',
  },
  autumn: {
    id: 'autumn',
    label: 'Maple Valley',
    jp: '紅葉谷',
    blurb: 'Deep red maples and golden ginkgo along a river valley.',
    surface: 0,
    curve: [0.22, 0.4, 0.26, 0.04, 0.08],
    bridgeChance: 0.22,
    trees: { maple: 0.62, broadleaf: 0.2, sugi: 0.1, bush: 0.08 },
    forest: 0.85,
    grass: 0.8,
    buildings: 0.05,
    torii: 0.22,
    weather: 'clear',
    weatherAlt: 'mist',
  },
  jungle: {
    id: 'jungle',
    label: 'Subtropical Jungle',
    jp: '亜熱帯の森',
    blurb: 'Ferns, palms and warm rain drumming on broad green leaves.',
    surface: 1,
    curve: [0.16, 0.3, 0.3, 0.12, 0.12],
    bridgeChance: 0.18,
    trees: { palm: 0.36, broadleaf: 0.42, bamboo: 0.1, bush: 0.12 },
    forest: 1.05,
    grass: 1.1,
    buildings: 0.02,
    torii: 0.03,
    weather: 'rain',
    weatherAlt: 'overcast',
    water: ['#0c4a4a', '#2aa392'],
  },
  highland: {
    id: 'highland',
    label: 'Highland Meadow',
    jp: '高原',
    blurb: 'Wide grassy ridges, wind-bent birch and enormous skies.',
    surface: 0,
    curve: [0.26, 0.44, 0.22, 0.02, 0.06],
    bridgeChance: 0.2,
    trees: { birch: 0.44, broadleaf: 0.26, bush: 0.3 },
    forest: 0.38,
    grass: 1.15,
    buildings: 0.06,
    torii: 0.05,
    weather: 'breezy',
    weatherAlt: 'clear',
  },
  snow: {
    id: 'snow',
    label: 'Snow Country',
    jp: '雪国',
    blurb: 'Deep quiet snow, warm windows and a road traced in white.',
    surface: 2,
    curve: [0.2, 0.34, 0.28, 0.12, 0.06],
    bridgeChance: 0.22,
    trees: { sugi: 0.55, birch: 0.2, pine: 0.15, bush: 0.1 },
    forest: 0.6,
    grass: 0.12,
    buildings: 0.16,
    torii: 0.12,
    weather: 'snow',
    weatherAlt: 'overcast',
  },
};

export const THEME_LIST: ThemeId[] = [
  'coast',
  'mountain',
  'village',
  'farm',
  'sakura',
  'bamboo',
  'cedar',
  'autumn',
  'jungle',
  'highland',
  'snow',
];

export type LandmarkId = 'torii-path' | 'onsen' | 'camp' | 'tea-house' | 'pagoda-view' | 'lookout' | 'shrine' | null;

export interface Region {
  index: number;
  biome: ThemeId;
  name: string;
  kana: string;
  startS: number;
  endS: number;
  weather: WeatherKind;
  landmark: LandmarkId;
  /** random offsets for landmark / scenery layout */
  seed: number;
  /** 0 asphalt, 1 gravel (region-wide) */
  surface: number;
}

const NAME_A = [
  'Kaze', 'Hana', 'Yuki', 'Mori', 'Tani', 'Sora', 'Aka', 'Ao', 'Shiro', 'Kumo', 'Hoshi', 'Tsuki',
  'Midori', 'Iwa', 'Taki', 'Mine', 'Hama', 'Oka', 'Kawa', 'Asa', 'Yuu', 'Natsu', 'Fuyu', 'Haru',
  'Hikari', 'Kage', 'Shiba', 'Tori', 'Umi', 'Yama', 'Sato', 'Nagi', 'Kiri', 'Tsuru', 'Koi',
];
const NAME_B = ['zawa', 'yama', 'dake', 'mura', 'kyo', 'machi', 'hara', 'gawa', 'shima', 'saki', 'no', 'ta', 'ko', 'dai', 'se', 'uchi'];

const KANA_A = ['かぜ', 'はな', 'ゆき', 'もり', 'たに', 'そら', 'あか', 'あお', 'しろ', 'くも', 'ほし', 'つき', 'みどり', 'いわ', 'たき', 'みね', 'はま', 'おか', 'かわ', 'あさ', 'ゆう', 'なつ', 'ふゆ', 'はる', 'ひかり', 'かげ', 'とり', 'うみ', 'やま', 'さと', 'なぎ', 'きり', 'つる', 'こい'];
const KANA_B = ['ざわ', 'やま', 'だけ', 'むら', 'きょう', 'まち', 'はら', 'がわ', 'しま', 'さき', 'の', 'た', 'こ', 'だい', 'せ', 'うち'];

export function regionName(rng: Rng): { name: string; kana: string } {
  const a = rng.int(0, NAME_A.length - 1);
  const b = rng.int(0, NAME_B.length - 1);
  return { name: NAME_A[a] + NAME_B[b], kana: KANA_A[a] + KANA_B[b] };
}

/** Pick a theme from terrain context. */
export function pickTheme(ctx: {
  height: number;
  maxNearHeight: number;
  waterNear: boolean;
  moisture: number;
  snowLine: number;
  prev: ThemeId | null;
  prev2: ThemeId | null;
  s: number;
  rng: Rng;
}): ThemeId {
  const { height, maxNearHeight, waterNear, moisture, snowLine, prev, prev2, s, rng } = ctx;
  const cands: Array<[ThemeId, number]> = [];
  const add = (id: ThemeId, w: number) => {
    if (w > 0) cands.push([id, w]);
  };
  const nearStart = s < 220;

  if (height > snowLine - 55 || maxNearHeight > snowLine + 15) add('snow', 3.4);
  if (waterNear && height < 42) add('coast', 3.0);
  if (height < 14) {
    add('farm', 1.7);
    add('village', 1.5);
    add('sakura', 1.35);
    if (moisture > 0.5 && s > 500) add('jungle', 1.15 * (moisture - 0.42) * 5);
    add('bamboo', 0.7);
  } else if (height < 48) {
    add('village', 1.05);
    add('sakura', 1.1);
    add('bamboo', 1.0);
    add('autumn', 1.15);
    add('highland', 0.9);
    if (moisture > 0.5) add('jungle', 0.7);
  } else {
    add('mountain', 2.2);
    add('cedar', 1.7);
    add('autumn', 1.15);
    add('highland', 0.9);
    if (maxNearHeight > 95) add('mountain', 1.4);
  }
  if (maxNearHeight - height > 45) add('mountain', 0.9);

  // avoid repeats
  const filtered = cands.filter(([id]) => id !== prev && !(id === prev2 && cands.length > 2));
  const list = filtered.length ? filtered : cands;
  // first region near the start: prefer scenic lowland themes
  if (nearStart) {
    const startList = list.filter(([id]) => id === 'sakura' || id === 'village' || id === 'coast' || id === 'farm' || id === 'highland');
    if (startList.length) {
      let tot = 0;
      for (const [, w] of startList) tot += w;
      let r = rng.float() * tot;
      for (const [id, w] of startList) {
        r -= w;
        if (r <= 0) return id;
      }
      return startList[0][0];
    }
  }
  let tot = 0;
  for (const [, w] of list) tot += w;
  let r = rng.float() * tot;
  for (const [id, w] of list) {
    r -= w;
    if (r <= 0) return id;
  }
  return list[list.length - 1][0];
}

export const LANDMARK_BIAS: Partial<Record<ThemeId, Array<[Exclude<LandmarkId, null>, number]>>> = {
  coast: [['lookout', 1], ['camp', 1], ['tea-house', 0.7]],
  mountain: [['lookout', 1.2], ['torii-path', 1], ['camp', 0.7], ['pagoda-view', 0.5]],
  village: [['tea-house', 1.4], ['onsen', 1.2], ['torii-path', 0.6], ['shrine', 0.8]],
  farm: [['tea-house', 0.8], ['camp', 0.8], ['shrine', 0.6]],
  sakura: [['torii-path', 1.2], ['tea-house', 1], ['camp', 0.6], ['shrine', 0.6]],
  bamboo: [['shrine', 1.1], ['torii-path', 1.1], ['tea-house', 0.6]],
  cedar: [['camp', 1.2], ['shrine', 0.9], ['torii-path', 0.8]],
  autumn: [['tea-house', 1], ['pagoda-view', 1], ['shrine', 0.8], ['camp', 0.6]],
  jungle: [['camp', 0.8], ['onsen', 1]],
  highland: [['camp', 1.3], ['lookout', 1.2], ['tea-house', 0.5]],
  snow: [['onsen', 1.6], ['lookout', 0.8], ['camp', 0.7], ['tea-house', 0.6]],
};

export function pickLandmark(biome: ThemeId, rng: Rng, allow: boolean): LandmarkId {
  if (!allow) return null;
  if (rng.float() > 0.62) return null;
  const table = LANDMARK_BIAS[biome];
  if (!table) return null;
  let tot = 0;
  for (const [, w] of table) tot += w;
  let r = rng.float() * tot;
  for (const [id, w] of table) {
    r -= w;
    if (r <= 0) return id;
  }
  return table[table.length - 1][0];
}

export function pickWeather(def: BiomeDef, rng: Rng, height: number, snowLine: number): WeatherKind {
  // very high ground snows even outside the snow biome
  if (height > snowLine - 25 && rng.float() < 0.65) return 'snow';
  if (def.weatherAlt && rng.float() < 0.3) return def.weatherAlt;
  return def.weather;
}

export function seedHash(seed: string, salt: number): number {
  return hashInts(hashString(seed), salt);
}
