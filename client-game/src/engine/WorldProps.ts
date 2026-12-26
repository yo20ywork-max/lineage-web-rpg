import {
  CHUNK_SIZE,
  getBiomeAt,
  getTileAt,
  hash2i,
  isInSafeZone,
  MAP_HEIGHT,
  MAP_WIDTH,
  SAFE_ZONE,
} from '@lineage/shared';

export interface WorldPropPlacement {
  id: string;
  propKey: string;
  x: number;
  y: number;
  flipX?: boolean;
  scaleMult?: number;
}

const MAX_PROP_CHUNKS = 36;

// Handcrafted Core Landmark Architecture across the 5 distinct zones around (10000, 10000)
const HANDCRAFTED_PROPS: WorldPropPlacement[] = [
  // ==================== 1. 說話之島主城（安全區 9980..10020） ====================
  // 中央哥德式噴泉廣場與空間傳送陣
  { id: 'cap_fountain', propKey: 'fountain_village', x: 10000, y: 9997.4, scaleMult: 1.1 },
  { id: 'cap_tp_pad', propKey: 'teleporter_pad', x: 10000, y: 9992.95, scaleMult: 1.05 },
  { id: 'cap_brz_c1', propKey: 'brazier_fire', x: 9996.2, y: 9996.4 },
  { id: 'cap_brz_c2', propKey: 'brazier_fire', x: 10003.8, y: 9996.4 },
  { id: 'cap_brz_c3', propKey: 'brazier_fire', x: 9996.2, y: 10003.4 },
  { id: 'cap_brz_c4', propKey: 'brazier_fire', x: 10003.8, y: 10003.4 },

  // 北側主城教堂主建築
  { id: 'cap_church_n', propKey: 'church_gothic', x: 10000, y: 9986.2, scaleMult: 1.28 },
  { id: 'cap_brz_ch1', propKey: 'brazier_fire', x: 9995.5, y: 9989.5 },
  { id: 'cap_brz_ch2', propKey: 'brazier_fire', x: 10004.5, y: 9989.5 },

  // 東側鐵匠鋪區（甘特武器防具商駐守 10008, 9994）
  { id: 'cap_blacksmith', propKey: 'blacksmith_shop', x: 10012.2, y: 9990.5, scaleMult: 1.08 },
  { id: 'cap_house_ne', propKey: 'house_medieval', x: 10013.6, y: 9984.8, scaleMult: 0.96 },

  // 西側雜貨市集區（潘朵拉雜貨商駐守 9992, 9994）
  { id: 'cap_market_1', propKey: 'market_stall', x: 9988.2, y: 9990.6, scaleMult: 0.92 },
  { id: 'cap_house_nw', propKey: 'house_medieval', x: 9986.5, y: 9985.0, flipX: true, scaleMult: 0.98 },

  // 南側民宅區（左右分列，保持主幹道寬敞）
  { id: 'cap_house_sw1', propKey: 'house_medieval', x: 9987.5, y: 10009.5, flipX: true, scaleMult: 1.02 },
  { id: 'cap_house_sw2', propKey: 'house_medieval', x: 9988.2, y: 10015.4, scaleMult: 0.95 },
  { id: 'cap_house_se1', propKey: 'house_medieval', x: 10012.5, y: 10009.5, scaleMult: 1.02 },
  { id: 'cap_house_se2', propKey: 'blacksmith_shop', x: 10011.8, y: 10015.4, flipX: true, scaleMult: 0.94 },

  // 四向石造城門雙側守衛塔與迎賓火盆
  { id: 'gate_e1', propKey: 'gate_pillar', x: SAFE_ZONE.maxX, y: 9996.4 },
  { id: 'gate_e2', propKey: 'gate_pillar', x: SAFE_ZONE.maxX, y: 10003.6 },
  { id: 'gate_w1', propKey: 'gate_pillar', x: SAFE_ZONE.minX, y: 9996.4 },
  { id: 'gate_w2', propKey: 'gate_pillar', x: SAFE_ZONE.minX, y: 10003.6 },
  { id: 'gate_n1', propKey: 'gate_pillar', x: 9996.4, y: SAFE_ZONE.minY },
  { id: 'gate_n2', propKey: 'gate_pillar', x: 10003.6, y: SAFE_ZONE.minY },
  { id: 'gate_s1', propKey: 'gate_pillar', x: 9996.4, y: SAFE_ZONE.maxY },
  { id: 'gate_s2', propKey: 'gate_pillar', x: 10003.6, y: SAFE_ZONE.maxY },

  { id: 'brz_ge1', propKey: 'brazier_fire', x: 10018.4, y: 9997.4 },
  { id: 'brz_ge2', propKey: 'brazier_fire', x: 10018.4, y: 10002.6 },
  { id: 'brz_gw1', propKey: 'brazier_fire', x: 9981.6, y: 9997.4 },
  { id: 'brz_gw2', propKey: 'brazier_fire', x: 9981.6, y: 10002.6 },
  { id: 'brz_gs1', propKey: 'brazier_fire', x: 9997.4, y: 10018.4 },
  { id: 'brz_gs2', propKey: 'brazier_fire', x: 10002.6, y: 10018.4 },
  { id: 'brz_gn1', propKey: 'brazier_fire', x: 9997.4, y: 9981.6 },
  { id: 'brz_gn2', propKey: 'brazier_fire', x: 10002.6, y: 9981.6 },

  // 主城步道點綴火盆
  { id: 'brz_ave_e1', propKey: 'brazier_fire', x: 10011, y: 9997.5 },
  { id: 'brz_ave_e2', propKey: 'brazier_fire', x: 10011, y: 10002.5 },
  { id: 'brz_ave_w1', propKey: 'brazier_fire', x: 9989, y: 9997.5 },
  { id: 'brz_ave_w2', propKey: 'brazier_fire', x: 9989, y: 10002.5 },

  // ==================== 2. 古魯丁溪流石橋（10060, 10000） ====================
  { id: 'brg_e_p1', propKey: 'gate_pillar', x: 10055.2, y: 9997.6, scaleMult: 0.72 },
  { id: 'brg_e_p2', propKey: 'gate_pillar', x: 10055.2, y: 10002.4, scaleMult: 0.72 },
  { id: 'brg_e_p3', propKey: 'gate_pillar', x: 10064.8, y: 9997.6, scaleMult: 0.72 },
  { id: 'brg_e_p4', propKey: 'gate_pillar', x: 10064.8, y: 10002.4, scaleMult: 0.72 },
  { id: 'brg_e_b1', propKey: 'brazier_fire', x: 10054.5, y: 9998.5 },
  { id: 'brg_e_b2', propKey: 'brazier_fire', x: 10065.5, y: 10001.5 },

  // ==================== 3. 妖魔部落要塞（10140, 9940） ====================
  { id: 'orc_fire_center', propKey: 'campfire', x: 10140, y: 9940, scaleMult: 1.25 },
  { id: 'orc_fire_w', propKey: 'campfire', x: 10128, y: 9938 },
  { id: 'orc_fire_e', propKey: 'campfire', x: 10150, y: 9944 },
  { id: 'orc_tent_nw', propKey: 'orc_tent', x: 10131, y: 9931, scaleMult: 0.92 },
  { id: 'orc_tent_ne', propKey: 'orc_tent', x: 10149, y: 9932, flipX: true, scaleMult: 0.96 },
  { id: 'orc_tent_se', propKey: 'orc_tent', x: 10148, y: 9950, scaleMult: 0.88 },
  { id: 'orc_crates_1', propKey: 'crates_barrels', x: 10135, y: 9945 },
  { id: 'orc_crates_2', propKey: 'crates_barrels', x: 10144, y: 9936, flipX: true },

  // ==================== 4. 荒廢墓園與地監石門（9900, 10120） ====================
  { id: 'grv_dungeon_gate', propKey: 'dungeon_gate', x: 9900, y: 10096.5, scaleMult: 1.38 },
  { id: 'grv_brz_g1', propKey: 'brazier_fire', x: 9896.5, y: 10099.5 },
  { id: 'grv_brz_g2', propKey: 'brazier_fire', x: 9903.5, y: 10099.5 },
  { id: 'grv_arch_1', propKey: 'broken_arch', x: 9912, y: 10112, scaleMult: 1.15 },
  { id: 'grv_arch_2', propKey: 'broken_arch', x: 9888, y: 10126, flipX: true, scaleMult: 1.1 },
  { id: 'grv_tomb_1', propKey: 'gravestone', x: 9893, y: 10110 },
  { id: 'grv_tomb_2', propKey: 'gravestone', x: 9897, y: 10113, flipX: true },
  { id: 'grv_tomb_3', propKey: 'gravestone', x: 9904, y: 10111 },
  { id: 'grv_tomb_4', propKey: 'gravestone', x: 9908, y: 10117, flipX: true },
  { id: 'grv_tomb_5', propKey: 'gravestone', x: 9892, y: 10123 },
  { id: 'grv_tomb_6', propKey: 'gravestone', x: 9900, y: 10126, flipX: true },
  { id: 'grv_tomb_7', propKey: 'gravestone', x: 9907, y: 10129 },
  { id: 'grv_tomb_8', propKey: 'gravestone', x: 9895, y: 10134, flipX: true },

  // ==================== 5. 死亡騎士深淵祭壇（10220, 10220） ====================
  { id: 'alt_brz_1', propKey: 'brazier_fire', x: 10212, y: 10212, scaleMult: 1.2 },
  { id: 'alt_brz_2', propKey: 'brazier_fire', x: 10228, y: 10212, scaleMult: 1.2 },
  { id: 'alt_brz_3', propKey: 'brazier_fire', x: 10212, y: 10228, scaleMult: 1.2 },
  { id: 'alt_brz_4', propKey: 'brazier_fire', x: 10228, y: 10228, scaleMult: 1.2 },
  { id: 'alt_brz_5', propKey: 'brazier_fire', x: 10208, y: 10220, scaleMult: 1.15 },
  { id: 'alt_brz_6', propKey: 'brazier_fire', x: 10232, y: 10220, scaleMult: 1.15 },
];

// Index handcrafted props by world chunk (cx, cy) once at module init (O(1) lookup)
const handcraftedByChunk = new Map<string, WorldPropPlacement[]>();
for (const p of HANDCRAFTED_PROPS) {
  const cx = Math.floor(p.x / CHUNK_SIZE);
  const cy = Math.floor(p.y / CHUNK_SIZE);
  const key = `${cx},${cy}`;
  let list = handcraftedByChunk.get(key);
  if (!list) {
    list = [];
    handcraftedByChunk.set(key, list);
  }
  list.push(p);
}

class WorldPropStreamer {
  private chunkCache = new Map<string, WorldPropPlacement[]>();

  private buildChunkProps(cx: number, cy: number): WorldPropPlacement[] {
    const key = `${cx},${cy}`;
    const props: WorldPropPlacement[] = [...(handcraftedByChunk.get(key) ?? [])];

    const baseX = cx * CHUNK_SIZE;
    const baseY = cy * CHUNK_SIZE;
    const endX = Math.min(MAP_WIDTH - 1, baseX + CHUNK_SIZE - 1);
    const endY = Math.min(MAP_HEIGHT - 1, baseY + CHUNK_SIZE - 1);

    for (let y = baseY; y <= endY; y++) {
      for (let x = baseX; x <= endX; x++) {
        const tile = getTileAt(x, y);
        const h = hash2i(x, y, 503);

        if (tile === 'wall') {
          if (isInSafeZone(x, y)) {
            const isGateCorner =
              ((x === SAFE_ZONE.minX || x === SAFE_ZONE.maxX) && (y === 9996 || y === 10004)) ||
              ((y === SAFE_ZONE.minY || y === SAFE_ZONE.maxY) && (x === 9996 || x === 10004));
            if (!isGateCorner && (x + y) % 2 === 0) {
              props.push({
                id: `wall_${x}_${y}`,
                propKey: 'wall_gothic',
                x,
                y,
                flipX: y === SAFE_ZONE.minY || y === SAFE_ZONE.maxY,
              });
            }
          } else if ((x + y) % 2 === 0) {
            const biome = getBiomeAt(x, y);
            props.push({
              id: `bwall_${x}_${y}`,
              propKey: biome === 'orc_wasteland' ? 'orc_palisade' : 'iron_fence',
              x,
              y,
              flipX: h > 0.5,
              scaleMult: 0.88 + h * 0.16,
            });
          }
        } else if (tile === 'tree') {
          const biome = getBiomeAt(x, y);
          // Rich multi-species foliage: live pines & ancient oaks in forests, dead trees only in cursed/swamp/scorched zones
          let propKey = 'tree_pine_lush';
          if (biome === 'gludin_forest' || biome === 'capital') {
            propKey = h < 0.52 ? 'tree_pine_lush' : h < 0.88 ? 'tree_oak_ancient' : 'bush_wild';
          } else if (biome === 'swamp_valley') {
            propKey = h < 0.55 ? 'tree_oak_ancient' : 'tree_dead';
          } else {
            propKey = h < 0.7 ? 'tree_dead' : 'tree_pine';
          }
          props.push({
            id: `tree_${x}_${y}`,
            propKey,
            x,
            y,
            flipX: hash2i(x, y, 509) > 0.5,
            scaleMult: propKey === 'bush_wild' ? 0.55 + h * 0.25 : 0.86 + h * 0.34,
          });
        } else if (tile === 'ruin') {
          const biome = getBiomeAt(x, y);
          props.push({
            id: `ruin_${x}_${y}`,
            propKey: biome === 'abyssal_scorched' ? 'obsidian_pillar' : 'ruin_pillar',
            x,
            y,
            flipX: h > 0.5,
            scaleMult: 0.92 + h * 0.22,
          });
        } else if (tile === 'mountain' && (x % 3 === 0) && (y % 3 === 0)) {
          props.push({
            id: `mnt_${x}_${y}`,
            propKey: 'mountain_rock',
            x,
            y,
            flipX: h > 0.5,
            scaleMult: 1.25 + h * 0.5,
          });
        } else if (tile === 'graveyard' && h > 0.965 && Math.hypot(x - 9900, y - 10120) > 26) {
          props.push({
            id: `gtomb_${x}_${y}`,
            propKey: 'gravestone',
            x,
            y,
            flipX: hash2i(x, y, 521) > 0.5,
            scaleMult: 0.88 + (h - 0.965) * 6,
          });
        }
      }
    }

    return props;
  }

  getPropsInTileBounds(minTx: number, maxTx: number, minTy: number, maxTy: number): WorldPropPlacement[] {
    const startCX = Math.max(0, Math.floor(minTx / CHUNK_SIZE));
    const endCX = Math.min(Math.floor((MAP_WIDTH - 1) / CHUNK_SIZE), Math.floor(maxTx / CHUNK_SIZE));
    const startCY = Math.max(0, Math.floor(minTy / CHUNK_SIZE));
    const endCY = Math.min(Math.floor((MAP_HEIGHT - 1) / CHUNK_SIZE), Math.floor(maxTy / CHUNK_SIZE));

    const out: WorldPropPlacement[] = [];
    for (let cy = startCY; cy <= endCY; cy++) {
      for (let cx = startCX; cx <= endCX; cx++) {
        const key = `${cx},${cy}`;
        let list = this.chunkCache.get(key);
        if (list) {
          this.chunkCache.delete(key);
          this.chunkCache.set(key, list);
        } else {
          list = this.buildChunkProps(cx, cy);
          this.chunkCache.set(key, list);
          if (this.chunkCache.size > MAX_PROP_CHUNKS) {
            const oldest = this.chunkCache.keys().next().value;
            if (oldest !== undefined) this.chunkCache.delete(oldest);
          }
        }
        for (const p of list) {
          if (p.x >= minTx - 2 && p.x <= maxTx + 2 && p.y >= minTy - 2 && p.y <= maxTy + 2) {
            out.push(p);
          }
        }
      }
    }
    return out;
  }
}

export const worldPropStreamer = new WorldPropStreamer();
