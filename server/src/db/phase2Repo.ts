import type {
  AuditLogEntry,
  InventoryItem,
  PledgeDoc,
  PledgeMember,
  TradeOfferItem,
  WarehouseDoc,
} from '@lineage/shared';
import { getSupabaseAdmin } from './supabaseClient.js';
import { STACKABLE_TEMPLATE_IDS } from './supabaseRepo.js';

interface WarehouseRow {
  owner_uid: string;
  gold: number;
  items: InventoryItem[];
  updated_at: string;
}

interface PledgeRow {
  id: string;
  name: string;
  emblem: string;
  monarch_char_id: string;
  monarch_name: string;
  notice: string;
  members: PledgeMember[];
  warehouse_gold: number;
  warehouse_items: InventoryItem[];
  war_target_ids: string[];
  created_at: string;
  updated_at: string;
}

interface AuditLogRow {
  id: string;
  type: AuditLogEntry['type'];
  actor_char_id: string;
  actor_name: string;
  target_char_id: string | null;
  target_name: string | null;
  summary: string;
  gold_delta: number | null;
  flagged: boolean;
  flag_reason: string | null;
  created_at: string;
}

function mapWarehouseRow(row: WarehouseRow): WarehouseDoc {
  return {
    ownerId: row.owner_uid,
    gold: Number(row.gold ?? 0),
    items: Array.isArray(row.items) ? row.items : [],
    updatedAt: row.updated_at,
  };
}

function mapPledgeRow(row: PledgeRow): PledgeDoc {
  return {
    id: row.id,
    name: row.name,
    emblem: row.emblem,
    monarchCharId: row.monarch_char_id,
    monarchName: row.monarch_name,
    notice: row.notice,
    members: Array.isArray(row.members) ? row.members : [],
    warehouseGold: Number(row.warehouse_gold ?? 0),
    warehouseItems: Array.isArray(row.warehouse_items) ? row.warehouse_items : [],
    warTargetIds: Array.isArray(row.war_target_ids) ? row.war_target_ids : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAuditRow(row: AuditLogRow): AuditLogEntry {
  return {
    id: row.id,
    type: row.type,
    actorCharId: row.actor_char_id,
    actorName: row.actor_name,
    targetCharId: row.target_char_id ?? undefined,
    targetName: row.target_name ?? undefined,
    summary: row.summary,
    goldDelta: row.gold_delta !== null && row.gold_delta !== undefined ? Number(row.gold_delta) : undefined,
    flagged: Boolean(row.flagged),
    flagReason: row.flag_reason ?? undefined,
    createdAt: row.created_at,
  };
}

// ==================== Account-Shared Dwarf Warehouse ====================

export async function getWarehouseDoc(ownerId: string): Promise<WarehouseDoc> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('warehouses')
    .select('*')
    .eq('owner_uid', ownerId)
    .maybeSingle<WarehouseRow>();

  if (error) throw error;
  if (data) return mapWarehouseRow(data);

  const now = new Date().toISOString();
  const { data: created, error: insErr } = await db
    .from('warehouses')
    .upsert({ owner_uid: ownerId, gold: 0, items: [], updated_at: now }, { onConflict: 'owner_uid' })
    .select('*')
    .single<WarehouseRow>();

  if (insErr) throw insErr;
  return mapWarehouseRow(created);
}

export async function saveWarehouseDoc(doc: WarehouseDoc): Promise<void> {
  const db = getSupabaseAdmin();
  const { error } = await db.from('warehouses').upsert(
    {
      owner_uid: doc.ownerId,
      gold: doc.gold,
      items: doc.items,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'owner_uid' },
  );
  if (error) throw error;
}

export interface WarehouseTxResult {
  charGold: number;
  charInventory: InventoryItem[];
  warehouse: WarehouseDoc;
}

export async function execWarehouseDepositTx(params: {
  charId: string;
  ownerUid: string;
  gold?: number;
  itemId?: string;
  qty?: number;
  auditId?: string;
  auditSummary?: string;
  auditFlagged?: boolean;
  auditFlagReason?: string;
}): Promise<WarehouseTxResult> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc('rpc_warehouse_deposit', {
    p_char_id: params.charId,
    p_owner_uid: params.ownerUid,
    p_gold: params.gold ?? 0,
    p_item_id: params.itemId ?? null,
    p_qty: params.qty ?? 0,
    p_stackable_ids: STACKABLE_TEMPLATE_IDS,
    p_audit_id: params.auditId ?? null,
    p_audit_summary: params.auditSummary ?? null,
    p_audit_flagged: params.auditFlagged ?? false,
    p_audit_flag_reason: params.auditFlagReason ?? null,
  });
  if (error) throw error;
  return data as WarehouseTxResult;
}

export async function execWarehouseWithdrawTx(params: {
  charId: string;
  ownerUid: string;
  gold?: number;
  itemId?: string;
  qty?: number;
  fee: number;
  auditId?: string;
  auditSummary?: string;
  auditFlagged?: boolean;
  auditFlagReason?: string;
}): Promise<WarehouseTxResult> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc('rpc_warehouse_withdraw', {
    p_char_id: params.charId,
    p_owner_uid: params.ownerUid,
    p_gold: params.gold ?? 0,
    p_item_id: params.itemId ?? null,
    p_qty: params.qty ?? 0,
    p_fee: params.fee,
    p_stackable_ids: STACKABLE_TEMPLATE_IDS,
    p_audit_id: params.auditId ?? null,
    p_audit_summary: params.auditSummary ?? null,
    p_audit_flagged: params.auditFlagged ?? false,
    p_audit_flag_reason: params.auditFlagReason ?? null,
  });
  if (error) throw error;
  return data as WarehouseTxResult;
}

// ==================== Face-to-Face Trade Atomic RPC ====================

export interface TradeTxResult {
  aGold: number;
  aInventory: InventoryItem[];
  bGold: number;
  bInventory: InventoryItem[];
}

export async function execTradeTx(params: {
  charAId: string;
  charBId: string;
  aGold: number;
  bGold: number;
  aItems: TradeOfferItem[];
  bItems: TradeOfferItem[];
  auditId?: string;
  auditSummary?: string;
  auditFlagged?: boolean;
  auditFlagReason?: string;
}): Promise<TradeTxResult> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc('rpc_execute_trade', {
    p_char_a_id: params.charAId,
    p_char_b_id: params.charBId,
    p_a_gold: params.aGold,
    p_b_gold: params.bGold,
    p_a_items: params.aItems,
    p_b_items: params.bItems,
    p_stackable_ids: STACKABLE_TEMPLATE_IDS,
    p_audit_id: params.auditId ?? null,
    p_audit_summary: params.auditSummary ?? null,
    p_audit_flagged: params.auditFlagged ?? false,
    p_audit_flag_reason: params.auditFlagReason ?? null,
  });
  if (error) throw error;
  return data as TradeTxResult;
}

// ==================== Blood Pledges ====================

export async function listAllPledgesDoc(): Promise<PledgeDoc[]> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('pledges')
    .select('*')
    .order('created_at', { ascending: true })
    .returns<PledgeRow[]>();
  if (error) throw error;
  return (data ?? []).map(mapPledgeRow);
}

export async function getPledgeByIdDoc(pledgeId: string): Promise<PledgeDoc | null> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.from('pledges').select('*').eq('id', pledgeId).maybeSingle<PledgeRow>();
  if (error) throw error;
  return data ? mapPledgeRow(data) : null;
}

export async function savePledgeDoc(doc: PledgeDoc): Promise<void> {
  const db = getSupabaseAdmin();
  const { error } = await db.from('pledges').upsert(
    {
      id: doc.id,
      name: doc.name,
      emblem: doc.emblem,
      monarch_char_id: doc.monarchCharId,
      monarch_name: doc.monarchName,
      notice: doc.notice,
      members: doc.members,
      warehouse_gold: doc.warehouseGold,
      warehouse_items: doc.warehouseItems,
      war_target_ids: doc.warTargetIds,
      created_at: doc.createdAt,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' },
  );
  if (error) throw error;
}

export async function deletePledgeDoc(pledgeId: string): Promise<void> {
  const db = getSupabaseAdmin();
  const { error } = await db.from('pledges').delete().eq('id', pledgeId);
  if (error) throw error;
}

export interface PledgeVaultTxResult {
  charGold: number;
  charInventory: InventoryItem[];
  pledge: PledgeDoc;
}

export async function execPledgeDepositTx(params: {
  charId: string;
  pledgeId: string;
  gold?: number;
  itemId?: string;
  qty?: number;
  auditId?: string;
  auditSummary?: string;
  auditFlagged?: boolean;
  auditFlagReason?: string;
}): Promise<PledgeVaultTxResult> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc('rpc_pledge_deposit', {
    p_char_id: params.charId,
    p_pledge_id: params.pledgeId,
    p_gold: params.gold ?? 0,
    p_item_id: params.itemId ?? null,
    p_qty: params.qty ?? 0,
    p_stackable_ids: STACKABLE_TEMPLATE_IDS,
    p_audit_id: params.auditId ?? null,
    p_audit_summary: params.auditSummary ?? null,
    p_audit_flagged: params.auditFlagged ?? false,
    p_audit_flag_reason: params.auditFlagReason ?? null,
  });
  if (error) throw error;
  return data as PledgeVaultTxResult;
}

export async function execPledgeWithdrawTx(params: {
  charId: string;
  pledgeId: string;
  gold?: number;
  itemId?: string;
  qty?: number;
  auditId?: string;
  auditSummary?: string;
  auditFlagged?: boolean;
  auditFlagReason?: string;
}): Promise<PledgeVaultTxResult> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc('rpc_pledge_withdraw', {
    p_char_id: params.charId,
    p_pledge_id: params.pledgeId,
    p_gold: params.gold ?? 0,
    p_item_id: params.itemId ?? null,
    p_qty: params.qty ?? 0,
    p_stackable_ids: STACKABLE_TEMPLATE_IDS,
    p_audit_id: params.auditId ?? null,
    p_audit_summary: params.auditSummary ?? null,
    p_audit_flagged: params.auditFlagged ?? false,
    p_audit_flag_reason: params.auditFlagReason ?? null,
  });
  if (error) throw error;
  return data as PledgeVaultTxResult;
}

// ==================== Economic & Anti-Cheat Audit Logs ====================

export async function saveAuditLogDoc(entry: AuditLogEntry): Promise<void> {
  const db = getSupabaseAdmin();
  const { error } = await db.from('audit_logs').insert({
    id: entry.id,
    type: entry.type,
    actor_char_id: entry.actorCharId,
    actor_name: entry.actorName,
    target_char_id: entry.targetCharId ?? null,
    target_name: entry.targetName ?? null,
    summary: entry.summary,
    gold_delta: entry.goldDelta ?? null,
    flagged: Boolean(entry.flagged),
    flag_reason: entry.flagReason ?? null,
    created_at: entry.createdAt,
  });
  if (error) throw error;
}

export async function listRecentAuditLogsDoc(limit = 100, flaggedOnly = false): Promise<AuditLogEntry[]> {
  const db = getSupabaseAdmin();
  let query = db.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(limit);
  if (flaggedOnly) {
    query = query.eq('flagged', true);
  }
  const { data, error } = await query.returns<AuditLogRow[]>();
  if (error) throw error;
  return (data ?? []).map(mapAuditRow);
}
