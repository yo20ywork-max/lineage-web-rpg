export type ClassType = 'royal' | 'knight' | 'elf' | 'wizard';

export type EquipSlot =
  | 'weapon'
  | 'armor'
  | 'helmet'
  | 'shield'
  | 'cloak'
  | 'gloves'
  | 'boots'
  | 'undershirt'
  | 'belt'
  | 'necklace'
  | 'ring_l'
  | 'ring_r'
  | 'earring_l'
  | 'earring_r';

export type MapId =
  | 'world'
  | 'dungeon_gludio_1f'
  | 'dungeon_gludio_2f'
  | 'dungeon_gludio_3f'
  | 'tower_insolence_1f'
  | 'tower_insolence_2f'
  | 'tower_insolence_3f'
  | 'tower_insolence_4f'
  | 'tower_insolence_5f';

export type ElfElement = 'fire' | 'water' | 'wind' | 'earth';
export type PetKind = 'wolf' | 'doberman' | 'bear' | 'summon_skeleton' | 'summon_fatty';
export type PetCommand = 'follow' | 'attack' | 'stay';
export type CastleId = 'kent' | 'giran';

export type ItemCategory =
  | 'weapon'
  | 'armor'
  | 'helmet'
  | 'shield'
  | 'cloak'
  | 'gloves'
  | 'boots'
  | 'undershirt'
  | 'belt'
  | 'necklace'
  | 'ring'
  | 'earring'
  | 'whetstone'
  | 'potion'
  | 'potion_brave'
  | 'potion_wafer'
  | 'potion_wisdom'
  | 'potion_antidote'
  | 'lantern'
  | 'pet_whistle'
  | 'pet_food'
  | 'skill_book'
  | 'scroll_return'
  | 'scroll_teleport'
  | 'scroll_teleport_blessed'
  | 'scroll_poly'
  | 'scroll_weapon'
  | 'scroll_armor'
  | 'scroll_weapon_blessed'
  | 'scroll_armor_blessed'
  | 'scroll_weapon_cursed'
  | 'scroll_armor_cursed';

export type StatKey = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';

export interface BaseStats {
  str: number;
  dex: number;
  con: number;
  int: number;
  wis: number;
  cha: number;
}

export interface ElementalResists {
  fire: number;
  water: number;
  wind: number;
  earth: number;
}

export type WeightState = 'normal' | 'heavy_50' | 'overloaded_82';

export type PledgeRank = 'monarch' | 'guardian' | 'member';
export type PartyLootMode = 'free' | 'round_robin';

export type PolymorphId =
  | 'poly_skeleton'
  | 'poly_orc'
  | 'poly_dark_elf'
  | 'poly_death_knight'
  | 'poly_baphomet';

export interface PolymorphDef {
  id: PolymorphId;
  name: string;
  minLevel: number;
  spriteKey: string;
  atkSpeedMult: number; // < 1.0 means faster attacks (e.g. 0.72 = +38% faster)
  moveSpeedMult: number; // > 1.0 means faster movement
  durationMs: number;
  maxMonsterLevelAvoid: number; // Non-boss aggressive monsters <= this level will not auto-aggro
  description: string;
}

export interface BookmarkEntry {
  id: string;
  name: string;
  mapId: string;
  x: number;
  y: number;
  createdAt: string;
}

export interface PssConfig {
  autoReturnEnabled: boolean;
  autoReturnPct: number;
  autoTeleEnabled: boolean;
  autoTelePct: number;
  autoGreenPot: boolean;
  autoBravePot: boolean;
}

export interface ItemTemplate {
  id: string;
  name: string;
  category: ItemCategory;
  equipSlot?: EquipSlot;
  atk?: number;
  def?: number;
  acBonus?: number; // Negative improves AC (e.g. -2 lowers AC by 2)
  mrBonus?: number;
  strBonus?: number;
  dexBonus?: number;
  conBonus?: number;
  intBonus?: number;
  wisBonus?: number;
  chaBonus?: number;
  fireRes?: number;
  waterRes?: number;
  windRes?: number;
  earthRes?: number;
  maxWeightBonus?: number;
  weight?: number;
  damageable?: boolean; // Can dull against hard-shell monsters (false for Damascus)
  maxHpBonus?: number;
  maxMpBonus?: number;
  safeEnchant?: number;
  healHp?: number;
  hasteDurationMs?: number;
  braveDurationMs?: number;
  wisdomDurationMs?: number;
  learnSkillId?: string;
  requiredElement?: ElfElement;
  lanternDurationMs?: number;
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
  damageCount?: number;
}

export interface SkillDef {
  id: string;
  name: string;
  classType: ClassType;
  mpCost: number;
  cooldownMs: number;
  range: number;
  type: 'damage' | 'aoe_damage' | 'heal' | 'buff' | 'summon' | 'dispel';
  multiplier?: number;
  aoeRadius?: number;
  stunMs?: number;
  buffType?: 'atk_up' | 'def_up' | 'haste' | 'holy_barrier' | 'counter_barrier' | 'daylight';
  buffDurationMs?: number;
  healPercent?: number;
  learnable?: boolean;
  minLevel?: number;
  requiredElement?: ElfElement;
  summonKind?: 'summon_skeleton' | 'summon_fatty';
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
  braveUntil?: number;
  wisdomUntil?: number;
  atkUpUntil: number;
  defUpUntil: number;
  stunUntil: number;
  purpleUntil: number;
  polyId?: PolymorphId | null;
  polyUntil?: number;
  holyBarrierUntil?: number;
  counterBarrierUntil?: number;
  daylightUntil?: number;
  lanternUntil?: number;
  poisonUntil?: number;
  paralyzeUntil?: number;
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
  mapId?: MapId;
  x: number;
  y: number;
  facing: number;
  isMoving: boolean;
  isAttacking: boolean;
  isDead: boolean;
  pvpEnabled: boolean;
  buffs: ActiveBuffs;
  weaponEnchant: number;
  pledgeId?: string | null;
  pledgeName?: string | null;
  pledgeEmblem?: string | null;
  stallTitle?: string | null;
}

export interface PlayerPrivateState extends PlayerPublicState {
  ownerId: string;
  mapId: MapId;
  exp: number;
  expToNext: number;
  expDebt: number;
  gold: number;
  atk: number;
  def: number;
  ac: number;
  mr: number;
  baseStats: BaseStats;
  statPoints: number;
  resists: ElementalResists;
  weight: number;
  maxWeight: number;
  weightState: WeightState;
  pledgeRank?: PledgeRank | null;
  partyId?: string | null;
  learnedSkills?: string[];
  elfElement?: ElfElement | null;
  unreadMailCount?: number;
  attackRange: number;
  attackSpeedMs: number;
  autoPotionEnabled: boolean;
  autoPotionThreshold: number;
  pssConfig: PssConfig;
  bookmarks: BookmarkEntry[];
  hotbar: HotbarSlot[];
  skillCooldowns: Record<string, number>;
}

export type MonsterKind =
  | 'slime'
  | 'orc'
  | 'skeleton'
  | 'death_knight'
  | 'skeleton_archer'
  | 'orc_archer'
  | 'skeleton_mage'
  | 'armored_beetle'
  | 'ghoul'
  | 'lich_boss'
  | 'wyvern_boss'
  | 'wild_wolf'
  | 'wild_doberman'
  | 'wild_bear';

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
  aggressive?: boolean;
  socialGroup?: 'orc' | 'undead';
  socialRadius?: number;
  rangedVfx?: 'arrow' | 'fireball';
  poisonChance?: number;
  paralyzeChance?: number;
  hardShell?: boolean;
  tameablePetKind?: 'wolf' | 'doberman' | 'bear';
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
  mapId?: MapId;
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
  role:
    | 'general_store'
    | 'weapon_store'
    | 'teleporter'
    | 'temple_nun'
    | 'warehouse'
    | 'pledge_steward'
    | 'market_broker'
    | 'elf_mentor';
  mapId?: MapId;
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
  mapId?: MapId;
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
  mapId?: MapId;
  x: number;
  y: number;
  createdAt: number;
}

export type VfxType =
  | 'slash'
  | 'arrow'
  | 'triple_arrow'
  | 'fireball'
  | 'sunburst'
  | 'heal'
  | 'stun'
  | 'buff_atk'
  | 'buff_def'
  | 'buff_haste'
  | 'buff_brave'
  | 'buff_wisdom'
  | 'buff_barrier'
  | 'dispel'
  | 'poison'
  | 'paralyze'
  | 'summon'
  | 'true_target'
  | 'enchant_success'
  | 'enchant_fail'
  | 'level_up'
  | 'return_scroll'
  | 'teleport'
  | 'polymorph'
  | 'red_drop';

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

export type ChatChannel = 'public' | 'system' | 'loot' | 'enchant' | 'boss' | 'pvp' | 'gm' | 'party' | 'pledge';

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
  mapId?: MapId;
  autoPotionEnabled: boolean;
  autoPotionThreshold: number;
  expDebt?: number;
  bookmarks?: BookmarkEntry[];
  pssConfig?: PssConfig;
  activePolymorph?: { polyId: PolymorphId; expiresAt: number } | null;
  baseStats?: BaseStats;
  statPoints?: number;
  pledgeId?: string | null;
  pledgeRank?: PledgeRank | null;
  learnedSkills?: string[];
  elfElement?: ElfElement | null;
  hotbar: HotbarSlot[];
  inventory: InventoryItem[];
  createdAt: string;
  updatedAt: string;
}

// === Phase 2 (P1): Trade, Warehouse, Party, Blood Pledge & Economic Audit ===

export interface TradeOfferItem {
  inventoryItemId: string;
  itemTemplateId: string;
  name: string;
  quantity: number;
  enchantLevel: number;
}

export interface TradeSideState {
  charId: string;
  name: string;
  gold: number;
  items: TradeOfferItem[];
  locked: boolean;
  confirmed: boolean;
}

export interface TradeSessionState {
  tradeId: string;
  selfSide: TradeSideState;
  partnerSide: TradeSideState;
}

export interface WarehouseDoc {
  ownerId: string;
  gold: number;
  items: InventoryItem[];
  updatedAt: string;
}

export interface PartyMemberView {
  charId: string;
  name: string;
  classType: ClassType;
  level: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  x: number;
  y: number;
  isLeader: boolean;
  isDead: boolean;
}

export interface PartyState {
  partyId: string;
  leaderId: string;
  lootMode: PartyLootMode;
  members: PartyMemberView[];
}

export interface PledgeMember {
  charId: string;
  name: string;
  classType: ClassType;
  level: number;
  rank: PledgeRank;
  online?: boolean;
  joinedAt: string;
}

export interface PledgeDoc {
  id: string;
  name: string;
  emblem: string;
  monarchCharId: string;
  monarchName: string;
  notice: string;
  members: PledgeMember[];
  warehouseGold: number;
  warehouseItems: InventoryItem[];
  warTargetIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PledgeSummary {
  id: string;
  name: string;
  emblem: string;
  monarchName: string;
  memberCount: number;
  atWar: boolean;
}

export interface AuditLogEntry {
  id: string;
  type: 'trade' | 'warehouse_deposit' | 'warehouse_withdraw' | 'pledge_deposit' | 'pledge_withdraw' | 'enchant' | 'market_buy' | 'stall_buy' | 'anticheat';
  actorCharId: string;
  actorName: string;
  targetCharId?: string;
  targetName?: string;
  summary: string;
  goldDelta?: number;
  flagged?: boolean;
  flagReason?: string;
  createdAt: string;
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

// === Phase 3 (P2): Pets, Stalls, Global Exchange, Castle Siege & Day/Night ===

export interface PetState {
  id: string;
  ownerCharId: string;
  ownerName: string;
  kind: PetKind;
  name: string;
  level: number;
  exp: number;
  expToNext: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  mapId: MapId;
  x: number;
  y: number;
  facing: number;
  command: PetCommand;
  isSummon: boolean;
  expiresAt?: number;
  isDead: boolean;
  isAttacking?: boolean;
}

export interface PetDoc {
  id: string;
  ownerCharId: string;
  kind: Exclude<PetKind, 'summon_skeleton' | 'summon_fatty'>;
  name: string;
  level: number;
  exp: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  createdAt: string;
  updatedAt: string;
}

export interface StallItemEntry {
  inventoryItemId: string;
  itemTemplateId: string;
  name: string;
  quantity: number;
  enchantLevel: number;
  unitPrice: number;
}

export interface StallPublicView {
  sellerCharId: string;
  sellerName: string;
  title: string;
  x: number;
  y: number;
  items: StallItemEntry[];
}

export interface MarketListingDoc {
  id: string;
  sellerCharId: string;
  sellerName: string;
  itemTemplateId: string;
  itemName: string;
  category: ItemCategory;
  quantity: number;
  enchantLevel: number;
  price: number;
  createdAt: string;
}

export interface CastleDoc {
  id: CastleId;
  name: string;
  ownerPledgeId: string | null;
  ownerPledgeName: string | null;
  ownerEmblem: string | null;
  taxRate: number; // 0..15%
  treasuryGold: number;
  siegeActive: boolean;
  siegeEndsAt: number;
  gateHp: number;
  gateMaxHp: number;
  towerHp: number;
  towerMaxHp: number;
  crownUnlocked: boolean;
  updatedAt: string;
}

export interface CastlePublicState {
  id: CastleId;
  name: string;
  ownerPledgeId: string | null;
  ownerPledgeName: string | null;
  ownerEmblem: string | null;
  taxRate: number;
  treasuryGold: number;
  siegeActive: boolean;
  siegeEndsAt: number;
  gateHp: number;
  gateMaxHp: number;
  towerHp: number;
  towerMaxHp: number;
  crownUnlocked: boolean;
}

// === Phase 4: In-Game Mailbox & Scheduled Events ===

export interface MailAttachmentItem {
  itemTemplateId: string;
  quantity: number;
  enchantLevel: number;
}

export interface MailDoc {
  id: string;
  recipientCharId: string;
  senderName: string;
  subject: string;
  body: string;
  gold: number;
  items: MailAttachmentItem[];
  claimed: boolean;
  createdAt: string;
}

export interface EventBonusConfig {
  active: boolean;
  name: string;
  expBonusMult: number;
  dropBonusMult: number;
  endsAt: number;
}

