import type {
  AdminDashboardMetrics,
  AnnouncementEvent,
  CastleId,
  CastlePublicState,
  ChatMessage,
  CombatEvent,
  ElfElement,
  EventLogEntry,
  GroundItemState,
  HotbarSlot,
  InventoryItem,
  MailDoc,
  MapId,
  MarketListingDoc,
  MonsterState,
  NpcDef,
  PartyLootMode,
  PartyState,
  PetCommand,
  PetState,
  PlayerPrivateState,
  PlayerPublicState,
  PledgeDoc,
  PledgeRank,
  PledgeSummary,
  ServerConfig,
  StallPublicView,
  StatKey,
  TradeSessionState,
  WarehouseDoc,
} from './types.js';

export interface WorldInitPayload {
  self: PlayerPrivateState;
  inventory: InventoryItem[];
  players: PlayerPublicState[];
  monsters: MonsterState[];
  pets?: PetState[];
  npcs: NpcDef[];
  groundItems: GroundItemState[];
  castles?: CastlePublicState[];
  worldTimePhase?: number; // 0..1 continuous day/night cycle
  config: ServerConfig;
}

export interface WorldTickPayload {
  serverTime: number;
  mapId?: MapId;
  worldTimePhase?: number;
  players: PlayerPublicState[];
  monsters: MonsterState[];
  pets?: PetState[];
  groundItems: GroundItemState[];
  castles?: CastlePublicState[];
}

export interface SelfStatsPayload {
  self: PlayerPrivateState;
  inventory: InventoryItem[];
}

export interface GmItemReceivedPayload {
  itemTemplateId: string;
  itemName: string;
  quantity: number;
  enchantLevel: number;
}

export interface ClientToServerEvents {
  'auth:join': (payload: { idToken: string; characterId: string }, cb?: (res: { ok: boolean; error?: string }) => void) => void;
  'player:move': (payload: { targetX: number; targetY: number }) => void;
  'player:attack': (payload: { targetType: 'monster' | 'player'; targetId: string }) => void;
  'player:skill': (payload: { skillId: string; targetType?: 'monster' | 'player'; targetId?: string; targetX?: number; targetY?: number }) => void;
  'player:useItem': (payload: { inventoryItemId?: string; itemTemplateId?: string; targetId?: string }) => void;
  'player:equip': (payload: { inventoryItemId: string }) => void;
  'player:enchant': (payload: { scrollItemId: string; targetItemId: string }) => void;
  'player:pickup': (payload: { groundItemId: string }) => void;
  'player:shopBuy': (payload: { npcId: string; itemTemplateId: string; quantity: number }) => void;
  'player:shopSell': (payload: { npcId: string; inventoryItemId: string; quantity: number }) => void;
  'player:setAutoPotion': (payload: { enabled: boolean; threshold: number }) => void;
  'player:setHotbar': (payload: { hotbar: HotbarSlot[] }) => void;
  'player:togglePvp': (payload: { enabled: boolean }) => void;
  'player:teleport': (payload: { destinationId: string }) => void;
  'player:polymorph': (payload: { polyId: import('./types.js').PolymorphId; scrollItemId?: string }) => void;
  'player:bookmarkAdd': (payload: { name: string }) => void;
  'player:bookmarkDelete': (payload: { bookmarkId: string }) => void;
  'player:teleportBookmark': (payload: { bookmarkId: string; scrollItemId?: string }) => void;
  'player:redeemExp': (payload: { npcId: string }) => void;
  'player:setPssConfig': (payload: Partial<import('./types.js').PssConfig>) => void;
  'player:allocateStat': (payload: { stat: StatKey }) => void;
  'player:repairWeapon': (payload: { whetstoneItemId?: string; weaponItemId?: string }) => void;
  'player:respawn': () => void;
  'chat:send': (payload: { message: string }) => void;

  // Phase 2: Face-to-Face Trade
  'trade:request': (payload: { targetCharId: string }) => void;
  'trade:respond': (payload: { fromCharId: string; accept: boolean }) => void;
  'trade:addItem': (payload: { inventoryItemId: string; quantity?: number }) => void;
  'trade:removeItem': (payload: { inventoryItemId: string }) => void;
  'trade:setGold': (payload: { gold: number }) => void;
  'trade:lock': () => void;
  'trade:confirm': () => void;
  'trade:cancel': () => void;

  // Phase 2: Dwarf Account-Shared Warehouse
  'warehouse:open': () => void;
  'warehouse:deposit': (payload: { inventoryItemId?: string; quantity?: number; gold?: number }) => void;
  'warehouse:withdraw': (payload: { warehouseItemId?: string; quantity?: number; gold?: number }) => void;

  // Phase 2: Party System
  'party:invite': (payload: { targetCharId: string }) => void;
  'party:respond': (payload: { fromCharId: string; accept: boolean }) => void;
  'party:leave': () => void;
  'party:kick': (payload: { targetCharId: string }) => void;
  'party:setLootMode': (payload: { lootMode: PartyLootMode }) => void;

  // Phase 2: Blood Pledge (Clan) System
  'pledge:open': () => void;
  'pledge:create': (payload: { name: string; emblem: string }) => void;
  'pledge:invite': (payload: { targetName: string }) => void;
  'pledge:respond': (payload: { pledgeId: string; accept: boolean }) => void;
  'pledge:leave': () => void;
  'pledge:kick': (payload: { targetCharId: string }) => void;
  'pledge:setRank': (payload: { targetCharId: string; rank: PledgeRank }) => void;
  'pledge:disband': () => void;
  'pledge:deposit': (payload: { inventoryItemId?: string; quantity?: number; gold?: number }) => void;
  'pledge:withdraw': (payload: { warehouseItemId?: string; quantity?: number; gold?: number }) => void;
  'pledge:declareWar': (payload: { targetPledgeId: string }) => void;
  'pledge:endWar': (payload: { targetPledgeId: string }) => void;

  // Phase 3: Portals, Elf Elements, Pets, Stalls, Global Exchange, Castle Siege
  'portal:enter': (payload: { portalId: string }) => void;
  'elf:chooseElement': (payload: { element: ElfElement }) => void;
  'pet:tame': (payload: { monsterId: string; whistleItemId?: string }) => void;
  'pet:command': (payload: { command: PetCommand; petId?: string }) => void;
  'pet:feed': (payload: { petId?: string; foodItemId?: string }) => void;
  'pet:dismiss': (payload: { petId: string }) => void;
  'stall:open': (payload: { title: string; items: Array<{ inventoryItemId: string; quantity: number; unitPrice: number }> }) => void;
  'stall:close': () => void;
  'stall:view': (payload: { sellerCharId: string }) => void;
  'stall:buy': (payload: { sellerCharId: string; inventoryItemId: string; quantity: number }) => void;
  'market:list': (payload?: { query?: string; category?: string; sortBy?: 'price_asc' | 'price_desc' | 'newest' }) => void;
  'market:create': (payload: { inventoryItemId: string; quantity: number; price: number }) => void;
  'market:buy': (payload: { listingId: string }) => void;
  'market:cancel': (payload: { listingId: string }) => void;
  'siege:attackStructure': (payload: { castleId: CastleId; target: 'gate' | 'tower' }) => void;
  'siege:captureCrown': (payload: { castleId: CastleId }) => void;
  'siege:setTax': (payload: { castleId: CastleId; taxRate: number }) => void;
  'siege:withdrawTreasury': (payload: { castleId: CastleId }) => void;

  // Phase 4: In-Game Mailbox
  'mail:list': () => void;
  'mail:claim': (payload: { mailId: string }) => void;
}

export interface ServerToClientEvents {
  'world:init': (payload: WorldInitPayload) => void;
  'world:tick': (payload: WorldTickPayload) => void;
  'self:stats': (payload: SelfStatsPayload) => void;
  'combat:event': (payload: CombatEvent) => void;
  'chat:message': (payload: ChatMessage) => void;
  'system:announcement': (payload: AnnouncementEvent) => void;
  'gm:itemReceived': (payload: GmItemReceivedPayload) => void;
  'system:kicked': (payload: { reason: string }) => void;
  'config:updated': (payload: ServerConfig) => void;

  // Phase 2 Server -> Client
  'trade:invite': (payload: { fromCharId: string; fromName: string }) => void;
  'trade:state': (payload: TradeSessionState) => void;
  'trade:closed': (payload: { reason: string; completed: boolean }) => void;
  'warehouse:state': (payload: WarehouseDoc) => void;
  'party:inviteReceived': (payload: { fromCharId: string; fromName: string }) => void;
  'party:state': (payload: PartyState | null) => void;
  'pledge:inviteReceived': (payload: { pledgeId: string; pledgeName: string; inviterName: string }) => void;
  'pledge:state': (payload: { pledge: PledgeDoc | null; allPledges: PledgeSummary[] }) => void;

  // Phase 3 & 4 Server -> Client
  'map:changed': (payload: WorldInitPayload) => void;
  'pet:list': (payload: { pets: PetState[] }) => void;
  'stall:detail': (payload: StallPublicView | null) => void;
  'market:listings': (payload: { listings: MarketListingDoc[] }) => void;
  'siege:state': (payload: { castles: CastlePublicState[] }) => void;
  'mail:state': (payload: { mails: MailDoc[]; unreadCount: number }) => void;
}

export interface AdminServerToClientEvents {
  'admin:metrics': (payload: AdminDashboardMetrics) => void;
  'admin:eventLog': (payload: EventLogEntry) => void;
}
