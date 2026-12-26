import crypto from 'node:crypto';
import {
  CLASSES,
  getDefaultHotbar,
  getItemTemplate,
  SAFE_ZONE,
  type CharacterDoc,
  type ClassType,
  type EventLogEntry,
  type InventoryItem,
  type ServerConfig,
  type UserProfile,
} from '@lineage/shared';
import { firestore } from '../firebase.js';

const OWNER_GM_EMAIL = 'yo20ywork@gmail.com';

const usersCol = firestore.collection('users');
const charsCol = firestore.collection('characters');
const configCol = firestore.collection('serverConfig');
const logsCol = firestore.collection('eventLogs');

const USER_CACHE_TTL_MS = 5 * 60 * 1000;
const LIST_CACHE_TTL_MS = 60 * 1000;

const userProfileCache = new Map<string, { profile: UserProfile; fetchedAt: number }>();
const charByIdCache = new Map<string, { doc: CharacterDoc; fetchedAt: number }>();
let allUsersCache: { data: UserProfile[]; fetchedAt: number } | null = null;
let allCharsCache: { data: CharacterDoc[]; fetchedAt: number } | null = null;
let recentLogsCache: { data: EventLogEntry[]; fetchedAt: number } | null = null;

function isQuotaError(err: unknown): boolean {
  const e = err as { code?: number | string; message?: string } | null;
  return e?.code === 8 || e?.code === 'RESOURCE_EXHAUSTED' || String(e?.message ?? '').includes('RESOURCE_EXHAUSTED');
}

export function invalidateRepoListCaches(): void {
  allUsersCache = null;
  allCharsCache = null;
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
  ];
}

export async function upsertUserFromFirebase(decoded: {
  uid: string;
  email?: string;
  name?: string;
}): Promise<UserProfile> {
  const nowMs = Date.now();
  const email = (decoded.email ?? '').toLowerCase();
  const displayName = decoded.name || (email ? email.split('@')[0] : '冒險者');

  // Return cached profile without hammering Firestore on every REST/socket call
  const cached = userProfileCache.get(decoded.uid);
  if (cached && nowMs - cached.fetchedAt < USER_CACHE_TTL_MS) {
    return cached.profile;
  }

  const now = new Date(nowMs).toISOString();
  const ref = usersCol.doc(decoded.uid);

  try {
    const snap = await ref.get();
    if (snap.exists) {
      const existing = snap.data() as UserProfile;
      const role = email === OWNER_GM_EMAIL ? 'gm' : existing.role;
      const needsWrite =
        role !== existing.role ||
        (email && email !== existing.email) ||
        nowMs - Date.parse(existing.lastLoginAt || '1970-01-01') > USER_CACHE_TTL_MS;
      const updated: UserProfile = {
        ...existing,
        email: email || existing.email,
        displayName: displayName || existing.displayName,
        role,
        lastLoginAt: needsWrite ? now : existing.lastLoginAt,
      };
      if (needsWrite) {
        await ref.set(updated, { merge: true });
        allUsersCache = null;
      }
      userProfileCache.set(decoded.uid, { profile: updated, fetchedAt: nowMs });
      return updated;
    }

    // First user ever or project owner automatically receives GM role
    const existingUsersSnap = await usersCol.limit(1).get();
    const role: 'player' | 'gm' = email === OWNER_GM_EMAIL || existingUsersSnap.empty ? 'gm' : 'player';

    const profile: UserProfile = {
      uid: decoded.uid,
      email,
      displayName,
      role,
      isBanned: false,
      banReason: null,
      createdAt: now,
      lastLoginAt: now,
    };
    await ref.set(profile);
    userProfileCache.set(decoded.uid, { profile, fetchedAt: nowMs });
    allUsersCache = null;
    return profile;
  } catch (err) {
    if (cached && isQuotaError(err)) {
      console.warn('[firestoreRepo] Quota exceeded during upsertUserFromFirebase; serving cached profile for', decoded.uid);
      return cached.profile;
    }
    throw err;
  }
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const nowMs = Date.now();
  const cached = userProfileCache.get(uid);
  if (cached && nowMs - cached.fetchedAt < USER_CACHE_TTL_MS) {
    return cached.profile;
  }
  try {
    const snap = await usersCol.doc(uid).get();
    if (!snap.exists) return null;
    const profile = snap.data() as UserProfile;
    userProfileCache.set(uid, { profile, fetchedAt: nowMs });
    return profile;
  } catch (err) {
    if (cached && isQuotaError(err)) {
      return cached.profile;
    }
    throw err;
  }
}

export async function listAllUsers(forceFresh = false): Promise<UserProfile[]> {
  const nowMs = Date.now();
  if (!forceFresh && allUsersCache && nowMs - allUsersCache.fetchedAt < LIST_CACHE_TTL_MS) {
    return allUsersCache.data;
  }
  try {
    const snap = await usersCol.get();
    const data = snap.docs.map((d) => d.data() as UserProfile);
    allUsersCache = { data, fetchedAt: nowMs };
    for (const u of data) {
      userProfileCache.set(u.uid, { profile: u, fetchedAt: nowMs });
    }
    return data;
  } catch (err) {
    if (allUsersCache && isQuotaError(err)) {
      return allUsersCache.data;
    }
    throw err;
  }
}

export async function setUserBan(uid: string, isBanned: boolean, reason: string | null): Promise<void> {
  const banReason = isBanned ? reason || '違反遊戲規章' : null;
  await usersCol.doc(uid).set(
    {
      isBanned,
      banReason,
    },
    { merge: true },
  );
  const cached = userProfileCache.get(uid);
  if (cached) {
    cached.profile = { ...cached.profile, isBanned, banReason };
    cached.fetchedAt = Date.now();
  }
  allUsersCache = null;
}

const ownerCharsCache = new Map<string, { docs: CharacterDoc[]; fetchedAt: number }>();

export async function listCharactersByOwner(ownerId: string): Promise<CharacterDoc[]> {
  const nowMs = Date.now();
  if (allCharsCache && nowMs - allCharsCache.fetchedAt < LIST_CACHE_TTL_MS) {
    return allCharsCache.data
      .filter((c) => c.ownerId === ownerId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  const cachedOwner = ownerCharsCache.get(ownerId);
  if (cachedOwner && nowMs - cachedOwner.fetchedAt < LIST_CACHE_TTL_MS) {
    return cachedOwner.docs;
  }
  try {
    const snap = await charsCol.where('ownerId', '==', ownerId).get();
    const docs = snap.docs
      .map((d) => d.data() as CharacterDoc)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    ownerCharsCache.set(ownerId, { docs, fetchedAt: nowMs });
    for (const c of docs) {
      charByIdCache.set(c.id, { doc: c, fetchedAt: nowMs });
    }
    return docs;
  } catch (err) {
    if (cachedOwner && isQuotaError(err)) {
      return cachedOwner.docs;
    }
    throw err;
  }
}

export async function findCharacterById(id: string): Promise<CharacterDoc | null> {
  const nowMs = Date.now();
  const cached = charByIdCache.get(id);
  if (cached && nowMs - cached.fetchedAt < 10_000) {
    return cached.doc;
  }
  try {
    const snap = await charsCol.doc(id).get();
    if (!snap.exists) return null;
    const doc = snap.data() as CharacterDoc;
    charByIdCache.set(id, { doc, fetchedAt: nowMs });
    return doc;
  } catch (err) {
    if (cached && isQuotaError(err)) {
      return cached.doc;
    }
    throw err;
  }
}

export async function findCharacterByName(name: string): Promise<CharacterDoc | null> {
  const snap = await charsCol.where('name', '==', name).limit(1).get();
  return snap.empty ? null : (snap.docs[0].data() as CharacterDoc);
}

export async function listAllCharacters(forceFresh = false): Promise<CharacterDoc[]> {
  const nowMs = Date.now();
  if (!forceFresh && allCharsCache && nowMs - allCharsCache.fetchedAt < LIST_CACHE_TTL_MS) {
    return allCharsCache.data;
  }
  try {
    const snap = await charsCol.get();
    const data = snap.docs
      .map((d) => d.data() as CharacterDoc)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    allCharsCache = { data, fetchedAt: nowMs };
    for (const c of data) {
      charByIdCache.set(c.id, { doc: c, fetchedAt: nowMs });
    }
    return data;
  } catch (err) {
    if (allCharsCache && isQuotaError(err)) {
      return allCharsCache.data;
    }
    throw err;
  }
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
  const id = `chr_${crypto.randomUUID().slice(0, 12)}`;
  const cls = CLASSES[params.classType];
  const level = params.level ?? 1;
  const maxHp = cls.baseHp + (level - 1) * cls.hpPerLevel;
  const maxMp = cls.baseMp + (level - 1) * cls.mpPerLevel;
  const now = new Date().toISOString();

  const doc: CharacterDoc = {
    id,
    ownerId: params.ownerId,
    ownerEmail: params.ownerEmail,
    name: params.name,
    classType: params.classType,
    level,
    exp: 0,
    hp: maxHp,
    maxHp,
    mp: maxMp,
    maxMp,
    gold: params.gold ?? 3000,
    alignment: 0,
    posX: params.x ?? SAFE_ZONE.spawnX,
    posY: params.y ?? SAFE_ZONE.spawnY,
    autoPotionEnabled: true,
    autoPotionThreshold: 60,
    hotbar: getDefaultHotbar(params.classType),
    inventory: buildStarterInventory(id, params.classType),
    createdAt: now,
    updatedAt: now,
  };

  await charsCol.doc(id).set(doc);
  charByIdCache.set(id, { doc, fetchedAt: Date.now() });
  ownerCharsCache.delete(params.ownerId);
  allCharsCache = null;
  return doc;
}

export async function saveCharacterDoc(doc: Partial<CharacterDoc> & { id: string }): Promise<void> {
  const updatedAt = new Date().toISOString();
  const existing = charByIdCache.get(doc.id);
  if (existing) {
    existing.doc = { ...existing.doc, ...doc, updatedAt };
    existing.fetchedAt = Date.now();
    const ownerEntry = ownerCharsCache.get(existing.doc.ownerId);
    if (ownerEntry) {
      ownerEntry.docs = ownerEntry.docs.map((c) => (c.id === doc.id ? existing.doc : c));
      ownerEntry.fetchedAt = Date.now();
    }
  }
  if (allCharsCache) {
    allCharsCache.data = allCharsCache.data.map((c) => (c.id === doc.id ? { ...c, ...doc, updatedAt } : c));
  }
  await charsCol.doc(doc.id).set(
    {
      ...doc,
      updatedAt,
    },
    { merge: true },
  );
}

export async function getServerConfigDoc(): Promise<ServerConfig> {
  const ref = configCol.doc('global');
  const snap = await ref.get();
  if (!snap.exists) {
    const initial: ServerConfig = {
      expRate: 1.0,
      dropRate: 1.0,
      enchantBaseSuccessRate: 33,
    };
    await ref.set({ ...initial, updatedAt: new Date().toISOString() });
    return initial;
  }
  const data = snap.data() as Partial<ServerConfig>;
  return {
    expRate: Number(data.expRate ?? 1.0),
    dropRate: Number(data.dropRate ?? 1.0),
    enchantBaseSuccessRate: Number(data.enchantBaseSuccessRate ?? 33),
  };
}

export async function setServerConfigDoc(config: ServerConfig): Promise<void> {
  await configCol.doc('global').set(
    {
      ...config,
      updatedAt: new Date().toISOString(),
    },
    { merge: true },
  );
}

export async function insertEventLogDoc(
  category: EventLogEntry['category'],
  message: string,
  metadata?: Record<string, unknown>,
): Promise<EventLogEntry> {
  const id = `log_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
  const entry: EventLogEntry = {
    id,
    category,
    message,
    metadata,
    createdAt: new Date().toISOString(),
  };
  await logsCol.doc(id).set(entry);
  if (recentLogsCache) {
    recentLogsCache.data = [entry, ...recentLogsCache.data].slice(0, 60);
    recentLogsCache.fetchedAt = Date.now();
  }
  return entry;
}

export async function getRecentEventLogsDoc(limit = 40, forceFresh = false): Promise<EventLogEntry[]> {
  const nowMs = Date.now();
  if (!forceFresh && recentLogsCache && nowMs - recentLogsCache.fetchedAt < LIST_CACHE_TTL_MS) {
    return recentLogsCache.data.slice(0, limit);
  }
  try {
    const snap = await logsCol.orderBy('createdAt', 'desc').limit(Math.max(limit, 40)).get();
    const data = snap.docs.map((d) => d.data() as EventLogEntry);
    recentLogsCache = { data, fetchedAt: nowMs };
    return data.slice(0, limit);
  } catch (err) {
    if (recentLogsCache && isQuotaError(err)) {
      return recentLogsCache.data.slice(0, limit);
    }
    throw err;
  }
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
