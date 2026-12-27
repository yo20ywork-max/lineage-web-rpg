import type {
  CastleDoc,
  CastleId,
  EventBonusConfig,
  InventoryItem,
  ItemCategory,
  MailAttachmentItem,
  MailDoc,
  MarketListingDoc,
  PetDoc,
  PetKind,
} from '@lineage/shared';
import { getSupabaseAdmin } from './supabaseClient.js';
import { STACKABLE_TEMPLATE_IDS } from './supabaseRepo.js';

interface PetRow {
  id: string;
  owner_char_id: string;
  kind: Exclude<PetKind, 'summon_skeleton' | 'summon_fatty'>;
  name: string;
  level: number;
  exp: number;
  hp: number;
  max_hp: number;
  atk: number;
  def: number;
  created_at: string;
  updated_at: string;
}

interface MarketListingRow {
  id: string;
  seller_char_id: string;
  seller_name: string;
  item_template_id: string;
  item_name: string;
  category: ItemCategory;
  quantity: number;
  enchant_level: number;
  price: number;
  created_at: string;
}

interface CastleRow {
  id: CastleId;
  name: string;
  owner_pledge_id: string | null;
  owner_pledge_name: string | null;
  owner_emblem: string | null;
  tax_rate: number;
  treasury_gold: number;
  siege_active: boolean;
  siege_ends_at: number;
  gate_hp: number;
  gate_max_hp: number;
  tower_hp: number;
  tower_max_hp: number;
  crown_unlocked: boolean;
  updated_at: string;
}

interface MailRow {
  id: string;
  recipient_char_id: string;
  sender_name: string;
  subject: string;
  body: string;
  gold: number;
  items: MailAttachmentItem[];
  claimed: boolean;
  created_at: string;
}

let eventBonusCache: EventBonusConfig = {
  active: false,
  name: '亞丁慶典加倍活動',
  expBonusMult: 1.0,
  dropBonusMult: 1.0,
  endsAt: 0,
};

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

function mapPetRow(row: PetRow): PetDoc {
  return {
    id: row.id,
    ownerCharId: row.owner_char_id,
    kind: row.kind,
    name: row.name,
    level: Number(row.level),
    exp: Number(row.exp),
    hp: Number(row.hp),
    maxHp: Number(row.max_hp),
    atk: Number(row.atk),
    def: Number(row.def),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMarketRow(row: MarketListingRow): MarketListingDoc {
  return {
    id: row.id,
    sellerCharId: row.seller_char_id,
    sellerName: row.seller_name,
    itemTemplateId: row.item_template_id,
    itemName: row.item_name,
    category: row.category,
    quantity: Number(row.quantity),
    enchantLevel: Number(row.enchant_level),
    price: Number(row.price),
    createdAt: row.created_at,
  };
}

function mapCastleRow(row: CastleRow): CastleDoc {
  return {
    id: row.id,
    name: row.name,
    ownerPledgeId: row.owner_pledge_id ?? null,
    ownerPledgeName: row.owner_pledge_name ?? null,
    ownerEmblem: row.owner_emblem ?? null,
    taxRate: Number(row.tax_rate),
    treasuryGold: Number(row.treasury_gold),
    siegeActive: Boolean(row.siege_active),
    siegeEndsAt: Number(row.siege_ends_at ?? 0),
    gateHp: Number(row.gate_hp),
    gateMaxHp: Number(row.gate_max_hp),
    towerHp: Number(row.tower_hp),
    towerMaxHp: Number(row.tower_max_hp),
    crownUnlocked: Boolean(row.crown_unlocked),
    updatedAt: row.updated_at,
  };
}

function mapMailRow(row: MailRow): MailDoc {
  return {
    id: row.id,
    recipientCharId: row.recipient_char_id,
    senderName: row.sender_name,
    subject: row.subject,
    body: row.body,
    gold: Number(row.gold ?? 0),
    items: Array.isArray(row.items) ? row.items : [],
    claimed: Boolean(row.claimed),
    createdAt: row.created_at,
  };
}

// ==================== Pets ====================

export async function listPetsByOwnerDoc(ownerCharId: string): Promise<PetDoc[]> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('pets')
    .select('*')
    .eq('owner_char_id', ownerCharId)
    .order('created_at', { ascending: true })
    .returns<PetRow[]>();
  if (error) throw error;
  return (data ?? []).map(mapPetRow);
}

export async function savePetDoc(doc: PetDoc): Promise<void> {
  const db = getSupabaseAdmin();
  const { error } = await db.from('pets').upsert(
    {
      id: doc.id,
      owner_char_id: doc.ownerCharId,
      kind: doc.kind,
      name: doc.name,
      level: doc.level,
      exp: doc.exp,
      hp: doc.hp,
      max_hp: doc.maxHp,
      atk: doc.atk,
      def: doc.def,
      created_at: doc.createdAt,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' },
  );
  if (error) throw error;
}

export async function deletePetDoc(petId: string): Promise<void> {
  const db = getSupabaseAdmin();
  const { error } = await db.from('pets').delete().eq('id', petId);
  if (error) throw error;
}

// ==================== Personal Stalls & Global Market Listings ====================

export interface StallBuyTxResult {
  buyerGold: number;
  buyerInventory: InventoryItem[];
  sellerGold: number;
  sellerInventory: InventoryItem[];
  totalCost: number;
}

export async function execStallBuyTx(params: {
  buyerCharId: string;
  sellerCharId: string;
  inventoryItemId: string;
  qty: number;
  unitPrice: number;
  auditId?: string;
  auditSummary?: string;
  auditFlagged?: boolean;
  auditFlagReason?: string;
}): Promise<StallBuyTxResult> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc('rpc_stall_buy', {
    p_buyer_char_id: params.buyerCharId,
    p_seller_char_id: params.sellerCharId,
    p_inventory_item_id: params.inventoryItemId,
    p_qty: params.qty,
    p_unit_price: params.unitPrice,
    p_stackable_ids: STACKABLE_TEMPLATE_IDS,
    p_audit_id: params.auditId ?? null,
    p_audit_summary: params.auditSummary ?? null,
    p_audit_flagged: params.auditFlagged ?? false,
    p_audit_flag_reason: params.auditFlagReason ?? null,
  });
  if (error) throw error;
  return data as StallBuyTxResult;
}

export async function listMarketListingsDoc(): Promise<MarketListingDoc[]> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('market_listings')
    .select('*')
    .order('created_at', { ascending: false })
    .returns<MarketListingRow[]>();
  if (error) throw error;
  return (data ?? []).map(mapMarketRow);
}

export async function getMarketListingDoc(listingId: string): Promise<MarketListingDoc | null> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('market_listings')
    .select('*')
    .eq('id', listingId)
    .maybeSingle<MarketListingRow>();
  if (error) throw error;
  return data ? mapMarketRow(data) : null;
}

export async function saveMarketListingDoc(doc: MarketListingDoc): Promise<void> {
  const db = getSupabaseAdmin();
  const { error } = await db.from('market_listings').upsert(
    {
      id: doc.id,
      seller_char_id: doc.sellerCharId,
      seller_name: doc.sellerName,
      item_template_id: doc.itemTemplateId,
      item_name: doc.itemName,
      category: doc.category,
      quantity: doc.quantity,
      enchant_level: doc.enchantLevel,
      price: doc.price,
      created_at: doc.createdAt,
    },
    { onConflict: 'id' },
  );
  if (error) throw error;
}

export async function deleteMarketListingDoc(listingId: string): Promise<void> {
  const db = getSupabaseAdmin();
  const { error } = await db.from('market_listings').delete().eq('id', listingId);
  if (error) throw error;
}

export async function execMarketCreateListingTx(params: {
  charId: string;
  listingId: string;
  inventoryItemId: string;
  qty: number;
  price: number;
  itemName: string;
  category: ItemCategory;
}): Promise<{ charInventory: InventoryItem[]; listing: MarketListingDoc }> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc('rpc_market_create_listing', {
    p_char_id: params.charId,
    p_listing_id: params.listingId,
    p_inventory_item_id: params.inventoryItemId,
    p_qty: params.qty,
    p_price: params.price,
    p_item_name: params.itemName,
    p_category: params.category,
  });
  if (error) throw error;
  return data as { charInventory: InventoryItem[]; listing: MarketListingDoc };
}

export async function execMarketBuyListingTx(params: {
  buyerCharId: string;
  listingId: string;
  feeRate: number;
  mailId: string;
  mailSender: string;
  auditId?: string;
  auditFlagged?: boolean;
  auditFlagReason?: string;
}): Promise<{
  buyerGold: number;
  buyerInventory: InventoryItem[];
  fee: number;
  netProceeds: number;
  listing: MarketListingDoc;
  mail: MailDoc;
}> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc('rpc_market_buy_listing', {
    p_buyer_char_id: params.buyerCharId,
    p_listing_id: params.listingId,
    p_fee_rate: params.feeRate,
    p_stackable_ids: STACKABLE_TEMPLATE_IDS,
    p_mail_id: params.mailId,
    p_mail_sender: params.mailSender,
    p_audit_id: params.auditId ?? null,
    p_audit_flagged: params.auditFlagged ?? false,
    p_audit_flag_reason: params.auditFlagReason ?? null,
  });
  if (error) throw error;
  return data as {
    buyerGold: number;
    buyerInventory: InventoryItem[];
    fee: number;
    netProceeds: number;
    listing: MarketListingDoc;
    mail: MailDoc;
  };
}

export async function execMarketCancelListingTx(params: {
  charId: string;
  listingId: string;
}): Promise<{ charInventory: InventoryItem[]; listing: MarketListingDoc }> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc('rpc_market_cancel_listing', {
    p_char_id: params.charId,
    p_listing_id: params.listingId,
    p_stackable_ids: STACKABLE_TEMPLATE_IDS,
  });
  if (error) throw error;
  return data as { charInventory: InventoryItem[]; listing: MarketListingDoc };
}

// ==================== Castles ====================

export async function listCastlesDoc(): Promise<CastleDoc[]> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.from('castles').select('*').returns<CastleRow[]>();
  if (error) throw error;

  const byId = new Map<CastleId, CastleDoc>();
  for (const row of data ?? []) {
    byId.set(row.id, mapCastleRow(row));
  }
  if (!byId.has('kent')) {
    const kent = defaultCastle('kent');
    await saveCastleDoc(kent);
    byId.set('kent', kent);
  }
  if (!byId.has('giran')) {
    const giran = defaultCastle('giran');
    await saveCastleDoc(giran);
    byId.set('giran', giran);
  }
  return [byId.get('kent')!, byId.get('giran')!];
}

export async function saveCastleDoc(doc: CastleDoc): Promise<void> {
  const db = getSupabaseAdmin();
  const { error } = await db.from('castles').upsert(
    {
      id: doc.id,
      name: doc.name,
      owner_pledge_id: doc.ownerPledgeId,
      owner_pledge_name: doc.ownerPledgeName,
      owner_emblem: doc.ownerEmblem,
      tax_rate: doc.taxRate,
      treasury_gold: doc.treasuryGold,
      siege_active: doc.siegeActive,
      siege_ends_at: doc.siegeEndsAt,
      gate_hp: doc.gateHp,
      gate_max_hp: doc.gateMaxHp,
      tower_hp: doc.towerHp,
      tower_max_hp: doc.towerMaxHp,
      crown_unlocked: doc.crownUnlocked,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' },
  );
  if (error) throw error;
}

export async function execSiegeWithdrawTreasuryTx(params: {
  charId: string;
  castleId: CastleId;
}): Promise<{ charGold: number; amount: number; castle: CastleDoc }> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc('rpc_siege_withdraw_treasury', {
    p_char_id: params.charId,
    p_castle_id: params.castleId,
  });
  if (error) throw error;
  return data as { charGold: number; amount: number; castle: CastleDoc };
}

// ==================== Mails ====================

export async function listMailsByCharDoc(charId: string): Promise<MailDoc[]> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('mails')
    .select('*')
    .eq('recipient_char_id', charId)
    .order('created_at', { ascending: false })
    .returns<MailRow[]>();
  if (error) throw error;
  return (data ?? []).map(mapMailRow);
}

export async function getMailByIdDoc(mailId: string): Promise<MailDoc | null> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.from('mails').select('*').eq('id', mailId).maybeSingle<MailRow>();
  if (error) throw error;
  return data ? mapMailRow(data) : null;
}

export async function saveMailDoc(doc: MailDoc): Promise<void> {
  const db = getSupabaseAdmin();
  const { error } = await db.from('mails').upsert(
    {
      id: doc.id,
      recipient_char_id: doc.recipientCharId,
      sender_name: doc.senderName,
      subject: doc.subject,
      body: doc.body,
      gold: doc.gold,
      items: doc.items,
      claimed: doc.claimed,
      created_at: doc.createdAt,
    },
    { onConflict: 'id' },
  );
  if (error) throw error;
}

export async function execClaimMailTx(params: {
  charId: string;
  mailId: string;
}): Promise<{
  alreadyClaimed: boolean;
  charGold?: number;
  charInventory?: InventoryItem[];
  mail: MailDoc;
}> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc('rpc_claim_mail', {
    p_char_id: params.charId,
    p_mail_id: params.mailId,
    p_stackable_ids: STACKABLE_TEMPLATE_IDS,
  });
  if (error) throw error;
  return data as {
    alreadyClaimed: boolean;
    charGold?: number;
    charInventory?: InventoryItem[];
    mail: MailDoc;
  };
}

// ==================== Event Bonus Config ====================

export async function initEventBonusCache(): Promise<EventBonusConfig> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('server_config')
    .select('event_bonus')
    .eq('id', 'global')
    .maybeSingle<{ event_bonus: EventBonusConfig | null }>();
  if (error) throw error;
  if (data?.event_bonus) {
    eventBonusCache = { ...eventBonusCache, ...data.event_bonus };
  }
  return getEventBonusCache();
}

export function getEventBonusCache(): EventBonusConfig {
  if (eventBonusCache.active && eventBonusCache.endsAt > 0 && Date.now() >= eventBonusCache.endsAt) {
    eventBonusCache = { ...eventBonusCache, active: false };
    void saveEventBonusDoc(eventBonusCache).catch(() => {});
  }
  return eventBonusCache;
}

export async function saveEventBonusDoc(cfg: EventBonusConfig): Promise<void> {
  eventBonusCache = { ...cfg };
  const db = getSupabaseAdmin();
  const { error } = await db
    .from('server_config')
    .upsert(
      {
        id: 'global',
        event_bonus: cfg,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );
  if (error) throw error;
}
