import type {
  AdminDashboardMetrics,
  AnnouncementEvent,
  ChatMessage,
  CombatEvent,
  EventLogEntry,
  GroundItemState,
  HotbarSlot,
  InventoryItem,
  MonsterState,
  NpcDef,
  PlayerPrivateState,
  PlayerPublicState,
  ServerConfig,
} from './types.js';

export interface WorldInitPayload {
  self: PlayerPrivateState;
  inventory: InventoryItem[];
  players: PlayerPublicState[];
  monsters: MonsterState[];
  npcs: NpcDef[];
  groundItems: GroundItemState[];
  config: ServerConfig;
}

export interface WorldTickPayload {
  serverTime: number;
  players: PlayerPublicState[];
  monsters: MonsterState[];
  groundItems: GroundItemState[];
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
  'player:useItem': (payload: { inventoryItemId?: string; itemTemplateId?: string }) => void;
  'player:equip': (payload: { inventoryItemId: string }) => void;
  'player:enchant': (payload: { scrollItemId: string; targetItemId: string }) => void;
  'player:pickup': (payload: { groundItemId: string }) => void;
  'player:shopBuy': (payload: { npcId: string; itemTemplateId: string; quantity: number }) => void;
  'player:shopSell': (payload: { npcId: string; inventoryItemId: string; quantity: number }) => void;
  'player:setAutoPotion': (payload: { enabled: boolean; threshold: number }) => void;
  'player:setHotbar': (payload: { hotbar: HotbarSlot[] }) => void;
  'player:togglePvp': (payload: { enabled: boolean }) => void;
  'player:teleport': (payload: { destinationId: string }) => void;
  'player:respawn': () => void;
  'chat:send': (payload: { message: string }) => void;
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
}

export interface AdminServerToClientEvents {
  'admin:metrics': (payload: AdminDashboardMetrics) => void;
  'admin:eventLog': (payload: EventLogEntry) => void;
}
