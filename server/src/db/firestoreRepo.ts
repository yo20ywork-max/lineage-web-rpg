import fs from 'node:fs';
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
const LIST_CACHE_TTL_MS = 2 * 60 * 1000;
const QUOTA_COOLDOWN_MS = 60 * 1000;
const FALLBACK_CACHE_FILE = '/tmp/lineage_firestore_cache.json';

const userProfileCache = new Map<string, { profile: UserProfile; fetchedAt: number }>();
const charByIdCache = new Map<string, { doc: CharacterDoc; fetchedAt: number }>();
const ownerCharsCache = new Map<string, { docs: CharacterDoc[]; fetchedAt: number }>();
let allUsersCache: { data: UserProfile[]; fetchedAt: number } | null = null;
let allCharsCache: { data: CharacterDoc[]; fetchedAt: number } | null = null;
let recentLogsCache: { data: EventLogEntry[]; fetchedAt: number } | null = null;
let serverConfigCache: ServerConfig = { expRate: 1.0, dropRate: 1.0, enchantBaseSuccessRate: 33 };

let quotaBlockedUntil = 0;
let flushPending = false;
const dirtyUsers = new Set<string>();
const dirtyChars = new Set<string>();

function isQuotaError(err: unknown): boolean {
  const e = err as { code?: number | string; message?: string; details?: string } | null;
  return (
    e?.code === 8 ||
    e?.code === 'RESOURCE_EXHAUSTED' ||
    String(e?.message ?? '').includes('RESOURCE_EXHAUSTED') ||
    String(e?.details ?? '').includes('Quota exceeded')
  );
}

function isQuotaCoolingDown(): boolean {
  return Date.now() < quotaBlockedUntil;
}

export function isFirestoreQuotaLimited(): boolean {
  return isQuotaCoolingDown();
}

function tripQuotaBreaker(context: string): void {
  const wasActive = isQuotaCoolingDown();
  quotaBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
  if (!wasActive) {
    console.warn(`[firestoreRepo] Firestore quota exceeded in ${context}; entering ${QUOTA_COOLDOWN_MS / 1000}s write-behind fallback mode.`);
  }
}

function saveLocalSnapshot(): void {
  try {
    const payload = {
      users: Array.from(userProfileCache.values()).map((v) => v.profile),
      chars: Array.from(charByIdCache.values()).map((v) => v.doc),
      config: serverConfigCache,
      logs: recentLogsCache?.data.slice(0, 40) ?? [],
      savedAt: new Date().toISOString(),
    };
    fs.writeFileSync(FALLBACK_CACHE_FILE, JSON.stringify(payload), 'utf8');
  } catch {
    // Best-effort local snapshot
  }
}

function loadLocalSnapshot(): void {
  try {
    if (!fs.existsSync(FALLBACK_CACHE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(FALLBACK_CACHE_FILE, 'utf8')) as {
      users?: UserProfile[];
      chars?: CharacterDoc[];
      config?: ServerConfig;
      logs?: EventLogEntry[];
    };
    const nowMs = Date.now();
    if (Array.isArray(raw.users)) {
      for (const u of raw.users) userProfileCache.set(u.uid, { profile: u, fetchedAt: nowMs });
      if (raw.users.length > 0) allUsersCache = { data: raw.users, fetchedAt: nowMs };
    }
    if (Array.isArray(raw.chars)) {
      const byOwner = new Map<string, CharacterDoc[]>();
      for (const c of raw.chars) {
        charByIdCache.set(c.id, { doc: c, fetchedAt: nowMs });
        const arr = byOwner.get(c.ownerId) ?? [];
        arr.push(c);
        byOwner.set(c.ownerId, arr);
      }
      for (const [ownerId, docs] of byOwner.entries()) {
        ownerCharsCache.set(ownerId, { docs: docs.sort((a, b) => a.createdAt.localeCompare(b.createdAt)), fetchedAt: nowMs });
      }
      if (raw.chars.length > 0) {
        allCharsCache = { data: raw.chars.sort((a, b) => a.createdAt.localeCompare(b.createdAt)), fetchedAt: nowMs };
      }
    }
    if (raw.config) serverConfigCache = raw.config;
    if (Array.isArray(raw.logs) && raw.logs.length > 0) recentLogsCache = { data: raw.logs, fetchedAt: nowMs };
  } catch {
    // Ignore malformed snapshot
  }
}

loadLocalSnapshot();

// Periodically flush any queued dirty writes once Firestore quota recovers
setInterval(() => {
  if (flushPending || isQuotaCoolingDown() || (dirtyUsers.size === 0 && dirtyChars.size === 0)) return;
  flushPending = true;
  void (async () => {
    try {
      for (const uid of Array.from(dirtyUsers)) {
        const entry = userProfileCache.get(uid);
        if (!entry) {
          dirtyUsers.delete(uid);
          continue;
        }
        await usersCol.doc(uid).set(entry.profile, { merge: true });
        dirtyUsers.delete(uid);
      }
      for (const charId of Array.from(dirtyChars)) {
        const entry = charByIdCache.get(charId);
        if (!entry) {
          dirtyChars.delete(charId);
          continue;
        }
        await charsCol.doc(charId).set(entry.doc, { merge: true });
        dirtyChars.delete(charId);
      }
    } catch (err) {
      if (isQuotaError(err)) tripQuotaBreaker('backgroundFlush');
    } finally {
      flushPending = false;
    }
  })();
}, 15_000).unref();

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

export async function upsertUserFromFirebase(decoded: {
  uid: string;
  email?: string;
  name?: string;
}): Promise<UserProfile> {
  const nowMs = Date.now();
  const email = (decoded.email ?? '').toLowerCase();
  const displayName = decoded.name || (email ? email.split('@')[0] : '冒險者');

  const cached = userProfileCache.get(decoded.uid);
  if (cached && nowMs - cached.fetchedAt < USER_CACHE_TTL_MS) {
    return cached.profile;
  }

  const now = new Date(nowMs).toISOString();
  const buildFallbackProfile = (): UserProfile => {
    const role: 'player' | 'gm' = email === OWNER_GM_EMAIL ? 'gm' : cached?.profile.role ?? 'player';
    return {
      uid: decoded.uid,
      email: email || cached?.profile.email || '',
      displayName: displayName || cached?.profile.displayName || '冒險者',
      role,
      isBanned: cached?.profile.isBanned ?? false,
      banReason: cached?.profile.banReason ?? null,
      createdAt: cached?.profile.createdAt ?? now,
      lastLoginAt: now,
    };
  };

  if (isQuotaCoolingDown()) {
    const fb = buildFallbackProfile();
    userProfileCache.set(decoded.uid, { profile: fb, fetchedAt: nowMs });
    dirtyUsers.add(decoded.uid);
    saveLocalSnapshot();
    return fb;
  }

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
      saveLocalSnapshot();
      return updated;
    }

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
    saveLocalSnapshot();
    return profile;
  } catch (err) {
    if (isQuotaError(err)) {
      tripQuotaBreaker('upsertUserFromFirebase');
      const fb = buildFallbackProfile();
      userProfileCache.set(decoded.uid, { profile: fb, fetchedAt: nowMs });
      dirtyUsers.add(decoded.uid);
      saveLocalSnapshot();
      return fb;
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
  if (isQuotaCoolingDown()) {
    return cached?.profile ?? null;
  }
  try {
    const snap = await usersCol.doc(uid).get();
    if (!snap.exists) return cached?.profile ?? null;
    const profile = snap.data() as UserProfile;
    userProfileCache.set(uid, { profile, fetchedAt: nowMs });
    return profile;
  } catch (err) {
    if (isQuotaError(err)) {
      tripQuotaBreaker('getUserProfile');
      return cached?.profile ?? null;
    }
    throw err;
  }
}

export async function listAllUsers(forceFresh = false): Promise<UserProfile[]> {
  const nowMs = Date.now();
  if (!forceFresh && allUsersCache && nowMs - allUsersCache.fetchedAt < LIST_CACHE_TTL_MS) {
    return allUsersCache.data;
  }
  if (isQuotaCoolingDown()) {
    return allUsersCache?.data ?? Array.from(userProfileCache.values()).map((v) => v.profile);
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
    if (isQuotaError(err)) {
      tripQuotaBreaker('listAllUsers');
      return allUsersCache?.data ?? Array.from(userProfileCache.values()).map((v) => v.profile);
    }
    throw err;
  }
}

export async function setUserBan(uid: string, isBanned: boolean, reason: string | null): Promise<void> {
  const banReason = isBanned ? reason || '違反遊戲規章' : null;
  const cached = userProfileCache.get(uid);
  if (cached) {
    cached.profile = { ...cached.profile, isBanned, banReason };
    cached.fetchedAt = Date.now();
  }
  allUsersCache = null;
  saveLocalSnapshot();
  if (isQuotaCoolingDown()) {
    dirtyUsers.add(uid);
    return;
  }
  try {
    await usersCol.doc(uid).set({ isBanned, banReason }, { merge: true });
  } catch (err) {
    if (isQuotaError(err)) {
      tripQuotaBreaker('setUserBan');
      dirtyUsers.add(uid);
      return;
    }
    throw err;
  }
}

function getLocalCharsForOwner(ownerId: string): CharacterDoc[] {
  const cachedOwner = ownerCharsCache.get(ownerId);
  if (cachedOwner) return cachedOwner.docs;
  return Array.from(charByIdCache.values())
    .map((v) => v.doc)
    .filter((c) => c.ownerId === ownerId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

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
  if (isQuotaCoolingDown()) {
    return getLocalCharsForOwner(ownerId);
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
    saveLocalSnapshot();
    return docs;
  } catch (err) {
    if (isQuotaError(err)) {
      tripQuotaBreaker('listCharactersByOwner');
      return getLocalCharsForOwner(ownerId);
    }
    throw err;
  }
}

export async function findCharacterById(id: string): Promise<CharacterDoc | null> {
  const nowMs = Date.now();
  const cached = charByIdCache.get(id);
  if (cached && nowMs - cached.fetchedAt < 30_000) {
    return cached.doc;
  }
  if (isQuotaCoolingDown()) {
    return cached?.doc ?? null;
  }
  try {
    const snap = await charsCol.doc(id).get();
    if (!snap.exists) return cached?.doc ?? null;
    const doc = snap.data() as CharacterDoc;
    charByIdCache.set(id, { doc, fetchedAt: nowMs });
    return doc;
  } catch (err) {
    if (isQuotaError(err)) {
      tripQuotaBreaker('findCharacterById');
      return cached?.doc ?? null;
    }
    throw err;
  }
}

export async function findCharacterByName(name: string): Promise<CharacterDoc | null> {
  for (const v of charByIdCache.values()) {
    if (v.doc.name === name) return v.doc;
  }
  if (isQuotaCoolingDown()) return null;
  try {
    const snap = await charsCol.where('name', '==', name).limit(1).get();
    return snap.empty ? null : (snap.docs[0].data() as CharacterDoc);
  } catch (err) {
    if (isQuotaError(err)) {
      tripQuotaBreaker('findCharacterByName');
      return null;
    }
    throw err;
  }
}

export async function listAllCharacters(forceFresh = false): Promise<CharacterDoc[]> {
  const nowMs = Date.now();
  if (!forceFresh && allCharsCache && nowMs - allCharsCache.fetchedAt < LIST_CACHE_TTL_MS) {
    return allCharsCache.data;
  }
  if (isQuotaCoolingDown()) {
    return allCharsCache?.data ?? Array.from(charByIdCache.values()).map((v) => v.doc);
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
    saveLocalSnapshot();
    return data;
  } catch (err) {
    if (isQuotaError(err)) {
      tripQuotaBreaker('listAllCharacters');
      return allCharsCache?.data ?? Array.from(charByIdCache.values()).map((v) => v.doc);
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

  const nowMs = Date.now();
  charByIdCache.set(id, { doc, fetchedAt: nowMs });
  const prevOwnerDocs = getLocalCharsForOwner(params.ownerId);
  ownerCharsCache.set(params.ownerId, {
    docs: [...prevOwnerDocs.filter((c) => c.id !== id), doc],
    fetchedAt: nowMs,
  });
  if (allCharsCache) {
    allCharsCache.data = [...allCharsCache.data.filter((c) => c.id !== id), doc];
    allCharsCache.fetchedAt = nowMs;
  }
  saveLocalSnapshot();

  if (isQuotaCoolingDown()) {
    dirtyChars.add(id);
    return doc;
  }
  try {
    await charsCol.doc(id).set(doc);
  } catch (err) {
    if (isQuotaError(err)) {
      tripQuotaBreaker('createCharacterDoc');
      dirtyChars.add(id);
      return doc;
    }
    throw err;
  }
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
  saveLocalSnapshot();

  if (isQuotaCoolingDown()) {
    dirtyChars.add(doc.id);
    return;
  }
  try {
    await charsCol.doc(doc.id).set(
      {
        ...doc,
        updatedAt,
      },
      { merge: true },
    );
  } catch (err) {
    if (isQuotaError(err)) {
      tripQuotaBreaker('saveCharacterDoc');
      dirtyChars.add(doc.id);
      return;
    }
    throw err;
  }
}

export async function getServerConfigDoc(): Promise<ServerConfig> {
  if (isQuotaCoolingDown()) return serverConfigCache;
  try {
    const ref = configCol.doc('global');
    const snap = await ref.get();
    if (!snap.exists) {
      await ref.set({ ...serverConfigCache, updatedAt: new Date().toISOString() });
      return serverConfigCache;
    }
    const data = snap.data() as Partial<ServerConfig>;
    serverConfigCache = {
      expRate: Number(data.expRate ?? 1.0),
      dropRate: Number(data.dropRate ?? 1.0),
      enchantBaseSuccessRate: Number(data.enchantBaseSuccessRate ?? 33),
    };
    saveLocalSnapshot();
    return serverConfigCache;
  } catch (err) {
    if (isQuotaError(err)) {
      tripQuotaBreaker('getServerConfigDoc');
      return serverConfigCache;
    }
    throw err;
  }
}

export async function setServerConfigDoc(config: ServerConfig): Promise<void> {
  serverConfigCache = { ...config };
  saveLocalSnapshot();
  if (isQuotaCoolingDown()) return;
  try {
    await configCol.doc('global').set(
      {
        ...config,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
  } catch (err) {
    if (isQuotaError(err)) {
      tripQuotaBreaker('setServerConfigDoc');
      return;
    }
    throw err;
  }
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
  if (recentLogsCache) {
    recentLogsCache.data = [entry, ...recentLogsCache.data].slice(0, 60);
    recentLogsCache.fetchedAt = Date.now();
  } else {
    recentLogsCache = { data: [entry], fetchedAt: Date.now() };
  }
  if (isQuotaCoolingDown()) return entry;
  try {
    await logsCol.doc(id).set(entry);
  } catch (err) {
    if (isQuotaError(err)) {
      tripQuotaBreaker('insertEventLogDoc');
      return entry;
    }
    throw err;
  }
  return entry;
}

export async function getRecentEventLogsDoc(limit = 40, forceFresh = false): Promise<EventLogEntry[]> {
  const nowMs = Date.now();
  if (!forceFresh && recentLogsCache && nowMs - recentLogsCache.fetchedAt < LIST_CACHE_TTL_MS) {
    return recentLogsCache.data.slice(0, limit);
  }
  if (isQuotaCoolingDown()) {
    return recentLogsCache?.data.slice(0, limit) ?? [];
  }
  try {
    const snap = await logsCol.orderBy('createdAt', 'desc').limit(Math.max(limit, 40)).get();
    const data = snap.docs.map((d) => d.data() as EventLogEntry);
    recentLogsCache = { data, fetchedAt: nowMs };
    return data.slice(0, limit);
  } catch (err) {
    if (isQuotaError(err)) {
      tripQuotaBreaker('getRecentEventLogsDoc');
      return recentLogsCache?.data.slice(0, limit) ?? [];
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
