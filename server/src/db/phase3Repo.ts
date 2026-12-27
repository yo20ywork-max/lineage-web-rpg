import fs from 'node:fs';
import type { CastleDoc, CastleId, EventBonusConfig, MailDoc, MarketListingDoc, PetDoc } from '@lineage/shared';
import { firestore as db } from '../firebase.js';

const PHASE3_CACHE_FILE = '/tmp/lineage_phase3_cache.json';
const QUOTA_COOLDOWN_MS = 60_000;

let quotaBlockedUntil = 0;
let hydratedFromDisk = false;

const petsCache = new Map<string, PetDoc>();
const marketCache = new Map<string, MarketListingDoc>();
const castlesCache = new Map<CastleId, CastleDoc>();
const mailsCache = new Map<string, MailDoc>();
let eventBonusCache: EventBonusConfig = {
  active: false,
  name: '亞丁慶典加倍活動',
  expBonusMult: 1.0,
  dropBonusMult: 1.0,
  endsAt: 0,
};

let marketLoaded = false;
let castlesLoaded = false;

function isQuotaOrOfflineError(err: unknown): boolean {
  const e = err as { code?: number | string; message?: string } | undefined;
  const msg = String(e?.message ?? '');
  return (
    e?.code === 8 ||
    e?.code === 'RESOURCE_EXHAUSTED' ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('Quota exceeded') ||
    msg.includes('Could not load the default credentials')
  );
}

function noteFirestoreError(op: string, err: unknown): void {
  if (isQuotaOrOfflineError(err)) {
    quotaBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
    console.warn(`[phase3Repo] Firestore unavailable/quota on ${op}; using local cache for 60s.`);
  } else {
    console.error(`[phase3Repo] Firestore error on ${op}:`, err);
  }
}

function defaultCastle(id: CastleId): CastleDoc {
  return {
    id,
    name: id === 'kent' ? '肯特城' : '奇岩城',
    ownerPledgeId: null,
    ownerPledgeName: null,
    ownerEmblem: null,
    taxRate: 5,
    treasuryGold: 0,
    siegeActive: false,
    siegeEndsAt: 0,
    gateHp: 4000,
    gateMaxHp: 4000,
    towerHp: 6000,
    towerMaxHp: 6000,
    crownUnlocked: false,
    updatedAt: new Date().toISOString(),
  };
}

function hydrateDisk(): void {
  if (hydratedFromDisk) return;
  hydratedFromDisk = true;
  try {
    if (!fs.existsSync(PHASE3_CACHE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(PHASE3_CACHE_FILE, 'utf8')) as {
      pets?: PetDoc[];
      market?: MarketListingDoc[];
      castles?: CastleDoc[];
      mails?: MailDoc[];
      eventBonus?: EventBonusConfig;
    };
    for (const p of raw.pets ?? []) petsCache.set(p.id, p);
    for (const m of raw.market ?? []) marketCache.set(m.id, m);
    for (const c of raw.castles ?? []) castlesCache.set(c.id, c);
    for (const mail of raw.mails ?? []) mailsCache.set(mail.id, mail);
    if (raw.eventBonus) eventBonusCache = raw.eventBonus;
  } catch {
    // ignore corrupt disk snapshot
  }
  if (!castlesCache.has('kent')) castlesCache.set('kent', defaultCastle('kent'));
  if (!castlesCache.has('giran')) castlesCache.set('giran', defaultCastle('giran'));
}

function flushDisk(): void {
  try {
    fs.writeFileSync(
      PHASE3_CACHE_FILE,
      JSON.stringify({
        pets: Array.from(petsCache.values()),
        market: Array.from(marketCache.values()),
        castles: Array.from(castlesCache.values()),
        mails: Array.from(mailsCache.values()).slice(0, 1000),
        eventBonus: eventBonusCache,
      }),
    );
  } catch {
    // ignore disk errors
  }
}

// ==================== Pets ====================

export async function listPetsByOwnerDoc(ownerCharId: string): Promise<PetDoc[]> {
  hydrateDisk();
  const local = Array.from(petsCache.values()).filter((p) => p.ownerCharId === ownerCharId);
  if (local.length > 0) return local;
  if (Date.now() >= quotaBlockedUntil) {
    try {
      const snap = await db.collection('pets').where('ownerCharId', '==', ownerCharId).get();
      for (const d of snap.docs) {
        const doc = d.data() as PetDoc;
        petsCache.set(doc.id, doc);
      }
      flushDisk();
    } catch (err) {
      noteFirestoreError('listPetsByOwnerDoc', err);
    }
  }
  return Array.from(petsCache.values()).filter((p) => p.ownerCharId === ownerCharId);
}

export async function savePetDoc(doc: PetDoc): Promise<void> {
  hydrateDisk();
  const next: PetDoc = { ...doc, updatedAt: new Date().toISOString() };
  petsCache.set(doc.id, next);
  flushDisk();
  if (Date.now() >= quotaBlockedUntil) {
    try {
      await db.collection('pets').doc(doc.id).set(next, { merge: true });
    } catch (err) {
      noteFirestoreError('savePetDoc', err);
    }
  }
}

export async function deletePetDoc(petId: string): Promise<void> {
  hydrateDisk();
  petsCache.delete(petId);
  flushDisk();
  if (Date.now() >= quotaBlockedUntil) {
    try {
      await db.collection('pets').doc(petId).delete();
    } catch (err) {
      noteFirestoreError('deletePetDoc', err);
    }
  }
}

// ==================== Market Listings ====================

export async function listMarketListingsDoc(): Promise<MarketListingDoc[]> {
  hydrateDisk();
  if (!marketLoaded && Date.now() >= quotaBlockedUntil) {
    try {
      const snap = await db.collection('marketListings').get();
      for (const d of snap.docs) {
        const doc = d.data() as MarketListingDoc;
        marketCache.set(doc.id, doc);
      }
      marketLoaded = true;
      flushDisk();
    } catch (err) {
      noteFirestoreError('listMarketListingsDoc', err);
    }
  }
  return Array.from(marketCache.values());
}

export async function getMarketListingDoc(listingId: string): Promise<MarketListingDoc | null> {
  hydrateDisk();
  return marketCache.get(listingId) ?? null;
}

export async function saveMarketListingDoc(doc: MarketListingDoc): Promise<void> {
  hydrateDisk();
  marketCache.set(doc.id, doc);
  flushDisk();
  if (Date.now() >= quotaBlockedUntil) {
    try {
      await db.collection('marketListings').doc(doc.id).set(doc, { merge: true });
    } catch (err) {
      noteFirestoreError('saveMarketListingDoc', err);
    }
  }
}

export async function deleteMarketListingDoc(listingId: string): Promise<void> {
  hydrateDisk();
  marketCache.delete(listingId);
  flushDisk();
  if (Date.now() >= quotaBlockedUntil) {
    try {
      await db.collection('marketListings').doc(listingId).delete();
    } catch (err) {
      noteFirestoreError('deleteMarketListingDoc', err);
    }
  }
}

// ==================== Castles ====================

export async function listCastlesDoc(): Promise<CastleDoc[]> {
  hydrateDisk();
  if (!castlesLoaded && Date.now() >= quotaBlockedUntil) {
    try {
      const snap = await db.collection('castles').get();
      for (const d of snap.docs) {
        const doc = d.data() as CastleDoc;
        castlesCache.set(doc.id, doc);
      }
      castlesLoaded = true;
      flushDisk();
    } catch (err) {
      noteFirestoreError('listCastlesDoc', err);
    }
  }
  if (!castlesCache.has('kent')) castlesCache.set('kent', defaultCastle('kent'));
  if (!castlesCache.has('giran')) castlesCache.set('giran', defaultCastle('giran'));
  return [castlesCache.get('kent')!, castlesCache.get('giran')!];
}

export async function saveCastleDoc(doc: CastleDoc): Promise<void> {
  hydrateDisk();
  const next: CastleDoc = { ...doc, updatedAt: new Date().toISOString() };
  castlesCache.set(doc.id, next);
  flushDisk();
  if (Date.now() >= quotaBlockedUntil) {
    try {
      await db.collection('castles').doc(doc.id).set(next, { merge: true });
    } catch (err) {
      noteFirestoreError('saveCastleDoc', err);
    }
  }
}

// ==================== Mails ====================

export async function listMailsByCharDoc(charId: string): Promise<MailDoc[]> {
  hydrateDisk();
  const existing = Array.from(mailsCache.values()).filter((m) => m.recipientCharId === charId);
  if (existing.length === 0 && Date.now() >= quotaBlockedUntil) {
    try {
      const snap = await db.collection('mails').where('recipientCharId', '==', charId).get();
      for (const d of snap.docs) {
        const doc = d.data() as MailDoc;
        mailsCache.set(doc.id, doc);
      }
      flushDisk();
    } catch (err) {
      noteFirestoreError('listMailsByCharDoc', err);
    }
  }
  return Array.from(mailsCache.values())
    .filter((m) => m.recipientCharId === charId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getMailByIdDoc(mailId: string): Promise<MailDoc | null> {
  hydrateDisk();
  return mailsCache.get(mailId) ?? null;
}

export async function saveMailDoc(doc: MailDoc): Promise<void> {
  hydrateDisk();
  mailsCache.set(doc.id, doc);
  flushDisk();
  if (Date.now() >= quotaBlockedUntil) {
    try {
      await db.collection('mails').doc(doc.id).set(doc, { merge: true });
    } catch (err) {
      noteFirestoreError('saveMailDoc', err);
    }
  }
}

// ==================== Event Bonus Config ====================

export function getEventBonusCache(): EventBonusConfig {
  hydrateDisk();
  if (eventBonusCache.active && eventBonusCache.endsAt > 0 && Date.now() >= eventBonusCache.endsAt) {
    eventBonusCache = { ...eventBonusCache, active: false };
    flushDisk();
  }
  return eventBonusCache;
}

export async function saveEventBonusDoc(cfg: EventBonusConfig): Promise<void> {
  hydrateDisk();
  eventBonusCache = { ...cfg };
  flushDisk();
  if (Date.now() >= quotaBlockedUntil) {
    try {
      await db.collection('serverConfig').doc('eventBonus').set(cfg, { merge: true });
    } catch (err) {
      noteFirestoreError('saveEventBonusDoc', err);
    }
  }
}
