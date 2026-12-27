import crypto from 'node:crypto';
import type { Namespace, Server, Socket } from 'socket.io';
import {
  ALIGNMENT_MAX,
  ALIGNMENT_MIN,
  CLASSES,
  DAY_NIGHT_CYCLE_MS,
  DEFAULT_PSS_CONFIG,
  ELF_ELEMENTS,
  expForNextLevel,
  FIXED_LANDMARK_SPAWNS,
  getDefaultHotbar,
  getItemTemplate,
  getRegionNameAt,
  getWildernessScaling,
  isArmorEnchantableCategory,
  isInSafeZone,
  MAP_HEIGHT,
  MAP_PORTALS,
  MAP_WIDTH,
  MAPS,
  MAX_BOOKMARKS,
  MONSTERS,
  pickMonsterKindForLocation,
  POLYMORPHS,
  POTION_COOLDOWN_MS,
  SAFE_ENCHANT_ARMOR,
  SAFE_ENCHANT_WEAPON,
  SAFE_ZONE,
  SKILLS,
  TELEPORT_DESTINATIONS,
  WORLD_BORDER_MARGIN,
  WORLD_NPCS,
  WORLD_TICK_MS,
  WORLD_TICK_RATE,
  type ActiveBuffs,
  type AdminDashboardMetrics,
  type AdminPlayerSummary,
  type AdminServerToClientEvents,
  type AnnouncementEvent,
  type BaseStats,
  type BookmarkEntry,
  type CastleId,
  type ChatChannel,
  type ChatMessage,
  type ClassType,
  type ClientToServerEvents,
  type CombatEvent,
  type ElementalResists,
  type ElfElement,
  type EquipSlot,
  type EventLogEntry,
  type GroundItemState,
  type HotbarSlot,
  type InventoryItem,
  type MapId,
  type MonsterKind,
  type MonsterState,
  type PlayerPrivateState,
  type PlayerPublicState,
  type PledgeRank,
  type PolymorphId,
  type PssConfig,
  type ServerConfig,
  type ServerToClientEvents,
  type StatKey,
  type VfxType,
  type WeightState,
} from '@lineage/shared';
import {
  addItemToInventoryArray,
  consumeItemFromInventoryArray,
  findCharacterById,
  getRecentEventLogsDoc,
  insertEventLogDoc,
  listAllCharacters,
  listAllUsers,
  saveCharacterDoc,
  setUserBan,
} from '../db/supabaseRepo.js';
import { getEventBonusCache, initEventBonusCache } from '../db/phase3Repo.js';
import { auditLogger } from './AuditLogger.js';
import {
  computeDerivedCharacterStats,
  getDefaultBaseStats,
  isActionWithinRateLimit,
  shouldWeaponDullOnHit,
  statPointsGainedOnLevelUp,
  totalStatPointsForLevel,
} from './CombatFormula.js';
import { ConfigManager } from './ConfigManager.js';
import { MailManager } from './MailManager.js';
import { MarketManager } from './MarketManager.js';
import { PartyManager } from './PartyManager.js';
import {
  findNearestWalkable,
  findPath,
  isWalkableFast as isWalkable,
  setDynamicTileBlocker,
  type GridPoint,
} from './Pathfinding.js';
import { PetManager } from './PetManager.js';
import {
  computeDeathExpPenalty,
  computeExpRedeemCost,
  rollBlessedEnchantJump,
  rollRedPlayerDropItem,
  shouldMonsterIgnorePolymorphedPlayer,
} from './Phase1Logic.js';
import { PledgeManager } from './PledgeManager.js';
import { SiegeManager } from './SiegeManager.js';
import type { SocialHost, SocialPlayerRef } from './SocialTypes.js';
import { TradeManager } from './TradeManager.js';
import { txLock } from './TransactionLock.js';
import { WarehouseManager } from './WarehouseManager.js';

export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

const AOI_RADIUS = 32;
const DYNAMIC_SPAWN_RADIUS = 45;
const DYNAMIC_DESPAWN_MS = 30000;

interface RuntimePlayer extends SocialPlayerRef {
  socket: GameSocket;
  id: string;
  ownerId: string;
  ownerEmail: string;
  name: string;
  classType: ClassType;
  level: number;
  exp: number;
  expDebt: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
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
  pledgeId: string | null;
  pledgeName: string | null;
  pledgeEmblem: string | null;
  pledgeRank: PledgeRank | null;
  partyId: string | null;
  mapId: MapId;
  learnedSkills: string[];
  elfElement: ElfElement | null;
  stallTitle: string | null;
  unreadMailCount: number;
  attackRange: number;
  attackSpeedMs: number;
  moveSpeed: number;
  gold: number;
  alignment: number;
  x: number;
  y: number;
  facing: number;
  isDead: boolean;
  pvpEnabled: boolean;
  autoPotionEnabled: boolean;
  autoPotionThreshold: number;
  pssConfig: PssConfig;
  bookmarks: BookmarkEntry[];
  hotbar: HotbarSlot[];
  inventory: InventoryItem[];
  weaponEnchant: number;
  path: GridPoint[];
  lastPathCalcAt: number;
  lastMoveCmdAt: number;
  stuckTicks: number;
  lastStepX: number;
  lastStepY: number;
  targetType: 'monster' | 'player' | null;
  targetId: string | null;
  lastAttackTime: number;
  lastAttackAnimUntil: number;
  lastPotionTime: number;
  lastAutoEscapeTime: number;
  lastOverweightWarnAt: number;
  lastRegenTime: number;
  lastPoisonTickAt: number;
  skillCooldowns: Record<string, number>;
  buffs: ActiveBuffs;
  dirty: boolean;
}

interface RuntimeMonster {
  id: string;
  kind: MonsterKind;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  mapId: MapId;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  facing: number;
  isBoss: boolean;
  isDead: boolean;
  respawnAt: number;
  isDynamicSpawn: boolean;
  targetPlayerId: string | null;
  path: GridPoint[];
  lastPathCalcAt: number;
  pathFailCount: number;
  lastAttackTime: number;
  lastAttackAnimUntil: number;
  nextWanderTime: number;
  wanderTarget: GridPoint | null;
  stunUntil: number;
  tier: number;
  expMult: number;
  goldMult: number;
  dropMult: number;
  lastPlayerNearAt: number;
}

export class GameWorld {
  private io: Server<ClientToServerEvents, ServerToClientEvents>;
  private adminNs: Namespace<Record<string, never>, AdminServerToClientEvents>;
  public configManager: ConfigManager;
  public tradeManager: TradeManager;
  public warehouseManager: WarehouseManager;
  public partyManager: PartyManager;
  public pledgeManager: PledgeManager;
  public mailManager: MailManager;
  public marketManager: MarketManager;
  public siegeManager: SiegeManager;
  public petManager: PetManager;

  private players = new Map<string, RuntimePlayer>();
  private socketToCharId = new Map<string, string>();
  private monsters = new Map<string, RuntimeMonster>();
  private groundItems = new Map<string, GroundItemState>();

  private startedAt = Date.now();
  private tickTimer: NodeJS.Timeout | null = null;
  private saveTimer: NodeJS.Timeout | null = null;
  private adminMetricsTimer: NodeJS.Timeout | null = null;
  private isSavingPlayers = false;
  private tickCounter = 0;

  constructor(
    io: Server<ClientToServerEvents, ServerToClientEvents>,
    adminNs: Namespace<Record<string, never>, AdminServerToClientEvents>,
    configManager: ConfigManager,
  ) {
    this.io = io;
    this.adminNs = adminNs;
    this.configManager = configManager;

    const socialHost: SocialHost = {
      getOnlinePlayer: (charId) => this.players.get(charId),
      findOnlinePlayerByName: (name) => {
        const lower = name.toLowerCase();
        for (const p of this.players.values()) {
          if (p.name.toLowerCase() === lower) return p;
        }
        return undefined;
      },
      sendChat: (player, channel, message) => this.sendChatTo(player as RuntimePlayer, channel, message),
      broadcastChat: (channel, message) => this.broadcastChat(channel, message),
      persistAndSync: async (player) => {
        const rp = player as RuntimePlayer;
        await this.persistPlayer(rp);
        this.emitSelfStats(rp);
      },
      recalcStats: (player) => this.recalcDerivedStats(player as RuntimePlayer),
    };
    this.tradeManager = new TradeManager(socialHost);
    this.warehouseManager = new WarehouseManager(socialHost);
    this.partyManager = new PartyManager(socialHost);
    this.pledgeManager = new PledgeManager(socialHost);

    this.mailManager = new MailManager({
      ...socialHost,
      addInventoryItem: (player, tplId, qty, ench) => {
        const rp = player as RuntimePlayer;
        rp.inventory = addItemToInventoryArray(rp.id, rp.inventory, tplId, qty, ench);
        rp.dirty = true;
      },
    });
    this.marketManager = new MarketManager(
      {
        ...socialHost,
        getOnlineMarketPlayer: (charId) => this.players.get(charId),
        addInventoryItem: (player, tplId, qty, ench) => {
          const rp = player as RuntimePlayer;
          rp.inventory = addItemToInventoryArray(rp.id, rp.inventory, tplId, qty, ench);
          rp.dirty = true;
        },
      },
      this.mailManager,
    );
    this.siegeManager = new SiegeManager({
      ...socialHost,
      broadcastAnnouncement: (msg, level) => this.broadcastAnnouncement(msg, level),
      broadcastSiegeState: (castles) => {
        this.io.emit('siege:state', { castles });
      },
      broadcastCombatHit: (mapId, x, y, damage, text) => {
        this.emitCombatEvent(
          {
            attackerType: 'system',
            targetType: 'point',
            x,
            y,
            damage,
            vfxType: 'fireball',
            text: text ?? `-${damage}`,
            color: '#f59e0b',
          },
          mapId,
        );
      },
    });
    this.petManager = new PetManager({
      ...socialHost,
      getOnlinePetPlayer: (charId) => this.players.get(charId),
      getMonsterById: (mobId) => this.monsters.get(mobId),
      damageMonsterFromPet: (pet, mobRef, dmg) => {
        const mob = this.monsters.get(mobRef.id);
        const owner = this.players.get(pet.ownerCharId);
        if (!mob || mob.isDead || !owner) return;
        mob.hp = Math.max(0, mob.hp - dmg);
        mob.targetPlayerId = owner.id;
        this.emitCombatEvent(
          {
            attackerType: 'system',
            targetType: 'monster',
            targetId: mob.id,
            fromX: pet.x,
            fromY: pet.y,
            x: mob.x,
            y: mob.y,
            damage: dmg,
            vfxType: 'slash',
            text: `-${dmg}`,
            color: '#93c5fd',
          },
          mob.mapId,
        );
        if (mob.hp <= 0) {
          this.handleMonsterKilled(owner, mob);
        }
      },
      consumeInventoryItem: (player, tplId, preferredId) => {
        const rp = player as RuntimePlayer;
        const it = preferredId
          ? rp.inventory.find((i) => i.id === preferredId && i.itemTemplateId === tplId)
          : rp.inventory.find((i) => i.itemTemplateId === tplId);
        if (!it) return false;
        rp.inventory = consumeItemFromInventoryArray(rp.inventory, it.id, 1);
        rp.dirty = true;
        return true;
      },
      removeTamedMonster: (monsterId) => {
        this.monsters.delete(monsterId);
      },
    });

    setDynamicTileBlocker((mapId, tx, ty) => this.siegeManager.isTileBlockedByCastleGate(mapId, tx, ty));
    this.initMonsters();
  }

  async init(): Promise<void> {
    await this.configManager.init();
    await this.siegeManager.init();
    await initEventBonusCache();
    const existingLogs = await getRecentEventLogsDoc(1);
    if (existingLogs.length === 0) {
      await insertEventLogDoc('system', '亞丁大陸兩萬里無縫串流伺服器初始化完成，冒險正式展開。');
    }
  }

  private initMonsters(): void {
    // Pre-spawn fixed World landmark Bosses AND Dungeon/Tower floor Bosses
    const now = Date.now();
    for (const sp of FIXED_LANDMARK_SPAWNS) {
      const tpl = MONSTERS[sp.kind];
      const walkable = findNearestWalkable(sp.x, sp.y, 6, 'world') ?? { x: sp.x, y: sp.y };
      this.monsters.set(sp.id, {
        id: sp.id,
        kind: sp.kind,
        name: tpl.name,
        level: tpl.level,
        hp: tpl.maxHp,
        maxHp: tpl.maxHp,
        atk: tpl.atk,
        def: tpl.def,
        mapId: 'world',
        x: walkable.x,
        y: walkable.y,
        homeX: walkable.x,
        homeY: walkable.y,
        facing: 1,
        isBoss: tpl.isBoss,
        isDead: false,
        respawnAt: 0,
        isDynamicSpawn: false,
        targetPlayerId: null,
        path: [],
        lastPathCalcAt: 0,
        pathFailCount: 0,
        lastAttackTime: 0,
        lastAttackAnimUntil: 0,
        nextWanderTime: now + 2000 + Math.random() * 4000,
        wanderTarget: null,
        stunUntil: 0,
        tier: 0,
        expMult: 1,
        goldMult: 1,
        dropMult: 1,
        lastPlayerNearAt: now,
      });
    }

    // Spawn Dungeon & Tower of Insolence Bosses
    for (const mapDef of Object.values(MAPS)) {
      if (!mapDef.boss) continue;
      const b = mapDef.boss;
      const tpl = MONSTERS[b.kind];
      const boostMult = 1 + b.levelBoost * 0.08;
      const id = `boss_${mapDef.id}_${b.kind}`;
      const maxHp = Math.round(tpl.maxHp * boostMult);
      this.monsters.set(id, {
        id,
        kind: b.kind,
        name: b.name,
        level: tpl.level + b.levelBoost,
        hp: maxHp,
        maxHp,
        atk: Math.round(tpl.atk * boostMult),
        def: tpl.def + Math.round(b.levelBoost * 0.6),
        mapId: mapDef.id,
        x: b.x,
        y: b.y,
        homeX: b.x,
        homeY: b.y,
        facing: 1,
        isBoss: true,
        isDead: false,
        respawnAt: 0,
        isDynamicSpawn: false,
        targetPlayerId: null,
        path: [],
        lastPathCalcAt: 0,
        pathFailCount: 0,
        lastAttackTime: 0,
        lastAttackAnimUntil: 0,
        nextWanderTime: now + 2500,
        wanderTarget: null,
        stunUntil: 0,
        tier: Math.max(2, Math.floor((tpl.level + b.levelBoost) / 10)),
        expMult: boostMult,
        goldMult: boostMult,
        dropMult: 1.5,
        lastPlayerNearAt: now,
      });
    }
  }

  private getWorldTimePhase(now = Date.now()): number {
    return ((now - this.startedAt) % DAY_NIGHT_CYCLE_MS) / DAY_NIGHT_CYCLE_MS;
  }

  start(): void {
    this.tickTimer = setInterval(() => this.tick(), WORLD_TICK_MS);
    this.saveTimer = setInterval(() => {
      void this.saveDirtyPlayers();
    }, 15000);
    this.adminMetricsTimer = setInterval(() => {
      if (this.adminNs.sockets.size > 0) {
        void this.pushAdminMetrics();
      }
    }, 10000);
  }

  stop(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.saveTimer) clearInterval(this.saveTimer);
    if (this.adminMetricsTimer) clearInterval(this.adminMetricsTimer);
    void this.saveDirtyPlayers(true);
  }

  // ==================== Player Lifecycle ====================

  /** Persist then fully despawn a live player and drop every memory reference + its socket. */
  private async evictPlayer(existing: RuntimePlayer, reason: string): Promise<void> {
    const charId = existing.id;
    try {
      await this.persistPlayer(existing);
    } catch (err) {
      console.error('[evictPlayer] persist failed', { charId, err });
    }
    this.marketManager.closeStallOnDisconnectOrMove(charId);
    this.petManager.unloadPlayerPets(charId);
    this.tradeManager.onDisconnect(charId);
    this.partyManager.onDisconnect(existing);
    this.socketToCharId.delete(existing.socket.id);
    this.players.delete(charId);
    this.broadcastChat('system', `冒險者【${existing.name}】離開了亞丁大陸。`);
    existing.socket.emit('system:kicked', { reason });
    existing.socket.disconnect(true);
  }

  async joinPlayer(
    socket: GameSocket,
    ownerId: string,
    characterId: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const doc = await findCharacterById(characterId);
    if (!doc || doc.ownerId !== ownerId) {
      return { ok: false, error: '找不到該角色或無權限登入。' };
    }

    // Single-session-per-account guard: evict EVERY live character of this owner (same or different
    // characterId) and any stale binding on this socket, fully despawning before loading fresh from DB.
    const stale: RuntimePlayer[] = [];
    for (const p of this.players.values()) {
      if (p.ownerId === ownerId || p.socket.id === socket.id) stale.push(p);
    }
    for (const existing of stale) {
      const sameChar = existing.id === characterId;
      await this.evictPlayer(
        existing,
        sameChar ? '您的帳號已在其他裝置登入。' : '此帳號已在其他視窗登入其他角色',
      );
    }
    this.socketToCharId.delete(socket.id);

    const hotbar =
      Array.isArray(doc.hotbar) && doc.hotbar.length > 0 ? doc.hotbar : getDefaultHotbar(doc.classType);

    // Restore valid mapId (backward compatible with legacy characters defaulting to 'world')
    const savedMapId: MapId = doc.mapId && MAPS[doc.mapId] ? doc.mapId : 'world';
    const isLegacyCoord = savedMapId === 'world' && (doc.posX < 500 || doc.posY < 500);
    const validPos = !isLegacyCoord && isWalkable(doc.posX, doc.posY, savedMapId);
    const startMapId: MapId = validPos ? savedMapId : 'world';
    const startX = validPos ? doc.posX : SAFE_ZONE.spawnX;
    const startY = validPos ? doc.posY : SAFE_ZONE.spawnY;

    const nowInit = Date.now();
    const restoredPoly =
      doc.activePolymorph && doc.activePolymorph.expiresAt > nowInit && POLYMORPHS[doc.activePolymorph.polyId]
        ? doc.activePolymorph
        : null;

    const baseStats = doc.baseStats ? { ...getDefaultBaseStats(doc.classType), ...doc.baseStats } : getDefaultBaseStats(doc.classType);
    const statPoints =
      typeof doc.statPoints === 'number' && Number.isFinite(doc.statPoints)
        ? Math.max(0, Math.round(doc.statPoints))
        : totalStatPointsForLevel(doc.level);
    const unreadMailCount = await this.mailManager.getUnreadCount(doc.id);

    const player: RuntimePlayer = {
      socket,
      id: doc.id,
      ownerId: doc.ownerId,
      ownerEmail: doc.ownerEmail,
      name: doc.name,
      classType: doc.classType,
      level: doc.level,
      exp: doc.exp,
      expDebt: Math.max(0, Number(doc.expDebt ?? 0)),
      hp: Math.max(1, doc.hp),
      maxHp: doc.maxHp,
      mp: Math.max(0, doc.mp),
      maxMp: doc.maxMp,
      atk: 10,
      def: 5,
      ac: 10,
      mr: 10,
      baseStats,
      statPoints,
      resists: { fire: 0, water: 0, wind: 0, earth: 0 },
      weight: 0,
      maxWeight: 1000,
      weightState: 'normal',
      pledgeId: doc.pledgeId ?? null,
      pledgeName: null,
      pledgeEmblem: null,
      pledgeRank: doc.pledgeRank ?? null,
      partyId: null,
      mapId: startMapId,
      learnedSkills: Array.isArray(doc.learnedSkills) ? [...doc.learnedSkills] : [],
      elfElement: doc.elfElement ?? null,
      stallTitle: null,
      unreadMailCount,
      attackRange: CLASSES[doc.classType].attackRange,
      attackSpeedMs: CLASSES[doc.classType].attackSpeedMs,
      moveSpeed: CLASSES[doc.classType].moveSpeed,
      gold: doc.gold,
      alignment: doc.alignment,
      x: startX,
      y: startY,
      facing: 1,
      isDead: doc.hp <= 0,
      pvpEnabled: false,
      autoPotionEnabled: doc.autoPotionEnabled,
      autoPotionThreshold: doc.autoPotionThreshold,
      pssConfig: { ...DEFAULT_PSS_CONFIG, ...(doc.pssConfig ?? {}) },
      bookmarks: Array.isArray(doc.bookmarks) ? doc.bookmarks.slice(0, MAX_BOOKMARKS) : [],
      hotbar,
      inventory: Array.isArray(doc.inventory) ? doc.inventory : [],
      weaponEnchant: 0,
      path: [],
      lastPathCalcAt: 0,
      lastMoveCmdAt: 0,
      stuckTicks: 0,
      lastStepX: startX,
      lastStepY: startY,
      targetType: null,
      targetId: null,
      lastAttackTime: 0,
      lastAttackAnimUntil: 0,
      lastPotionTime: 0,
      lastAutoEscapeTime: 0,
      lastOverweightWarnAt: 0,
      lastRegenTime: nowInit,
      lastPoisonTickAt: nowInit,
      skillCooldowns: {},
      buffs: {
        hasteUntil: 0,
        braveUntil: 0,
        wisdomUntil: 0,
        atkUpUntil: 0,
        defUpUntil: 0,
        stunUntil: 0,
        purpleUntil: 0,
        polyId: restoredPoly ? restoredPoly.polyId : null,
        polyUntil: restoredPoly ? restoredPoly.expiresAt : 0,
        holyBarrierUntil: 0,
        counterBarrierUntil: 0,
        daylightUntil: 0,
        lanternUntil: 0,
        poisonUntil: 0,
        paralyzeUntil: 0,
      },
      dirty: !validPos,
    };

    await this.pledgeManager.hydratePlayerPledge(player, doc.pledgeId);
    this.recalcDerivedStats(player);
    this.players.set(player.id, player);
    this.socketToCharId.set(socket.id, player.id);
    await this.petManager.loadPlayerPets(player);
    await this.mailManager.syncMails(player);

    // Ensure nearby wilderness / dungeon has live monsters immediately on entry
    this.maintainDynamicSpawns(Date.now());

    socket.emit('world:init', this.buildWorldInitPayload(player));

    this.broadcastChat(
      'system',
      `冒險者【${player.name}】(${CLASSES[player.classType].name} Lv.${player.level}) 降臨亞丁大陸。`,
    );
    void this.logEvent('login', `玩家 ${player.name} (Lv.${player.level} ${CLASSES[player.classType].name}) 進入遊戲`, {
      characterId: player.id,
      classType: player.classType,
    });
    void this.pushAdminMetrics();
    return { ok: true };
  }

  private buildWorldInitPayload(player: RuntimePlayer): import('@lineage/shared').WorldInitPayload {
    const npcs = player.mapId === 'world' ? WORLD_NPCS : [];
    return {
      self: this.toPrivateState(player),
      inventory: player.inventory,
      players: this.getAoiPlayers(player),
      monsters: this.getAoiMonsters(player),
      pets: this.petManager.getPetsInAoi(player.mapId, player.x, player.y, AOI_RADIUS),
      npcs,
      groundItems: this.getAoiGroundItems(player),
      castles: this.siegeManager.getPublicStates(),
      worldTimePhase: this.getWorldTimePhase(),
      config: this.configManager.get(),
    };
  }

  handleDisconnect(socketId: string): void {
    const charId = this.socketToCharId.get(socketId);
    if (!charId) return;
    this.socketToCharId.delete(socketId);

    const player = this.players.get(charId);
    if (!player) return;

    this.marketManager.closeStallOnDisconnectOrMove(charId);
    this.petManager.unloadPlayerPets(charId);
    this.tradeManager.onDisconnect(charId);
    this.partyManager.onDisconnect(player);
    void this.persistPlayer(player);
    this.players.delete(charId);
    this.broadcastChat('system', `冒險者【${player.name}】離開了亞丁大陸。`);
    void this.logEvent('login', `玩家 ${player.name} 已離線`, { characterId: player.id });
    void this.pushAdminMetrics();
  }

  getPlayerBySocket(socketId: string): RuntimePlayer | undefined {
    const charId = this.socketToCharId.get(socketId);
    if (!charId) return undefined;
    return this.players.get(charId);
  }

  // ==================== Derived Stats & Persistence ====================

  private recalcDerivedStats(player: RuntimePlayer): void {
    const now = Date.now();
    if (player.buffs.polyId && (!player.buffs.polyUntil || player.buffs.polyUntil <= now)) {
      player.buffs.polyId = null;
      player.buffs.polyUntil = 0;
    }

    const derived = computeDerivedCharacterStats(
      player.classType,
      player.level,
      player.baseStats,
      player.inventory,
      player.buffs,
      now,
    );

    let bonusAtk = 0;
    let bonusDef = 0;
    const resists = { ...derived.resists };
    if (player.classType === 'elf' && player.elfElement && ELF_ELEMENTS[player.elfElement]) {
      const el = ELF_ELEMENTS[player.elfElement];
      bonusAtk += el.atkBonus;
      bonusDef += el.defBonus;
      resists[el.resKey] = Math.min(100, resists[el.resKey] + 20);
    }

    player.maxHp = derived.maxHp;
    player.maxMp = derived.maxMp;
    player.atk = derived.atk + bonusAtk;
    player.def = derived.def + bonusDef;
    player.ac = derived.ac;
    player.mr = derived.mr;
    player.resists = resists;
    player.weight = derived.weight;
    player.maxWeight = derived.maxWeight;
    player.weightState = derived.weightState;
    player.attackRange = CLASSES[player.classType].attackRange;
    player.attackSpeedMs = derived.attackSpeedMs;
    player.moveSpeed = derived.moveSpeed;
    player.weaponEnchant = derived.weaponEnchant;

    player.hp = Math.min(player.hp, player.maxHp);
    player.mp = Math.min(player.mp, player.maxMp);
  }

  private async persistPlayer(player: RuntimePlayer): Promise<void> {
    player.dirty = false;
    const now = Date.now();
    const activePolymorph =
      player.buffs.polyId && (player.buffs.polyUntil ?? 0) > now
        ? { polyId: player.buffs.polyId, expiresAt: player.buffs.polyUntil! }
        : null;
    try {
      await saveCharacterDoc({
        id: player.id,
        level: player.level,
        exp: player.exp,
        expDebt: Math.max(0, Math.round(player.expDebt)),
        hp: Math.round(player.hp),
        maxHp: Math.round(player.maxHp),
        mp: Math.round(player.mp),
        maxMp: Math.round(player.maxMp),
        gold: Math.round(player.gold),
        alignment: Math.round(player.alignment),
        mapId: player.mapId,
        posX: Number(player.x.toFixed(2)),
        posY: Number(player.y.toFixed(2)),
        autoPotionEnabled: player.autoPotionEnabled,
        autoPotionThreshold: player.autoPotionThreshold,
        pssConfig: player.pssConfig,
        bookmarks: player.bookmarks,
        activePolymorph,
        baseStats: player.baseStats,
        statPoints: player.statPoints,
        pledgeId: player.pledgeId,
        pledgeRank: player.pledgeRank,
        learnedSkills: player.learnedSkills,
        elfElement: player.elfElement,
        hotbar: player.hotbar,
        inventory: player.inventory,
      });
    } catch (err) {
      console.error(`[GameWorld] Failed to persist character ${player.id}:`, err);
    }
  }

  private async saveDirtyPlayers(forceAll = false): Promise<void> {
    if (this.isSavingPlayers && !forceAll) return;
    this.isSavingPlayers = true;
    try {
      const tasks: Promise<void>[] = [];
      for (const player of this.players.values()) {
        if (forceAll || player.dirty) {
          tasks.push(this.persistPlayer(player));
        }
      }
      if (tasks.length > 0) {
        await Promise.allSettled(tasks);
      }
    } finally {
      this.isSavingPlayers = false;
    }
  }

  private emitSelfStats(player: RuntimePlayer): void {
    this.recalcDerivedStats(player);
    player.socket.emit('self:stats', {
      self: this.toPrivateState(player),
      inventory: player.inventory,
    });
  }

  // ==================== Player Actions ====================

  handleMove(player: RuntimePlayer, targetX: number, targetY: number): void {
    if (player.isDead) return;
    const now = Date.now();
    if (player.buffs.stunUntil > now || (player.buffs.paralyzeUntil ?? 0) > now) return;
    // Gentle anti-cheat flood guard (> 20 move packets/sec)
    if (!isActionWithinRateLimit(player.lastMoveCmdAt, 45, now)) return;
    player.lastMoveCmdAt = now;

    if (player.stallTitle) {
      this.marketManager.closeStallOnDisconnectOrMove(player.id);
    }

    // Immediately interrupt any combat chase, attack swing animation, or stuck path
    player.targetType = null;
    player.targetId = null;
    player.lastAttackAnimUntil = 0;
    player.stuckTicks = 0;

    // Auto-unstuck if grazing an obstacle edge before computing new path
    if (!isWalkable(player.x, player.y, player.mapId)) {
      const safe = findNearestWalkable(player.x, player.y, 3, player.mapId);
      if (safe) {
        player.x = safe.x;
        player.y = safe.y;
      }
    }

    player.path = findPath(player.x, player.y, targetX, targetY, 320, player.mapId);
    player.lastPathCalcAt = now;
    player.dirty = true;
  }

  handleAttackTarget(player: RuntimePlayer, targetType: 'monster' | 'player', targetId: string): void {
    if (player.isDead) return;
    if (player.weightState === 'overloaded_82') {
      this.sendChatTo(player, 'system', '[負重警告] 負重已達 82% 以上，無法進行攻擊！請將道具存入矮人倉庫或減輕行囊。');
      return;
    }
    if (targetType === 'player') {
      const targetPlayer = this.players.get(targetId);
      if (!targetPlayer || targetPlayer.id === player.id || targetPlayer.isDead || targetPlayer.mapId !== player.mapId) return;
      const inSiege = Boolean(this.siegeManager.isInActiveSiegeZone(player.mapId, player.x, player.y));
      if (!player.pvpEnabled && !inSiege) {
        this.sendChatTo(player, 'system', '提示：請先開啟底部 HUD 的「PVP 模式」才能主動攻擊其他玩家。');
        return;
      }
      if (player.mapId === 'world' && (isInSafeZone(player.x, player.y) || isInSafeZone(targetPlayer.x, targetPlayer.y))) {
        this.sendChatTo(player, 'pvp', '說話之島主城安全區內禁止任何 PVP 攻擊！');
        return;
      }
    } else {
      const mob = this.monsters.get(targetId);
      if (!mob || mob.isDead || mob.mapId !== player.mapId) return;
    }

    if (player.stallTitle) {
      this.marketManager.closeStallOnDisconnectOrMove(player.id);
    }
    player.targetType = targetType;
    player.targetId = targetId;
  }

  handleUseSkill(
    player: RuntimePlayer,
    payload: { skillId: string; targetType?: 'monster' | 'player'; targetId?: string; targetX?: number; targetY?: number },
  ): void {
    if (player.isDead) return;
    const now = Date.now();
    if (player.buffs.stunUntil > now || (player.buffs.paralyzeUntil ?? 0) > now) {
      this.sendChatTo(player, 'system', '你正處於暈眩或麻痺狀態，無法施放技能！');
      return;
    }

    const skill = SKILLS[payload.skillId];
    if (!skill || skill.classType !== player.classType) {
      this.sendChatTo(player, 'system', '無法施放非本職業技能。');
      return;
    }
    if (skill.learnable && !player.learnedSkills.includes(skill.id)) {
      this.sendChatTo(player, 'system', `尚未習得【${skill.name}】，請先取得並雙擊學習對應的魔法書／技術書／精靈水晶。`);
      return;
    }
    if ((skill.type === 'damage' || skill.type === 'aoe_damage' || skill.type === 'dispel') && player.weightState === 'overloaded_82') {
      this.sendChatTo(player, 'system', '[負重警告] 負重達 82% 以上，無法施放攻擊技能！');
      return;
    }

    const readyAt = player.skillCooldowns[skill.id] ?? 0;
    if (readyAt > now) return;
    if (player.mp < skill.mpCost) {
      this.sendChatTo(player, 'system', `魔力不足！施放【${skill.name}】需要 ${skill.mpCost} MP。`);
      return;
    }

    if (skill.type === 'summon') {
      player.mp -= skill.mpCost;
      player.skillCooldowns[skill.id] = now + skill.cooldownMs;
      const sumKind = player.level >= 20 ? 'summon_fatty' : (skill.summonKind ?? 'summon_skeleton');
      this.petManager.summonCreature(player, sumKind);
      this.emitCombatEvent(
        {
          attackerType: 'player',
          attackerId: player.id,
          targetType: 'player',
          targetId: player.id,
          x: player.x,
          y: player.y,
          vfxType: 'summon',
          text: '召喚術',
          color: '#a78bfa',
        },
        player.mapId,
      );
      player.dirty = true;
      this.emitSelfStats(player);
      return;
    }

    if (skill.type === 'buff') {
      player.mp -= skill.mpCost;
      player.skillCooldowns[skill.id] = now + skill.cooldownMs;
      const dur = skill.buffDurationMs ?? 12000;
      let vfx: VfxType = 'buff_atk';
      if (skill.buffType === 'atk_up') {
        player.buffs.atkUpUntil = now + dur;
        vfx = 'buff_atk';
      } else if (skill.buffType === 'def_up') {
        player.buffs.defUpUntil = now + dur;
        vfx = 'buff_def';
      } else if (skill.buffType === 'haste') {
        player.buffs.hasteUntil = now + dur;
        vfx = 'buff_haste';
      } else if (skill.buffType === 'holy_barrier') {
        player.buffs.holyBarrierUntil = now + dur;
        vfx = 'buff_barrier';
      } else if (skill.buffType === 'counter_barrier') {
        player.buffs.counterBarrierUntil = now + dur;
        vfx = 'buff_barrier';
      } else if (skill.buffType === 'daylight') {
        player.buffs.daylightUntil = now + dur;
        vfx = 'level_up';
      }
      this.recalcDerivedStats(player);
      this.emitCombatEvent(
        {
          attackerType: 'player',
          attackerId: player.id,
          targetType: 'player',
          targetId: player.id,
          x: player.x,
          y: player.y,
          vfxType: vfx,
          text: skill.name,
          color: '#fbbf24',
        },
        player.mapId,
      );
      this.sendChatTo(player, 'system', `施放【${skill.name}】成功！`);
      player.dirty = true;
      this.emitSelfStats(player);
      return;
    }

    if (skill.type === 'heal') {
      player.mp -= skill.mpCost;
      player.skillCooldowns[skill.id] = now + skill.cooldownMs;

      // Support Wizard/Elf healing injured party allies on the same map within 7 tiles!
      let healTarget: RuntimePlayer = player;
      if (player.partyId) {
        const allies = (this.partyManager.getNearbyMembers(player, 7) as RuntimePlayer[]).filter(
          (a) => a.mapId === player.mapId,
        );
        const injuredAlly = allies
          .filter((a) => !a.isDead && a.hp < a.maxHp)
          .sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp))[0];
        if (injuredAlly && (player.hp / Math.max(1, player.maxHp) > 0.82 || injuredAlly.id !== player.id)) {
          healTarget = injuredAlly;
        }
      }

      const healAmt = Math.round(healTarget.maxHp * (skill.healPercent ?? 0.45));
      healTarget.hp = Math.min(healTarget.maxHp, healTarget.hp + healAmt);
      if (skill.id === 'elf_element_heal') {
        healTarget.buffs.poisonUntil = 0;
      }
      this.emitCombatEvent(
        {
          attackerType: 'player',
          attackerId: player.id,
          targetType: 'player',
          targetId: healTarget.id,
          x: healTarget.x,
          y: healTarget.y,
          heal: healAmt,
          vfxType: 'heal',
          text: `+${healAmt}`,
          color: '#4ade80',
        },
        player.mapId,
      );
      if (healTarget.id !== player.id) {
        this.sendChatTo(player, 'party', `[隊伍治癒] 對隊友【${healTarget.name}】施放【${skill.name}】恢復 ${healAmt} HP。`);
        this.sendChatTo(healTarget, 'party', `[隊伍治癒] 【${player.name}】為你恢復了 ${healAmt} HP。`);
        healTarget.dirty = true;
        this.emitSelfStats(healTarget);
      }
      player.dirty = true;
      this.emitSelfStats(player);
      return;
    }

    let targetMob: RuntimeMonster | undefined;
    let targetPlayer: RuntimePlayer | undefined;

    if (payload.targetType === 'monster' && payload.targetId) {
      targetMob = this.monsters.get(payload.targetId);
    } else if (payload.targetType === 'player' && payload.targetId) {
      targetPlayer = this.players.get(payload.targetId);
    } else if (player.targetType === 'monster' && player.targetId) {
      targetMob = this.monsters.get(player.targetId);
    } else if (player.targetType === 'player' && player.targetId) {
      targetPlayer = this.players.get(player.targetId);
    }

    if (targetMob && targetMob.mapId !== player.mapId) targetMob = undefined;
    if (targetPlayer && targetPlayer.mapId !== player.mapId) targetPlayer = undefined;

    if ((!targetMob || targetMob.isDead) && (!targetPlayer || targetPlayer.isDead)) {
      let nearest: RuntimeMonster | undefined;
      let bestDist = skill.range + 0.8;
      for (const m of this.monsters.values()) {
        if (m.isDead || m.mapId !== player.mapId) continue;
        const d = Math.hypot(m.x - player.x, m.y - player.y);
        if (d < bestDist) {
          bestDist = d;
          nearest = m;
        }
      }
      targetMob = nearest;
    }

    if (targetMob && !targetMob.isDead) {
      const dist = Math.hypot(targetMob.x - player.x, targetMob.y - player.y);
      if (dist > skill.range + 0.8) {
        this.sendChatTo(player, 'system', `距離太遠！請靠近目標再施放【${skill.name}】。`);
        player.targetType = 'monster';
        player.targetId = targetMob.id;
        return;
      }

      player.mp -= skill.mpCost;
      player.skillCooldowns[skill.id] = now + skill.cooldownMs;
      player.lastAttackAnimUntil = now + 350;
      player.facing = targetMob.x >= player.x ? 1 : -1;

      if (skill.type === 'aoe_damage') {
        const radius = skill.aoeRadius ?? 2.6;
        const cx = targetMob.x;
        const cy = targetMob.y;
        this.emitCombatEvent(
          {
            attackerType: 'player',
            attackerId: player.id,
            targetType: 'point',
            fromX: player.x,
            fromY: player.y,
            x: cx,
            y: cy,
            vfxType: 'fireball',
          },
          player.mapId,
        );
        for (const m of this.monsters.values()) {
          if (m.isDead || m.mapId !== player.mapId) continue;
          if (Math.hypot(m.x - cx, m.y - cy) <= radius) {
            this.applyDamageToMonster(player, m, skill.multiplier ?? 2.4, 'fireball', skill.stunMs);
          }
        }
      } else {
        let vfx: VfxType = 'slash';
        if (skill.id === 'knight_shock_stun') vfx = 'stun';
        else if (skill.id === 'elf_triple_arrow' || skill.id === 'elf_precision_shot') vfx = 'triple_arrow';
        else if (skill.id === 'royal_true_target') vfx = 'true_target';
        else if (skill.id === 'wizard_sunburst') vfx = 'sunburst';
        else if (skill.id === 'wizard_cancel_magic') vfx = 'dispel';
        const stunExtra = skill.type === 'dispel' ? 1400 : skill.stunMs;
        this.applyDamageToMonster(player, targetMob, skill.multiplier ?? 2.0, vfx, stunExtra);
      }

      player.dirty = true;
      this.emitSelfStats(player);
      return;
    }

    if (targetPlayer && !targetPlayer.isDead && targetPlayer.id !== player.id) {
      const inSiege = Boolean(this.siegeManager.isInActiveSiegeZone(player.mapId, player.x, player.y));
      if (
        (!player.pvpEnabled && !inSiege) ||
        (player.mapId === 'world' && (isInSafeZone(player.x, player.y) || isInSafeZone(targetPlayer.x, targetPlayer.y)))
      ) {
        this.sendChatTo(player, 'pvp', '無法在安全區或未開啟 PVP 狀態下對玩家施放攻擊技能。');
        return;
      }
      const dist = Math.hypot(targetPlayer.x - player.x, targetPlayer.y - player.y);
      if (dist > skill.range + 0.8) {
        this.sendChatTo(player, 'system', '距離目標玩家太遠。');
        return;
      }
      player.mp -= skill.mpCost;
      player.skillCooldowns[skill.id] = now + skill.cooldownMs;
      if (skill.type === 'dispel') {
        targetPlayer.buffs.hasteUntil = 0;
        targetPlayer.buffs.braveUntil = 0;
        targetPlayer.buffs.atkUpUntil = 0;
        targetPlayer.buffs.defUpUntil = 0;
        targetPlayer.buffs.holyBarrierUntil = 0;
        this.recalcDerivedStats(targetPlayer);
        this.sendChatTo(targetPlayer, 'pvp', `【${player.name}】對你施放了魔法相消術，你的增益狀態已被解除！`);
      }
      let vfx: VfxType = 'slash';
      if (skill.id === 'knight_shock_stun') vfx = 'stun';
      else if (skill.id === 'elf_triple_arrow' || skill.id === 'elf_precision_shot') vfx = 'triple_arrow';
      else if (skill.id === 'wizard_fireball') vfx = 'fireball';
      else if (skill.id === 'wizard_sunburst') vfx = 'sunburst';
      else if (skill.id === 'wizard_cancel_magic') vfx = 'dispel';
      else if (skill.id === 'royal_true_target') vfx = 'true_target';
      this.applyDamageToPlayer(player, targetPlayer, skill.multiplier ?? 1.8, vfx, skill.stunMs);
      player.dirty = true;
      this.emitSelfStats(player);
      return;
    }

    this.sendChatTo(player, 'system', `範圍內沒有可攻擊的目標來施放【${skill.name}】。`);
  }

  handleUseItem(player: RuntimePlayer, payload: { inventoryItemId?: string; itemTemplateId?: string; targetId?: string }): void {
    if (player.isDead || player.hp <= 0) return;
    const item = payload.inventoryItemId
      ? player.inventory.find((i) => i.id === payload.inventoryItemId)
      : player.inventory.find((i) => i.itemTemplateId === payload.itemTemplateId);
    if (!item) return;

    const tpl = getItemTemplate(item.itemTemplateId);
    if (!tpl) return;
    const now = Date.now();

    if (tpl.category === 'potion') {
      if (tpl.healHp) {
        if (now - player.lastPotionTime < POTION_COOLDOWN_MS) return;
        if (player.hp >= player.maxHp) return;
        player.lastPotionTime = now;

        player.inventory = consumeItemFromInventoryArray(player.inventory, item.id, 1);
        const healAmt = tpl.healHp;
        player.hp = Math.min(player.maxHp, player.hp + healAmt);
        this.emitCombatEvent(
          {
            attackerType: 'system',
            targetType: 'player',
            targetId: player.id,
            x: player.x,
            y: player.y,
            heal: healAmt,
            vfxType: 'heal',
            text: `+${healAmt}`,
            color: '#4ade80',
          },
          player.mapId,
        );
        void this.persistPlayer(player);
        this.emitSelfStats(player);
        return;
      }

      if (tpl.hasteDurationMs) {
        if (now - player.lastPotionTime < POTION_COOLDOWN_MS) return;
        player.lastPotionTime = now;
        player.inventory = consumeItemFromInventoryArray(player.inventory, item.id, 1);
        player.buffs.hasteUntil = Math.max(player.buffs.hasteUntil, now) + tpl.hasteDurationMs;
        this.recalcDerivedStats(player);
        this.emitCombatEvent(
          {
            attackerType: 'system',
            targetType: 'player',
            targetId: player.id,
            x: player.x,
            y: player.y,
            vfxType: 'buff_haste',
            text: '加速效果！',
            color: '#34d399',
          },
          player.mapId,
        );
        this.sendChatTo(player, 'system', '喝下自我加速藥水，你的動作變得無比敏捷！');
        void this.persistPlayer(player);
        this.emitSelfStats(player);
        return;
      }
    }

    if (tpl.category === 'potion_antidote') {
      if (now - player.lastPotionTime < POTION_COOLDOWN_MS) return;
      player.lastPotionTime = now;
      player.inventory = consumeItemFromInventoryArray(player.inventory, item.id, 1);
      player.buffs.poisonUntil = 0;
      player.buffs.paralyzeUntil = 0;
      this.emitCombatEvent(
        {
          attackerType: 'system',
          targetType: 'player',
          targetId: player.id,
          x: player.x,
          y: player.y,
          vfxType: 'heal',
          text: '毒素淨化',
          color: '#34d399',
        },
        player.mapId,
      );
      this.sendChatTo(player, 'system', '飲用解毒藥水，體內中毒與麻痺異常狀態已完全清除！');
      void this.persistPlayer(player);
      this.emitSelfStats(player);
      return;
    }

    if (tpl.category === 'lantern') {
      player.inventory = consumeItemFromInventoryArray(player.inventory, item.id, 1);
      player.buffs.lanternUntil = Math.max(player.buffs.lanternUntil ?? 0, now) + (tpl.lanternDurationMs ?? 300000);
      this.sendChatTo(player, 'system', '已點燃亞丁油燈，黑夜與地監陰影已被溫暖火光照亮（持續 5 分鐘）！');
      void this.persistPlayer(player);
      this.emitSelfStats(player);
      return;
    }

    if (tpl.category === 'skill_book' && tpl.learnSkillId) {
      const skill = SKILLS[tpl.learnSkillId];
      if (!skill) return;
      if (tpl.allowedClasses && !tpl.allowedClasses.includes(player.classType)) {
        this.sendChatTo(player, 'system', `【${tpl.name}】與您的職業不符，無法研讀。`);
        return;
      }
      if (player.learnedSkills.includes(skill.id)) {
        this.sendChatTo(player, 'system', `您已經習得【${skill.name}】，無需重複學習。`);
        return;
      }
      if (skill.minLevel && player.level < skill.minLevel) {
        this.sendChatTo(player, 'system', `等級不足！學習【${skill.name}】需要 Lv.${skill.minLevel}。`);
        return;
      }
      if (tpl.requiredElement && player.classType === 'elf' && player.elfElement && player.elfElement !== tpl.requiredElement) {
        this.sendChatTo(
          player,
          'system',
          `屬性不符！此精靈水晶需【${ELF_ELEMENTS[tpl.requiredElement].name}】專精（您目前為 ${ELF_ELEMENTS[player.elfElement].name}）。`,
        );
        return;
      }
      player.inventory = consumeItemFromInventoryArray(player.inventory, item.id, 1);
      player.learnedSkills = [...player.learnedSkills, skill.id];
      this.emitCombatEvent(
        {
          attackerType: 'system',
          targetType: 'player',
          targetId: player.id,
          x: player.x,
          y: player.y,
          vfxType: 'level_up',
          text: `習得：${skill.name}`,
          color: '#fde047',
        },
        player.mapId,
      );
      this.sendChatTo(player, 'enchant', `[秘典習得] 成功學會技能【${skill.name}】！可於技能書／背包綁定至 F1~F8 快捷列。`);
      void this.persistPlayer(player);
      this.emitSelfStats(player);
      return;
    }

    if (tpl.category === 'pet_food') {
      void this.petManager.feedPet(player, undefined, item.id);
      return;
    }

    if (tpl.category === 'pet_whistle') {
      const mobId = payload.targetId ?? (player.targetType === 'monster' ? player.targetId ?? undefined : undefined);
      if (!mobId) {
        this.sendChatTo(player, 'system', '請先鎖定一隻野外野狼、杜賓犬或北方戰熊（削弱血量至 65% 以下）再吹響馴獸哨子！');
        return;
      }
      const mob = this.monsters.get(mobId);
      const mobTpl = mob ? MONSTERS[mob.kind] : undefined;
      if (!mob || !mobTpl?.tameablePetKind) {
        this.sendChatTo(player, 'system', '目標怪物無法被馴服（僅野狼、荒原杜賓犬、北方戰熊可馴服）。');
        return;
      }
      void this.petManager.tameMonster(player, mob, mobTpl.tameablePetKind, item.id);
      return;
    }

    if (tpl.category === 'potion_brave' || tpl.category === 'potion_wafer') {
      if (tpl.allowedClasses && !tpl.allowedClasses.includes(player.classType)) {
        this.sendChatTo(player, 'system', `【${tpl.name}】僅限特定職業使用。`);
        return;
      }
      if (now - player.lastPotionTime < POTION_COOLDOWN_MS) return;
      player.lastPotionTime = now;
      player.inventory = consumeItemFromInventoryArray(player.inventory, item.id, 1);
      const dur = tpl.braveDurationMs ?? 300000;
      player.buffs.braveUntil = Math.max(player.buffs.braveUntil ?? 0, now) + dur;
      this.recalcDerivedStats(player);
      this.emitCombatEvent(
        {
          attackerType: 'system',
          targetType: 'player',
          targetId: player.id,
          x: player.x,
          y: player.y,
          vfxType: 'buff_brave',
          text: '二段加速！',
          color: '#f59e0b',
        },
        player.mapId,
      );
      this.sendChatTo(player, 'system', `使用了【${tpl.name}】，獲得二段加速效果（可與綠水疊加）。`);
      void this.persistPlayer(player);
      this.emitSelfStats(player);
      return;
    }

    if (tpl.category === 'potion_wisdom') {
      if (tpl.allowedClasses && !tpl.allowedClasses.includes(player.classType)) {
        this.sendChatTo(player, 'system', `【${tpl.name}】僅限法師使用。`);
        return;
      }
      if (now - player.lastPotionTime < POTION_COOLDOWN_MS) return;
      player.lastPotionTime = now;
      player.inventory = consumeItemFromInventoryArray(player.inventory, item.id, 1);
      const dur = tpl.wisdomDurationMs ?? 300000;
      player.buffs.wisdomUntil = Math.max(player.buffs.wisdomUntil ?? 0, now) + dur;
      this.recalcDerivedStats(player);
      this.emitCombatEvent(
        {
          attackerType: 'system',
          targetType: 'player',
          targetId: player.id,
          x: player.x,
          y: player.y,
          vfxType: 'buff_wisdom',
          text: '魔力湧動！',
          color: '#60a5fa',
        },
        player.mapId,
      );
      this.sendChatTo(player, 'system', '喝下慎重藥水，自然回魔大幅提升且法術傷害 +12%！');
      void this.persistPlayer(player);
      this.emitSelfStats(player);
      return;
    }

    if (tpl.category === 'scroll_return') {
      const changedMap = player.mapId !== 'world';
      player.inventory = consumeItemFromInventoryArray(player.inventory, item.id, 1);
      player.mapId = 'world';
      player.x = SAFE_ZONE.spawnX;
      player.y = SAFE_ZONE.spawnY;
      player.path = [];
      player.targetType = null;
      player.targetId = null;
      this.petManager.relocateOwnerPets(player.id, 'world', player.x, player.y);
      this.emitCombatEvent(
        {
          attackerType: 'system',
          targetType: 'player',
          targetId: player.id,
          x: player.x,
          y: player.y,
          vfxType: 'return_scroll',
          text: '返回主城',
          color: '#60a5fa',
        },
        'world',
      );
      this.sendChatTo(player, 'system', '使用了回家卷軸，已安全返回說話之島主城。');
      void this.persistPlayer(player);
      if (changedMap) {
        player.socket.emit('map:changed', this.buildWorldInitPayload(player));
      } else {
        this.emitSelfStats(player);
      }
      return;
    }

    if (tpl.category === 'scroll_teleport') {
      if (MAPS[player.mapId].noTeleport || this.siegeManager.isInActiveSiegeZone(player.mapId, player.x, player.y)) {
        this.sendChatTo(player, 'system', '此區域為地監／攻城戰禁飛區，無法使用瞬間移動卷軸（請使用回家卷軸撤離）。');
        return;
      }
      let landing: GridPoint | null = null;
      for (let attempt = 0; attempt < 24; attempt++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 25 + Math.random() * 95;
        const cx = Math.max(
          WORLD_BORDER_MARGIN + 6,
          Math.min(MAP_WIDTH - WORLD_BORDER_MARGIN - 6, Math.round(player.x + Math.cos(ang) * dist)),
        );
        const cy = Math.max(
          WORLD_BORDER_MARGIN + 6,
          Math.min(MAP_HEIGHT - WORLD_BORDER_MARGIN - 6, Math.round(player.y + Math.sin(ang) * dist)),
        );
        if (isWalkable(cx, cy, 'world')) {
          landing = { x: cx, y: cy };
          break;
        }
      }
      if (!landing) {
        landing = findNearestWalkable(player.x + 30, player.y + 30, 12, 'world') ?? { x: SAFE_ZONE.spawnX, y: SAFE_ZONE.spawnY };
      }
      player.inventory = consumeItemFromInventoryArray(player.inventory, item.id, 1);
      player.x = landing.x;
      player.y = landing.y;
      player.path = [];
      player.targetType = null;
      player.targetId = null;
      player.dirty = true;
      this.petManager.relocateOwnerPets(player.id, 'world', player.x, player.y);
      this.maintainDynamicSpawns(now);
      this.emitCombatEvent(
        {
          attackerType: 'system',
          targetType: 'player',
          targetId: player.id,
          x: player.x,
          y: player.y,
          vfxType: 'teleport',
          text: '瞬間移動',
          color: '#38bdf8',
        },
        'world',
      );
      this.emitImmediateTick(player, now);
      this.sendChatTo(player, 'system', `使用了瞬間移動卷軸，抵達 (${landing.x}, ${landing.y})【${getRegionNameAt(landing.x, landing.y)}】。`);
      void this.persistPlayer(player);
      this.emitSelfStats(player);
      return;
    }

    if (tpl.category === 'whetstone') {
      this.handleRepairWeapon(player, item.id);
      return;
    }

    if (tpl.category === 'scroll_poly') {
      this.sendChatTo(player, 'system', '請點擊頂部【變身】按鈕選擇要變身的目標型態。');
      return;
    }

    if (tpl.category === 'scroll_teleport_blessed') {
      this.sendChatTo(player, 'system', '請點擊頂部【記憶】按鈕選擇要飛往的記憶座標。');
      return;
    }
  }

  handleEnterPortal(player: RuntimePlayer, portalId: string): void {
    if (player.isDead) return;
    const portal = MAP_PORTALS.find((p) => p.id === portalId && p.fromMapId === player.mapId);
    if (!portal) {
      this.sendChatTo(player, 'system', '找不到該傳送門或目前不在對應地圖。');
      return;
    }
    if (Math.hypot(player.x - portal.x, player.y - portal.y) > 8.5) {
      this.sendChatTo(player, 'system', `請靠近【${portal.name}】再進入傳送門！`);
      player.path = findPath(player.x, player.y, portal.x, portal.y, 320, player.mapId);
      return;
    }
    if (portal.minLevel && player.level < portal.minLevel) {
      this.sendChatTo(player, 'system', `進入【${MAPS[portal.toMapId].name}】需要等級 Lv.${portal.minLevel}。`);
      return;
    }

    this.marketManager.closeStallOnDisconnectOrMove(player.id);
    const destPos = findNearestWalkable(portal.toX, portal.toY, 4, portal.toMapId) ?? { x: portal.toX, y: portal.toY };
    player.mapId = portal.toMapId;
    player.x = destPos.x;
    player.y = destPos.y;
    player.path = [];
    player.targetType = null;
    player.targetId = null;
    player.dirty = true;
    this.petManager.relocateOwnerPets(player.id, player.mapId, player.x, player.y);
    this.maintainDynamicSpawns(Date.now());
    void this.persistPlayer(player);

    player.socket.emit('map:changed', this.buildWorldInitPayload(player));
    const mapDef = MAPS[player.mapId];
    this.sendChatTo(
      player,
      'system',
      `[進入區域] 已抵達【${mapDef.name}】(${mapDef.recommendedLevel}${mapDef.noTeleport ? '・禁止瞬間移動' : ''})。`,
    );
  }

  handleChooseElfElement(player: RuntimePlayer, element: ElfElement): void {
    if (player.classType !== 'elf') {
      this.sendChatTo(player, 'system', '僅有「妖精」職業可修習四大精靈屬性專精。');
      return;
    }
    if (player.level < 5) {
      this.sendChatTo(player, 'system', '妖精需達 Lv.5 以上方能於精靈導師處擇定元素屬性。');
      return;
    }
    const info = ELF_ELEMENTS[element];
    if (!info) return;
    player.elfElement = element;
    this.recalcDerivedStats(player);
    this.emitCombatEvent(
      {
        attackerType: 'system',
        targetType: 'player',
        targetId: player.id,
        x: player.x,
        y: player.y,
        vfxType: 'level_up',
        text: `精靈覺醒：${info.name}`,
        color: '#6ee7b7',
      },
      player.mapId,
    );
    this.sendChatTo(player, 'enchant', `[精靈屬性] 已選擇【${info.name}・${info.title}】：${info.description}`);
    void this.persistPlayer(player);
    this.emitSelfStats(player);
  }

  private emitImmediateTick(player: RuntimePlayer, now: number): void {
    player.socket.emit('world:tick', {
      serverTime: now,
      mapId: player.mapId,
      worldTimePhase: this.getWorldTimePhase(now),
      players: this.getAoiPlayers(player),
      monsters: this.getAoiMonsters(player),
      pets: this.petManager.getPetsInAoi(player.mapId, player.x, player.y, AOI_RADIUS),
      groundItems: this.getAoiGroundItems(player),
      castles: player.mapId === 'world' ? this.siegeManager.getPublicStates() : undefined,
    });
  }

  handleAllocateStat(player: RuntimePlayer, stat: StatKey): void {
    const validStats: StatKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
    if (!validStats.includes(stat)) return;
    if (player.statPoints <= 0) {
      this.sendChatTo(player, 'system', '目前沒有剩餘的屬性配點。');
      return;
    }
    if (player.baseStats[stat] >= 35) {
      this.sendChatTo(player, 'system', `基礎屬性 ${stat.toUpperCase()} 已達上限 35。`);
      return;
    }
    player.baseStats = { ...player.baseStats, [stat]: player.baseStats[stat] + 1 };
    player.statPoints -= 1;
    this.recalcDerivedStats(player);
    void this.persistPlayer(player);
    this.emitSelfStats(player);
    this.sendChatTo(
      player,
      'system',
      `[屬性配點] ${stat.toUpperCase()} 提升至 ${player.baseStats[stat]}（剩餘配點 ${player.statPoints}）。`,
    );
  }

  handleRepairWeapon(player: RuntimePlayer, whetstoneItemId?: string, weaponItemId?: string): void {
    const stone = whetstoneItemId
      ? player.inventory.find((i) => i.id === whetstoneItemId && i.itemTemplateId === 'item_whetstone')
      : player.inventory.find((i) => i.itemTemplateId === 'item_whetstone');
    if (!stone) {
      this.sendChatTo(player, 'system', '行囊中沒有【磨刀石】，請向雜貨商或武器商購買。');
      return;
    }
    const weapon = weaponItemId
      ? player.inventory.find((i) => i.id === weaponItemId)
      : player.inventory.find((i) => i.isEquipped && i.equipSlot === 'weapon') ??
        player.inventory.find((i) => (i.damageCount ?? 0) > 0);
    if (!weapon || (weapon.damageCount ?? 0) <= 0) {
      this.sendChatTo(player, 'system', '目前穿戴的武器狀態良好，無需修復。');
      return;
    }
    const wTpl = getItemTemplate(weapon.itemTemplateId);
    player.inventory = consumeItemFromInventoryArray(player.inventory, stone.id, 1);
    player.inventory = player.inventory.map((it) => (it.id === weapon.id ? { ...it, damageCount: 0 } : it));
    this.recalcDerivedStats(player);
    void this.persistPlayer(player);
    this.emitSelfStats(player);
    this.sendChatTo(player, 'system', `[武器修復] 已使用磨刀石修復【${wTpl?.name ?? '武器'}】，恢復完整鋒利度！`);
  }

  handleEquipItem(player: RuntimePlayer, inventoryItemId: string): void {
    const item = player.inventory.find((i) => i.id === inventoryItemId);
    if (!item) return;
    const tpl = getItemTemplate(item.itemTemplateId);
    if (!tpl || !tpl.equipSlot) return;

    const shouldEquip = !item.isEquipped;
    let targetSlot: EquipSlot = tpl.equipSlot;

    // Smart dual-slot placement for rings (ring_l / ring_r) and earrings (earring_l / earring_r)
    if (shouldEquip && tpl.category === 'ring') {
      const hasL = player.inventory.some((i) => i.isEquipped && i.equipSlot === 'ring_l');
      const hasR = player.inventory.some((i) => i.isEquipped && i.equipSlot === 'ring_r');
      targetSlot = !hasL ? 'ring_l' : !hasR ? 'ring_r' : 'ring_l';
    } else if (shouldEquip && tpl.category === 'earring') {
      const hasL = player.inventory.some((i) => i.isEquipped && i.equipSlot === 'earring_l');
      const hasR = player.inventory.some((i) => i.isEquipped && i.equipSlot === 'earring_r');
      targetSlot = !hasL ? 'earring_l' : !hasR ? 'earring_r' : 'earring_l';
    }

    player.inventory = player.inventory.map((it) => {
      if (it.id === item.id) {
        return { ...it, isEquipped: shouldEquip, equipSlot: shouldEquip ? targetSlot : null };
      }
      if (shouldEquip && it.equipSlot === targetSlot) {
        return { ...it, isEquipped: false, equipSlot: null };
      }
      return it;
    });

    this.recalcDerivedStats(player);
    void this.persistPlayer(player);
    this.emitSelfStats(player);

    const enchStr = item.enchantLevel > 0 ? `+${item.enchantLevel} ` : '';
    this.sendChatTo(
      player,
      'system',
      shouldEquip ? `已裝備【${enchStr}${tpl.name}】。` : `已卸下【${enchStr}${tpl.name}】。`,
    );
  }

  handleEnchantItem(player: RuntimePlayer, scrollItemId: string, targetItemId: string): void {
    void txLock.withLock([`char:${player.id}`], async () => {
      const scroll = player.inventory.find((i) => i.id === scrollItemId);
      const target = player.inventory.find((i) => i.id === targetItemId);
      if (!scroll || !target) {
        this.sendChatTo(player, 'system', '找不到指定的卷軸或裝備。');
        return;
      }

      const scrollTpl = getItemTemplate(scroll.itemTemplateId);
      const targetTpl = getItemTemplate(target.itemTemplateId);
      if (!scrollTpl || !targetTpl) return;

      const isWeaponScroll =
        scrollTpl.category === 'scroll_weapon' ||
        scrollTpl.category === 'scroll_weapon_blessed' ||
        scrollTpl.category === 'scroll_weapon_cursed';
      const isArmorScroll =
        scrollTpl.category === 'scroll_armor' ||
        scrollTpl.category === 'scroll_armor_blessed' ||
        scrollTpl.category === 'scroll_armor_cursed';
      const isBlessed =
        scrollTpl.category === 'scroll_weapon_blessed' || scrollTpl.category === 'scroll_armor_blessed';
      const isCursed =
        scrollTpl.category === 'scroll_weapon_cursed' || scrollTpl.category === 'scroll_armor_cursed';

      const isTargetWeapon = targetTpl.category === 'weapon';
      const isTargetArmor = isArmorEnchantableCategory(targetTpl.category);

      if (isWeaponScroll && !isTargetWeapon) {
        this.sendChatTo(player, 'system', '武器強化卷軸只能對武器使用！');
        return;
      }
      if (isArmorScroll && !isTargetArmor) {
        this.sendChatTo(player, 'system', '防具強化卷軸只能對盔甲、頭盔、盾牌、斗篷、手套、長靴或內衣使用！');
        return;
      }
      if (!isWeaponScroll && !isArmorScroll) {
        this.sendChatTo(player, 'system', '所選道具不是強化卷軸。');
        return;
      }

      if (isCursed && target.enchantLevel <= 0) {
        this.sendChatTo(player, 'system', `【${targetTpl.name}】強化值已為 +0，無法再使用詛咒卷軸降級。`);
        return;
      }

      // Consume 1 scroll atomically under character lock
      player.inventory = consumeItemFromInventoryArray(player.inventory, scroll.id, 1);

      if (isCursed) {
        const nextLevel = Math.max(0, target.enchantLevel - 1);
        player.inventory = player.inventory.map((it) =>
          it.id === target.id ? { ...it, enchantLevel: nextLevel } : it,
        );
        this.recalcDerivedStats(player);
        await this.persistPlayer(player);
        this.emitCombatEvent({
          attackerType: 'system',
          targetType: 'player',
          targetId: player.id,
          x: player.x,
          y: player.y,
          vfxType: 'enchant_success',
          text: `詛咒 -1 → +${nextLevel}`,
          color: '#f87171',
        });
        this.sendChatTo(
          player,
          'enchant',
          `[詛咒降階] 【${targetTpl.name}】受到暗紅卷軸影響，強化值由 +${target.enchantLevel} 降為 +${nextLevel}。`,
        );
        void this.logEvent('enchant', `玩家 ${player.name} 使用詛咒卷軸將 ${targetTpl.name} 降至 +${nextLevel}`, {
          characterId: player.id,
          item: targetTpl.name,
          enchantLevel: nextLevel,
          cursed: true,
        });
        void auditLogger.record({
          type: 'enchant',
          actorCharId: player.id,
          actorName: player.name,
          summary: `詛咒強化 ${targetTpl.name} → +${nextLevel}`,
        });
        this.emitSelfStats(player);
        return;
      }

      const safeLimit = targetTpl.safeEnchant ?? (isTargetWeapon ? SAFE_ENCHANT_WEAPON : SAFE_ENCHANT_ARMOR);
      const config = this.configManager.get();

      let success = false;
      let chance = 100;
      if (target.enchantLevel < safeLimit) {
        success = true;
      } else {
        const overSteps = target.enchantLevel - safeLimit;
        chance = Math.max(5, config.enchantBaseSuccessRate - overSteps * 8);
        success = Math.random() * 100 < chance;
      }

      if (success) {
        const jump = isBlessed ? rollBlessedEnchantJump(target.enchantLevel, safeLimit) : 1;
        const nextLevel = target.enchantLevel + jump;
        player.inventory = player.inventory.map((it) =>
          it.id === target.id ? { ...it, enchantLevel: nextLevel } : it,
        );
        this.recalcDerivedStats(player);
        await this.persistPlayer(player);

        this.emitCombatEvent({
          attackerType: 'system',
          targetType: 'player',
          targetId: player.id,
          x: player.x,
          y: player.y,
          vfxType: 'enchant_success',
          text: jump > 1 ? `祝福跳 +${jump}! → +${nextLevel}` : `+${nextLevel} ${targetTpl.name} 成功!`,
          color: '#facc15',
        });

        this.sendChatTo(
          player,
          'enchant',
          isBlessed
            ? `[祝福強化成功] 【+${nextLevel} ${targetTpl.name}】聖光閃耀（一次跳升 +${jump}，成功率 ${chance}%）！`
            : `[強化成功] 【+${nextLevel} ${targetTpl.name}】散發出耀眼藍金光芒！(成功率 ${chance}%)`,
        );

        void this.logEvent(
          'enchant',
          `玩家 ${player.name} ${isBlessed ? '祝福' : ''}強化 +${nextLevel} ${targetTpl.name} (跳升 +${jump}, 機率 ${chance}%)`,
          { characterId: player.id, item: targetTpl.name, enchantLevel: nextLevel, jump, blessed: isBlessed, success: true },
        );
        void auditLogger.record({
          type: 'enchant',
          actorCharId: player.id,
          actorName: player.name,
          summary: `${isBlessed ? '祝福' : ''}強化成功：+${nextLevel} ${targetTpl.name}`,
        });

        if (nextLevel >= 7) {
          const msg = `[全服賀電] 冒險者【${player.name}】成功強化出【+${nextLevel} ${targetTpl.name}】！`;
          this.broadcastChat('enchant', msg);
          this.broadcastAnnouncement(msg, 'gold');
        }
      } else {
        const oldLevel = target.enchantLevel;
        player.inventory = player.inventory.filter((it) => it.id !== target.id);
        this.recalcDerivedStats(player);
        await this.persistPlayer(player);

        this.emitCombatEvent({
          attackerType: 'system',
          targetType: 'player',
          targetId: player.id,
          x: player.x,
          y: player.y,
          vfxType: 'enchant_fail',
          text: `+${oldLevel} ${targetTpl.name} 蒸發碎裂`,
          color: '#ef4444',
        });

        this.sendChatTo(
          player,
          'pvp',
          `[強化失敗] 【+${oldLevel} ${targetTpl.name}】發出強烈紅光後蒸發碎裂。(成功率 ${chance}%)`,
        );

        void this.logEvent(
          'enchant',
          `玩家 ${player.name} 強化 +${oldLevel} ${targetTpl.name} 失敗蒸發 (機率 ${chance}%)`,
          { characterId: player.id, item: targetTpl.name, enchantLevel: oldLevel, success: false },
        );
        void auditLogger.record({
          type: 'enchant',
          actorCharId: player.id,
          actorName: player.name,
          summary: `強化失敗蒸發：+${oldLevel} ${targetTpl.name}`,
        });
      }

      this.emitSelfStats(player);
    });
  }

  handlePickup(player: RuntimePlayer, groundItemId: string): void {
    if (player.isDead) return;
    const gi = this.groundItems.get(groundItemId);
    if (!gi || (gi.mapId ?? 'world') !== player.mapId) return;

    const dist = Math.hypot(gi.x - player.x, gi.y - player.y);
    if (dist > 3.2) {
      player.path = findPath(player.x, player.y, gi.x, gi.y, 320, player.mapId);
      this.sendChatTo(player, 'system', '距離掉落物太遠，正在移動過去拾取...');
      return;
    }

    this.groundItems.delete(groundItemId);
    if (gi.itemTemplateId === 'gold') {
      player.gold += gi.quantity;
      this.sendChatTo(player, 'loot', `拾取了 ${gi.quantity.toLocaleString()} 金幣。`);
    } else {
      player.inventory = addItemToInventoryArray(
        player.id,
        player.inventory,
        gi.itemTemplateId,
        gi.quantity,
        gi.enchantLevel,
      );
      const ench = gi.enchantLevel > 0 ? `+${gi.enchantLevel} ` : '';
      this.sendChatTo(player, 'loot', `獲得道具：【${ench}${gi.name}】x${gi.quantity}。`);
    }
    void this.persistPlayer(player);
    this.emitSelfStats(player);
    void this.pushAdminMetrics();
  }

  handleShopBuy(player: RuntimePlayer, npcId: string, itemTemplateId: string, quantity: number): void {
    const npc = WORLD_NPCS.find((n) => n.id === npcId);
    if (!npc || !npc.shopItemIds.includes(itemTemplateId)) return;
    const tpl = getItemTemplate(itemTemplateId);
    if (!tpl) return;

    const qty = Math.max(1, Math.min(99, Math.floor(quantity)));
    const actualQty = tpl.stackable ? qty : 1;
    const totalCost = tpl.price * actualQty;

    if (player.gold < totalCost) {
      this.sendChatTo(player, 'system', `金幣不足！購買【${tpl.name}】x${actualQty} 需要 ${totalCost.toLocaleString()} 金幣。`);
      return;
    }

    player.gold -= totalCost;
    player.inventory = addItemToInventoryArray(player.id, player.inventory, itemTemplateId, actualQty, 0);
    // Deposit castle commercial tax into owned castle treasuries!
    this.siegeManager.depositShopTax(totalCost);
    void this.persistPlayer(player);
    this.emitSelfStats(player);
    this.sendChatTo(player, 'system', `向 ${npc.name} 購買了【${tpl.name}】x${actualQty}（花費 ${totalCost.toLocaleString()} 金幣）。`);
    void this.pushAdminMetrics();
  }

  handleShopSell(player: RuntimePlayer, npcId: string, inventoryItemId: string, quantity: number): void {
    const npc = WORLD_NPCS.find((n) => n.id === npcId);
    if (!npc) return;
    const item = player.inventory.find((i) => i.id === inventoryItemId);
    if (!item || item.isEquipped) {
      this.sendChatTo(player, 'system', '已穿戴的裝備無法直接出售，請先卸下。');
      return;
    }
    const tpl = getItemTemplate(item.itemTemplateId);
    if (!tpl) return;

    const sellQty = Math.max(1, Math.min(item.quantity, Math.floor(quantity)));
    const refund = (tpl.sellPrice + item.enchantLevel * 200) * sellQty;

    player.inventory = consumeItemFromInventoryArray(player.inventory, item.id, sellQty);
    player.gold += refund;
    void this.persistPlayer(player);
    this.emitSelfStats(player);
    this.sendChatTo(player, 'system', `售出【${tpl.name}】x${sellQty}，獲得 ${refund.toLocaleString()} 金幣。`);
    void this.pushAdminMetrics();
  }

  handleSetAutoPotion(player: RuntimePlayer, enabled: boolean, threshold: number): void {
    player.autoPotionEnabled = Boolean(enabled);
    player.autoPotionThreshold = Math.max(10, Math.min(95, Math.round(threshold)));
    void this.persistPlayer(player);
    this.emitSelfStats(player);
  }

  handleSetHotbar(player: RuntimePlayer, hotbar: HotbarSlot[]): void {
    if (!Array.isArray(hotbar)) return;
    player.hotbar = hotbar.slice(0, 8);
    void this.persistPlayer(player);
    this.emitSelfStats(player);
  }

  handleTogglePvp(player: RuntimePlayer, enabled: boolean): void {
    player.pvpEnabled = Boolean(enabled);
    this.sendChatTo(
      player,
      'pvp',
      player.pvpEnabled
        ? '[PVP] 已開啟野外戰鬥模式，主動擊殺白／藍名玩家將大幅扣除正義值並轉為紅人。'
        : '[PVP] 已關閉野外 PVP 模式。',
    );
    this.emitSelfStats(player);
  }

  handleTeleport(player: RuntimePlayer, destinationId: string): void {
    if (player.isDead) return;
    const dest = TELEPORT_DESTINATIONS.find((d) => d.id === destinationId);
    if (!dest) {
      this.sendChatTo(player, 'system', '無效的傳送目的地。');
      return;
    }
    if (player.gold < dest.cost) {
      this.sendChatTo(player, 'system', `金幣不足！前往【${dest.name}】需要 ${dest.cost.toLocaleString()} 金幣。`);
      return;
    }

    const targetMapId: MapId = dest.mapId ?? 'world';
    const walkable = findNearestWalkable(dest.x, dest.y, 8, targetMapId);
    if (!walkable) {
      this.sendChatTo(player, 'system', '目標傳送陣暫時無法定位安全落點。');
      return;
    }

    const changedMap = player.mapId !== targetMapId;
    player.gold -= dest.cost;
    player.mapId = targetMapId;
    player.x = walkable.x;
    player.y = walkable.y;
    player.path = [];
    player.targetType = null;
    player.targetId = null;
    player.dirty = true;
    this.petManager.relocateOwnerPets(player.id, player.mapId, player.x, player.y);

    const now = Date.now();
    this.maintainDynamicSpawns(now);
    void this.persistPlayer(player);
    this.emitSelfStats(player);

    this.emitCombatEvent(
      {
        attackerType: 'system',
        targetType: 'player',
        targetId: player.id,
        x: player.x,
        y: player.y,
        vfxType: 'return_scroll',
        text: `傳送至 ${dest.name}`,
        color: '#e8c468',
      },
      player.mapId,
    );

    if (changedMap) {
      player.socket.emit('map:changed', this.buildWorldInitPayload(player));
    } else {
      this.emitImmediateTick(player, now);
    }

    this.sendChatTo(
      player,
      'system',
      `[空間傳送] 支付 ${dest.cost.toLocaleString()} 金幣，已傳送至【${dest.name}】(${walkable.x}, ${walkable.y})。`,
    );
  }

  handlePolymorph(player: RuntimePlayer, polyId: PolymorphId, scrollItemId?: string): void {
    if (player.isDead) return;
    const poly = POLYMORPHS[polyId];
    if (!poly) {
      this.sendChatTo(player, 'system', '無效的變身型態。');
      return;
    }
    if (player.level < poly.minLevel) {
      this.sendChatTo(player, 'system', `等級不足！變身為【${poly.name}】需要 Lv.${poly.minLevel}。`);
      return;
    }

    const scroll = scrollItemId
      ? player.inventory.find((i) => i.id === scrollItemId && i.itemTemplateId === 'scr_poly')
      : player.inventory.find((i) => i.itemTemplateId === 'scr_poly');
    if (!scroll) {
      this.sendChatTo(player, 'system', '背包中沒有【變身卷軸】，請先至雜貨商購買或擊殺怪物取得。');
      return;
    }

    const now = Date.now();
    player.inventory = consumeItemFromInventoryArray(player.inventory, scroll.id, 1);
    player.buffs.polyId = poly.id;
    player.buffs.polyUntil = now + poly.durationMs;
    this.recalcDerivedStats(player);

    this.emitCombatEvent(
      {
        attackerType: 'system',
        targetType: 'player',
        targetId: player.id,
        x: player.x,
        y: player.y,
        vfxType: 'polymorph',
        text: `變身：${poly.name}`,
        color: '#c084fc',
      },
      player.mapId,
    );
    this.sendChatTo(
      player,
      'system',
      `[變身成功] 化身為【${poly.name}】（持續 ${Math.round(poly.durationMs / 60000)} 分鐘，攻速／移速大幅提升，Lv.${poly.maxMonsterLevelAvoid} 以下非首領怪物不主動攻擊）。`,
    );
    void this.persistPlayer(player);
    this.emitSelfStats(player);
  }

  handleBookmarkAdd(player: RuntimePlayer, rawName: string): void {
    if (MAPS[player.mapId].noTeleport || this.siegeManager.isInActiveSiegeZone(player.mapId, player.x, player.y)) {
      this.sendChatTo(player, 'system', '地監、傲慢之塔與攻城戰區禁止記憶座標！');
      return;
    }
    const cleanName = rawName.trim().slice(0, 18);
    if (!cleanName) {
      this.sendChatTo(player, 'system', '請輸入記憶座標名稱（例如：/記憶 妖魔部落）。');
      return;
    }
    if (player.bookmarks.length >= MAX_BOOKMARKS) {
      this.sendChatTo(player, 'system', `記憶座標書已達上限（最多 ${MAX_BOOKMARKS} 筆），請先刪除舊座標。`);
      return;
    }
    const bx = Math.round(player.x);
    const by = Math.round(player.y);
    if (!isWalkable(bx, by, player.mapId)) {
      this.sendChatTo(player, 'system', '目前位置無法記憶，請移動至平坦可通行處。');
      return;
    }
    const entry: BookmarkEntry = {
      id: `bm_${crypto.randomUUID().slice(0, 8)}`,
      name: cleanName,
      mapId: player.mapId,
      x: bx,
      y: by,
      createdAt: new Date().toISOString(),
    };
    player.bookmarks = [...player.bookmarks, entry];
    void this.persistPlayer(player);
    this.emitSelfStats(player);
    this.sendChatTo(player, 'system', `[記憶座標] 已將【${cleanName}】(${bx}, ${by}) 寫入記憶座標書。`);
  }

  handleBookmarkDelete(player: RuntimePlayer, bookmarkId: string): void {
    const before = player.bookmarks.length;
    player.bookmarks = player.bookmarks.filter((b) => b.id !== bookmarkId);
    if (player.bookmarks.length === before) return;
    void this.persistPlayer(player);
    this.emitSelfStats(player);
    this.sendChatTo(player, 'system', '[記憶座標] 已刪除指定的記憶點。');
  }

  handleTeleportBookmark(player: RuntimePlayer, bookmarkId: string, scrollItemId?: string): void {
    if (player.isDead) return;
    if (MAPS[player.mapId].noTeleport || this.siegeManager.isInActiveSiegeZone(player.mapId, player.x, player.y)) {
      this.sendChatTo(player, 'system', '此區域為禁飛區，無法使用祝福瞬間移動卷軸！');
      return;
    }
    const bm = player.bookmarks.find((b) => b.id === bookmarkId);
    if (!bm) {
      this.sendChatTo(player, 'system', '找不到指定的記憶座標。');
      return;
    }
    const scroll = scrollItemId
      ? player.inventory.find((i) => i.id === scrollItemId && i.itemTemplateId === 'scr_teleport_blessed')
      : player.inventory.find((i) => i.itemTemplateId === 'scr_teleport_blessed');
    if (!scroll) {
      this.sendChatTo(player, 'system', '需要【祝福的瞬間移動卷軸】才能指定飛往記憶座標！');
      return;
    }

    const landing = findNearestWalkable(bm.x, bm.y, 6, 'world');
    if (!landing) {
      this.sendChatTo(player, 'system', '目標記憶座標附近目前無法安全落腳。');
      return;
    }

    const now = Date.now();
    player.inventory = consumeItemFromInventoryArray(player.inventory, scroll.id, 1);
    player.mapId = 'world';
    player.x = landing.x;
    player.y = landing.y;
    player.path = [];
    player.targetType = null;
    player.targetId = null;
    player.dirty = true;
    this.petManager.relocateOwnerPets(player.id, 'world', player.x, player.y);
    this.maintainDynamicSpawns(now);

    this.emitCombatEvent(
      {
        attackerType: 'system',
        targetType: 'player',
        targetId: player.id,
        x: player.x,
        y: player.y,
        vfxType: 'teleport',
        text: `瞬移：${bm.name}`,
        color: '#38bdf8',
      },
      'world',
    );
    this.emitImmediateTick(player, now);
    this.sendChatTo(player, 'system', `[祝福瞬移] 已傳送至記憶點【${bm.name}】(${landing.x}, ${landing.y})。`);
    void this.persistPlayer(player);
    this.emitSelfStats(player);
  }

  handleRedeemExp(player: RuntimePlayer, npcId: string): void {
    const npc = WORLD_NPCS.find((n) => n.id === npcId && n.role === 'temple_nun');
    if (!npc) {
      this.sendChatTo(player, 'system', '請靠近說話之島神殿修女艾琳再執行經驗贖回。');
      return;
    }
    if (player.expDebt <= 0) {
      this.sendChatTo(player, 'system', '你目前沒有近期死亡遺失的經驗值需要贖回。');
      return;
    }
    const cost = computeExpRedeemCost(player.expDebt);
    if (player.gold < cost) {
      this.sendChatTo(player, 'system', `金幣不足！贖回 ${player.expDebt.toLocaleString()} EXP 需要 ${cost.toLocaleString()} 金幣。`);
      return;
    }

    const recovered = player.expDebt;
    player.gold -= cost;
    player.expDebt = 0;
    player.exp += recovered;

    while (player.exp >= expForNextLevel(player.level)) {
      player.exp -= expForNextLevel(player.level);
      player.level += 1;
      this.recalcDerivedStats(player);
      player.hp = player.maxHp;
      player.mp = player.maxMp;
    }

    this.emitCombatEvent(
      {
        attackerType: 'system',
        targetType: 'player',
        targetId: player.id,
        x: player.x,
        y: player.y,
        vfxType: 'level_up',
        text: `贖回 +${recovered} EXP`,
        color: '#fde047',
      },
      player.mapId,
    );
    this.sendChatTo(
      player,
      'system',
      `[殷海薩祝福] 支付 ${cost.toLocaleString()} 金幣，向 ${npc.name} 贖回了 ${recovered.toLocaleString()} 經驗值！`,
    );
    void this.persistPlayer(player);
    this.emitSelfStats(player);
    void this.pushAdminMetrics();
  }

  handleSetPssConfig(player: RuntimePlayer, patch: Partial<PssConfig>): void {
    const clampPct = (val: unknown, fallback: number) => {
      const n = Number(val);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(5, Math.min(90, Math.round(n)));
    };
    player.pssConfig = {
      autoReturnEnabled:
        patch.autoReturnEnabled !== undefined ? Boolean(patch.autoReturnEnabled) : player.pssConfig.autoReturnEnabled,
      autoReturnPct: clampPct(patch.autoReturnPct, player.pssConfig.autoReturnPct),
      autoTeleEnabled:
        patch.autoTeleEnabled !== undefined ? Boolean(patch.autoTeleEnabled) : player.pssConfig.autoTeleEnabled,
      autoTelePct: clampPct(patch.autoTelePct, player.pssConfig.autoTelePct),
      autoGreenPot: patch.autoGreenPot !== undefined ? Boolean(patch.autoGreenPot) : player.pssConfig.autoGreenPot,
      autoBravePot: patch.autoBravePot !== undefined ? Boolean(patch.autoBravePot) : player.pssConfig.autoBravePot,
    };
    void this.persistPlayer(player);
    this.emitSelfStats(player);
    this.sendChatTo(player, 'system', '[PSS 內掛設定] 已更新自動逃生與自動補水輔助規則。');
  }

  handleRespawn(player: RuntimePlayer): void {
    if (!player.isDead) return;
    const changedMap = player.mapId !== 'world';
    player.isDead = false;
    player.mapId = 'world';
    player.x = SAFE_ZONE.spawnX;
    player.y = SAFE_ZONE.spawnY;
    player.hp = Math.round(player.maxHp * 0.7);
    player.mp = Math.round(player.maxMp * 0.6);
    player.buffs.poisonUntil = 0;
    player.buffs.paralyzeUntil = 0;
    player.path = [];
    player.targetType = null;
    player.targetId = null;
    this.petManager.relocateOwnerPets(player.id, 'world', player.x, player.y);
    void this.persistPlayer(player);
    if (changedMap) {
      player.socket.emit('map:changed', this.buildWorldInitPayload(player));
    } else {
      this.emitSelfStats(player);
    }
    this.sendChatTo(player, 'system', '你已在說話之島主城噴泉廣場復活。');
  }

  handleChat(player: RuntimePlayer, rawMessage: string): void {
    const message = rawMessage.trim().slice(0, 160);
    if (!message) return;

    // Classic Lineage /記憶 <名稱> command
    if (message.startsWith('/記憶 ') || message.startsWith('/記 ') || message.startsWith('/bookmark ')) {
      const name = message.replace(/^\/(記憶|記|bookmark)\s+/, '').trim();
      this.handleBookmarkAdd(player, name);
      return;
    }
    // Party chat (@msg or /p msg)
    if (message.startsWith('@') || message.startsWith('/p ')) {
      const body = message.startsWith('@') ? message.slice(1).trim() : message.slice(3).trim();
      if (body) this.partyManager.sendPartyChat(player, body);
      return;
    }
    // Blood Pledge chat (%msg or /c msg)
    if (message.startsWith('%') || message.startsWith('/c ')) {
      const body = message.startsWith('%') ? message.slice(1).trim() : message.slice(3).trim();
      if (body) void this.pledgeManager.sendPledgeChat(player, body);
      return;
    }

    this.io.emit('chat:message', {
      id: crypto.randomUUID(),
      channel: 'public',
      sender: player.name,
      senderAlignment: player.alignment,
      message,
      timestamp: Date.now(),
    });
  }

  // ==================== Dynamic Chunk Spawning & Despawning ====================

  private maintainDynamicSpawns(now: number): void {
    const onlinePlayers = Array.from(this.players.values());
    if (onlinePlayers.length === 0) {
      for (const [id, mob] of this.monsters.entries()) {
        if (mob.isDynamicSpawn && !mob.isBoss && now - mob.lastPlayerNearAt > DYNAMIC_DESPAWN_MS) {
          this.monsters.delete(id);
        }
      }
      return;
    }

    // 1. Mark living proximity (same mapId!) & despawn stale dynamic monsters > 30s away
    for (const [id, mob] of this.monsters.entries()) {
      let nearAny = false;
      for (const p of onlinePlayers) {
        if (p.mapId !== mob.mapId) continue;
        if (Math.hypot(p.x - mob.x, p.y - mob.y) <= DYNAMIC_SPAWN_RADIUS + 8) {
          nearAny = true;
          break;
        }
      }
      if (nearAny) {
        mob.lastPlayerNearAt = now;
      } else if (mob.isDynamicSpawn && !mob.isBoss && !mob.targetPlayerId && now - mob.lastPlayerNearAt > DYNAMIC_DESPAWN_MS) {
        this.monsters.delete(id);
      }
    }

    // 2. Maintain healthy monster density around each online player on their map
    const maxTotalDynamic = Math.min(260, onlinePlayers.length * 26 + 24);
    for (const player of onlinePlayers) {
      if (this.monsters.size >= maxTotalDynamic) break;
      const mapDef = MAPS[player.mapId];

      let nearbyCount = 0;
      for (const mob of this.monsters.values()) {
        if (mob.isDead || mob.mapId !== player.mapId) continue;
        if (Math.hypot(mob.x - player.x, mob.y - player.y) <= DYNAMIC_SPAWN_RADIUS) {
          nearbyCount++;
        }
      }

      if (player.mapId !== 'world' && mapDef.monsterPool.length > 0) {
        // Dungeon / Tower floor spawning
        const targetDensity = 14;
        const needed = Math.min(4, targetDensity - nearbyCount);
        const totalW = mapDef.monsterPool.reduce((s, e) => s + e.weight, 0);
        for (let i = 0; i < needed; i++) {
          for (let attempt = 0; attempt < 10; attempt++) {
            const sx = 6 + Math.floor(Math.random() * (mapDef.width - 12));
            const sy = 6 + Math.floor(Math.random() * (mapDef.height - 12));
            if (Math.hypot(sx - 8, sy - 8) < 7) continue; // keep entrance safe
            if (!isWalkable(sx, sy, player.mapId)) continue;
            let roll = Math.random() * totalW;
            let chosen = mapDef.monsterPool[0];
            for (const entry of mapDef.monsterPool) {
              roll -= entry.weight;
              if (roll <= 0) {
                chosen = entry;
                break;
              }
            }
            this.spawnDungeonMonster(player.mapId, chosen.kind, sx, sy, chosen.levelOffset ?? 0, now);
            break;
          }
        }
        continue;
      }

      const inSafe = isInSafeZone(player.x, player.y);
      const targetDensity = inSafe ? 10 : 16;
      const needed = Math.min(4, targetDensity - nearbyCount);
      for (let i = 0; i < needed; i++) {
        for (let attempt = 0; attempt < 8; attempt++) {
          const ang = Math.random() * Math.PI * 2;
          const dist = inSafe ? 24 + Math.random() * 20 : 12 + Math.random() * 30;
          const sx = Math.round(player.x + Math.cos(ang) * dist);
          const sy = Math.round(player.y + Math.sin(ang) * dist);
          if (
            sx < WORLD_BORDER_MARGIN + 4 ||
            sy < WORLD_BORDER_MARGIN + 4 ||
            sx >= MAP_WIDTH - WORLD_BORDER_MARGIN - 4 ||
            sy >= MAP_HEIGHT - WORLD_BORDER_MARGIN - 4
          ) {
            continue;
          }
          if (isInSafeZone(sx, sy) || !isWalkable(sx, sy, 'world')) continue;

          const kind = pickMonsterKindForLocation(sx, sy, Math.random());
          this.spawnScaledWildMonster(kind, sx, sy, now);
          break;
        }
      }
    }
  }

  private spawnDungeonMonster(
    mapId: MapId,
    kind: MonsterKind,
    x: number,
    y: number,
    levelOffset: number,
    now: number,
  ): void {
    const tpl = MONSTERS[kind];
    const mult = 1 + Math.max(0, levelOffset) * 0.085;
    const maxHp = Math.round(tpl.maxHp * mult);
    const id = `dgn_${mapId}_${kind}_${crypto.randomUUID().slice(0, 8)}`;
    this.monsters.set(id, {
      id,
      kind,
      name: tpl.name,
      level: tpl.level + levelOffset,
      hp: maxHp,
      maxHp,
      atk: Math.round(tpl.atk * mult),
      def: tpl.def + Math.round(levelOffset * 0.5),
      mapId,
      x,
      y,
      homeX: x,
      homeY: y,
      facing: Math.random() < 0.5 ? 1 : -1,
      isBoss: false,
      isDead: false,
      respawnAt: 0,
      isDynamicSpawn: true,
      targetPlayerId: null,
      path: [],
      lastPathCalcAt: 0,
      pathFailCount: 0,
      lastAttackTime: 0,
      lastAttackAnimUntil: 0,
      nextWanderTime: now + 2000 + Math.random() * 4000,
      wanderTarget: null,
      stunUntil: 0,
      tier: Math.max(1, Math.floor((tpl.level + levelOffset) / 8)),
      expMult: mult * 1.15,
      goldMult: mult * 1.15,
      dropMult: 1.35,
      lastPlayerNearAt: now,
    });
  }

  private spawnScaledWildMonster(kind: MonsterKind, x: number, y: number, now: number): void {
    const tpl = MONSTERS[kind];
    const scale = getWildernessScaling(x, y);
    const id = `dyn_${kind}_${crypto.randomUUID().slice(0, 8)}`;
    const maxHp = Math.round(tpl.maxHp * scale.hpMult);
    const tierPrefix = scale.tier >= 2 ? `[${scale.tier}階] ` : '';

    this.monsters.set(id, {
      id,
      kind,
      name: `${tierPrefix}${tpl.name}`,
      level: tpl.level + scale.levelBonus,
      hp: maxHp,
      maxHp,
      atk: Math.round(tpl.atk * scale.atkMult),
      def: tpl.def + scale.defBonus,
      mapId: 'world',
      x,
      y,
      homeX: x,
      homeY: y,
      facing: Math.random() < 0.5 ? 1 : -1,
      isBoss: false,
      isDead: false,
      respawnAt: 0,
      isDynamicSpawn: true,
      targetPlayerId: null,
      path: [],
      lastPathCalcAt: 0,
      pathFailCount: 0,
      lastAttackTime: 0,
      lastAttackAnimUntil: 0,
      nextWanderTime: now + 2000 + Math.random() * 4000,
      wanderTarget: null,
      stunUntil: 0,
      tier: scale.tier,
      expMult: scale.expMult,
      goldMult: scale.goldMult,
      dropMult: scale.dropMult,
      lastPlayerNearAt: now,
    });
  }

  // ==================== Core 20 TPS Loop ====================

  private tick(): void {
    const tickStart = performance.now();
    const now = Date.now();
    const dt = WORLD_TICK_MS / 1000;
    this.tickCounter++;

    const tSpawn0 = performance.now();
    if (this.tickCounter % 20 === 0) {
      this.maintainDynamicSpawns(now);
      this.partyManager.tickSyncAllParties();
      this.siegeManager.tick(now);
    }
    const spawnsMs = performance.now() - tSpawn0;

    // Tick Pets & Wizard Summons
    this.petManager.tick(dt, now);

    const tPlayers0 = performance.now();
    for (const player of this.players.values()) {
      if (player.isDead) continue;

      this.recalcDerivedStats(player);

      // Poison DoT every 2 seconds (curable by Antidote or Elf Element Heal)
      if ((player.buffs.poisonUntil ?? 0) > now && now - player.lastPoisonTickAt >= 2000) {
        player.lastPoisonTickAt = now;
        const poisonDmg = Math.max(5, Math.round(player.maxHp * 0.03));
        player.hp = Math.max(1, player.hp - poisonDmg);
        player.dirty = true;
        this.emitCombatEvent(
          {
            attackerType: 'system',
            targetType: 'player',
            targetId: player.id,
            x: player.x,
            y: player.y,
            damage: poisonDmg,
            vfxType: 'poison',
            text: `-${poisonDmg} 中毒`,
            color: '#4ade80',
          },
          player.mapId,
        );
        this.emitSelfStats(player);
      }

      const hpPct = (player.hp / Math.max(1, player.maxHp)) * 100;
      const inWorldSafe = player.mapId === 'world' && isInSafeZone(player.x, player.y);

      // PSS Auto-Escape (Return Scroll / Teleport Scroll) when outside Safe Zone
      if (player.hp > 0 && !inWorldSafe && now - player.lastAutoEscapeTime >= 3000) {
        if (player.pssConfig.autoReturnEnabled && hpPct <= player.pssConfig.autoReturnPct) {
          const retScr = player.inventory.find((i) => i.itemTemplateId === 'scr_return');
          if (retScr) {
            player.lastAutoEscapeTime = now;
            this.sendChatTo(player, 'system', `[PSS 防猝死] HP 低於 ${player.pssConfig.autoReturnPct}%，自動啟動回家卷軸！`);
            this.handleUseItem(player, { inventoryItemId: retScr.id });
            continue;
          }
        }
        if (
          player.pssConfig.autoTeleEnabled &&
          hpPct <= player.pssConfig.autoTelePct &&
          !MAPS[player.mapId].noTeleport &&
          !this.siegeManager.isInActiveSiegeZone(player.mapId, player.x, player.y)
        ) {
          const teleScr = player.inventory.find((i) => i.itemTemplateId === 'scr_teleport');
          if (teleScr) {
            player.lastAutoEscapeTime = now;
            this.sendChatTo(player, 'system', `[PSS 緊急瞬移] HP 低於 ${player.pssConfig.autoTelePct}%，自動使用瞬間移動卷軸！`);
            this.handleUseItem(player, { inventoryItemId: teleScr.id });
            continue;
          }
        }
      }

      // Auto-potion check with cooldown & alive guard
      if (
        player.autoPotionEnabled &&
        player.hp > 0 &&
        hpPct <= player.autoPotionThreshold &&
        now - player.lastPotionTime >= POTION_COOLDOWN_MS
      ) {
        const pot =
          player.inventory.find((i) => i.itemTemplateId === 'pot_red') ??
          player.inventory.find((i) => i.itemTemplateId === 'pot_orange');
        if (pot) {
          this.handleUseItem(player, { inventoryItemId: pot.id });
        }
      }

      // PSS Auto-Buff (Green Haste & Class 2nd-Stage Haste / Wisdom)
      if (now - player.lastPotionTime >= POTION_COOLDOWN_MS) {
        if (player.pssConfig.autoGreenPot && player.buffs.hasteUntil <= now + 3000) {
          const green = player.inventory.find((i) => i.itemTemplateId === 'pot_green');
          if (green) {
            this.handleUseItem(player, { inventoryItemId: green.id });
          }
        } else if (player.pssConfig.autoBravePot) {
          if (player.classType === 'wizard') {
            if ((player.buffs.wisdomUntil ?? 0) <= now + 3000) {
              const wis = player.inventory.find((i) => i.itemTemplateId === 'pot_wisdom');
              if (wis) this.handleUseItem(player, { inventoryItemId: wis.id });
            }
          } else if ((player.buffs.braveUntil ?? 0) <= now + 3000) {
            const targetPotId = player.classType === 'elf' ? 'pot_elf_wafer' : 'pot_brave';
            const pot2 = player.inventory.find((i) => i.itemTemplateId === targetPotId);
            if (pot2) this.handleUseItem(player, { inventoryItemId: pot2.id });
          }
        }
      }

      // Passive HP/MP Regeneration (stopped when weight >= 50%!; 3x faster in Safe Zone; Wisdom boosts MP regen 2.5x)
      if (now - player.lastRegenTime >= 1500) {
        player.lastRegenTime = now;
        if (player.weightState === 'normal') {
          const hpGain = inWorldSafe ? Math.max(8, Math.round(player.maxHp * 0.06)) : 2;
          const baseMpGain = inWorldSafe ? Math.max(5, Math.round(player.maxMp * 0.06)) : 2;
          const mpGain = (player.buffs.wisdomUntil ?? 0) > now ? Math.round(baseMpGain * 2.5) : baseMpGain;
          if (player.hp < player.maxHp || player.mp < player.maxMp) {
            player.hp = Math.min(player.maxHp, player.hp + hpGain);
            player.mp = Math.min(player.maxMp, player.mp + mpGain);
            player.dirty = true;
            this.emitSelfStats(player);
          }
        }
      }

      if (player.buffs.stunUntil > now || (player.buffs.paralyzeUntil ?? 0) > now) continue;

      if (player.targetType === 'monster' && player.targetId) {
        const mob = this.monsters.get(player.targetId);
        if (!mob || mob.isDead || mob.mapId !== player.mapId) {
          player.targetType = null;
          player.targetId = null;
        } else if (player.weightState === 'overloaded_82') {
          player.targetType = null;
          player.targetId = null;
          if (now - player.lastOverweightWarnAt >= 4000) {
            player.lastOverweightWarnAt = now;
            this.sendChatTo(player, 'system', '[負重警告] 負重達 82% 以上，無法揮動武器攻擊！');
          }
        } else {
          const dist = Math.hypot(mob.x - player.x, mob.y - player.y);
          if (dist <= player.attackRange) {
            player.path = [];
            player.stuckTicks = 0;
            player.facing = mob.x >= player.x ? 1 : -1;
            if (now - player.lastAttackTime >= player.attackSpeedMs) {
              player.lastAttackTime = now;
              player.lastAttackAnimUntil = now + 380;
              const vfx: VfxType = player.classType === 'elf' ? 'arrow' : 'slash';
              this.applyDamageToMonster(player, mob, 1.0, vfx);
            }
          } else if (now - player.lastPathCalcAt >= 400 || player.path.length === 0) {
            player.lastPathCalcAt = now;
            player.path = findPath(player.x, player.y, mob.x, mob.y, 320, player.mapId);
          }
        }
      } else if (player.targetType === 'player' && player.targetId) {
        const targetP = this.players.get(player.targetId);
        const inSiege = Boolean(this.siegeManager.isInActiveSiegeZone(player.mapId, player.x, player.y));
        if (
          !targetP ||
          targetP.isDead ||
          targetP.mapId !== player.mapId ||
          (!player.pvpEnabled && !inSiege) ||
          (player.mapId === 'world' && (isInSafeZone(player.x, player.y) || isInSafeZone(targetP.x, targetP.y)))
        ) {
          player.targetType = null;
          player.targetId = null;
        } else {
          const dist = Math.hypot(targetP.x - player.x, targetP.y - player.y);
          if (dist <= player.attackRange) {
            player.path = [];
            player.stuckTicks = 0;
            player.facing = targetP.x >= player.x ? 1 : -1;
            if (now - player.lastAttackTime >= player.attackSpeedMs) {
              player.lastAttackTime = now;
              player.lastAttackAnimUntil = now + 380;
              const vfx: VfxType = player.classType === 'elf' ? 'arrow' : 'slash';
              this.applyDamageToPlayer(player, targetP, 1.0, vfx);
            }
          } else if (now - player.lastPathCalcAt >= 400 || player.path.length === 0) {
            player.lastPathCalcAt = now;
            player.path = findPath(player.x, player.y, targetP.x, targetP.y, 320, player.mapId);
          }
        }
      }

      if (player.path.length > 0) {
        const prevX = player.x;
        const prevY = player.y;
        const next = player.path[0];
        const dx = next.x - player.x;
        const dy = next.y - player.y;
        const dist = Math.hypot(dx, dy);
        const step = player.moveSpeed * dt;
        if (dx !== 0) player.facing = dx > 0 ? 1 : -1;

        if (dist <= step) {
          if (isWalkable(next.x, next.y, player.mapId)) {
            player.x = next.x;
            player.y = next.y;
          }
          player.path.shift();
        } else {
          const candX = player.x + (dx / dist) * step;
          const candY = player.y + (dy / dist) * step;
          if (isWalkable(candX, candY, player.mapId)) {
            player.x = candX;
            player.y = candY;
          } else if (isWalkable(candX, player.y, player.mapId)) {
            player.x = candX;
          } else if (isWalkable(player.x, candY, player.mapId)) {
            player.y = candY;
          } else {
            player.path.shift();
          }
        }

        if (Math.hypot(player.x - prevX, player.y - prevY) < 0.01) {
          player.stuckTicks++;
          if (player.stuckTicks > 2) {
            const unstuck = findNearestWalkable(player.x, player.y, 2, player.mapId);
            if (unstuck) {
              player.x = unstuck.x;
              player.y = unstuck.y;
            }
            if (player.path.length > 0) player.path.shift();
            player.stuckTicks = 0;
          }
        } else {
          player.stuckTicks = 0;
        }
        player.lastStepX = player.x;
        player.lastStepY = player.y;
        player.dirty = true;
      } else {
        player.stuckTicks = 0;
      }
    }
    const playersMs = performance.now() - tPlayers0;

    // Update Monsters with strict >= 500ms A* pathfinding cooldown & mapId partitioning
    const tMonsters0 = performance.now();
    for (const mob of this.monsters.values()) {
      const tpl = MONSTERS[mob.kind];
      if (mob.isDead) {
        if (!mob.isDynamicSpawn && mob.respawnAt > 0 && now >= mob.respawnAt) {
          mob.isDead = false;
          mob.hp = mob.maxHp;
          mob.x = mob.homeX;
          mob.y = mob.homeY;
          mob.targetPlayerId = null;
          mob.path = [];
          mob.pathFailCount = 0;
          if (mob.isBoss) {
            const mapName = MAPS[mob.mapId]?.name ?? '亞丁大陸';
            const msg = `[首領降臨] 區域首領【${mob.name}】已在【${mapName}】(${mob.x}, ${mob.y}) 重新甦醒！`;
            this.broadcastChat('boss', msg);
            this.broadcastAnnouncement(msg, 'boss');
            void this.logEvent('boss', `區域 Boss ${mob.name} 已於 ${mapName} (${mob.x}, ${mob.y}) 重生`);
          }
        }
        continue;
      }

      if (mob.stunUntil > now) continue;

      let target = mob.targetPlayerId ? this.players.get(mob.targetPlayerId) : undefined;
      const targetInSafe = target ? target.mapId === 'world' && isInSafeZone(target.x, target.y) : false;
      if (
        !target ||
        target.isDead ||
        target.mapId !== mob.mapId ||
        targetInSafe ||
        Math.hypot(target.x - mob.homeX, target.y - mob.homeY) > 20
      ) {
        mob.targetPlayerId = null;
        mob.path = [];
        mob.pathFailCount = 0;
        target = undefined;
      }

      // Passive monsters (like Slime, Wild Wolf, Base Orc) do NOT auto-aggro unless aggressive === true!
      const isAggroMob = tpl.aggressive === true || mob.isBoss;
      if (!target && isAggroMob && this.tickCounter % 8 === 0) {
        let closest: RuntimePlayer | undefined;
        let closestDist = tpl.aggroRange;
        for (const p of this.players.values()) {
          if (p.isDead || p.mapId !== mob.mapId) continue;
          if (p.mapId === 'world' && isInSafeZone(p.x, p.y)) continue;
          if (shouldMonsterIgnorePolymorphedPlayer(mob.level, mob.isBoss, p.buffs.polyId, p.buffs.polyUntil, now)) {
            continue;
          }
          const d = Math.hypot(p.x - mob.x, p.y - mob.y);
          if (d < closestDist) {
            closestDist = d;
            closest = p;
          }
        }
        if (closest) {
          mob.targetPlayerId = closest.id;
          mob.path = [];
          mob.pathFailCount = 0;
          target = closest;
        }
      }

      const mobCanStep = (cx: number, cy: number) =>
        isWalkable(cx, cy, mob.mapId) && (mob.mapId !== 'world' || !isInSafeZone(cx, cy));

      if (target) {
        const dist = Math.hypot(target.x - mob.x, target.y - mob.y);
        if (dist <= tpl.attackRange) {
          mob.path = [];
          mob.pathFailCount = 0;
          mob.facing = target.x >= mob.x ? 1 : -1;
          if (now - mob.lastAttackTime >= tpl.attackSpeedMs) {
            mob.lastAttackTime = now;
            mob.lastAttackAnimUntil = now + 380;
            this.applyMonsterAttack(mob, target);
          }
        } else {
          const step = tpl.moveSpeed * dt;
          const nx = mob.x + ((target.x - mob.x) / dist) * step;
          const ny = mob.y + ((target.y - mob.y) / dist) * step;
          if (mobCanStep(nx, ny)) {
            mob.facing = nx >= mob.x ? 1 : -1;
            mob.x = nx;
            mob.y = ny;
            mob.path = [];
            mob.pathFailCount = 0;
          } else {
            if (mob.path.length === 0 && now - mob.lastPathCalcAt >= 500) {
              mob.lastPathCalcAt = now;
              const p = findPath(mob.x, mob.y, target.x, target.y, 240, mob.mapId);
              if (p.length > 0 && mobCanStep(p[0].x, p[0].y)) {
                mob.path = p.slice(0, 12);
                mob.pathFailCount = 0;
              } else {
                mob.pathFailCount++;
                if (mob.pathFailCount >= 3) {
                  mob.targetPlayerId = null;
                  mob.path = [];
                  mob.pathFailCount = 0;
                }
              }
            }
            if (mob.path.length > 0) {
              const wp = mob.path[0];
              const wdx = wp.x - mob.x;
              const wdy = wp.y - mob.y;
              const wdist = Math.hypot(wdx, wdy);
              if (wdist <= step) {
                if (mobCanStep(wp.x, wp.y)) {
                  mob.x = wp.x;
                  mob.y = wp.y;
                }
                mob.path.shift();
              } else {
                const wx = mob.x + (wdx / wdist) * step;
                const wy = mob.y + (wdy / wdist) * step;
                if (mobCanStep(wx, wy)) {
                  mob.facing = wdx >= 0 ? 1 : -1;
                  mob.x = wx;
                  mob.y = wy;
                } else {
                  mob.path = [];
                }
              }
            } else if (mobCanStep(nx, mob.y)) {
              mob.facing = nx >= mob.x ? 1 : -1;
              mob.x = nx;
            } else if (mobCanStep(mob.x, ny)) {
              mob.y = ny;
            }
          }
        }
      } else {
        if (now >= mob.nextWanderTime) {
          mob.nextWanderTime = now + 3500 + Math.random() * 4000;
          const wx = Math.round(mob.homeX + (Math.random() * 6 - 3));
          const wy = Math.round(mob.homeY + (Math.random() * 6 - 3));
          if (mobCanStep(wx, wy)) {
            mob.wanderTarget = { x: wx, y: wy };
          }
        }
        if (mob.wanderTarget) {
          const dx = mob.wanderTarget.x - mob.x;
          const dy = mob.wanderTarget.y - mob.y;
          const dist = Math.hypot(dx, dy);
          const step = tpl.moveSpeed * 0.55 * dt;
          if (dist <= step) {
            mob.x = mob.wanderTarget.x;
            mob.y = mob.wanderTarget.y;
            mob.wanderTarget = null;
          } else {
            const nx = mob.x + (dx / dist) * step;
            const ny = mob.y + (dy / dist) * step;
            if (mobCanStep(nx, ny)) {
              mob.facing = dx >= 0 ? 1 : -1;
              mob.x = nx;
              mob.y = ny;
            } else {
              mob.wanderTarget = null;
            }
          }
        }
      }
    }
    const monstersMs = performance.now() - tMonsters0;

    if (this.tickCounter % 100 === 0) {
      for (const [id, gi] of this.groundItems.entries()) {
        if (now - gi.createdAt > 180000) {
          this.groundItems.delete(id);
        }
      }
    }

    // Strict Per-Player AOI Broadcast (same mapId, radius 32 tiles) at 10 Hz
    const tBroadcast0 = performance.now();
    if (this.tickCounter % 2 === 0 && this.players.size > 0) {
      const worldTimePhase = this.getWorldTimePhase(now);
      const castleStates = this.siegeManager.getPublicStates();
      for (const player of this.players.values()) {
        player.socket.emit('world:tick', {
          serverTime: now,
          mapId: player.mapId,
          worldTimePhase,
          players: this.getAoiPlayers(player),
          monsters: this.getAoiMonsters(player),
          pets: this.petManager.getPetsInAoi(player.mapId, player.x, player.y, AOI_RADIUS),
          groundItems: this.getAoiGroundItems(player),
          castles: player.mapId === 'world' ? castleStates : undefined,
        });
      }
    }
    const broadcastMs = performance.now() - tBroadcast0;
    const totalMs = performance.now() - tickStart;
    if (totalMs > 40) {
      console.warn(
        `[GameWorld][SLOW_TICK] total=${totalMs.toFixed(1)}ms spawns=${spawnsMs.toFixed(1)}ms players=${playersMs.toFixed(1)}ms monsters=${monstersMs.toFixed(1)}ms broadcast=${broadcastMs.toFixed(1)}ms (players=${this.players.size}, mobs=${this.monsters.size})`,
      );
    }
  }

  // ==================== Combat, Loot & Alignment ====================

  private applyDamageToMonster(
    attacker: RuntimePlayer,
    mob: RuntimeMonster,
    multiplier: number,
    vfxType: VfxType,
    stunMs?: number,
  ): void {
    if (mob.isDead) return;
    const isCrit = Math.random() < 0.16;
    const variance = 0.88 + Math.random() * 0.24;
    const raw = (attacker.atk * multiplier - mob.def * 0.55) * variance * (isCrit ? 1.45 : 1);
    const damage = Math.max(4, Math.round(raw));

    mob.hp = Math.max(0, mob.hp - damage);
    mob.targetPlayerId = attacker.id;
    if (stunMs && stunMs > 0) mob.stunUntil = Date.now() + stunMs;

    // Social call-for-help (e.g. attacking Orcs alerts nearby Orc Warriors & Orc Archers!)
    const mobTpl = MONSTERS[mob.kind];
    if (mobTpl.socialGroup && mobTpl.socialRadius) {
      let called = 0;
      for (const ally of this.monsters.values()) {
        if (ally.id === mob.id || ally.isDead || ally.mapId !== mob.mapId || ally.targetPlayerId) continue;
        if (MONSTERS[ally.kind].socialGroup !== mobTpl.socialGroup) continue;
        if (Math.hypot(ally.x - mob.x, ally.y - mob.y) <= mobTpl.socialRadius) {
          ally.targetPlayerId = attacker.id;
          called++;
          if (called >= 3) break;
        }
      }
    }

    // Classic weapon dulling when striking hard-shelled/bony enemies (Damascus & DK Flameblade immune!)
    const eqWeapon = attacker.inventory.find((i) => i.isEquipped && i.equipSlot === 'weapon');
    if (eqWeapon) {
      const wTpl = getItemTemplate(eqWeapon.itemTemplateId);
      const isHardTarget = mobTpl.hardShell === true || mob.kind === 'skeleton' || mob.kind === 'death_knight';
      if (isHardTarget && shouldWeaponDullOnHit(wTpl, mob.kind)) {
        const curDmg = eqWeapon.damageCount ?? 0;
        if (curDmg < 10) {
          attacker.inventory = attacker.inventory.map((it) =>
            it.id === eqWeapon.id ? { ...it, damageCount: curDmg + 1 } : it,
          );
          this.recalcDerivedStats(attacker);
          attacker.dirty = true;
          this.sendChatTo(
            attacker,
            'system',
            `[武器損壞] 砍擊硬甲目標導致【${wTpl?.name ?? '武器'}】刀刃受損（損壞度 ${curDmg + 1}/10），請使用磨刀石修復！`,
          );
        }
      }
    }

    this.emitCombatEvent(
      {
        attackerType: 'player',
        attackerId: attacker.id,
        targetType: 'monster',
        targetId: mob.id,
        fromX: attacker.x,
        fromY: attacker.y,
        x: mob.x,
        y: mob.y,
        damage,
        isCrit,
        vfxType,
        text: stunMs ? `-${damage} 暈眩` : `-${damage}`,
        color: isCrit ? '#facc15' : '#f8fafc',
      },
      mob.mapId,
    );

    if (mob.hp <= 0) {
      this.handleMonsterKilled(attacker, mob);
    }
  }

  private grantExpAndLevelUp(recipient: RuntimePlayer, expGain: number, alignGain: number): void {
    recipient.exp += expGain;
    recipient.alignment = Math.min(ALIGNMENT_MAX, recipient.alignment + alignGain);

    let leveledUp = false;
    let gainedStatPts = 0;
    while (recipient.exp >= expForNextLevel(recipient.level)) {
      recipient.exp -= expForNextLevel(recipient.level);
      recipient.level += 1;
      const pts = statPointsGainedOnLevelUp(recipient.level);
      recipient.statPoints += pts;
      gainedStatPts += pts;
      leveledUp = true;
      this.recalcDerivedStats(recipient);
      recipient.hp = recipient.maxHp;
      recipient.mp = recipient.maxMp;
    }

    if (leveledUp) {
      this.emitCombatEvent(
        {
          attackerType: 'system',
          targetType: 'player',
          targetId: recipient.id,
          x: recipient.x,
          y: recipient.y,
          vfxType: 'level_up',
          text: `LEVEL UP! Lv.${recipient.level}`,
          color: '#fde047',
        },
        recipient.mapId,
      );
      this.sendChatTo(
        recipient,
        'enchant',
        `[等級提升] 等級晉升至 Lv.${recipient.level}，獲得 ${gainedStatPts} 點屬性配點，HP 與 MP 已完全恢復。`,
      );
    }

    this.emitCombatEvent(
      {
        attackerType: 'system',
        targetType: 'player',
        targetId: recipient.id,
        x: recipient.x,
        y: recipient.y - 0.5,
        text: `+${expGain} EXP`,
        color: '#c4b5fd',
      },
      recipient.mapId,
    );
  }

  private handleMonsterKilled(killer: RuntimePlayer, mob: RuntimeMonster): void {
    const tpl = MONSTERS[mob.kind];
    mob.isDead = true;
    mob.targetPlayerId = null;
    mob.respawnAt = mob.isDynamicSpawn ? 0 : Date.now() + tpl.respawnMs;
    if (mob.isDynamicSpawn) {
      setTimeout(() => this.monsters.delete(mob.id), 2500);
    }

    const config = this.configManager.get();
    const evtBonus = getEventBonusCache();
    const expMultBonus = evtBonus.active ? Math.max(1, evtBonus.expBonusMult) : 1;
    const dropMultBonus = evtBonus.active ? Math.max(1, evtBonus.dropBonusMult) : 1;

    const baseExp = Math.max(1, Math.round(tpl.expReward * mob.expMult * config.expRate * expMultBonus));
    const alignGain = tpl.alignmentReward;

    // Grant EXP to killer's active pets
    this.petManager.grantPetExp(killer.id, baseExp);

    // Party EXP share with classic +15% bonus per nearby teammate on the same map
    const recipients = (this.partyManager.getNearbyMembers(killer, 26) as RuntimePlayer[]).filter(
      (r) => r.mapId === killer.mapId,
    );
    const partyBonusMult = 1 + Math.min(0.45, Math.max(0, recipients.length - 1) * 0.15);
    const perMemberExp = Math.max(1, Math.round((baseExp * partyBonusMult) / Math.max(1, recipients.length)));

    for (const r of recipients) {
      this.grantExpAndLevelUp(r, perMemberExp, r.id === killer.id ? alignGain : Math.round(alignGain * 0.5));
      if (r.id !== killer.id) {
        void this.persistPlayer(r);
        this.emitSelfStats(r);
      }
    }

    const goldAmt = Math.round(
      (tpl.goldMin + Math.random() * (tpl.goldMax - tpl.goldMin)) *
        mob.goldMult *
        Math.max(1, config.dropRate * dropMultBonus * 0.75),
    );
    this.spawnGroundItem('gold', '金幣', goldAmt, 0, mob.x, mob.y, mob.mapId);

    const lootMode = this.partyManager.getLootMode(killer);
    const droppedNames: string[] = [`${goldAmt} 金幣`];
    for (const drop of tpl.drops) {
      const effectiveChance = Math.min(1, drop.chance * mob.dropMult * config.dropRate * dropMultBonus);
      if (Math.random() <= effectiveChance) {
        const itemTpl = getItemTemplate(drop.itemTemplateId);
        if (!itemTpl) continue;
        const minQ = drop.minQty ?? 1;
        const maxQ = drop.maxQty ?? 1;
        const qty = minQ + Math.floor(Math.random() * (maxQ - minQ + 1));
        if (lootMode === 'round_robin' && recipients.length > 1) {
          const winner = this.partyManager.pickRoundRobinRecipient(killer, 26) as RuntimePlayer;
          winner.inventory = addItemToInventoryArray(winner.id, winner.inventory, itemTpl.id, qty, 0);
          void this.persistPlayer(winner);
          this.emitSelfStats(winner);
          droppedNames.push(`${itemTpl.name}x${qty}(輪流→${winner.name})`);
        } else {
          this.spawnGroundItem(itemTpl.id, itemTpl.name, qty, 0, mob.x, mob.y, mob.mapId);
          droppedNames.push(`${itemTpl.name}x${qty}`);
        }
      }
    }

    const partyTag = recipients.length > 1 ? `（隊伍加成 ${recipients.length} 人）` : '';
    this.sendChatTo(
      killer,
      'loot',
      `擊殺【${mob.name}】，獲得 ${perMemberExp} 經驗值${partyTag}、正義值 +${alignGain}；掉落：${droppedNames.join('、')}。`,
    );

    if (mob.isBoss) {
      const mapName = MAPS[mob.mapId]?.name ?? '亞丁大陸';
      const msg = `[首領討伐] 英雄【${killer.name}】在【${mapName}】成功擊倒區域首領【${mob.name}】！戰利品：${droppedNames.join('、')}`;
      this.broadcastChat('boss', msg);
      this.broadcastAnnouncement(msg, 'boss');
      void this.logEvent('boss', `玩家 ${killer.name} 擊殺了 ${mapName} Boss ${mob.name}，掉落：${droppedNames.join('、')}`, {
        characterId: killer.id,
        bossId: mob.id,
        mapId: mob.mapId,
      });
    }

    void this.persistPlayer(killer);
    this.emitSelfStats(killer);
    void this.pushAdminMetrics();
  }

  private applyPlayerDeathPenalty(victim: RuntimePlayer, killerLabel: string): void {
    const { lostExp, newExp } = computeDeathExpPenalty(victim.level, victim.exp);
    if (lostExp > 0) {
      victim.exp = newExp;
      victim.expDebt += lostExp;
      this.sendChatTo(
        victim,
        'pvp',
        `[死亡懲罰] 損失了 ${lostExp.toLocaleString()} 經驗值（累計待贖回 ${victim.expDebt.toLocaleString()} EXP），可至說話之島神殿找修女艾琳贖回。`,
      );
    }

    if (victim.alignment < 0) {
      const dropped = rollRedPlayerDropItem(victim.inventory, victim.alignment);
      if (dropped) {
        const tpl = getItemTemplate(dropped.itemTemplateId);
        if (tpl) {
          if (dropped.quantity > 1 && tpl.stackable) {
            victim.inventory = consumeItemFromInventoryArray(victim.inventory, dropped.id, 1);
          } else {
            victim.inventory = victim.inventory.filter((it) => it.id !== dropped.id);
          }
          this.recalcDerivedStats(victim);
          this.spawnGroundItem(tpl.id, tpl.name, 1, dropped.enchantLevel, victim.x, victim.y, victim.mapId);
          const enchStr = dropped.enchantLevel > 0 ? `+${dropped.enchantLevel} ` : '';
          this.emitCombatEvent(
            {
              attackerType: 'system',
              targetType: 'player',
              targetId: victim.id,
              x: victim.x,
              y: victim.y,
              vfxType: 'red_drop',
              text: `噴裝：${enchStr}${tpl.name}`,
              color: '#ef4444',
            },
            victim.mapId,
          );
          const alertMsg = `[紅人噴裝快報] 邪惡紅人【${victim.name}】遭 ${killerLabel} 擊殺，掉落了【${enchStr}${tpl.name}】！`;
          this.broadcastChat('pvp', alertMsg);
          this.broadcastAnnouncement(alertMsg, 'boss');
          void this.logEvent('pvp', `紅人 ${victim.name} 死亡噴裝：${enchStr}${tpl.name}`, {
            characterId: victim.id,
            itemTemplateId: tpl.id,
            enchantLevel: dropped.enchantLevel,
            killer: killerLabel,
          });
        }
      }
    }
  }

  private applyMonsterAttack(mob: RuntimeMonster, target: RuntimePlayer): void {
    if (target.isDead || (target.mapId === 'world' && isInSafeZone(target.x, target.y))) return;
    const now = Date.now();
    const tpl = MONSTERS[mob.kind];
    const variance = 0.85 + Math.random() * 0.3;
    let damage = Math.max(2, Math.round((mob.atk - target.def * 0.65) * variance));

    // Holy Barrier: 50% damage reduction!
    if ((target.buffs.holyBarrierUntil ?? 0) > now) {
      damage = Math.max(1, Math.round(damage * 0.5));
    }

    // Knight Counter Barrier: reflects 35% melee damage back onto attacker!
    if ((target.buffs.counterBarrierUntil ?? 0) > now && !tpl.rangedVfx) {
      const reflected = Math.max(6, Math.round(damage * 0.35 + target.atk * 0.25));
      damage = Math.max(1, Math.round(damage * 0.72));
      mob.hp = Math.max(0, mob.hp - reflected);
      this.emitCombatEvent(
        {
          attackerType: 'player',
          attackerId: target.id,
          targetType: 'monster',
          targetId: mob.id,
          x: mob.x,
          y: mob.y,
          damage: reflected,
          vfxType: 'slash',
          text: `反擊 -${reflected}`,
          color: '#fbbf24',
        },
        mob.mapId,
      );
      if (mob.hp <= 0) {
        this.handleMonsterKilled(target, mob);
        return;
      }
    }

    target.hp = Math.max(0, target.hp - damage);

    // Status ailments: Poison & Paralyze (mitigated by MR)
    const mrResist = Math.min(0.65, target.mr / 160);
    if (tpl.poisonChance && Math.random() < tpl.poisonChance * (1 - mrResist)) {
      target.buffs.poisonUntil = now + 10000;
      this.sendChatTo(target, 'pvp', `[中毒狀態] 你中了【${mob.name}】的劇毒！請飲用解毒藥水或施放精靈治癒淨化。`);
    }
    if (tpl.paralyzeChance && Math.random() < tpl.paralyzeChance * (1 - mrResist)) {
      target.buffs.paralyzeUntil = now + 2200;
      this.emitCombatEvent(
        {
          attackerType: 'monster',
          attackerId: mob.id,
          targetType: 'player',
          targetId: target.id,
          x: target.x,
          y: target.y,
          vfxType: 'paralyze',
          text: '麻痺！',
          color: '#c084fc',
        },
        mob.mapId,
      );
    }

    this.emitCombatEvent(
      {
        attackerType: 'monster',
        attackerId: mob.id,
        targetType: 'player',
        targetId: target.id,
        fromX: mob.x,
        fromY: mob.y,
        x: target.x,
        y: target.y,
        damage,
        vfxType: tpl.rangedVfx ?? 'slash',
        text: `-${damage}`,
        color: '#fb7185',
      },
      mob.mapId,
    );

    if (target.hp <= 0) {
      target.isDead = true;
      target.path = [];
      target.targetType = null;
      target.targetId = null;
      mob.targetPlayerId = null;
      this.sendChatTo(target, 'pvp', `你被【${mob.name}】擊倒了！請點擊復活按鈕返回說話之島主城。`);
      this.applyPlayerDeathPenalty(target, mob.name);
      void this.persistPlayer(target);
    } else {
      target.dirty = true;
    }

    this.emitSelfStats(target);
  }

  private applyDamageToPlayer(
    attacker: RuntimePlayer,
    victim: RuntimePlayer,
    multiplier: number,
    vfxType: VfxType,
    stunMs?: number,
  ): void {
    if (
      victim.isDead ||
      attacker.mapId !== victim.mapId ||
      (attacker.mapId === 'world' && (isInSafeZone(attacker.x, attacker.y) || isInSafeZone(victim.x, victim.y)))
    ) {
      return;
    }
    const now = Date.now();
    const inSiege = Boolean(this.siegeManager.isInActiveSiegeZone(attacker.mapId, attacker.x, attacker.y));
    if (!inSiege && victim.alignment >= 0 && attacker.alignment >= 0) {
      attacker.buffs.purpleUntil = now + 20000;
    }

    let damage = Math.max(3, Math.round((attacker.atk * multiplier - victim.def * 0.6) * (0.9 + Math.random() * 0.2)));
    if ((victim.buffs.holyBarrierUntil ?? 0) > now) {
      damage = Math.max(2, Math.round(damage * 0.5));
    }
    victim.hp = Math.max(0, victim.hp - damage);
    if (stunMs && stunMs > 0) victim.buffs.stunUntil = now + stunMs;

    this.emitCombatEvent(
      {
        attackerType: 'player',
        attackerId: attacker.id,
        targetType: 'player',
        targetId: victim.id,
        fromX: attacker.x,
        fromY: attacker.y,
        x: victim.x,
        y: victim.y,
        damage,
        vfxType,
        text: stunMs ? `-${damage} 暈眩` : `-${damage}`,
        color: '#ef4444',
      },
      attacker.mapId,
    );

    if (victim.hp <= 0) {
      victim.isDead = true;
      victim.path = [];
      victim.targetType = null;
      victim.targetId = null;

      void (async () => {
        const atWar = await this.pledgeManager.arePledgesAtWar(attacker.pledgeId, victim.pledgeId);
        if (inSiege) {
          const msg = `[城堡攻城戰] 【${attacker.name}】在攻城戰區擊敗了【${victim.name}】（攻城戰免扣正義值）。`;
          this.broadcastChat('pvp', msg);
        } else if (atWar) {
          const msg = `[血盟盟戰] 【${attacker.name}】在盟戰中擊倒了敵對血盟【${victim.name}】（免扣正義值）。`;
          this.broadcastChat('pvp', msg);
          void this.logEvent('pvp', `血盟宣戰擊殺：${attacker.name} 擊殺 ${victim.name}（無正義懲罰）`);
        } else if (victim.alignment >= 0) {
          attacker.alignment = Math.max(ALIGNMENT_MIN, Math.min(-1000, attacker.alignment - 2500));
          const msg = `[PVP] 【${attacker.name}】在野外擊殺了【${victim.name}】，正義值驟降並成為紅人。`;
          this.broadcastChat('pvp', msg);
          void this.logEvent('pvp', `${attacker.name} 擊殺了 ${victim.name}，正義值變為 ${attacker.alignment}`);
        } else {
          attacker.alignment = Math.min(ALIGNMENT_MAX, attacker.alignment + 500);
          const msg = `[正義制裁] 【${attacker.name}】懲戒了邪惡紅人【${victim.name}】。`;
          this.broadcastChat('pvp', msg);
          void this.logEvent('pvp', `${attacker.name} 擊殺了紅人 ${victim.name}`);
        }
        this.applyPlayerDeathPenalty(victim, `玩家【${attacker.name}】`);
        await Promise.all([this.persistPlayer(attacker), this.persistPlayer(victim)]);
        this.emitSelfStats(attacker);
        this.emitSelfStats(victim);
      })();
      return;
    }

    this.emitSelfStats(victim);
  }

  private spawnGroundItem(
    itemTemplateId: string | 'gold',
    name: string,
    quantity: number,
    enchantLevel: number,
    baseX: number,
    baseY: number,
    mapId: MapId = 'world',
  ): void {
    const offsetX = (Math.random() - 0.5) * 1.4;
    const offsetY = (Math.random() - 0.5) * 1.4;
    const id = `gi_${crypto.randomUUID().slice(0, 8)}`;
    this.groundItems.set(id, {
      id,
      itemTemplateId,
      name,
      quantity,
      enchantLevel,
      mapId,
      x: Number((baseX + offsetX).toFixed(2)),
      y: Number((baseY + offsetY).toFixed(2)),
      createdAt: Date.now(),
    });
  }

  // ==================== GM Real-Time Interventions ====================

  async getAdminDashboardMetrics(): Promise<AdminDashboardMetrics> {
    const [users, chars, recentLogs] = await Promise.all([
      listAllUsers(),
      listAllCharacters(),
      getRecentEventLogsDoc(40),
    ]);

    let totalGold = 0;
    for (const c of chars) {
      const live = this.players.get(c.id);
      totalGold += live ? Math.round(live.gold) : c.gold;
    }

    let aliveMonsters = 0;
    const bossStatus: AdminDashboardMetrics['bossStatus'] = [];
    const now = Date.now();
    for (const mob of this.monsters.values()) {
      if (!mob.isDead) aliveMonsters++;
      if (mob.isBoss) {
        bossStatus.push({
          id: mob.id,
          name: mob.name,
          alive: !mob.isDead,
          hp: mob.hp,
          maxHp: mob.maxHp,
          x: Math.round(mob.x),
          y: Math.round(mob.y),
          respawnInSec: mob.isDead && mob.respawnAt > now ? Math.ceil((mob.respawnAt - now) / 1000) : 0,
        });
      }
    }

    return {
      onlineCount: this.players.size,
      totalAccounts: users.length,
      totalCharacters: chars.length,
      totalGoldInCirculation: totalGold,
      uptimeSeconds: Math.floor((now - this.startedAt) / 1000),
      tickRate: WORLD_TICK_RATE,
      aliveMonsters,
      bossStatus,
      config: this.configManager.get(),
      recentLogs,
    };
  }

  async getAdminPlayersList(): Promise<AdminPlayerSummary[]> {
    const [users, chars] = await Promise.all([listAllUsers(), listAllCharacters()]);
    const userMap = new Map(users.map((u) => [u.uid, u]));

    return chars.map((c) => {
      const u = userMap.get(c.ownerId);
      const live = this.players.get(c.id);
      return {
        id: c.id,
        ownerId: c.ownerId,
        email: u?.email ?? c.ownerEmail,
        displayName: u?.displayName ?? c.ownerEmail,
        accountRole: u?.role ?? 'player',
        isBanned: u?.isBanned ?? false,
        banReason: u?.banReason ?? null,
        name: c.name,
        classType: c.classType,
        level: live ? live.level : c.level,
        exp: live ? live.exp : c.exp,
        hp: live ? Math.round(live.hp) : c.hp,
        maxHp: live ? Math.round(live.maxHp) : c.maxHp,
        mp: live ? Math.round(live.mp) : c.mp,
        maxMp: live ? Math.round(live.maxMp) : c.maxMp,
        gold: live ? Math.round(live.gold) : c.gold,
        alignment: live ? Math.round(live.alignment) : c.alignment,
        x: live ? Number(live.x.toFixed(1)) : Number(c.posX.toFixed(1)),
        y: live ? Number(live.y.toFixed(1)) : Number(c.posY.toFixed(1)),
        online: Boolean(live),
        inventory: live ? live.inventory : c.inventory,
      };
    });
  }

  async adminModifyPlayer(
    charId: string,
    patch: { level?: number; gold?: number; hp?: number; mp?: number; alignment?: number },
  ): Promise<{ ok: boolean; error?: string }> {
    const doc = await findCharacterById(charId);
    if (!doc) return { ok: false, error: '找不到指定角色。' };

    const live = this.players.get(charId);
    const changes: string[] = [];

    if (live) {
      if (patch.level !== undefined && Number.isFinite(patch.level)) {
        live.level = Math.max(1, Math.min(99, Math.round(patch.level)));
        changes.push(`等級→Lv.${live.level}`);
      }
      if (patch.gold !== undefined && Number.isFinite(patch.gold)) {
        live.gold = Math.max(0, Math.round(patch.gold));
        changes.push(`金幣→${live.gold.toLocaleString()}`);
      }
      if (patch.alignment !== undefined && Number.isFinite(patch.alignment)) {
        live.alignment = Math.max(ALIGNMENT_MIN, Math.min(ALIGNMENT_MAX, Math.round(patch.alignment)));
        changes.push(`正義值→${live.alignment}`);
      }
      this.recalcDerivedStats(live);
      if (patch.hp !== undefined && Number.isFinite(patch.hp)) {
        live.hp = Math.max(1, Math.min(live.maxHp, Math.round(patch.hp)));
        live.isDead = false;
        changes.push(`HP→${live.hp}`);
      }
      if (patch.mp !== undefined && Number.isFinite(patch.mp)) {
        live.mp = Math.max(0, Math.min(live.maxMp, Math.round(patch.mp)));
        changes.push(`MP→${live.mp}`);
      }
      await this.persistPlayer(live);
      this.emitSelfStats(live);
      this.sendChatTo(live, 'gm', `🛠️ GM 調整了你的角色屬性：${changes.join('、')}。`);
    } else {
      const nextLevel = patch.level !== undefined ? Math.max(1, Math.min(99, Math.round(patch.level))) : doc.level;
      const cls = CLASSES[doc.classType];
      let bonusHp = 0;
      let bonusMp = 0;
      for (const item of doc.inventory) {
        if (!item.isEquipped) continue;
        const tpl = getItemTemplate(item.itemTemplateId);
        if (tpl?.maxHpBonus) bonusHp += tpl.maxHpBonus;
        if (tpl?.maxMpBonus) bonusMp += tpl.maxMpBonus;
      }
      const nextMaxHp = cls.baseHp + (nextLevel - 1) * cls.hpPerLevel + bonusHp;
      const nextMaxMp = cls.baseMp + (nextLevel - 1) * cls.mpPerLevel + bonusMp;
      const nextGold = patch.gold !== undefined ? Math.max(0, Math.round(patch.gold)) : doc.gold;
      const nextAlign =
        patch.alignment !== undefined
          ? Math.max(ALIGNMENT_MIN, Math.min(ALIGNMENT_MAX, Math.round(patch.alignment)))
          : doc.alignment;
      const nextHp =
        patch.hp !== undefined ? Math.max(1, Math.min(nextMaxHp, Math.round(patch.hp))) : Math.min(doc.hp, nextMaxHp);
      const nextMp =
        patch.mp !== undefined ? Math.max(0, Math.min(nextMaxMp, Math.round(patch.mp))) : Math.min(doc.mp, nextMaxMp);

      await saveCharacterDoc({
        id: doc.id,
        level: nextLevel,
        hp: nextHp,
        maxHp: nextMaxHp,
        mp: nextMp,
        maxMp: nextMaxMp,
        gold: nextGold,
        alignment: nextAlign,
      });
      changes.push(`Lv.${nextLevel} / 金幣 ${nextGold.toLocaleString()} / 正義 ${nextAlign}`);
    }

    await this.logEvent('gm', `GM 修改了玩家【${doc.name}】數值：${changes.join('、')}`, { characterId: charId });
    void this.pushAdminMetrics();
    return { ok: true };
  }

  async adminGrantItem(
    charId: string,
    itemTemplateId: string,
    quantity = 1,
    enchantLevel = 0,
  ): Promise<{ ok: boolean; error?: string }> {
    const doc = await findCharacterById(charId);
    if (!doc) return { ok: false, error: '找不到指定角色。' };
    const tpl = getItemTemplate(itemTemplateId);
    if (!tpl) return { ok: false, error: '無效的道具模板 ID。' };

    const qty = Math.max(1, Math.min(99, Math.floor(quantity)));
    const ench = tpl.stackable ? 0 : Math.max(0, Math.min(12, Math.floor(enchantLevel)));

    const live = this.players.get(charId);
    if (live) {
      live.inventory = addItemToInventoryArray(charId, live.inventory, itemTemplateId, qty, ench);
      await this.persistPlayer(live);
      this.emitSelfStats(live);
      live.socket.emit('gm:itemReceived', {
        itemTemplateId,
        itemName: tpl.name,
        quantity: qty,
        enchantLevel: ench,
      });
      const enchStr = ench > 0 ? `+${ench} ` : '';
      this.sendChatTo(live, 'gm', `[GM 獎勵] 收到 GM 派發道具：【${enchStr}${tpl.name}】x${qty}（已直接放入背包）。`);
    } else {
      const updatedInv = addItemToInventoryArray(charId, doc.inventory, itemTemplateId, qty, ench);
      await saveCharacterDoc({ id: doc.id, inventory: updatedInv });
    }

    const enchStr = ench > 0 ? `+${ench} ` : '';
    await this.logEvent('gm', `GM 向玩家【${doc.name}】發送道具：【${enchStr}${tpl.name}】x${qty}`, {
      characterId: charId,
      itemTemplateId,
      quantity: qty,
      enchantLevel: ench,
    });
    void this.pushAdminMetrics();
    return { ok: true };
  }

  async adminTeleportPlayer(
    charId: string,
    x: number,
    y: number,
  ): Promise<{ ok: boolean; error?: string; x?: number; y?: number }> {
    const doc = await findCharacterById(charId);
    if (!doc) return { ok: false, error: '找不到指定角色。' };

    const clampedX = Math.max(WORLD_BORDER_MARGIN + 2, Math.min(MAP_WIDTH - WORLD_BORDER_MARGIN - 2, Math.round(x)));
    const clampedY = Math.max(WORLD_BORDER_MARGIN + 2, Math.min(MAP_HEIGHT - WORLD_BORDER_MARGIN - 2, Math.round(y)));
    const walkable = findNearestWalkable(clampedX, clampedY, 10);
    if (!walkable) {
      return { ok: false, error: '目標座標附近無可通行地形，請更換座標。' };
    }

    const regionName = getRegionNameAt(walkable.x, walkable.y);
    const live = this.players.get(charId);
    if (live) {
      live.x = walkable.x;
      live.y = walkable.y;
      live.path = [];
      live.targetType = null;
      live.targetId = null;
      live.dirty = true;
      const now = Date.now();
      this.maintainDynamicSpawns(now);
      await this.persistPlayer(live);
      this.emitSelfStats(live);
      this.emitCombatEvent({
        attackerType: 'system',
        targetType: 'player',
        targetId: live.id,
        x: live.x,
        y: live.y,
        vfxType: 'return_scroll',
        text: `GM 傳送至 ${regionName}`,
        color: '#e8c468',
      });
      live.socket.emit('world:tick', {
        serverTime: now,
        players: this.getAoiPlayers(live),
        monsters: this.getAoiMonsters(live),
        groundItems: this.getAoiGroundItems(live),
      });
      this.sendChatTo(live, 'gm', `[GM 空間傳送] 您已被傳送至【${regionName}】(${walkable.x}, ${walkable.y})。`);
    } else {
      await saveCharacterDoc({ id: doc.id, posX: walkable.x, posY: walkable.y });
    }

    await this.logEvent('gm', `GM 將玩家【${doc.name}】傳送至 ${regionName} (${walkable.x}, ${walkable.y})`, {
      characterId: charId,
      x: walkable.x,
      y: walkable.y,
    });
    void this.pushAdminMetrics();
    return { ok: true, x: walkable.x, y: walkable.y };
  }

  async adminKickPlayer(charId: string, reason = '已被 GM 強制請離伺服器。'): Promise<{ ok: boolean; error?: string }> {
    const live = this.players.get(charId);
    if (!live) return { ok: false, error: '該玩家目前不在線上。' };

    await this.persistPlayer(live);
    live.socket.emit('system:kicked', { reason });
    live.socket.disconnect(true);
    this.socketToCharId.delete(live.socket.id);
    this.players.delete(charId);

    await this.logEvent('gm', `GM 將玩家【${live.name}】踢下線（原因：${reason}）`, { characterId: charId });
    void this.pushAdminMetrics();
    return { ok: true };
  }

  async adminBanAccount(uid: string, isBanned: boolean, reason?: string): Promise<{ ok: boolean }> {
    await setUserBan(uid, isBanned, reason ?? null);
    if (isBanned) {
      for (const player of Array.from(this.players.values())) {
        if (player.ownerId === uid) {
          await this.adminKickPlayer(player.id, `帳號已被封鎖：${reason || '違反遊戲規章'}`);
        }
      }
    }
    await this.logEvent('gm', `GM ${isBanned ? '封鎖' : '解除封鎖'}了帳號 ${uid}${reason ? `（${reason}）` : ''}`);
    void this.pushAdminMetrics();
    return { ok: true };
  }

  async adminUpdateConfig(patch: Partial<ServerConfig>): Promise<ServerConfig> {
    const updated = await this.configManager.update(patch);
    this.io.emit('config:updated', updated);
    this.broadcastChat(
      'gm',
      `[世界法則調校] 全服數值已熱更新：經驗倍率 ${updated.expRate}x、掉寶倍率 ${updated.dropRate}x、過安定衝裝率 ${updated.enchantBaseSuccessRate}%。`,
    );
    await this.logEvent(
      'gm',
      `GM 熱更新全服參數：EXP ${updated.expRate}x / DROP ${updated.dropRate}x / ENCHANT ${updated.enchantBaseSuccessRate}%`,
    );
    void this.pushAdminMetrics();
    return updated;
  }

  async adminSendAnnouncement(message: string): Promise<void> {
    const clean = message.trim().slice(0, 200);
    if (!clean) return;
    this.broadcastAnnouncement(`[王國詔書] ${clean}`, 'gm');
    this.broadcastChat('gm', `[王國詔書] ${clean}`);
    await this.logEvent('gm', `GM 發送全服詔書：${clean}`);
  }

  async adminSpawnDeathKnight(
    x: number,
    y: number,
    mapId: MapId = 'world',
    bossKind: 'death_knight' | 'lich_boss' | 'wyvern_boss' = 'death_knight',
  ): Promise<{ ok: boolean; error?: string; x?: number; y?: number; id?: string; mapId?: MapId }> {
    const mapDef = MAPS[mapId] ?? MAPS.world;
    if (mapId === 'world' && isInSafeZone(x, y)) {
      return { ok: false, error: '無法在說話之島主城安全區內召喚首領，請指定野外座標（例如 10036, 10000 或 10220, 10220）。' };
    }
    const minB = mapId === 'world' ? WORLD_BORDER_MARGIN + 2 : 4;
    const maxBX = mapId === 'world' ? MAP_WIDTH - WORLD_BORDER_MARGIN - 2 : mapDef.width - 4;
    const maxBY = mapId === 'world' ? MAP_HEIGHT - WORLD_BORDER_MARGIN - 2 : mapDef.height - 4;
    const clampedX = Math.max(minB, Math.min(maxBX, Math.round(x)));
    const clampedY = Math.max(minB, Math.min(maxBY, Math.round(y)));
    const walkable = findNearestWalkable(clampedX, clampedY, 8, mapId);
    if (!walkable || (mapId === 'world' && isInSafeZone(walkable.x, walkable.y))) {
      return { ok: false, error: '該座標附近無可通行的地形，請換一組座標。' };
    }

    const now = Date.now();
    const tpl = MONSTERS[bossKind] ?? MONSTERS.death_knight;
    const scale = mapId === 'world' ? getWildernessScaling(walkable.x, walkable.y) : { tier: 3, levelBonus: 0, hpMult: 1, atkMult: 1, defBonus: 0, expMult: 1.25, goldMult: 1.25, dropMult: 1.5 };
    const maxHp = Math.round(tpl.maxHp * scale.hpMult);
    const id = `boss_${bossKind}_gm_${now.toString(36)}`;
    this.monsters.set(id, {
      id,
      kind: bossKind,
      name: scale.tier >= 2 && mapId === 'world' ? `[${scale.tier}階] ${tpl.name}` : tpl.name,
      level: tpl.level + scale.levelBonus,
      hp: maxHp,
      maxHp,
      atk: Math.round(tpl.atk * scale.atkMult),
      def: tpl.def + scale.defBonus,
      mapId,
      x: walkable.x,
      y: walkable.y,
      homeX: walkable.x,
      homeY: walkable.y,
      facing: 1,
      isBoss: true,
      isDead: false,
      respawnAt: 0,
      isDynamicSpawn: true,
      targetPlayerId: null,
      path: [],
      lastPathCalcAt: 0,
      pathFailCount: 0,
      lastAttackTime: 0,
      lastAttackAnimUntil: 0,
      nextWanderTime: now + 2500,
      wanderTarget: null,
      stunUntil: 0,
      tier: scale.tier,
      expMult: scale.expMult,
      goldMult: scale.goldMult,
      dropMult: scale.dropMult,
      lastPlayerNearAt: now,
    });

    const regionName = mapId === 'world' ? getRegionNameAt(walkable.x, walkable.y) : mapDef.name;
    const msg = `[首領警訊] 王國中樞於【${regionName}】(${walkable.x}, ${walkable.y}) 召喚了【${tpl.name} Boss】！全服勇士請速往討伐！`;
    this.broadcastAnnouncement(msg, 'boss');
    this.broadcastChat('boss', msg);
    await this.logEvent('boss', `GM 於 ${regionName} (${walkable.x}, ${walkable.y}) 召喚了 ${tpl.name} Boss`, {
      id,
      mapId,
      bossKind,
      x: walkable.x,
      y: walkable.y,
    });
    void this.pushAdminMetrics();
    return { ok: true, x: walkable.x, y: walkable.y, id, mapId };
  }

  // ==================== Helpers & AOI Filters ====================

  private emitCombatEvent(evt: Omit<CombatEvent, 'id'>, mapId: MapId = 'world'): void {
    const payload: CombatEvent = { id: crypto.randomUUID(), ...evt };
    for (const p of this.players.values()) {
      if (p.mapId !== mapId && p.id !== evt.targetId && p.id !== evt.attackerId) continue;
      if (
        p.id === evt.targetId ||
        p.id === evt.attackerId ||
        (Math.abs(p.x - evt.x) <= AOI_RADIUS + 4 && Math.abs(p.y - evt.y) <= AOI_RADIUS + 4)
      ) {
        p.socket.emit('combat:event', payload);
      }
    }
  }

  private broadcastChat(channel: ChatChannel, message: string): void {
    this.io.emit('chat:message', { id: crypto.randomUUID(), channel, message, timestamp: Date.now() });
  }

  private sendChatTo(player: RuntimePlayer, channel: ChatChannel, message: string): void {
    player.socket.emit('chat:message', { id: crypto.randomUUID(), channel, message, timestamp: Date.now() });
  }

  private broadcastAnnouncement(message: string, level: AnnouncementEvent['level']): void {
    this.io.emit('system:announcement', { id: crypto.randomUUID(), message, level, timestamp: Date.now() });
  }

  private async logEvent(
    category: EventLogEntry['category'],
    message: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    try {
      const entry = await insertEventLogDoc(category, message, metadata);
      this.adminNs.emit('admin:eventLog', entry);
    } catch (err) {
      console.error('[GameWorld] Failed to log event:', err);
    }
  }

  private async pushAdminMetrics(): Promise<void> {
    if (this.adminNs.sockets.size === 0) return;
    try {
      const metrics = await this.getAdminDashboardMetrics();
      this.adminNs.emit('admin:metrics', metrics);
    } catch (err) {
      console.error('[GameWorld] Failed to push admin metrics:', err);
    }
  }

  private toPublicState(player: RuntimePlayer): PlayerPublicState {
    const now = Date.now();
    return {
      id: player.id,
      name: player.name,
      classType: player.classType,
      level: player.level,
      hp: Math.round(player.hp),
      maxHp: Math.round(player.maxHp),
      mp: Math.round(player.mp),
      maxMp: Math.round(player.maxMp),
      alignment: Math.round(player.alignment),
      mapId: player.mapId,
      x: Number(player.x.toFixed(2)),
      y: Number(player.y.toFixed(2)),
      facing: player.facing,
      isMoving: player.path.length > 0,
      isAttacking: player.lastAttackAnimUntil > now,
      isDead: player.isDead,
      pvpEnabled: player.pvpEnabled,
      buffs: { ...player.buffs },
      weaponEnchant: player.weaponEnchant,
      pledgeId: player.pledgeId,
      pledgeName: player.pledgeName,
      pledgeEmblem: player.pledgeEmblem,
      stallTitle: player.stallTitle,
    };
  }

  private toPrivateState(player: RuntimePlayer): PlayerPrivateState {
    return {
      ...this.toPublicState(player),
      ownerId: player.ownerId,
      mapId: player.mapId,
      exp: player.exp,
      expToNext: expForNextLevel(player.level),
      expDebt: Math.max(0, Math.round(player.expDebt)),
      gold: Math.round(player.gold),
      atk: player.atk,
      def: player.def,
      ac: player.ac,
      mr: player.mr,
      baseStats: { ...player.baseStats },
      statPoints: player.statPoints,
      resists: { ...player.resists },
      weight: player.weight,
      maxWeight: player.maxWeight,
      weightState: player.weightState,
      pledgeRank: player.pledgeRank,
      partyId: player.partyId,
      learnedSkills: [...player.learnedSkills],
      elfElement: player.elfElement,
      unreadMailCount: player.unreadMailCount,
      attackRange: player.attackRange,
      attackSpeedMs: player.attackSpeedMs,
      autoPotionEnabled: player.autoPotionEnabled,
      autoPotionThreshold: player.autoPotionThreshold,
      pssConfig: { ...player.pssConfig },
      bookmarks: [...player.bookmarks],
      hotbar: player.hotbar,
      skillCooldowns: { ...player.skillCooldowns },
    };
  }

  private toMonsterState(m: RuntimeMonster, now: number): MonsterState {
    return {
      id: m.id,
      kind: m.kind,
      name: m.name,
      level: m.level,
      hp: Math.round(m.hp),
      maxHp: Math.round(m.maxHp),
      mapId: m.mapId,
      x: Number(m.x.toFixed(2)),
      y: Number(m.y.toFixed(2)),
      facing: m.facing,
      isBoss: m.isBoss,
      isDead: m.isDead,
      isAttacking: m.lastAttackAnimUntil > now,
      stunUntil: m.stunUntil,
      targetPlayerId: m.targetPlayerId,
      tier: m.tier,
    };
  }

  private getAoiPlayers(viewer: RuntimePlayer): PlayerPublicState[] {
    const out: PlayerPublicState[] = [];
    for (const p of this.players.values()) {
      if (p.mapId !== viewer.mapId) continue;
      if (
        p.id === viewer.id ||
        (Math.abs(p.x - viewer.x) <= AOI_RADIUS && Math.abs(p.y - viewer.y) <= AOI_RADIUS)
      ) {
        out.push(this.toPublicState(p));
      }
    }
    return out;
  }

  private getAoiMonsters(viewer: RuntimePlayer): MonsterState[] {
    const now = Date.now();
    const out: MonsterState[] = [];
    for (const m of this.monsters.values()) {
      if (m.mapId !== viewer.mapId) continue;
      if (Math.abs(m.x - viewer.x) <= AOI_RADIUS + 2 && Math.abs(m.y - viewer.y) <= AOI_RADIUS + 2) {
        out.push(this.toMonsterState(m, now));
      }
    }
    return out;
  }

  private getAoiGroundItems(viewer: RuntimePlayer): GroundItemState[] {
    const out: GroundItemState[] = [];
    for (const gi of this.groundItems.values()) {
      if ((gi.mapId ?? 'world') !== viewer.mapId) continue;
      if (Math.abs(gi.x - viewer.x) <= AOI_RADIUS && Math.abs(gi.y - viewer.y) <= AOI_RADIUS) {
        out.push(gi);
      }
    }
    return out;
  }
}
