import {
  CLASSES,
  getDefaultHotbar,
  getItemTemplate,
  SAFE_ZONE,
  type ClassType,
  type EquipSlot,
  type EventLogEntry,
  type HotbarSlot,
  type InventoryItem,
  type ServerConfig,
} from '@lineage/shared';
import { db } from './database.js';

export interface AccountRow {
  id: number;
  username: string;
  password_hash: string;
  role: 'player' | 'gm';
  is_banned: number;
  ban_reason: string | null;
  created_at: string;
  last_login_at: string | null;
}

export interface CharacterRow {
  id: number;
  account_id: number;
  name: string;
  class_type: ClassType;
  level: number;
  exp: number;
  hp: number;
  max_hp: number;
  mp: number;
  max_mp: number;
  gold: number;
  alignment: number;
  pos_x: number;
  pos_y: number;
  auto_potion_enabled: number;
  auto_potion_threshold: number;
  hotbar_json: string;
}

interface InventoryRow {
  id: number;
  character_id: number;
  item_template_id: string;
  quantity: number;
  enchant_level: number;
  is_equipped: number;
  equip_slot: EquipSlot | null;
}

function mapInventoryRow(row: InventoryRow): InventoryItem {
  return {
    id: row.id,
    characterId: row.character_id,
    itemTemplateId: row.item_template_id,
    quantity: row.quantity,
    enchantLevel: row.enchant_level,
    isEquipped: row.is_equipped === 1,
    equipSlot: row.equip_slot,
  };
}

export function findAccountByUsername(username: string): AccountRow | undefined {
  return db.prepare('SELECT * FROM accounts WHERE username = ?').get(username) as AccountRow | undefined;
}

export function findAccountById(id: number): AccountRow | undefined {
  return db.prepare('SELECT * FROM accounts WHERE id = ?').get(id) as AccountRow | undefined;
}

export function createAccount(username: string, passwordHash: string, role: 'player' | 'gm' = 'player'): AccountRow {
  const res = db
    .prepare('INSERT INTO accounts (username, password_hash, role) VALUES (?, ?, ?)')
    .run(username, passwordHash, role);
  return findAccountById(Number(res.lastInsertRowid))!;
}

export function updateAccountLastLogin(accountId: number): void {
  db.prepare('UPDATE accounts SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?').run(accountId);
}

export function setAccountBan(accountId: number, isBanned: boolean, reason: string | null): void {
  db.prepare('UPDATE accounts SET is_banned = ?, ban_reason = ? WHERE id = ?').run(
    isBanned ? 1 : 0,
    isBanned ? reason || '違反遊戲規章' : null,
    accountId,
  );
}

export function listCharactersByAccount(accountId: number): CharacterRow[] {
  return db.prepare('SELECT * FROM characters WHERE account_id = ? ORDER BY id ASC').all(accountId) as CharacterRow[];
}

export function findCharacterById(id: number): CharacterRow | undefined {
  return db.prepare('SELECT * FROM characters WHERE id = ?').get(id) as CharacterRow | undefined;
}

export function findCharacterByName(name: string): CharacterRow | undefined {
  return db.prepare('SELECT * FROM characters WHERE name = ?').get(name) as CharacterRow | undefined;
}

export function listAllCharactersWithAccount(): Array<CharacterRow & { username: string; account_role: string; is_banned: number; ban_reason: string | null }> {
  return db
    .prepare(
      `SELECT c.*, a.username, a.role AS account_role, a.is_banned, a.ban_reason
       FROM characters c
       JOIN accounts a ON a.id = c.account_id
       ORDER BY c.id ASC`,
    )
    .all() as Array<CharacterRow & { username: string; account_role: string; is_banned: number; ban_reason: string | null }>;
}

export function createCharacter(params: {
  accountId: number;
  name: string;
  classType: ClassType;
  level?: number;
  gold?: number;
  x?: number;
  y?: number;
}): CharacterRow {
  const cls = CLASSES[params.classType];
  const level = params.level ?? 1;
  const maxHp = cls.baseHp + (level - 1) * cls.hpPerLevel;
  const maxMp = cls.baseMp + (level - 1) * cls.mpPerLevel;
  const hotbar = getDefaultHotbar(params.classType);

  const tx = db.transaction(() => {
    const res = db
      .prepare(
        `INSERT INTO characters
         (account_id, name, class_type, level, exp, hp, max_hp, mp, max_mp, gold, alignment, pos_x, pos_y, auto_potion_enabled, auto_potion_threshold, hotbar_json)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 0, ?, ?, 1, 60, ?)`,
      )
      .run(
        params.accountId,
        params.name,
        params.classType,
        level,
        maxHp,
        maxHp,
        maxMp,
        maxMp,
        params.gold ?? 1500,
        params.x ?? SAFE_ZONE.spawnX,
        params.y ?? SAFE_ZONE.spawnY,
        JSON.stringify(hotbar),
      );
    const charId = Number(res.lastInsertRowid);

    // Equip starter weapon & armor
    addItemToInventoryDb(charId, cls.starterWeaponId, 1, 0, true);
    addItemToInventoryDb(charId, cls.starterArmorId, 1, 0, true);
    // Starter consumables & scrolls so players can test immediately
    addItemToInventoryDb(charId, 'pot_red', 15, 0, false);
    addItemToInventoryDb(charId, 'pot_orange', 5, 0, false);
    addItemToInventoryDb(charId, 'pot_green', 3, 0, false);
    addItemToInventoryDb(charId, 'scr_return', 5, 0, false);
    addItemToInventoryDb(charId, 'scr_weapon', 2, 0, false);
    addItemToInventoryDb(charId, 'scr_armor', 2, 0, false);

    return findCharacterById(charId)!;
  });

  return tx();
}

export function saveCharacterState(params: {
  id: number;
  level: number;
  exp: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  gold: number;
  alignment: number;
  x: number;
  y: number;
  autoPotionEnabled: boolean;
  autoPotionThreshold: number;
  hotbar: HotbarSlot[];
}): void {
  db.prepare(
    `UPDATE characters
     SET level = ?, exp = ?, hp = ?, max_hp = ?, mp = ?, max_mp = ?, gold = ?, alignment = ?,
         pos_x = ?, pos_y = ?, auto_potion_enabled = ?, auto_potion_threshold = ?, hotbar_json = ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
  ).run(
    params.level,
    params.exp,
    params.hp,
    params.maxHp,
    params.mp,
    params.maxMp,
    params.gold,
    params.alignment,
    params.x,
    params.y,
    params.autoPotionEnabled ? 1 : 0,
    params.autoPotionThreshold,
    JSON.stringify(params.hotbar),
    params.id,
  );
}

export function getCharacterInventory(characterId: number): InventoryItem[] {
  const rows = db
    .prepare('SELECT * FROM inventory_items WHERE character_id = ? ORDER BY is_equipped DESC, id ASC')
    .all(characterId) as InventoryRow[];
  return rows.map(mapInventoryRow);
}

export function addItemToInventoryDb(
  characterId: number,
  itemTemplateId: string,
  quantity = 1,
  enchantLevel = 0,
  autoEquip = false,
): InventoryItem {
  const tpl = getItemTemplate(itemTemplateId);
  if (!tpl) {
    throw new Error(`Unknown item template: ${itemTemplateId}`);
  }

  if (tpl.stackable) {
    const existing = db
      .prepare('SELECT * FROM inventory_items WHERE character_id = ? AND item_template_id = ? LIMIT 1')
      .get(characterId, itemTemplateId) as InventoryRow | undefined;
    if (existing) {
      const nextQty = existing.quantity + quantity;
      db.prepare('UPDATE inventory_items SET quantity = ? WHERE id = ?').run(nextQty, existing.id);
      return mapInventoryRow({ ...existing, quantity: nextQty });
    }
  }

  const equipSlot = autoEquip && tpl.equipSlot ? tpl.equipSlot : null;
  const isEquipped = autoEquip && tpl.equipSlot ? 1 : 0;
  const res = db
    .prepare(
      `INSERT INTO inventory_items (character_id, item_template_id, quantity, enchant_level, is_equipped, equip_slot)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(characterId, itemTemplateId, tpl.stackable ? quantity : 1, enchantLevel, isEquipped, equipSlot);

  const inserted = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(Number(res.lastInsertRowid)) as InventoryRow;
  return mapInventoryRow(inserted);
}

export function consumeInventoryItemDb(itemId: number, amount = 1): { deleted: boolean; remaining: number } {
  const row = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(itemId) as InventoryRow | undefined;
  if (!row) return { deleted: true, remaining: 0 };
  const remaining = row.quantity - amount;
  if (remaining <= 0) {
    db.prepare('DELETE FROM inventory_items WHERE id = ?').run(itemId);
    return { deleted: true, remaining: 0 };
  }
  db.prepare('UPDATE inventory_items SET quantity = ? WHERE id = ?').run(remaining, itemId);
  return { deleted: false, remaining };
}

export function deleteInventoryItemDb(itemId: number): void {
  db.prepare('DELETE FROM inventory_items WHERE id = ?').run(itemId);
}

export function updateInventoryItemEquipDb(
  characterId: number,
  itemId: number,
  equip: boolean,
  slot: EquipSlot | null,
): void {
  const tx = db.transaction(() => {
    if (equip && slot) {
      // Unequip any existing item in the same slot
      db.prepare('UPDATE inventory_items SET is_equipped = 0, equip_slot = NULL WHERE character_id = ? AND equip_slot = ?').run(
        characterId,
        slot,
      );
      db.prepare('UPDATE inventory_items SET is_equipped = 1, equip_slot = ? WHERE id = ? AND character_id = ?').run(
        slot,
        itemId,
        characterId,
      );
    } else {
      db.prepare('UPDATE inventory_items SET is_equipped = 0, equip_slot = NULL WHERE id = ? AND character_id = ?').run(
        itemId,
        characterId,
      );
    }
  });
  tx();
}

export function updateInventoryItemEnchantDb(itemId: number, newEnchantLevel: number): void {
  db.prepare('UPDATE inventory_items SET enchant_level = ? WHERE id = ?').run(newEnchantLevel, itemId);
}

export function getServerConfigDb(): ServerConfig {
  const rows = db.prepare('SELECT key, value FROM server_config').all() as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    expRate: Number(map.get('exp_rate') ?? '1'),
    dropRate: Number(map.get('drop_rate') ?? '1'),
    enchantBaseSuccessRate: Number(map.get('enchant_base_success_rate') ?? '33'),
  };
}

export function setServerConfigDb(config: ServerConfig): void {
  const upsert = db.prepare(
    `INSERT INTO server_config (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`,
  );
  const tx = db.transaction(() => {
    upsert.run('exp_rate', String(config.expRate));
    upsert.run('drop_rate', String(config.dropRate));
    upsert.run('enchant_base_success_rate', String(config.enchantBaseSuccessRate));
  });
  tx();
}

export function insertEventLogDb(
  category: EventLogEntry['category'],
  message: string,
  metadata?: Record<string, unknown>,
): EventLogEntry {
  const res = db
    .prepare('INSERT INTO event_logs (category, message, metadata_json) VALUES (?, ?, ?)')
    .run(category, message, metadata ? JSON.stringify(metadata) : null);
  const row = db.prepare('SELECT * FROM event_logs WHERE id = ?').get(Number(res.lastInsertRowid)) as {
    id: number;
    category: EventLogEntry['category'];
    message: string;
    metadata_json: string | null;
    created_at: string;
  };
  return {
    id: row.id,
    category: row.category,
    message: row.message,
    metadata: row.metadata_json ? (JSON.parse(row.metadata_json) as Record<string, unknown>) : undefined,
    createdAt: row.created_at,
  };
}

export function getRecentEventLogsDb(limit = 50): EventLogEntry[] {
  const rows = db
    .prepare('SELECT * FROM event_logs ORDER BY id DESC LIMIT ?')
    .all(limit) as Array<{
    id: number;
    category: EventLogEntry['category'];
    message: string;
    metadata_json: string | null;
    created_at: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    category: row.category,
    message: row.message,
    metadata: row.metadata_json ? (JSON.parse(row.metadata_json) as Record<string, unknown>) : undefined,
    createdAt: row.created_at,
  }));
}

export function getDatabaseMetrics(): {
  totalAccounts: number;
  totalCharacters: number;
  totalGoldInCirculation: number;
} {
  const acc = db.prepare('SELECT COUNT(*) AS cnt FROM accounts').get() as { cnt: number };
  const chars = db.prepare('SELECT COUNT(*) AS cnt, COALESCE(SUM(gold), 0) AS total_gold FROM characters').get() as {
    cnt: number;
    total_gold: number;
  };
  return {
    totalAccounts: acc.cnt,
    totalCharacters: chars.cnt,
    totalGoldInCirculation: chars.total_gold,
  };
}
