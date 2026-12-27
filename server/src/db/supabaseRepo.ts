import crypto from 'node:crypto';
import {
  CLASSES,
  DEFAULT_PSS_CONFIG,
  getDefaultHotbar,
  getItemTemplate,
  ITEM_LIST,
  SAFE_ZONE,
  type BaseStats,
  type BookmarkEntry,
  type CharacterDoc,
  type ClassType,
  type ElfElement,
  type EventLogEntry,
  type HotbarSlot,
  type InventoryItem,
  type MapId,
  type PledgeRank,
  type PolymorphId,
  type PssConfig,
  type ServerConfig,
  type UserProfile,
} from '@lineage/shared';
import { isGmEmail } from '../auth/supabaseAuth.js';
import { getDefaultBaseStats, totalStatPointsForLevel } from '../game/CombatFormula.js';
import { getSupabaseAdmin } from './supabaseClient.js';

const LOGIN_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

export const STACKABLE_TEMPLATE_IDS: string[] = ITEM_LIST.filter((i) => i.stackable).map((i) => i.id);

interface AccountRow {
  uid: string;
  email: string;
  display_name: string;
  role: 'player' | 'gm';
  is_banned: boolean;
  ban_reason: string | null;
  created_at: string;
  last_login_at: string;
}

interface CharacterRow {
  id: string;
  owner_uid: string;
  owner_email: string;
  name: string;
  class_type: ClassType;
  level: number;
  exp: number;
  exp_debt: number;
  hp: number;
  max_hp: number;
  mp: number;
  max_mp: number;
  gold: number;
  alignment: number;
  map_id: string;
  pos_x: number;
  pos_y: number;
  auto_potion_enabled: boolean;
  auto_potion_threshold: number;
  base_stats: BaseStats | null;
  stat_points: number | null;
  bookmarks: BookmarkEntry[] | null;
  pss_config: PssConfig | null;
  active_polymorph: { polyId: PolymorphId; expiresAt: number } | null;
  pledge_id: string | null;
  pledge_rank: PledgeRank | null;
  learned_skills: string[] | null;
  elf_element: ElfElement | null;
  hotbar: HotbarSlot[] | null;
  inventory: InventoryItem[] | null;
  created_at: string;
  updated_at: string;
}

interface EventLogRow {
  id: string;
  category: EventLogEntry['category'];
  message: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

function mapAccountRow(row: AccountRow): UserProfile {
  return {
    uid: row.uid,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    isBanned: Boolean(row.is_banned),
    banReason: row.ban_reason ?? null,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  };
}

function mapCharacterRow(row: CharacterRow): CharacterDoc {
  return {
    id: row.id,
    ownerId: row.owner_uid,
    ownerEmail: row.owner_email,
    name: row.name,
    classType: row.class_type,
    level: Number(row.level),
    exp: Number(row.exp),
    expDebt: Number(row.exp_debt ?? 0),
    hp: Number(row.hp),
    maxHp: Number(row.max_hp),
    mp: Number(row.mp),
    maxMp: Number(row.max_mp),
    gold: Number(row.gold),
    alignment: Number(row.alignment),
    mapId: (row.map_id || 'world') as MapId,
    posX: Number(row.pos_x),
    posY: Number(row.pos_y),
    autoPotionEnabled: Boolean(row.auto_potion_enabled),
    autoPotionThreshold: Number(row.auto_potion_threshold),
    baseStats: row.base_stats ?? getDefaultBaseStats(row.class_type),
    statPoints: row.stat_points ?? totalStatPointsForLevel(Number(row.level)),
    bookmarks: Array.isArray(row.bookmarks) ? row.bookmarks : [],
    pssConfig: row.pss_config ?? { ...DEFAULT_PSS_CONFIG },
    activePolymorph: row.active_polymorph ?? null,
    pledgeId: row.pledge_id ?? null,
    pledgeRank: row.pledge_rank ?? null,
    learnedSkills: Array.isArray(row.learned_skills) ? row.learned_skills : [],
    elfElement: row.elf_element ?? null,
    hotbar: Array.isArray(row.hotbar) ? row.hotbar : getDefaultHotbar(row.class_type),
    inventory: Array.isArray(row.inventory) ? row.inventory : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function makeItemId(): string {
  return `itm_${crypto.randomUUID().slice(0, 12)}`;
}

function buildStarterInventory(characterId: string, classType: ClassType): InventoryItem[] {
  const cls = CLASSES[classType];
  const weaponTpl = getItemTemplate(cls.starterWeaponId)!;
  const armorTpl = getItemTemplate(cls.starterArmorId)!;
  return [
    {
      id: makeItemId(),
      characterId,
      itemTemplateId: cls.starterWeaponId,
      quantity: 1,
      enchantLevel: 0,
      isEquipped: true,
      equipSlot: weaponTpl.equipSlot ?? 'weapon',
    },
    {
      id: makeItemId(),
      characterId,
      itemTemplateId: cls.starterArmorId,
      quantity: 1,
      enchantLevel: 0,
      isEquipped: true,
      equipSlot: armorTpl.equipSlot ?? 'armor',
    },
    {
      id: makeItemId(),
      characterId,
      itemTemplateId: 'pot_red',
      quantity: 20,
      enchantLevel: 0,
      isEquipped: false,
      equipSlot: null,
    },
    {
      id: makeItemId(),
      characterId,
      itemTemplateId: 'pot_orange',
      quantity: 10,
      enchantLevel: 0,
      isEquipped: false,
      equipSlot: null,
    },
    {
      id: makeItemId(),
      characterId,
      itemTemplateId: 'pot_green',
      quantity: 5,
      enchantLevel: 0,
      isEquipped: false,
      equipSlot: null,
    },
    {
      id: makeItemId(),
      characterId,
      itemTemplateId: 'scr_return',
      quantity: 5,
      enchantLevel: 0,
      isEquipped: false,
      equipSlot: null,
    },
    {
      id: makeItemId(),
      characterId,
      itemTemplateId: 'scr_weapon',
      quantity: 2,
      enchantLevel: 0,
      isEquipped: false,
      equipSlot: null,
    },
    {
      id: makeItemId(),
      characterId,
      itemTemplateId: 'scr_armor',
      quantity: 2,
      enchantLevel: 0,
      isEquipped: false,
      equipSlot: null,
    },
    {
      id: makeItemId(),
      characterId,
      itemTemplateId: 'scr_poly',
      quantity: 3,
      enchantLevel: 0,
      isEquipped: false,
      equipSlot: null,
    },
    {
      id: makeItemId(),
      characterId,
      itemTemplateId: 'scr_teleport',
      quantity: 5,
      enchantLevel: 0,
      isEquipped: false,
      equipSlot: null,
    },
  ];
}

export async function upsertUserFromAuth(decoded: {
  uid: string;
  email?: string;
  name?: string;
}): Promise<UserProfile> {
  const db = getSupabaseAdmin();
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const email = (decoded.email ?? '').toLowerCase();
  const displayName = decoded.name || (email ? email.split('@')[0] : '冒險者');

  const { data: existing, error: selErr } = await db
    .from('accounts')
    .select('*')
    .eq('uid', decoded.uid)
    .maybeSingle<AccountRow>();

  if (selErr) throw selErr;

  if (existing) {
    const role: 'player' | 'gm' = isGmEmail(email || existing.email) ? 'gm' : existing.role;
    const needsWrite =
      role !== existing.role ||
      (Boolean(email) && email !== existing.email) ||
      (Boolean(displayName) && displayName !== existing.display_name) ||
      nowMs - Date.parse(existing.last_login_at || '1970-01-01') > LOGIN_REFRESH_INTERVAL_MS;

    if (!needsWrite) {
      return mapAccountRow(existing);
    }

    const { data: updated, error: updErr } = await db
      .from('accounts')
      .update({
        email: email || existing.email,
        display_name: displayName || existing.display_name,
        role,
        last_login_at: now,
      })
      .eq('uid', decoded.uid)
      .select('*')
      .single<AccountRow>();

    if (updErr) throw updErr;
    return mapAccountRow(updated);
  }

  const { count, error: countErr } = await db.from('accounts').select('uid', { count: 'exact', head: true });
  if (countErr) throw countErr;

  const role: 'player' | 'gm' = isGmEmail(email) || (count ?? 0) === 0 ? 'gm' : 'player';
  const { data: inserted, error: insErr } = await db
    .from('accounts')
    .upsert(
      {
        uid: decoded.uid,
        email,
        display_name: displayName,
        role,
        is_banned: false,
        ban_reason: null,
        created_at: now,
        last_login_at: now,
      },
      { onConflict: 'uid' },
    )
    .select('*')
    .single<AccountRow>();

  if (insErr) throw insErr;
  return mapAccountRow(inserted);
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.from('accounts').select('*').eq('uid', uid).maybeSingle<AccountRow>();
  if (error) throw error;
  return data ? mapAccountRow(data) : null;
}

export async function listAllUsers(): Promise<UserProfile[]> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('accounts')
    .select('*')
    .order('created_at', { ascending: true })
    .returns<AccountRow[]>();
  if (error) throw error;
  return (data ?? []).map(mapAccountRow);
}

export async function setUserBan(uid: string, isBanned: boolean, reason: string | null): Promise<void> {
  const db = getSupabaseAdmin();
  const banReason = isBanned ? reason || '違反遊戲規章' : null;
  const { error } = await db
    .from('accounts')
    .update({ is_banned: isBanned, ban_reason: banReason })
    .eq('uid', uid);
  if (error) throw error;
}

export async function listCharactersByOwner(ownerUid: string): Promise<CharacterDoc[]> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('characters')
    .select('*')
    .eq('owner_uid', ownerUid)
    .order('created_at', { ascending: true })
    .returns<CharacterRow[]>();
  if (error) throw error;
  return (data ?? []).map(mapCharacterRow);
}

export async function findCharacterById(id: string): Promise<CharacterDoc | null> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.from('characters').select('*').eq('id', id).maybeSingle<CharacterRow>();
  if (error) throw error;
  return data ? mapCharacterRow(data) : null;
}

export async function findCharacterByName(name: string): Promise<CharacterDoc | null> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('characters')
    .select('*')
    .eq('name', name)
    .limit(1)
    .maybeSingle<CharacterRow>();
  if (error) throw error;
  return data ? mapCharacterRow(data) : null;
}

export async function listAllCharacters(): Promise<CharacterDoc[]> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('characters')
    .select('*')
    .order('created_at', { ascending: true })
    .returns<CharacterRow[]>();
  if (error) throw error;
  return (data ?? []).map(mapCharacterRow);
}

export async function createCharacterDoc(params: {
  ownerId: string;
  ownerEmail: string;
  name: string;
  classType: ClassType;
  level?: number;
  gold?: number;
  x?: number;
  y?: number;
}): Promise<CharacterDoc> {
  const db = getSupabaseAdmin();
  const id = `chr_${crypto.randomUUID().slice(0, 12)}`;
  const cls = CLASSES[params.classType];
  const level = params.level ?? 1;
  const maxHp = cls.baseHp + (level - 1) * cls.hpPerLevel;
  const maxMp = cls.baseMp + (level - 1) * cls.mpPerLevel;
  const now = new Date().toISOString();

  const row = {
    id,
    owner_uid: params.ownerId,
    owner_email: params.ownerEmail,
    name: params.name,
    class_type: params.classType,
    level,
    exp: 0,
    exp_debt: 0,
    hp: maxHp,
    max_hp: maxHp,
    mp: maxMp,
    max_mp: maxMp,
    gold: params.gold ?? 3000,
    alignment: 0,
    map_id: 'world',
    pos_x: params.x ?? SAFE_ZONE.spawnX,
    pos_y: params.y ?? SAFE_ZONE.spawnY,
    auto_potion_enabled: true,
    auto_potion_threshold: 60,
    base_stats: getDefaultBaseStats(params.classType),
    stat_points: totalStatPointsForLevel(level),
    bookmarks: [],
    pss_config: { ...DEFAULT_PSS_CONFIG },
    active_polymorph: null,
    pledge_id: null,
    pledge_rank: null,
    learned_skills: [],
    elf_element: null,
    hotbar: getDefaultHotbar(params.classType),
    inventory: buildStarterInventory(id, params.classType),
    created_at: now,
    updated_at: now,
  };

  const { data, error } = await db.from('characters').insert(row).select('*').single<CharacterRow>();
  if (error) throw error;
  return mapCharacterRow(data);
}

export async function saveCharacterDoc(doc: Partial<CharacterDoc> & { id: string }): Promise<void> {
  const db = getSupabaseAdmin();
  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (doc.ownerId !== undefined) patch.owner_uid = doc.ownerId;
  if (doc.ownerEmail !== undefined) patch.owner_email = doc.ownerEmail;
  if (doc.name !== undefined) patch.name = doc.name;
  if (doc.classType !== undefined) patch.class_type = doc.classType;
  if (doc.level !== undefined) patch.level = doc.level;
  if (doc.exp !== undefined) patch.exp = doc.exp;
  if (doc.expDebt !== undefined) patch.exp_debt = doc.expDebt;
  if (doc.hp !== undefined) patch.hp = doc.hp;
  if (doc.maxHp !== undefined) patch.max_hp = doc.maxHp;
  if (doc.mp !== undefined) patch.mp = doc.mp;
  if (doc.maxMp !== undefined) patch.max_mp = doc.maxMp;
  if (doc.gold !== undefined) patch.gold = doc.gold;
  if (doc.alignment !== undefined) patch.alignment = doc.alignment;
  if (doc.mapId !== undefined) patch.map_id = doc.mapId;
  if (doc.posX !== undefined) patch.pos_x = doc.posX;
  if (doc.posY !== undefined) patch.pos_y = doc.posY;
  if (doc.autoPotionEnabled !== undefined) patch.auto_potion_enabled = doc.autoPotionEnabled;
  if (doc.autoPotionThreshold !== undefined) patch.auto_potion_threshold = doc.autoPotionThreshold;
  if (doc.baseStats !== undefined) patch.base_stats = doc.baseStats;
  if (doc.statPoints !== undefined) patch.stat_points = doc.statPoints;
  if (doc.bookmarks !== undefined) patch.bookmarks = doc.bookmarks;
  if (doc.pssConfig !== undefined) patch.pss_config = doc.pssConfig;
  if (doc.activePolymorph !== undefined) patch.active_polymorph = doc.activePolymorph;
  if (doc.pledgeId !== undefined) patch.pledge_id = doc.pledgeId;
  if (doc.pledgeRank !== undefined) patch.pledge_rank = doc.pledgeRank;
  if (doc.learnedSkills !== undefined) patch.learned_skills = doc.learnedSkills;
  if (doc.elfElement !== undefined) patch.elf_element = doc.elfElement;
  if (doc.hotbar !== undefined) patch.hotbar = doc.hotbar;
  if (doc.inventory !== undefined) patch.inventory = doc.inventory;

  const { error } = await db.from('characters').update(patch).eq('id', doc.id);
  if (error) throw error;
}

export async function getServerConfigDoc(): Promise<ServerConfig> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('server_config')
    .select('exp_rate, drop_rate, enchant_base_success_rate')
    .eq('id', 'global')
    .maybeSingle<{ exp_rate: number; drop_rate: number; enchant_base_success_rate: number }>();

  if (error) throw error;

  if (!data) {
    const defaults: ServerConfig = { expRate: 1.0, dropRate: 1.0, enchantBaseSuccessRate: 33 };
    await setServerConfigDoc(defaults);
    return defaults;
  }

  return {
    expRate: Number(data.exp_rate ?? 1.0),
    dropRate: Number(data.drop_rate ?? 1.0),
    enchantBaseSuccessRate: Number(data.enchant_base_success_rate ?? 33),
  };
}

export async function setServerConfigDoc(config: ServerConfig): Promise<void> {
  const db = getSupabaseAdmin();
  const { error } = await db.from('server_config').upsert(
    {
      id: 'global',
      exp_rate: config.expRate,
      drop_rate: config.dropRate,
      enchant_base_success_rate: config.enchantBaseSuccessRate,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' },
  );
  if (error) throw error;
}

export async function insertEventLogDoc(
  category: EventLogEntry['category'],
  message: string,
  metadata?: Record<string, unknown>,
): Promise<EventLogEntry> {
  const db = getSupabaseAdmin();
  const id = `log_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
  const createdAt = new Date().toISOString();

  const { data, error } = await db
    .from('event_logs')
    .insert({
      id,
      category,
      message,
      metadata: metadata ?? null,
      created_at: createdAt,
    })
    .select('*')
    .single<EventLogRow>();

  if (error) throw error;

  return {
    id: data.id,
    category: data.category,
    message: data.message,
    metadata: data.metadata ?? undefined,
    createdAt: data.created_at,
  };
}

export async function getRecentEventLogsDoc(limit = 40): Promise<EventLogEntry[]> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('event_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)
    .returns<EventLogRow[]>();

  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id,
    category: row.category,
    message: row.message,
    metadata: row.metadata ?? undefined,
    createdAt: row.created_at,
  }));
}

export function addItemToInventoryArray(
  characterId: string,
  inventory: InventoryItem[],
  itemTemplateId: string,
  quantity = 1,
  enchantLevel = 0,
): InventoryItem[] {
  const tpl = getItemTemplate(itemTemplateId);
  if (!tpl) throw new Error(`Unknown item template: ${itemTemplateId}`);
  const next = inventory.map((i) => ({ ...i }));

  if (tpl.stackable) {
    const existing = next.find((i) => i.itemTemplateId === itemTemplateId);
    if (existing) {
      existing.quantity += quantity;
      return next;
    }
    next.push({
      id: makeItemId(),
      characterId,
      itemTemplateId,
      quantity,
      enchantLevel: 0,
      isEquipped: false,
      equipSlot: null,
    });
    return next;
  }

  for (let i = 0; i < quantity; i++) {
    next.push({
      id: makeItemId(),
      characterId,
      itemTemplateId,
      quantity: 1,
      enchantLevel,
      isEquipped: false,
      equipSlot: null,
    });
  }
  return next;
}

export function consumeItemFromInventoryArray(
  inventory: InventoryItem[],
  itemId: string,
  amount = 1,
): InventoryItem[] {
  const next: InventoryItem[] = [];
  for (const item of inventory) {
    if (item.id !== itemId) {
      next.push(item);
      continue;
    }
    const remaining = item.quantity - amount;
    if (remaining > 0) {
      next.push({ ...item, quantity: remaining });
    }
  }
  return next;
}
