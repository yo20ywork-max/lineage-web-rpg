import type { CastleId, MapId, MonsterKind } from './types.js';

export interface MapPortalDef {
  id: string;
  name: string;
  fromMapId: MapId;
  x: number;
  y: number;
  toMapId: MapId;
  toX: number;
  toY: number;
  direction: 'down' | 'up';
  minLevel?: number;
}

export interface MapDef {
  id: MapId;
  name: string;
  subtitle: string;
  width: number;
  height: number;
  spawnX: number;
  spawnY: number;
  noTeleport: boolean;
  isDungeon: boolean;
  floorTheme: 'world' | 'dungeon' | 'tower';
  recommendedLevel: string;
  monsterPool: Array<{ kind: MonsterKind; weight: number; levelOffset?: number }>;
  boss?: {
    kind: MonsterKind;
    name: string;
    x: number;
    y: number;
    levelBoost: number;
  };
}

export interface CastleZoneDef {
  id: CastleId;
  name: string;
  centerX: number;
  centerY: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  gateX: number;
  gateY: number;
  towerX: number;
  towerY: number;
  crownX: number;
  crownY: number;
  defenderSpawnX: number;
  defenderSpawnY: number;
  attackerSpawnX: number;
  attackerSpawnY: number;
}

export const CASTLE_ZONES: Record<CastleId, CastleZoneDef> = {
  kent: {
    id: 'kent',
    name: '肯特城',
    centerX: 9780,
    centerY: 9860,
    minX: 9756,
    maxX: 9804,
    minY: 9836,
    maxY: 9884,
    gateX: 9780,
    gateY: 9884,
    towerX: 9780,
    towerY: 9862,
    crownX: 9780,
    crownY: 9848,
    defenderSpawnX: 9780,
    defenderSpawnY: 9855,
    attackerSpawnX: 9780,
    attackerSpawnY: 9896,
  },
  giran: {
    id: 'giran',
    name: '奇岩城',
    centerX: 10300,
    centerY: 9860,
    minX: 10276,
    maxX: 10324,
    minY: 9836,
    maxY: 9884,
    gateX: 10300,
    gateY: 9884,
    towerX: 10300,
    towerY: 9862,
    crownX: 10300,
    crownY: 9848,
    defenderSpawnX: 10300,
    defenderSpawnY: 9855,
    attackerSpawnX: 10300,
    attackerSpawnY: 9896,
  },
};

export const MAPS: Record<MapId, MapDef> = {
  world: {
    id: 'world',
    name: '亞丁大陸',
    subtitle: '說話之島主城・古魯丁森林・妖魔要塞・肯特城・奇岩城',
    width: 20000,
    height: 20000,
    spawnX: 10000,
    spawnY: 10000,
    noTeleport: false,
    isDungeon: false,
    floorTheme: 'world',
    recommendedLevel: 'Lv.1 ~ 60',
    monsterPool: [],
  },
  dungeon_gludio_1f: {
    id: 'dungeon_gludio_1f',
    name: '古魯丁地監 1 樓',
    subtitle: '陰暗墓道・禁瞬移區域',
    width: 64,
    height: 64,
    spawnX: 10,
    spawnY: 10,
    noTeleport: true,
    isDungeon: true,
    floorTheme: 'dungeon',
    recommendedLevel: 'Lv.10 ~ 16',
    monsterPool: [
      { kind: 'skeleton', weight: 35, levelOffset: 3 },
      { kind: 'skeleton_archer', weight: 30, levelOffset: 4 },
      { kind: 'ghoul', weight: 25, levelOffset: 4 },
      { kind: 'armored_beetle', weight: 10, levelOffset: 5 },
    ],
  },
  dungeon_gludio_2f: {
    id: 'dungeon_gludio_2f',
    name: '古魯丁地監 2 樓',
    subtitle: '亡靈祭堂・禁瞬移區域',
    width: 64,
    height: 64,
    spawnX: 10,
    spawnY: 10,
    noTeleport: true,
    isDungeon: true,
    floorTheme: 'dungeon',
    recommendedLevel: 'Lv.16 ~ 22',
    monsterPool: [
      { kind: 'skeleton_archer', weight: 28, levelOffset: 7 },
      { kind: 'skeleton_mage', weight: 28, levelOffset: 8 },
      { kind: 'ghoul', weight: 24, levelOffset: 7 },
      { kind: 'armored_beetle', weight: 20, levelOffset: 8 },
    ],
  },
  dungeon_gludio_3f: {
    id: 'dungeon_gludio_3f',
    name: '古魯丁地監 3 樓',
    subtitle: '巫妖深淵王座・禁瞬移區域',
    width: 64,
    height: 64,
    spawnX: 10,
    spawnY: 10,
    noTeleport: true,
    isDungeon: true,
    floorTheme: 'dungeon',
    recommendedLevel: 'Lv.22 ~ 30',
    monsterPool: [
      { kind: 'skeleton_mage', weight: 35, levelOffset: 11 },
      { kind: 'ghoul', weight: 30, levelOffset: 10 },
      { kind: 'armored_beetle', weight: 35, levelOffset: 11 },
    ],
    boss: {
      kind: 'lich_boss',
      name: '古魯丁大巫妖',
      x: 48,
      y: 48,
      levelBoost: 0,
    },
  },
  tower_insolence_1f: {
    id: 'tower_insolence_1f',
    name: '傲慢之塔 1 樓',
    subtitle: '黑曜石玄關・禁瞬移區域',
    width: 64,
    height: 64,
    spawnX: 10,
    spawnY: 10,
    noTeleport: true,
    isDungeon: true,
    floorTheme: 'tower',
    recommendedLevel: 'Lv.24 ~ 30',
    monsterPool: [
      { kind: 'orc_archer', weight: 35, levelOffset: 14 },
      { kind: 'skeleton_archer', weight: 35, levelOffset: 14 },
      { kind: 'armored_beetle', weight: 30, levelOffset: 15 },
    ],
  },
  tower_insolence_2f: {
    id: 'tower_insolence_2f',
    name: '傲慢之塔 2 樓',
    subtitle: '幻影長廊・禁瞬移區域',
    width: 64,
    height: 64,
    spawnX: 10,
    spawnY: 10,
    noTeleport: true,
    isDungeon: true,
    floorTheme: 'tower',
    recommendedLevel: 'Lv.28 ~ 34',
    monsterPool: [
      { kind: 'skeleton_mage', weight: 40, levelOffset: 17 },
      { kind: 'ghoul', weight: 35, levelOffset: 16 },
      { kind: 'armored_beetle', weight: 25, levelOffset: 18 },
    ],
  },
  tower_insolence_3f: {
    id: 'tower_insolence_3f',
    name: '傲慢之塔 3 樓',
    subtitle: '吸血迴廊・禁瞬移區域',
    width: 64,
    height: 64,
    spawnX: 10,
    spawnY: 10,
    noTeleport: true,
    isDungeon: true,
    floorTheme: 'tower',
    recommendedLevel: 'Lv.32 ~ 38',
    monsterPool: [
      { kind: 'skeleton_mage', weight: 45, levelOffset: 21 },
      { kind: 'armored_beetle', weight: 30, levelOffset: 21 },
      { kind: 'ghoul', weight: 25, levelOffset: 20 },
    ],
    boss: {
      kind: 'death_knight',
      name: '傲慢暗黑騎士長',
      x: 48,
      y: 48,
      levelBoost: 14,
    },
  },
  tower_insolence_4f: {
    id: 'tower_insolence_4f',
    name: '傲慢之塔 4 樓',
    subtitle: '審判殿堂・禁瞬移區域',
    width: 64,
    height: 64,
    spawnX: 10,
    spawnY: 10,
    noTeleport: true,
    isDungeon: true,
    floorTheme: 'tower',
    recommendedLevel: 'Lv.36 ~ 44',
    monsterPool: [
      { kind: 'skeleton_mage', weight: 45, levelOffset: 25 },
      { kind: 'armored_beetle', weight: 35, levelOffset: 25 },
      { kind: 'orc_archer', weight: 20, levelOffset: 24 },
    ],
  },
  tower_insolence_5f: {
    id: 'tower_insolence_5f',
    name: '傲慢之塔 5 樓',
    subtitle: '炎龍天頂聖域・禁瞬移區域',
    width: 64,
    height: 64,
    spawnX: 10,
    spawnY: 10,
    noTeleport: true,
    isDungeon: true,
    floorTheme: 'tower',
    recommendedLevel: 'Lv.42+',
    monsterPool: [
      { kind: 'skeleton_mage', weight: 45, levelOffset: 30 },
      { kind: 'armored_beetle', weight: 35, levelOffset: 30 },
      { kind: 'ghoul', weight: 20, levelOffset: 28 },
    ],
    boss: {
      kind: 'wyvern_boss',
      name: '傲慢赤炎飛龍',
      x: 48,
      y: 48,
      levelBoost: 0,
    },
  },
};

export const MAP_PORTALS: MapPortalDef[] = [
  // World <-> Gludio Dungeon
  {
    id: 'portal_world_to_gludio_1f',
    name: '古魯丁地監 1 樓入口',
    fromMapId: 'world',
    x: 9900,
    y: 10100,
    toMapId: 'dungeon_gludio_1f',
    toX: 10,
    toY: 10,
    direction: 'down',
  },
  {
    id: 'portal_gludio_1f_up',
    name: '返回古魯丁墓園',
    fromMapId: 'dungeon_gludio_1f',
    x: 8,
    y: 8,
    toMapId: 'world',
    toX: 9900,
    toY: 10105,
    direction: 'up',
  },
  {
    id: 'portal_gludio_1f_down',
    name: '前往古魯丁地監 2 樓',
    fromMapId: 'dungeon_gludio_1f',
    x: 54,
    y: 54,
    toMapId: 'dungeon_gludio_2f',
    toX: 10,
    toY: 10,
    direction: 'down',
  },
  {
    id: 'portal_gludio_2f_up',
    name: '返回古魯丁地監 1 樓',
    fromMapId: 'dungeon_gludio_2f',
    x: 8,
    y: 8,
    toMapId: 'dungeon_gludio_1f',
    toX: 52,
    toY: 52,
    direction: 'up',
  },
  {
    id: 'portal_gludio_2f_down',
    name: '前往古魯丁地監 3 樓',
    fromMapId: 'dungeon_gludio_2f',
    x: 54,
    y: 54,
    toMapId: 'dungeon_gludio_3f',
    toX: 10,
    toY: 10,
    direction: 'down',
  },
  {
    id: 'portal_gludio_3f_up',
    name: '返回古魯丁地監 2 樓',
    fromMapId: 'dungeon_gludio_3f',
    x: 8,
    y: 8,
    toMapId: 'dungeon_gludio_2f',
    toX: 52,
    toY: 52,
    direction: 'up',
  },

  // World <-> Tower of Insolence (1F..5F)
  {
    id: 'portal_world_to_toi_1f',
    name: '傲慢之塔 1 樓傳送門',
    fromMapId: 'world',
    x: 10178,
    y: 9912,
    toMapId: 'tower_insolence_1f',
    toX: 10,
    toY: 10,
    direction: 'down',
  },
  {
    id: 'portal_toi_1f_up',
    name: '返回亞丁大陸',
    fromMapId: 'tower_insolence_1f',
    x: 8,
    y: 8,
    toMapId: 'world',
    toX: 10178,
    toY: 9918,
    direction: 'up',
  },
  {
    id: 'portal_toi_1f_down',
    name: '攀登傲慢之塔 2 樓',
    fromMapId: 'tower_insolence_1f',
    x: 54,
    y: 54,
    toMapId: 'tower_insolence_2f',
    toX: 10,
    toY: 10,
    direction: 'down',
  },
  {
    id: 'portal_toi_2f_up',
    name: '返回傲慢之塔 1 樓',
    fromMapId: 'tower_insolence_2f',
    x: 8,
    y: 8,
    toMapId: 'tower_insolence_1f',
    toX: 52,
    toY: 52,
    direction: 'up',
  },
  {
    id: 'portal_toi_2f_down',
    name: '攀登傲慢之塔 3 樓',
    fromMapId: 'tower_insolence_2f',
    x: 54,
    y: 54,
    toMapId: 'tower_insolence_3f',
    toX: 10,
    toY: 10,
    direction: 'down',
  },
  {
    id: 'portal_toi_3f_up',
    name: '返回傲慢之塔 2 樓',
    fromMapId: 'tower_insolence_3f',
    x: 8,
    y: 8,
    toMapId: 'tower_insolence_2f',
    toX: 52,
    toY: 52,
    direction: 'up',
  },
  {
    id: 'portal_toi_3f_down',
    name: '攀登傲慢之塔 4 樓',
    fromMapId: 'tower_insolence_3f',
    x: 54,
    y: 54,
    toMapId: 'tower_insolence_4f',
    toX: 10,
    toY: 10,
    direction: 'down',
  },
  {
    id: 'portal_toi_4f_up',
    name: '返回傲慢之塔 3 樓',
    fromMapId: 'tower_insolence_4f',
    x: 8,
    y: 8,
    toMapId: 'tower_insolence_3f',
    toX: 52,
    toY: 52,
    direction: 'up',
  },
  {
    id: 'portal_toi_4f_down',
    name: '攀登傲慢之塔 5 樓',
    fromMapId: 'tower_insolence_4f',
    x: 54,
    y: 54,
    toMapId: 'tower_insolence_5f',
    toX: 10,
    toY: 10,
    direction: 'down',
  },
  {
    id: 'portal_toi_5f_up',
    name: '返回傲慢之塔 4 樓',
    fromMapId: 'tower_insolence_5f',
    x: 8,
    y: 8,
    toMapId: 'tower_insolence_4f',
    toX: 52,
    toY: 52,
    direction: 'up',
  },
];

export function getPortalsForMap(mapId: MapId): MapPortalDef[] {
  return MAP_PORTALS.filter((p) => p.fromMapId === mapId);
}

export function getCastleAt(mapId: MapId, x: number, y: number): CastleZoneDef | null {
  if (mapId !== 'world') return null;
  for (const c of Object.values(CASTLE_ZONES)) {
    if (x >= c.minX - 18 && x <= c.maxX + 18 && y >= c.minY - 18 && y <= c.maxY + 24) {
      return c;
    }
  }
  return null;
}
