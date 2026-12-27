import fs from 'node:fs';
import type { AuditLogEntry, PledgeDoc, WarehouseDoc } from '@lineage/shared';
import { firestore as db } from '../firebase.js';

const PHASE2_CACHE_FILE = '/tmp/lineage_phase2_cache.json';
const QUOTA_COOLDOWN_MS = 60_000;

let quotaBlockedUntil = 0;
let hydratedFromDisk = false;

const warehousesCache = new Map<string, WarehouseDoc>();
const pledgesCache = new Map<string, PledgeDoc>();
let auditLogsCache: AuditLogEntry[] = [];
let pledgesLoadedFromFirestore = false;

function isQuotaError(err: unknown): boolean {
  const e = err as { code?: number | string; message?: string } | undefined;
  const msg = String(e?.message ?? '');
  return e?.code === 8 || e?.code === 'RESOURCE_EXHAUSTED' || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('Quota exceeded');
}

function noteFirestoreError(op: string, err: unknown): void {
  if (isQuotaError(err)) {
    quotaBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
    console.warn(`[phase2Repo] Quota reached on ${op}; backing off 60s and using write-behind cache.`);
  } else {
    console.error(`[phase2Repo] Firestore error on ${op}:`, err);
  }
}

function hydrateDisk(): void {
  if (hydratedFromDisk) return;
  hydratedFromDisk = true;
  try {
    if (!fs.existsSync(PHASE2_CACHE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(PHASE2_CACHE_FILE, 'utf8')) as {
      warehouses?: WarehouseDoc[];
      pledges?: PledgeDoc[];
      auditLogs?: AuditLogEntry[];
    };
    for (const w of raw.warehouses ?? []) warehousesCache.set(w.ownerId, w);
    for (const p of raw.pledges ?? []) pledgesCache.set(p.id, p);
    if (Array.isArray(raw.auditLogs)) auditLogsCache = raw.auditLogs.slice(0, 250);
  } catch {
    // Ignore corrupt snapshot
  }
}

function flushDisk(): void {
  try {
    fs.writeFileSync(
      PHASE2_CACHE_FILE,
      JSON.stringify({
        warehouses: Array.from(warehousesCache.values()),
        pledges: Array.from(pledgesCache.values()),
        auditLogs: auditLogsCache.slice(0, 250),
      }),
    );
  } catch {
    // Ignore disk errors
  }
}

// ==================== Account-Shared Dwarf Warehouse ====================

export async function getWarehouseDoc(ownerId: string): Promise<WarehouseDoc> {
  hydrateDisk();
  const cached = warehousesCache.get(ownerId);
  if (cached) return cached;

  if (Date.now() >= quotaBlockedUntil) {
    try {
      const snap = await db.collection('warehouses').doc(ownerId).get();
      if (snap.exists) {
        const doc = snap.data() as WarehouseDoc;
        warehousesCache.set(ownerId, doc);
        flushDisk();
        return doc;
      }
    } catch (err) {
      noteFirestoreError('getWarehouseDoc', err);
    }
  }

  const fresh: WarehouseDoc = {
    ownerId,
    gold: 0,
    items: [],
    updatedAt: new Date().toISOString(),
  };
  warehousesCache.set(ownerId, fresh);
  flushDisk();
  return fresh;
}

export async function saveWarehouseDoc(doc: WarehouseDoc): Promise<void> {
  hydrateDisk();
  const next: WarehouseDoc = { ...doc, updatedAt: new Date().toISOString() };
  warehousesCache.set(doc.ownerId, next);
  flushDisk();

  if (Date.now() >= quotaBlockedUntil) {
    try {
      await db.collection('warehouses').doc(doc.ownerId).set(next, { merge: true });
    } catch (err) {
      noteFirestoreError('saveWarehouseDoc', err);
    }
  }
}

// ==================== Blood Pledges ====================

export async function listAllPledgesDoc(): Promise<PledgeDoc[]> {
  hydrateDisk();
  if (!pledgesLoadedFromFirestore && Date.now() >= quotaBlockedUntil) {
    try {
      const snap = await db.collection('pledges').get();
      for (const d of snap.docs) {
        const p = d.data() as PledgeDoc;
        pledgesCache.set(p.id, p);
      }
      pledgesLoadedFromFirestore = true;
      flushDisk();
    } catch (err) {
      noteFirestoreError('listAllPledgesDoc', err);
    }
  }
  return Array.from(pledgesCache.values());
}

export async function getPledgeByIdDoc(pledgeId: string): Promise<PledgeDoc | null> {
  hydrateDisk();
  const cached = pledgesCache.get(pledgeId);
  if (cached) return cached;

  if (Date.now() >= quotaBlockedUntil) {
    try {
      const snap = await db.collection('pledges').doc(pledgeId).get();
      if (snap.exists) {
        const p = snap.data() as PledgeDoc;
        pledgesCache.set(p.id, p);
        flushDisk();
        return p;
      }
    } catch (err) {
      noteFirestoreError('getPledgeByIdDoc', err);
    }
  }
  return null;
}

export async function savePledgeDoc(doc: PledgeDoc): Promise<void> {
  hydrateDisk();
  const next: PledgeDoc = { ...doc, updatedAt: new Date().toISOString() };
  pledgesCache.set(doc.id, next);
  flushDisk();

  if (Date.now() >= quotaBlockedUntil) {
    try {
      await db.collection('pledges').doc(doc.id).set(next, { merge: true });
    } catch (err) {
      noteFirestoreError('savePledgeDoc', err);
    }
  }
}

export async function deletePledgeDoc(pledgeId: string): Promise<void> {
  hydrateDisk();
  pledgesCache.delete(pledgeId);
  flushDisk();

  if (Date.now() >= quotaBlockedUntil) {
    try {
      await db.collection('pledges').doc(pledgeId).delete();
    } catch (err) {
      noteFirestoreError('deletePledgeDoc', err);
    }
  }
}

// ==================== Economic & Anti-Cheat Audit Logs ====================

export async function saveAuditLogDoc(entry: AuditLogEntry): Promise<void> {
  hydrateDisk();
  auditLogsCache = [entry, ...auditLogsCache].slice(0, 250);
  flushDisk();

  if (Date.now() >= quotaBlockedUntil) {
    try {
      await db.collection('auditLogs').doc(entry.id).set(entry);
    } catch (err) {
      noteFirestoreError('saveAuditLogDoc', err);
    }
  }
}

export async function listRecentAuditLogsDoc(limit = 100): Promise<AuditLogEntry[]> {
  hydrateDisk();
  if (auditLogsCache.length === 0 && Date.now() >= quotaBlockedUntil) {
    try {
      const snap = await db.collection('auditLogs').orderBy('createdAt', 'desc').limit(limit).get();
      auditLogsCache = snap.docs.map((d) => d.data() as AuditLogEntry);
      flushDisk();
    } catch (err) {
      noteFirestoreError('listRecentAuditLogsDoc', err);
    }
  }
  return auditLogsCache.slice(0, limit);
}
