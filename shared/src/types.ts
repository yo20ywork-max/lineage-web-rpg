export type ClassType = 'royal' | 'knight' | 'elf' | 'wizard';

export type EquipSlot = 'weapon' | 'armor' | 'helmet' | 'shield';

export type ItemCategory =
  | 'weapon'
  | 'armor'
  | 'helmet'
  | 'shield'
  | 'potion'
  | 'scroll_return'
  | 'scroll_weapon'
  | 'scroll_armor';

export interface ItemTemplate {
  id: string;
  name: string;
  category: ItemCategory;
  equipSlot?: EquipSlot;
  atk?: number;
  def?: number;
  maxHpBonus?: number;
  maxMpBonus?: number;
  safeEnchant?: number;
  healHp?: number;
  hasteDurationMs?: number;
  price: number;
  sellPrice: number;
  stackable: boolean;
  allowedClasses?: ClassType[];
  iconKey: string;
  description: string;
  rarity: 'common' | 'uncommon' | 'rare' | 'epic';
}

export interface InventoryItem {
  id: string;
  characterId: string;
  itemTemplateId: string;
  quantity: number;
  enchantLevel: number;
  isEquipped: boolean;
  equipSlot: EquipSlot | null;
}

export interface SkillDef {
  id: string;
  name: string;
  classType: ClassType;
  mpCost: number;
  cooldownMs: number;
  range: number;
  type: 'damage' | 'aoe_damage' | 'heal' | 'buff';
  multiplier?: number;
  aoeRadius?: number;
  stunMs?: number;
  buffType?: 'atk_up' | 'def_up' | 'haste';
  buffDurationMs?: number;
  healPercent?: number;
  iconKey: string;
  description: string;
}

export interface ClassDef {
  id: ClassType;
  name: string;
  title: string;
  description: string;
  baseHp: number;
  baseMp: number;
  hpPerLevel: number;
  mpPerLevel: number;
  baseAtk: number;
  baseDef: number;
  atkPerLevel: number;
  defPerLevel: number;
  attackRange: number;
  attackSpeedMs: number;
  moveSpeed: number;
  skills: [string, string];
  starterWeaponId: string;
  starterArmorId: string;
}

export interface HotbarSlot {
  slot: number;
  kind: 'item' | 'skill';
  refId: string;
}

export interface ActiveBuffs {
  hasteUntil: number;
  atkUpUntil: number;
  defUpUntil: number;
  stunUntil: number;
  purpleUntil: number;
}

export interface PlayerPublicState {
  id: string;
  name: string;
  classType: ClassType;
  level: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  alignment: number;
  x: number;
  y: number;
  facing: number;
  isMoving: boolean;
  isAttacking: boolean;
  isDead: boolean;
  pvpEnabled: boolean;
  buffs: ActiveBuffs;
  weaponEnchant: number;
}

export interface PlayerPrivateState extends PlayerPublicState {
  ownerId: string;
  exp: number;
  expToNext: number;
  gold: number;
  atk: number;
  def: number;
  attackRange: number;
  attackSpeedMs: number;
  autoPotionEnabled: boolean;
  autoPotionThreshold: number;
  hotbar: HotbarSlot[];
  skillCooldowns: Record<string, number>;
}

export type MonsterKind = 'slime' | 'orc' | 'skeleton' | 'death_knight';

export interface MonsterTemplate {
  kind: MonsterKind;
  name: string;
  level: number;
  maxHp: number;
  atk: number;
  def: number;
  expReward: number;
  alignmentReward: number;
  goldMin: number;
  goldMax: number;
  moveSpeed: number;
  attackRange: number;
  attackSpeedMs: number;
  aggroRange: number;
  respawnMs: number;
  isBoss: boolean;
  drops: Array<{
    itemTemplateId: string;
    chance: number;
    minQty?: number;
    maxQty?: number;
  }>;
}

export interface MonsterState {
  id: string;
  kind: MonsterKind;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  facing: number;
  isBoss: boolean;
  isDead: boolean;
  isAttacking?: boolean;
  stunUntil: number;
  targetPlayerId: string | null;
  tier?: number;
}

export interface NpcDef {
  id: string;
  name: string;
  title: string;
  role: 'general_store' | 'weapon_store' | 'teleporter';
  x: number;
  y: number;
  greeting: string;
  shopItemIds: string[];
}

export interface TeleportDestination {
  id: string;
  name: string;
  region: string;
  description: string;
  x: number;
  y: number;
  cost: number;
  recommendedLevel: string;
  isLandmark?: boolean;
}

export interface GroundItemState {
  id: string;
  itemTemplateId: string | 'gold';
  name: string;
  quantity: number;
  enchantLevel: number;
  x: number;
  y: number;
  createdAt: number;
}

export type VfxType =
  | 'slash'
  | 'arrow'
  | 'triple_arrow'
  | 'fireball'
  | 'heal'
  | 'stun'
  | 'buff_atk'
  | 'buff_def'
  | 'buff_haste'
  | 'true_target'
  | 'enchant_success'
  | 'enchant_fail'
  | 'level_up'
  | 'return_scroll';

export interface CombatEvent {
  id: string;
  attackerType?: 'player' | 'monster' | 'system';
  attackerId?: string;
  targetType: 'player' | 'monster' | 'point';
  targetId?: string;
  fromX?: number;
  fromY?: number;
  x: number;
  y: number;
  damage?: number;
  heal?: number;
  isCrit?: boolean;
  vfxType?: VfxType;
  text?: string;
  color?: string;
}

export type ChatChannel = 'public' | 'system' | 'loot' | 'enchant' | 'boss' | 'pvp' | 'gm';

export interface ChatMessage {
  id: string;
  channel: ChatChannel;
  sender?: string;
  senderAlignment?: number;
  message: string;
  timestamp: number;
}

export interface AnnouncementEvent {
  id: string;
  message: string;
  level: 'gold' | 'boss' | 'gm';
  timestamp: number;
}

export interface ServerConfig {
  expRate: number;
  dropRate: number;
  enchantBaseSuccessRate: number;
}

export interface EventLogEntry {
  id: string;
  category: 'login' | 'enchant' | 'boss' | 'pvp' | 'gm' | 'loot' | 'system';
  message: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: 'player' | 'gm';
  isBanned: boolean;
  banReason: string | null;
  createdAt: string;
  lastLoginAt: string;
}

export interface CharacterDoc {
  id: string;
  ownerId: string;
  ownerEmail: string;
  name: string;
  classType: ClassType;
  level: number;
  exp: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  gold: number;
  alignment: number;
  posX: number;
  posY: number;
  autoPotionEnabled: boolean;
  autoPotionThreshold: number;
  hotbar: HotbarSlot[];
  inventory: InventoryItem[];
  createdAt: string;
  updatedAt: string;
}

export interface AdminPlayerSummary {
  id: string;
  ownerId: string;
  email: string;
  displayName: string;
  accountRole: 'player' | 'gm';
  isBanned: boolean;
  banReason: string | null;
  name: string;
  classType: ClassType;
  level: number;
  exp: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  gold: number;
  alignment: number;
  x: number;
  y: number;
  online: boolean;
  inventory: InventoryItem[];
}

export interface AdminDashboardMetrics {
  onlineCount: number;
  totalAccounts: number;
  totalCharacters: number;
  totalGoldInCirculation: number;
  uptimeSeconds: number;
  tickRate: number;
  aliveMonsters: number;
  bossStatus: Array<{
    id: string;
    name: string;
    alive: boolean;
    hp: number;
    maxHp: number;
    x: number;
    y: number;
    respawnInSec: number;
  }>;
  config: ServerConfig;
  recentLogs: EventLogEntry[];
}
