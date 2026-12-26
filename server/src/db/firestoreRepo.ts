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
  const now = new Date().toISOString();
  const ref = usersCol.doc(decoded.uid);
  const snap = await ref.get();
  const email = (decoded.email ?? '').toLowerCase();
  const displayName = decoded.name || (email ? email.split('@')[0] : '冒險者');

  if (snap.exists) {
    const existing = snap.data() as UserProfile;
    const role = email === OWNER_GM_EMAIL ? 'gm' : existing.role;
    const updated: UserProfile = {
      ...existing,
      email: email || existing.email,
      displayName: displayName || existing.displayName,
      role,
      lastLoginAt: now,
    };
    await ref.set(updated, { merge: true });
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
  return profile;
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const snap = await usersCol.doc(uid).get();
  return snap.exists ? (snap.data() as UserProfile) : null;
}

export async function listAllUsers(): Promise<UserProfile[]> {
  const snap = await usersCol.get();
  return snap.docs.map((d) => d.data() as UserProfile);
}

export async function setUserBan(uid: string, isBanned: boolean, reason: string | null): Promise<void> {
  await usersCol.doc(uid).set(
    {
      isBanned,
      banReason: isBanned ? reason || '違反遊戲規章' : null,
    },
    { merge: true },
  );
}

export async function listCharactersByOwner(ownerId: string): Promise<CharacterDoc[]> {
  const snap = await charsCol.where('ownerId', '==', ownerId).get();
  return snap.docs
    .map((d) => d.data() as CharacterDoc)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function findCharacterById(id: string): Promise<CharacterDoc | null> {
  const snap = await charsCol.doc(id).get();
  return snap.exists ? (snap.data() as CharacterDoc) : null;
}

export async function findCharacterByName(name: string): Promise<CharacterDoc | null> {
  const snap = await charsCol.where('name', '==', name).limit(1).get();
  return snap.empty ? null : (snap.docs[0].data() as CharacterDoc);
}

export async function listAllCharacters(): Promise<CharacterDoc[]> {
  const snap = await charsCol.get();
  return snap.docs
    .map((d) => d.data() as CharacterDoc)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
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
  return doc;
}

export async function saveCharacterDoc(doc: Partial<CharacterDoc> & { id: string }): Promise<void> {
  await charsCol.doc(doc.id).set(
    {
      ...doc,
      updatedAt: new Date().toISOString(),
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
  return entry;
}

export async function getRecentEventLogsDoc(limit = 40): Promise<EventLogEntry[]> {
  const snap = await logsCol.orderBy('createdAt', 'desc').limit(limit).get();
  return snap.docs.map((d) => d.data() as EventLogEntry);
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
