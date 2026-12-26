import type { MonsterKind, NpcDef } from './types.js';

export const MAP_WIDTH = 64;
export const MAP_HEIGHT = 64;

// 安全區：說話之島新手村 (x: 8..24, y: 8..24)
export const SAFE_ZONE = {
  minX: 8,
  maxX: 24,
  minY: 8,
  maxY: 24,
  spawnX: 16,
  spawnY: 16,
};

export type TileType =
  | 'grass'
  | 'grass_dark'
  | 'dirt'
  | 'stone_safe'
  | 'water'
  | 'wall'
  | 'tree'
  | 'ruin';

export interface WorldMapData {
  width: number;
  height: number;
  tiles: TileType[][];
  npcs: NpcDef[];
  monsterSpawns: Array<{
    id: string;
    kind: MonsterKind;
    x: number;
    y: number;
  }>;
}

export const WORLD_NPCS: NpcDef[] = [
  {
    id: 'npc_pandora',
    name: '潘朵拉',
    title: '雜貨商',
    role: 'general_store',
    x: 13,
    y: 13,
    greeting: '歡迎來到說話之島新手村！外出冒險別忘了帶足紅水與回卷。',
    shopItemIds: ['pot_red', 'pot_orange', 'pot_green', 'scr_return'],
  },
  {
    id: 'npc_gunther',
    name: '甘特',
    title: '武器防具商',
    role: 'weapon_store',
    x: 19,
    y: 13,
    greeting: '想在古魯丁野外生存，就挑把好武器並準備幾張武防卷吧！',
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
      'scr_weapon',
      'scr_armor',
    ],
  },
];

export function isInSafeZone(x: number, y: number): boolean {
  return (
    x >= SAFE_ZONE.minX &&
    x <= SAFE_ZONE.maxX &&
    y >= SAFE_ZONE.minY &&
    y <= SAFE_ZONE.maxY
  );
}

// Deterministic pseudo-random helper
function hash2d(x: number, y: number): number {
  let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

let cachedMap: WorldMapData | null = null;

export function getWorldMap(): WorldMapData {
  if (cachedMap) return cachedMap;

  const tiles: TileType[][] = [];
  for (let y = 0; y < MAP_HEIGHT; y++) {
    const row: TileType[] = [];
    for (let x = 0; x < MAP_WIDTH; x++) {
      // Map outer border walls
      if (x === 0 || y === 0 || x === MAP_WIDTH - 1 || y === MAP_HEIGHT - 1) {
        row.push('wall');
        continue;
      }

      // Safe zone village
      if (x >= SAFE_ZONE.minX && x <= SAFE_ZONE.maxX && y >= SAFE_ZONE.minY && y <= SAFE_ZONE.maxY) {
        const isBorder =
          x === SAFE_ZONE.minX ||
          x === SAFE_ZONE.maxX ||
          y === SAFE_ZONE.minY ||
          y === SAFE_ZONE.maxY;

        // Open wide gates on all 4 sides
        const isGate =
          ((x === SAFE_ZONE.minX || x === SAFE_ZONE.maxX) && y >= 14 && y <= 18) ||
          ((y === SAFE_ZONE.minY || y === SAFE_ZONE.maxY) && x >= 14 && x <= 18);

        if (isBorder && !isGate) {
          row.push('wall');
        } else {
          row.push('stone_safe');
        }
        continue;
      }

      // Dirt roads leading out of village East and South to Gludin wilderness
      if ((y >= 15 && y <= 17 && x > SAFE_ZONE.maxX && x <= 52) || (x >= 15 && x <= 17 && y > SAFE_ZONE.maxY && y <= 50)) {
        row.push('dirt');
        continue;
      }

      // Boss ruin plaza around (46, 46)
      if (x >= 40 && x <= 54 && y >= 40 && y <= 54) {
        if ((x === 40 || x === 54) && (y === 40 || y === 54)) {
          row.push('ruin');
        } else if ((x === 42 || x === 52) && (y === 42 || y === 52)) {
          row.push('ruin');
        } else {
          row.push('dirt');
        }
        continue;
      }

      // Small lake in northeast
      const dxLake = x - 48;
      const dyLake = y - 16;
      if (dxLake * dxLake + dyLake * dyLake < 18) {
        row.push('water');
        continue;
      }

      // Scattered trees & dark grass patches
      const r = hash2d(x, y);
      if (r > 0.93 && x > 3 && y > 3 && x < MAP_WIDTH - 3 && y < MAP_HEIGHT - 3) {
        // Keep area right outside gates clear
        const nearGate =
          (x >= 24 && x <= 29 && y >= 13 && y <= 19) ||
          (y >= 24 && y <= 29 && x >= 13 && x <= 19);
        row.push(nearGate ? 'grass' : 'tree');
      } else if (r > 0.55) {
        row.push('grass_dark');
      } else {
        row.push('grass');
      }
    }
    tiles.push(row);
  }

  // Ensure NPC tiles and spawn tile are walkable
  tiles[SAFE_ZONE.spawnY][SAFE_ZONE.spawnX] = 'stone_safe';
  for (const npc of WORLD_NPCS) {
    tiles[npc.y][npc.x] = 'stone_safe';
  }

  // Deterministic monster spawn points in Gludin Wilderness
  const monsterSpawns: WorldMapData['monsterSpawns'] = [
    // Slimes right outside East & South village gates (easy to reach!)
    { id: 'mob_slime_1', kind: 'slime', x: 27, y: 15 },
    { id: 'mob_slime_2', kind: 'slime', x: 29, y: 17 },
    { id: 'mob_slime_3', kind: 'slime', x: 28, y: 20 },
    { id: 'mob_slime_4', kind: 'slime', x: 16, y: 28 },
    { id: 'mob_slime_5', kind: 'slime', x: 19, y: 27 },
    { id: 'mob_slime_6', kind: 'slime', x: 13, y: 29 },
    { id: 'mob_slime_7', kind: 'slime', x: 31, y: 13 },

    // Orcs in mid-wilderness
    { id: 'mob_orc_1', kind: 'orc', x: 35, y: 18 },
    { id: 'mob_orc_2', kind: 'orc', x: 37, y: 23 },
    { id: 'mob_orc_3', kind: 'orc', x: 33, y: 28 },
    { id: 'mob_orc_4', kind: 'orc', x: 24, y: 36 },
    { id: 'mob_orc_5', kind: 'orc', x: 29, y: 39 },
    { id: 'mob_orc_6', kind: 'orc', x: 17, y: 39 },

    // Skeletons in deeper Gludin fields
    { id: 'mob_skel_1', kind: 'skeleton', x: 42, y: 29 },
    { id: 'mob_skel_2', kind: 'skeleton', x: 47, y: 32 },
    { id: 'mob_skel_3', kind: 'skeleton', x: 37, y: 44 },
    { id: 'mob_skel_4', kind: 'skeleton', x: 34, y: 49 },
    { id: 'mob_skel_5', kind: 'skeleton', x: 50, y: 36 },

    // Regional Boss: Death Knight in Gludin Ruins Plaza
    { id: 'boss_death_knight_main', kind: 'death_knight', x: 47, y: 47 },
  ];

  // Guarantee all spawn tiles are walkable
  for (const sp of monsterSpawns) {
    const t = tiles[sp.y]?.[sp.x];
    if (t === 'tree' || t === 'water' || t === 'wall' || t === 'ruin') {
      tiles[sp.y][sp.x] = 'grass';
    }
  }

  cachedMap = {
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    tiles,
    npcs: WORLD_NPCS,
    monsterSpawns,
  };
  return cachedMap;
}

export function isWalkableTile(tile: TileType | undefined): boolean {
  return tile === 'grass' || tile === 'grass_dark' || tile === 'dirt' || tile === 'stone_safe';
}

export function isWalkable(x: number, y: number): boolean {
  const map = getWorldMap();
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= map.width || iy >= map.height) return false;
  return isWalkableTile(map.tiles[iy]?.[ix]);
}
