import type { MapId, MonsterKind, NpcDef, TeleportDestination } from './types.js';
import { CASTLE_ZONES, MAPS } from './maps.js';

export const MAP_WIDTH = 20000;
export const MAP_HEIGHT = 20000;
export const CHUNK_SIZE = 32;
export const WORLD_CENTER_X = 10000;
export const WORLD_CENTER_Y = 10000;
export const WORLD_BORDER_MARGIN = 50;

// 安全區：說話之島主城 (41×41 完整城堡安全區，中心噴泉廣場位於 10000, 10000)
export const SAFE_ZONE = {
  minX: 9980,
  maxX: 10020,
  minY: 9980,
  maxY: 10020,
  spawnX: WORLD_CENTER_X,
  spawnY: WORLD_CENTER_Y,
};

export type TileType =
  | 'grass'
  | 'grass_dark'
  | 'dirt'
  | 'stone_safe'
  | 'water'
  | 'bridge'
  | 'wall'
  | 'mountain'
  | 'tree'
  | 'ruin'
  | 'scorched'
  | 'graveyard'
  | 'dungeon_floor'
  | 'tower_floor'
  | 'castle_floor';

export const TILE_TYPE_LIST: readonly TileType[] = [
  'grass',
  'grass_dark',
  'dirt',
  'stone_safe',
  'water',
  'bridge',
  'wall',
  'mountain',
  'tree',
  'ruin',
  'scorched',
  'graveyard',
  'dungeon_floor',
  'tower_floor',
  'castle_floor',
] as const;

const TILE_TO_ID: Record<TileType, number> = {
  grass: 0,
  grass_dark: 1,
  dirt: 2,
  stone_safe: 3,
  water: 4,
  bridge: 5,
  wall: 6,
  mountain: 7,
  tree: 8,
  ruin: 9,
  scorched: 10,
  graveyard: 11,
  dungeon_floor: 12,
  tower_floor: 13,
  castle_floor: 14,
};

export type BiomeType =
  | 'capital'
  | 'gludin_forest'
  | 'swamp_valley'
  | 'orc_wasteland'
  | 'cursed_graveyard'
  | 'abyssal_scorched'
  | 'deep_sea'
  | 'dark_mountains';

export interface WorldLandmark {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  y: number;
  radius: number;
  biome: BiomeType;
  markerColor: string;
}

export const WORLD_LANDMARKS: WorldLandmark[] = [
  {
    id: 'capital',
    name: '說話之島主城',
    subtitle: '安全區・教堂／鐵匠鋪／市集／傳送陣',
    x: 10000,
    y: 10000,
    radius: 20,
    biome: 'capital',
    markerColor: '#e2be68',
  },
  {
    id: 'gludin_bridge',
    name: '古魯丁溪流石橋',
    subtitle: '森林古道・史萊姆與林間斥候',
    x: 10060,
    y: 10000,
    radius: 18,
    biome: 'gludin_forest',
    markerColor: '#6ca868',
  },
  {
    id: 'orc_fortress',
    name: '妖魔部落要塞',
    subtitle: '尖刺柵欄・妖魔戰士營地',
    x: 10140,
    y: 9940,
    radius: 22,
    biome: 'orc_wasteland',
    markerColor: '#c4833e',
  },
  {
    id: 'abandoned_graveyard',
    name: '荒廢墓園與地監石門',
    subtitle: '鍛鐵墓圍・骷髏軍團出沒',
    x: 9900,
    y: 10120,
    radius: 26,
    biome: 'cursed_graveyard',
    markerColor: '#8d9bb0',
  },
  {
    id: 'abyssal_altar',
    name: '死亡騎士深淵祭壇',
    subtitle: '黑曜石法陣・區域首領鎮守',
    x: 10220,
    y: 10220,
    radius: 28,
    biome: 'abyssal_scorched',
    markerColor: '#d9483b',
  },
  {
    id: 'tower_of_insolence',
    name: '傲慢之塔傳送門',
    subtitle: '1F～5F 禁瞬移高階秘境・炎龍聖域',
    x: 10178,
    y: 9912,
    radius: 18,
    biome: 'orc_wasteland',
    markerColor: '#a878e6',
  },
  {
    id: 'kent_castle',
    name: '肯特城（攻城戰區）',
    subtitle: '血盟爭霸古堡・城門／守護塔／王冠台',
    x: 9780,
    y: 9860,
    radius: 26,
    biome: 'gludin_forest',
    markerColor: '#e2a84b',
  },
  {
    id: 'giran_castle',
    name: '奇岩城（攻城戰區）',
    subtitle: '亞丁商業主城・稅收國庫攻防戰場',
    x: 10300,
    y: 9860,
    radius: 26,
    biome: 'orc_wasteland',
    markerColor: '#e06b4b',
  },
];

export const TELEPORT_DESTINATIONS: TeleportDestination[] = [
  {
    id: 'tp_capital',
    name: '說話之島主城廣場',
    region: '說話之島主城・安全區',
    description: '返回主城噴泉廣場進行補給與裝備強化。',
    x: 10000,
    y: 10000,
    cost: 0,
    recommendedLevel: '安全區',
    isLandmark: true,
  },
  {
    id: 'tp_gludin_bridge',
    name: '古魯丁溪流石橋',
    region: '古魯丁森林',
    description: '跨越古魯丁溪流的古石橋，適合新手獵殺史萊姆與馴服野狼。',
    x: 10052,
    y: 10000,
    cost: 50,
    recommendedLevel: 'Lv.1 ~ 5',
    isLandmark: true,
  },
  {
    id: 'tp_orc_fortress',
    name: '妖魔部落要塞外圍',
    region: '妖魔荒原',
    description: '妖魔戰士與妖魔弓手盤據的尖刺木柵要塞，會呼救圍攻。',
    x: 10114,
    y: 9940,
    cost: 120,
    recommendedLevel: 'Lv.5 ~ 10',
    isLandmark: true,
  },
  {
    id: 'tp_graveyard',
    name: '荒廢墓園與古魯丁地監入口',
    region: '詛咒墓地・地監 1~3F',
    description: '亡靈徘徊的荒廢墓園，北方石門可進入古魯丁地監 1～3 樓。',
    x: 9900,
    y: 10108,
    cost: 200,
    recommendedLevel: 'Lv.8 ~ 24',
    isLandmark: true,
  },
  {
    id: 'tp_tower_insolence',
    name: '傲慢之塔傳送門外緣',
    region: '傲慢之塔 1~5F',
    description: '通往高階 5 層傲慢之塔的秘境之門，5 樓盤據傲慢赤炎飛龍。',
    x: 10178,
    y: 9919,
    cost: 320,
    recommendedLevel: 'Lv.24 ~ 45',
    isLandmark: true,
  },
  {
    id: 'tp_kent_castle',
    name: '肯特城南門集結地',
    region: '肯特城・血盟攻城戰區',
    description: '肯特城外圍攻城集結點，攻城期間宣戰血盟可進攻城門與守護塔。',
    x: 9780,
    y: 9896,
    cost: 250,
    recommendedLevel: '攻城戰區',
    isLandmark: true,
  },
  {
    id: 'tp_giran_castle',
    name: '奇岩城南門集結地',
    region: '奇岩城・血盟攻城戰區',
    description: '奇岩城外圍攻城集結點，佔領城堡可享有全服商店稅收分成。',
    x: 10300,
    y: 9896,
    cost: 250,
    recommendedLevel: '攻城戰區',
    isLandmark: true,
  },
  {
    id: 'tp_abyssal_altar',
    name: '死亡騎士深淵祭壇外緣',
    region: '黑曜焦土',
    description: '死亡騎士鎮守的黑曜法陣，極度危險但戰利品豐厚。',
    x: 10186,
    y: 10220,
    cost: 350,
    recommendedLevel: 'Lv.14+',
    isLandmark: true,
  },
  {
    id: 'tp_north_wastes',
    name: '北方妖魔荒原遠征點',
    region: '遠方荒野（距城 1,200 格）',
    description: '高階荒原遠征區，怪物強度與掉寶率大幅提升。',
    x: 10850,
    y: 9150,
    cost: 500,
    recommendedLevel: 'Lv.18+（高掉寶）',
  },
  {
    id: 'tp_swamp_ruins',
    name: '西南詛咒沼澤遺跡',
    region: '遠方荒野（距城 2,000 格）',
    description: '迷霧籠罩的古沼澤遺跡，出沒強化亡靈與精銳怪物。',
    x: 8600,
    y: 11400,
    cost: 800,
    recommendedLevel: 'Lv.24+（高掉寶）',
  },
  {
    id: 'tp_east_obsidian',
    name: '東方黑曜邊境營地',
    region: '深境遠征（距城 2,600 格）',
    description: '焦黑岩漿裂縫邊境，僅適合身披高強化神裝的勇士。',
    x: 12600,
    y: 10400,
    cost: 1200,
    recommendedLevel: 'Lv.30+（極高掉寶）',
  },
];

export const WORLD_NPCS: NpcDef[] = [
  {
    id: 'npc_pandora',
    name: '潘朵拉',
    title: '雜貨商',
    role: 'general_store',
    x: 9992,
    y: 9994,
    greeting: '歡迎來到說話之島主城！遠征與地監探索前別忘了備妥紅水、解毒藥水、亞丁油燈、馴獸哨子與各類卷軸。',
    shopItemIds: [
      'pot_red',
      'pot_orange',
      'pot_green',
      'pot_brave',
      'pot_elf_wafer',
      'pot_wisdom',
      'item_antidote',
      'item_lantern',
      'item_pet_whistle',
      'item_pet_food',
      'item_whetstone',
      'scr_return',
      'scr_teleport',
      'scr_teleport_blessed',
      'scr_poly',
    ],
  },
  {
    id: 'npc_gunther',
    name: '甘特',
    title: '武器防具商',
    role: 'weapon_store',
    x: 10008,
    y: 9994,
    greeting: '鐵匠鋪剛淬火一批好刃與飾品，若要深入荒野遠征，別忘了備齊武防強化卷與磨刀石。',
    shopItemIds: [
      'wpn_royal_sword',
      'wpn_knight_longsword',
      'wpn_elf_longbow',
      'wpn_wizard_staff',
      'wpn_damascus',
      'wpn_katana',
      'arm_leather_mail',
      'arm_iron_plate',
      'arm_elf_tunic',
      'arm_mage_robe',
      'helm_iron',
      'shd_tower',
      'clk_magic',
      'glv_power',
      'bts_steel',
      'sht_tshirt',
      'blt_ogre',
      'nck_str',
      'rng_fire',
      'rng_water',
      'ear_ruby',
      'ear_sapphire',
      'item_whetstone',
      'scr_weapon',
      'scr_armor',
      'scr_weapon_cursed',
      'scr_armor_cursed',
    ],
  },
  {
    id: 'npc_hilde',
    name: '希爾黛',
    title: '空間傳送師',
    role: 'teleporter',
    x: 10000,
    y: 9993,
    greeting: '亞丁大陸綿延兩萬里，只需些許金幣，我便能為您開啟通往各地標、地監入口與攻城戰區的空間之門。',
    shopItemIds: [],
  },
  {
    id: 'npc_nun',
    name: '艾琳',
    title: '神殿修女',
    role: 'temple_nun',
    x: 9995,
    y: 10007,
    greeting: '願殷海薩的光芒庇佑你。若在荒野不幸隕落，可在此奉獻少量金幣贖回近期遺失的經驗值。',
    shopItemIds: [],
  },
  {
    id: 'npc_dwarf',
    name: '多林',
    title: '矮人倉庫管理員',
    role: 'warehouse',
    x: 10007,
    y: 10007,
    greeting: '歡迎來到矮人金庫！此處存放的金幣與寶物皆由同帳號所有分身共用，領取時僅收微薄保管費。',
    shopItemIds: [],
  },
  {
    id: 'npc_pledge',
    name: '亞丁盟官',
    title: '血盟事務官',
    role: 'pledge_steward',
    x: 9992,
    y: 10002,
    greeting: '唯有具備王族血脈者方能高舉盟旗、號召同袍建立血盟！盟倉共用、血盟宣戰與城堡稅務皆可在此辦理。',
    shopItemIds: [],
  },
  {
    id: 'npc_market',
    name: '巴爾斯',
    title: '交易所仲介',
    role: 'market_broker',
    x: 9992,
    y: 10008,
    greeting: '亞丁自由交易所匯聚全服神兵與秘典！您可上架拍賣或搜尋競購（成交收取 5% 系統手續費，款項自動入帳信箱）。',
    shopItemIds: [],
  },
  {
    id: 'npc_elf_mentor',
    name: '艾莉絲',
    title: '精靈屬性導師',
    role: 'elf_mentor',
    x: 10008,
    y: 10002,
    greeting: '風、水、火、地四大元素流轉於妖精血脈之中。達 Lv.5 之妖精可於此擇定屬性專精，喚醒精靈水晶之力。',
    shopItemIds: [],
  },
];

export interface FixedMonsterSpawn {
  id: string;
  kind: MonsterKind;
  x: number;
  y: number;
}

export const FIXED_LANDMARK_SPAWNS: FixedMonsterSpawn[] = [
  { id: 'boss_death_knight_main', kind: 'death_knight', x: 10220, y: 10220 },
];

export interface WildernessScaling {
  distance: number;
  tier: number;
  levelBonus: number;
  hpMult: number;
  atkMult: number;
  defBonus: number;
  expMult: number;
  goldMult: number;
  dropMult: number;
  biome: BiomeType;
  regionName: string;
}

export function isInSafeZone(x: number, y: number): boolean {
  return (
    x >= SAFE_ZONE.minX &&
    x <= SAFE_ZONE.maxX &&
    y >= SAFE_ZONE.minY &&
    y <= SAFE_ZONE.maxY
  );
}

// Fast pure deterministic 2D integer hash -> [0, 1)
export function hash2i(x: number, y: number, seed = 1337): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

// Pure deterministic 2D Value Noise in [0, 1]
export function valueNoise2D(x: number, y: number, seed = 101): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smoothstep(x - xi);
  const yf = smoothstep(y - yi);

  const n00 = hash2i(xi, yi, seed);
  const n10 = hash2i(xi + 1, yi, seed);
  const n01 = hash2i(xi, yi + 1, seed);
  const n11 = hash2i(xi + 1, yi + 1, seed);

  const nx0 = n00 + (n10 - n00) * xf;
  const nx1 = n01 + (n11 - n01) * xf;
  return nx0 + (nx1 - nx0) * yf;
}

// 3-octave FBM noise in [0, 1]
export function fbm2D(x: number, y: number, seed = 101): number {
  let val = 0;
  let amp = 0.54;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < 3; i++) {
    val += valueNoise2D(x * freq, y * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return val / norm;
}

/**
 * Pure deterministic biome lookup for any coordinate in [0..19999, 0..19999].
 * Zero global memory allocation.
 */
export function getBiomeAt(x: number, y: number): BiomeType {
  const ix = Math.floor(x);
  const iy = Math.floor(y);

  // Outer 50-tile border with organic noisy coastline / dark mountain rim
  const rimNoise = (valueNoise2D(ix * 0.035, iy * 0.035, 701) - 0.5) * 26;
  const edgeMargin = WORLD_BORDER_MARGIN + rimNoise;
  if (ix < edgeMargin || iy < edgeMargin) return 'dark_mountains';
  if (ix >= MAP_WIDTH - edgeMargin || iy >= MAP_HEIGHT - edgeMargin) return 'deep_sea';

  // Core handcrafted landmark overrides
  if (ix >= SAFE_ZONE.minX - 6 && ix <= SAFE_ZONE.maxX + 6 && iy >= SAFE_ZONE.minY - 6 && iy <= SAFE_ZONE.maxY + 6) {
    return 'capital';
  }
  if (Math.hypot(ix - 10140, iy - 9940) <= 44) return 'orc_wasteland';
  if (Math.hypot(ix - 9900, iy - 10120) <= 46) return 'cursed_graveyard';
  if (Math.hypot(ix - 10220, iy - 10220) <= 50) return 'abyssal_scorched';
  if (Math.hypot(ix - 10000, iy - 10000) <= 95) return 'gludin_forest';

  // Continental multi-noise biome fields across 20,000 × 20,000 world
  const dist = Math.hypot(ix - WORLD_CENTER_X, iy - WORLD_CENTER_Y);
  const temp = fbm2D(ix * 0.0022, iy * 0.0022, 311);
  const moisture = fbm2D(ix * 0.0026 + 41.7, iy * 0.0026 - 19.3, 523);
  const corruption = fbm2D(ix * 0.0018 - 11.2, iy * 0.0018 + 83.4, 887) + Math.min(0.28, dist / 9000);

  if (corruption > 0.78) return 'abyssal_scorched';
  if (corruption > 0.64 && moisture < 0.54) return 'cursed_graveyard';
  if (temp > 0.57 && moisture < 0.48) return 'orc_wasteland';
  if (moisture > 0.63) return 'swamp_valley';
  return 'gludin_forest';
}

export const BIOME_LABELS: Record<BiomeType, string> = {
  capital: '說話之島主城',
  gludin_forest: '古魯丁森林',
  swamp_valley: '沼澤溪谷',
  orc_wasteland: '妖魔荒原',
  cursed_graveyard: '詛咒墓地',
  abyssal_scorched: '黑曜焦土',
  deep_sea: '亞丁無盡深海',
  dark_mountains: '暗黑邊境山脈',
};

export function getRegionNameAt(x: number, y: number): string {
  if (isInSafeZone(x, y)) return '說話之島主城・安全區';
  for (const lm of WORLD_LANDMARKS) {
    if (lm.id === 'capital') continue;
    if (Math.hypot(x - lm.x, y - lm.y) <= lm.radius + 10) {
      return lm.name;
    }
  }
  const biome = getBiomeAt(x, y);
  const dist = Math.hypot(x - WORLD_CENTER_X, y - WORLD_CENTER_Y);
  const tier = Math.min(8, Math.floor(dist / 350));
  return tier >= 2 ? `${BIOME_LABELS[biome]}（遠征 ${tier} 階）` : BIOME_LABELS[biome];
}

export function getWildernessScaling(x: number, y: number): WildernessScaling {
  const distance = Math.hypot(x - WORLD_CENTER_X, y - WORLD_CENTER_Y);
  const biome = getBiomeAt(x, y);
  const regionName = getRegionNameAt(x, y);
  // Smooth distance-based progression tiers: every ~350 tiles increases expedition tier
  const tier = Math.max(0, Math.min(10, Math.floor(Math.max(0, distance - 120) / 350)));
  return {
    distance,
    tier,
    levelBonus: tier * 3,
    hpMult: 1 + tier * 0.42,
    atkMult: 1 + tier * 0.28,
    defBonus: tier * 2,
    expMult: 1 + tier * 0.48,
    goldMult: 1 + tier * 0.55,
    dropMult: 1 + tier * 0.25,
    biome,
    regionName,
  };
}

// Helper: distance from point (x,y) to line segment (ax,ay)-(bx,by)
function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Gludin meandering creek center X for a given Y near core landmarks
function getGludinStreamCenterX(y: number): number {
  return 10060 + Math.sin((y - 10000) * 0.065) * 9 - (y - 10000) * 0.28;
}

/**
 * Pure deterministic tile generator for the 20,000 × 20,000 seamless continent.
 * O(1) time, O(1) memory, identical on server & client.
 */
export function getTileAt(x: number, y: number): TileType {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= MAP_WIDTH || iy >= MAP_HEIGHT) return 'mountain';

  // 1. Outer 50-tile hard sea / mountain seal
  const rimNoise = (valueNoise2D(ix * 0.038, iy * 0.038, 701) - 0.5) * 24;
  const edge = WORLD_BORDER_MARGIN + rimNoise;
  if (ix < edge || iy < edge) return 'mountain';
  if (ix >= MAP_WIDTH - edge || iy >= MAP_HEIGHT - edge) return 'water';

  // 2. Handcrafted Core Landmark #1: Talking Island Capital City (9980..10020)
  if (ix >= SAFE_ZONE.minX && ix <= SAFE_ZONE.maxX && iy >= SAFE_ZONE.minY && iy <= SAFE_ZONE.maxY) {
    const isBorder =
      ix === SAFE_ZONE.minX ||
      ix === SAFE_ZONE.maxX ||
      iy === SAFE_ZONE.minY ||
      iy === SAFE_ZONE.maxY;

    // Wide 7-tile stone city gates on all 4 cardinal directions
    const isGate =
      ((ix === SAFE_ZONE.minX || ix === SAFE_ZONE.maxX) && iy >= 9997 && iy <= 10003) ||
      ((iy === SAFE_ZONE.minY || iy === SAFE_ZONE.maxY) && ix >= 9997 && ix <= 10003);

    if (isBorder && !isGate) return 'wall';

    // Keep central avenues & plaza open stone; tiny park pockets in inner corners
    const nearAvenue = Math.abs(ix - 10000) <= 5 || Math.abs(iy - 10000) <= 5;
    const nearCenter = Math.abs(ix - 10000) <= 10 && Math.abs(iy - 10000) <= 10;
    if (nearAvenue || nearCenter) return 'stone_safe';
    return 'stone_safe';
  }

  // 3. Handcrafted Core Landmark #2: Gludin Creek & Stone Bridges
  if (ix >= 10020 && ix <= 10115 && iy >= 9920 && iy <= 10105) {
    const streamX = getGludinStreamCenterX(iy);
    const streamDist = Math.abs(ix - streamX);
    if (streamDist < 3.6) {
      // Main East Road Stone Bridge at (10060, 10000)
      if (iy >= 9998 && iy <= 10002) return 'bridge';
      // Secondary South-East Bridge near (10046, 10052)
      if (iy >= 10050 && iy <= 10054) return 'bridge';
      return 'water';
    }
  }

  // 4. Handcrafted Core Roads connecting Capital <-> Landmarks
  const onEastRoad = distToSegment(ix, iy, 10020, 10000, 10090, 10000) < 2.3;
  const onOrcRoad = distToSegment(ix, iy, 10088, 10000, 10122, 9940) < 2.2;
  const onSouthRoad = distToSegment(ix, iy, 10000, 10020, 10000, 10085) < 2.3;
  const onGraveRoad = distToSegment(ix, iy, 10000, 10082, 9926, 10120) < 2.1;
  const onAltarRoad = distToSegment(ix, iy, 10046, 10052, 10195, 10205) < 2.2;
  if (onEastRoad || onOrcRoad || onSouthRoad || onGraveRoad || onAltarRoad) {
    return 'dirt';
  }

  // 5. Handcrafted Core Landmark #3: Orc Tribal Fortress (10140, 9940)
  const dOrc = Math.hypot(ix - 10140, iy - 9940);
  if (dOrc <= 22) {
    if (dOrc >= 19.2 && dOrc <= 21.5) {
      // West & South entrances open
      const westGate = ix < 10125 && Math.abs(iy - 9940) <= 4;
      const southGate = iy > 9954 && Math.abs(ix - 10140) <= 4;
      if (!westGate && !southGate) return 'wall';
    }
    return 'dirt';
  }

  // 6. Handcrafted Core Landmark #4: Abandoned Graveyard & Dungeon Gate (9900, 10120)
  const dGrave = Math.hypot(ix - 9900, iy - 10120);
  if (dGrave <= 26) {
    if (dGrave >= 23.8 && dGrave <= 25.5) {
      const eastGate = ix > 9918 && Math.abs(iy - 10120) <= 4;
      const northPortal = iy < 10099 && Math.abs(ix - 9900) <= 4;
      if (!eastGate && !northPortal) return 'wall';
    }
    if (iy <= 10099 && Math.abs(ix - 9900) === 2) return 'ruin';
    return 'graveyard';
  }

  // 7. Handcrafted Core Landmark #5: Death Knight Abyssal Altar (10220, 10220)
  const dAltar = Math.hypot(ix - 10220, iy - 10220);
  if (dAltar <= 28) {
    // 8 Obsidian pillars arranged in an outer ritual ring at radius ~17
    const ang = Math.atan2(iy - 10220, ix - 10220);
    const sector = Math.abs(((ang + Math.PI) % (Math.PI / 4)) - Math.PI / 8);
    if (Math.abs(dAltar - 17) < 1.2 && sector < 0.08) {
      return 'ruin';
    }
    return 'scorched';
  }

  // 7b. Handcrafted Landmark #6: Tower of Insolence Gate (10178, 9912)
  const dToi = Math.hypot(ix - 10178, iy - 9912);
  if (dToi <= 14) {
    if (dToi > 11.5 && Math.abs(ix - 10178) > 3 && iy < 9918) return 'ruin';
    return 'tower_floor';
  }

  // 7c. Handcrafted Landmarks #7 & #8: Kent Castle & Giran Castle Siege Fortresses
  for (const castle of Object.values(CASTLE_ZONES)) {
    if (ix >= castle.minX - 6 && ix <= castle.maxX + 6 && iy >= castle.minY - 6 && iy <= castle.maxY + 14) {
      if (ix >= castle.minX && ix <= castle.maxX && iy >= castle.minY && iy <= castle.maxY) {
        const onOuterEdge =
          ix === castle.minX || ix === castle.maxX || iy === castle.minY || iy === castle.maxY;
        if (onOuterEdge) {
          // South siege gate opening (width 7 tiles; SiegeManager controls gate passability during siege!)
          if (iy === castle.maxY && Math.abs(ix - castle.gateX) <= 3) {
            return 'castle_floor';
          }
          return 'wall';
        }
        return 'castle_floor';
      }
      // Approach road south of castle gate
      if (iy > castle.maxY && Math.abs(ix - castle.gateX) <= 4) {
        return 'dirt';
      }
    }
  }

  // 8. Procedural Micro-Landmarks (Small Wilderness Camps / Ruins every 180×180 sector outside core)
  if (Math.hypot(ix - WORLD_CENTER_X, iy - WORLD_CENTER_Y) > 150) {
    const secX = Math.floor(ix / 180);
    const secY = Math.floor(iy / 180);
    if (hash2i(secX, secY, 941) > 0.42) {
      const cx = secX * 180 + 40 + Math.floor(hash2i(secX, secY, 942) * 100);
      const cy = secY * 180 + 40 + Math.floor(hash2i(secX, secY, 943) * 100);
      const dCamp = Math.hypot(ix - cx, iy - cy);
      if (dCamp < 8.5) {
        if (dCamp > 6.8 && hash2i(ix, iy, 945) > 0.72) return 'ruin';
        return 'dirt';
      }
    }
  }

  // 9. Biome-Driven Seamless Continent Terrain
  const biome = getBiomeAt(ix, iy);
  const detail = fbm2D(ix * 0.075, iy * 0.075, 409);
  const riverField = Math.abs(fbm2D(ix * 0.011, iy * 0.011, 613) - 0.5);
  const r = hash2i(ix, iy, 223);

  // Winding continental rivers & lakes outside safe zone
  if (riverField < 0.016 && Math.hypot(ix - WORLD_CENTER_X, iy - WORLD_CENTER_Y) > 120) {
    // Periodic natural stone crossings over continental rivers
    if (Math.abs(((ix + iy) % 120) - 60) < 3) return 'bridge';
    return 'water';
  }

  // Keep immediate exits outside Capital gates clear
  const nearCapitalGate =
    Math.hypot(ix - 10024, iy - 10000) < 7 ||
    Math.hypot(ix - 9976, iy - 10000) < 7 ||
    Math.hypot(ix - 10000, iy - 10024) < 7 ||
    Math.hypot(ix - 10000, iy - 9976) < 7;
  if (nearCapitalGate) return 'dirt';

  switch (biome) {
    case 'capital':
      return detail > 0.55 ? 'grass_dark' : 'grass';

    case 'gludin_forest':
      if (detail > 0.73 && r > 0.80) return 'tree';
      if (detail > 0.52) return 'grass_dark';
      return 'grass';

    case 'swamp_valley':
      if (detail < 0.30) return 'water';
      if (detail > 0.74 && r > 0.84) return 'tree';
      return detail > 0.48 ? 'grass_dark' : 'dirt';

    case 'orc_wasteland':
      if (detail > 0.78 && r > 0.86) return 'ruin';
      if (detail > 0.56) return 'dirt';
      return 'grass_dark';

    case 'cursed_graveyard':
      if (detail > 0.78 && r > 0.86) return 'ruin';
      if (detail > 0.42) return 'graveyard';
      return 'grass_dark';

    case 'abyssal_scorched':
      if (detail > 0.79 && r > 0.84) return 'ruin';
      if (detail > 0.35) return 'scorched';
      return 'dirt';

    case 'deep_sea':
      return 'water';

    case 'dark_mountains':
      return 'mountain';
  }
}

export function isWalkableTile(tile: TileType | undefined): boolean {
  return (
    tile === 'grass' ||
    tile === 'grass_dark' ||
    tile === 'dirt' ||
    tile === 'stone_safe' ||
    tile === 'bridge' ||
    tile === 'scorched' ||
    tile === 'graveyard' ||
    tile === 'dungeon_floor' ||
    tile === 'tower_floor' ||
    tile === 'castle_floor'
  );
}

/**
 * Deterministic 64x64 chamber & corridor layout for Gludio Dungeon (1F-3F) & Tower of Insolence (1F-5F).
 */
export function getDungeonTileAt(mapId: MapId, x: number, y: number): TileType {
  const def = MAPS[mapId];
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (!def || ix < 2 || iy < 2 || ix >= def.width - 2 || iy >= def.height - 2) {
    return 'wall';
  }
  const floorTile: TileType = def.floorTheme === 'tower' ? 'tower_floor' : 'dungeon_floor';

  // Entry Chamber (NW: 4..18, 4..18)
  const inEntry = ix >= 4 && ix <= 18 && iy >= 4 && iy <= 18;
  // Central Sanctum (22..42, 22..42)
  const inCenter = ix >= 22 && ix <= 42 && iy >= 22 && iy <= 42;
  // NE Wing (42..58, 6..20)
  const inNe = ix >= 42 && ix <= 58 && iy >= 6 && iy <= 20;
  // SW Wing (6..20, 42..58)
  const inSw = ix >= 6 && ix <= 20 && iy >= 42 && iy <= 58;
  // SE Boss / Stairs-Down Chamber (40..58, 40..58)
  const inBoss = ix >= 40 && ix <= 58 && iy >= 40 && iy <= 58;

  // Wide connecting stone corridors (width 5 tiles for smooth combat & pathfinding)
  const inCorrMain =
    (iy >= 9 && iy <= 13 && ix >= 16 && ix <= 48) ||
    (ix >= 9 && ix <= 13 && iy >= 16 && iy <= 48) ||
    (iy >= 29 && iy <= 34 && ix >= 10 && ix <= 52) ||
    (ix >= 29 && ix <= 34 && iy >= 10 && iy <= 52) ||
    (iy >= 47 && iy <= 52 && ix >= 16 && ix <= 46) ||
    (ix >= 47 && ix <= 52 && iy >= 16 && iy <= 46);

  if (inEntry || inCenter || inNe || inSw || inBoss || inCorrMain) {
    // Decorative obsidian/ruin pillars in central sanctum corners
    if (
      inCenter &&
      ((ix === 26 && iy === 26) ||
        (ix === 38 && iy === 26) ||
        (ix === 26 && iy === 38) ||
        (ix === 38 && iy === 38))
    ) {
      return 'ruin';
    }
    return floorTile;
  }
  return 'wall';
}

export function getTileAtMap(mapId: MapId, x: number, y: number): TileType {
  if (mapId === 'world') return getTileAt(x, y);
  return getDungeonTileAt(mapId, x, y);
}

export function isWalkable(x: number, y: number): boolean {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < WORLD_BORDER_MARGIN || iy < WORLD_BORDER_MARGIN || ix >= MAP_WIDTH - WORLD_BORDER_MARGIN || iy >= MAP_HEIGHT - WORLD_BORDER_MARGIN) {
    return false;
  }
  return isWalkableTile(getTileAt(ix, iy));
}

export function isWalkableOnMap(mapId: MapId, x: number, y: number): boolean {
  if (mapId === 'world') return isWalkable(x, y);
  const def = MAPS[mapId];
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (!def || ix < 2 || iy < 2 || ix >= def.width - 2 || iy >= def.height - 2) return false;
  return isWalkableTile(getDungeonTileAt(mapId, ix, iy));
}

export interface ChunkData {
  cx: number;
  cy: number;
  tiles: Uint8Array; // CHUNK_SIZE * CHUNK_SIZE compact byte indices into TILE_TYPE_LIST
  biome: BiomeType;
}

class ChunkLruCache {
  private map = new Map<string, ChunkData>();
  private maxEntries: number;

  constructor(maxEntries: number) {
    this.maxEntries = maxEntries;
  }

  get(cx: number, cy: number): ChunkData {
    const key = `${cx},${cy}`;
    const existing = this.map.get(key);
    if (existing) {
      // Refresh LRU recency
      this.map.delete(key);
      this.map.set(key, existing);
      return existing;
    }

    const tiles = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);
    const baseX = cx * CHUNK_SIZE;
    const baseY = cy * CHUNK_SIZE;
    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      const wy = baseY + ly;
      const rowOff = ly * CHUNK_SIZE;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        tiles[rowOff + lx] = TILE_TO_ID[getTileAt(baseX + lx, wy)];
      }
    }

    const chunk: ChunkData = {
      cx,
      cy,
      tiles,
      biome: getBiomeAt(baseX + CHUNK_SIZE / 2, baseY + CHUNK_SIZE / 2),
    };

    this.map.set(key, chunk);
    if (this.map.size > this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) this.map.delete(oldestKey);
    }
    return chunk;
  }

  size(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }
}

const defaultChunkCache = new ChunkLruCache(64);

export function getChunkData(cx: number, cy: number): ChunkData {
  return defaultChunkCache.get(cx, cy);
}

export function getTileCached(x: number, y: number): TileType {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= MAP_WIDTH || iy >= MAP_HEIGHT) return 'mountain';
  const cx = Math.floor(ix / CHUNK_SIZE);
  const cy = Math.floor(iy / CHUNK_SIZE);
  const chunk = defaultChunkCache.get(cx, cy);
  const lx = ix - cx * CHUNK_SIZE;
  const ly = iy - cy * CHUNK_SIZE;
  return TILE_TYPE_LIST[chunk.tiles[ly * CHUNK_SIZE + lx]] ?? 'grass';
}

export function createChunkCache(maxEntries: number): ChunkLruCache {
  return new ChunkLruCache(maxEntries);
}

/**
 * Pick an appropriate monster kind for a given world coordinate based on biome & distance.
 */
export function pickMonsterKindForLocation(x: number, y: number, rand: number): MonsterKind {
  const dist = Math.hypot(x - WORLD_CENTER_X, y - WORLD_CENTER_Y);
  const biome = getBiomeAt(x, y);

  if (biome === 'orc_wasteland') {
    if (rand < 0.48) return 'orc';
    if (rand < 0.78) return 'orc_archer';
    if (rand < 0.90) return 'wild_doberman';
    return 'armored_beetle';
  }
  if (biome === 'cursed_graveyard') {
    if (rand < 0.42) return 'skeleton';
    if (rand < 0.68) return 'skeleton_archer';
    if (rand < 0.85) return 'ghoul';
    return 'skeleton_mage';
  }
  if (biome === 'abyssal_scorched') {
    if (rand < 0.32) return 'skeleton_mage';
    if (rand < 0.62) return 'armored_beetle';
    if (rand < 0.85) return 'ghoul';
    return 'skeleton_archer';
  }
  if (biome === 'swamp_valley') {
    if (rand < 0.35) return 'slime';
    if (rand < 0.58) return 'ghoul';
    if (rand < 0.78) return 'wild_bear';
    return 'orc_archer';
  }
  // Gludin Forest near capital: slimes & tameable wild wolves close to town, dobermans/orcs further out
  if (dist < 62) {
    if (rand < 0.65) return 'slime';
    if (rand < 0.85) return 'wild_wolf';
    return 'orc';
  }
  if (dist < 130) {
    if (rand < 0.30) return 'slime';
    if (rand < 0.46) return 'wild_wolf';
    if (rand < 0.58) return 'wild_doberman';
    if (rand < 0.80) return 'orc';
    return 'orc_archer';
  }
  if (rand < 0.20) return 'wild_bear';
  if (rand < 0.45) return 'orc_archer';
  if (rand < 0.75) return 'skeleton';
  return 'armored_beetle';
}
