import crypto from 'node:crypto';
import type { Namespace, Server, Socket } from 'socket.io';
import {
  ALIGNMENT_MAX,
  ALIGNMENT_MIN,
  CLASSES,
  expForNextLevel,
  FIXED_LANDMARK_SPAWNS,
  getDefaultHotbar,
  getItemTemplate,
  getRegionNameAt,
  getWildernessScaling,
  isInSafeZone,
  MAP_HEIGHT,
  MAP_WIDTH,
  MONSTERS,
  pickMonsterKindForLocation,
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
  type ChatChannel,
  type ChatMessage,
  type ClassType,
  type ClientToServerEvents,
  type CombatEvent,
  type EventLogEntry,
  type GroundItemState,
  type HotbarSlot,
  type InventoryItem,
  type MonsterKind,
  type MonsterState,
  type PlayerPrivateState,
  type PlayerPublicState,
  type ServerConfig,
  type ServerToClientEvents,
  type VfxType,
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
} from '../db/firestoreRepo.js';
import { ConfigManager } from './ConfigManager.js';
import { findNearestWalkable, findPath, isWalkableFast as isWalkable, type GridPoint } from './Pathfinding.js';

export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

const AOI_RADIUS = 32;
const DYNAMIC_SPAWN_RADIUS = 45;
const DYNAMIC_DESPAWN_MS = 30000;

interface RuntimePlayer {
  socket: GameSocket;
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
  atk: number;
  def: number;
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
  hotbar: HotbarSlot[];
  inventory: InventoryItem[];
  weaponEnchant: number;
  path: GridPoint[];
  lastPathCalcAt: number;
  stuckTicks: number;
  lastStepX: number;
  lastStepY: number;
  targetType: 'monster' | 'player' | null;
  targetId: string | null;
  lastAttackTime: number;
  lastAttackAnimUntil: number;
  lastPotionTime: number;
  lastRegenTime: number;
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
    this.initMonsters();
  }

  async init(): Promise<void> {
    await this.configManager.init();
    const existingLogs = await getRecentEventLogsDoc(1);
    if (existingLogs.length === 0) {
      await insertEventLogDoc('system', '亞丁大陸兩萬里無縫串流伺服器初始化完成，冒險正式展開。');
    }
  }

  private initMonsters(): void {
    // Only pre-spawn fixed landmark Bosses; normal wilderness monsters spawn dynamically around active players
    const now = Date.now();
    for (const sp of FIXED_LANDMARK_SPAWNS) {
      const tpl = MONSTERS[sp.kind];
      const walkable = findNearestWalkable(sp.x, sp.y, 6) ?? { x: sp.x, y: sp.y };
      this.monsters.set(sp.id, {
        id: sp.id,
        kind: sp.kind,
        name: tpl.name,
        level: tpl.level,
        hp: tpl.maxHp,
        maxHp: tpl.maxHp,
        atk: tpl.atk,
        def: tpl.def,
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

  async joinPlayer(
    socket: GameSocket,
    ownerId: string,
    characterId: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const doc = await findCharacterById(characterId);
    if (!doc || doc.ownerId !== ownerId) {
      return { ok: false, error: '找不到該角色或無權限登入。' };
    }

    const existing = this.players.get(characterId);
    if (existing) {
      await this.persistPlayer(existing);
      existing.socket.emit('system:kicked', { reason: '您的帳號已在其他裝置登入。' });
      existing.socket.disconnect(true);
      this.socketToCharId.delete(existing.socket.id);
      this.players.delete(characterId);
    }

    const hotbar =
      Array.isArray(doc.hotbar) && doc.hotbar.length > 0 ? doc.hotbar : getDefaultHotbar(doc.classType);

    // Migrate legacy 64x64 coordinates (or unwalkable spots) cleanly to new Capital Center (10000, 10000)
    const isLegacyCoord = doc.posX < 500 || doc.posY < 500;
    const validPos = !isLegacyCoord && isWalkable(doc.posX, doc.posY);
    const startX = validPos ? doc.posX : SAFE_ZONE.spawnX;
    const startY = validPos ? doc.posY : SAFE_ZONE.spawnY;

    const player: RuntimePlayer = {
      socket,
      id: doc.id,
      ownerId: doc.ownerId,
      ownerEmail: doc.ownerEmail,
      name: doc.name,
      classType: doc.classType,
      level: doc.level,
      exp: doc.exp,
      hp: Math.max(1, doc.hp),
      maxHp: doc.maxHp,
      mp: Math.max(0, doc.mp),
      maxMp: doc.maxMp,
      atk: 10,
      def: 5,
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
      hotbar,
      inventory: Array.isArray(doc.inventory) ? doc.inventory : [],
      weaponEnchant: 0,
      path: [],
      lastPathCalcAt: 0,
      stuckTicks: 0,
      lastStepX: startX,
      lastStepY: startY,
      targetType: null,
      targetId: null,
      lastAttackTime: 0,
      lastAttackAnimUntil: 0,
      lastPotionTime: 0,
      lastRegenTime: Date.now(),
      skillCooldowns: {},
      buffs: {
        hasteUntil: 0,
        atkUpUntil: 0,
        defUpUntil: 0,
        stunUntil: 0,
        purpleUntil: 0,
      },
      dirty: !validPos,
    };

    this.recalcDerivedStats(player);
    this.players.set(player.id, player);
    this.socketToCharId.set(socket.id, player.id);

    // Ensure nearby wilderness has live monsters immediately on entry
    this.maintainDynamicSpawns(Date.now());

    socket.emit('world:init', {
      self: this.toPrivateState(player),
      inventory: player.inventory,
      players: this.getAoiPlayers(player),
      monsters: this.getAoiMonsters(player),
      npcs: WORLD_NPCS,
      groundItems: this.getAoiGroundItems(player),
      config: this.configManager.get(),
    });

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

  handleDisconnect(socketId: string): void {
    const charId = this.socketToCharId.get(socketId);
    if (!charId) return;
    this.socketToCharId.delete(socketId);

    const player = this.players.get(charId);
    if (!player) return;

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
    const cls = CLASSES[player.classType];
    let bonusAtk = 0;
    let bonusDef = 0;
    let bonusHp = 0;
    let bonusMp = 0;
    let weaponEnchant = 0;

    for (const item of player.inventory) {
      if (!item.isEquipped) continue;
      const tpl = getItemTemplate(item.itemTemplateId);
      if (!tpl) continue;
      if (tpl.atk) bonusAtk += tpl.atk;
      if (tpl.def) bonusDef += tpl.def;
      if (tpl.maxHpBonus) bonusHp += tpl.maxHpBonus;
      if (tpl.maxMpBonus) bonusMp += tpl.maxMpBonus;

      if (tpl.category === 'weapon') {
        bonusAtk += item.enchantLevel * 3;
        weaponEnchant = item.enchantLevel;
      } else if (tpl.category === 'armor' || tpl.category === 'helmet' || tpl.category === 'shield') {
        bonusDef += item.enchantLevel * 2;
      }
    }

    const now = Date.now();
    const rawAtk = cls.baseAtk + (player.level - 1) * cls.atkPerLevel + bonusAtk;
    const rawDef = cls.baseDef + (player.level - 1) * cls.defPerLevel + bonusDef;

    player.maxHp = cls.baseHp + (player.level - 1) * cls.hpPerLevel + bonusHp;
    player.maxMp = cls.baseMp + (player.level - 1) * cls.mpPerLevel + bonusMp;
    player.atk = player.buffs.atkUpUntil > now ? Math.round(rawAtk * 1.35) : rawAtk;
    player.def = player.buffs.defUpUntil > now ? rawDef + 12 : rawDef;
    player.attackRange = cls.attackRange;
    const hasteMult = player.buffs.hasteUntil > now ? 0.72 : 1;
    player.attackSpeedMs = Math.round(cls.attackSpeedMs * hasteMult);
    player.moveSpeed = cls.moveSpeed * (player.buffs.hasteUntil > now ? 1.32 : 1);
    player.weaponEnchant = weaponEnchant;

    player.hp = Math.min(player.hp, player.maxHp);
    player.mp = Math.min(player.mp, player.maxMp);
  }

  private async persistPlayer(player: RuntimePlayer): Promise<void> {
    player.dirty = false;
    try {
      await saveCharacterDoc({
        id: player.id,
        level: player.level,
        exp: player.exp,
        hp: Math.round(player.hp),
        maxHp: Math.round(player.maxHp),
        mp: Math.round(player.mp),
        maxMp: Math.round(player.maxMp),
        gold: Math.round(player.gold),
        alignment: Math.round(player.alignment),
        posX: Number(player.x.toFixed(2)),
        posY: Number(player.y.toFixed(2)),
        autoPotionEnabled: player.autoPotionEnabled,
        autoPotionThreshold: player.autoPotionThreshold,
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
    if (player.buffs.stunUntil > now) return;
    // Immediately interrupt any combat chase, attack swing animation, or stuck path
    player.targetType = null;
    player.targetId = null;
    player.lastAttackAnimUntil = 0;
    player.stuckTicks = 0;

    // Auto-unstuck if grazing an obstacle edge before computing new path
    if (!isWalkable(player.x, player.y)) {
      const safe = findNearestWalkable(player.x, player.y, 3);
      if (safe) {
        player.x = safe.x;
        player.y = safe.y;
      }
    }

    player.path = findPath(player.x, player.y, targetX, targetY);
    player.lastPathCalcAt = now;
    player.dirty = true;
  }

  handleAttackTarget(player: RuntimePlayer, targetType: 'monster' | 'player', targetId: string): void {
    if (player.isDead) return;
    if (targetType === 'player') {
      const targetPlayer = this.players.get(targetId);
      if (!targetPlayer || targetPlayer.id === player.id || targetPlayer.isDead) return;
      if (!player.pvpEnabled) {
        this.sendChatTo(player, 'system', '提示：請先開啟底部 HUD 的「PVP 模式」才能主動攻擊其他玩家。');
        return;
      }
      if (isInSafeZone(player.x, player.y) || isInSafeZone(targetPlayer.x, targetPlayer.y)) {
        this.sendChatTo(player, 'pvp', '新手村安全區內禁止任何 PVP 攻擊！');
        return;
      }
    } else {
      const mob = this.monsters.get(targetId);
      if (!mob || mob.isDead) return;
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
    if (player.buffs.stunUntil > now) {
      this.sendChatTo(player, 'system', '你正處於暈眩狀態，無法施放技能！');
      return;
    }

    const skill = SKILLS[payload.skillId];
    if (!skill || skill.classType !== player.classType) {
      this.sendChatTo(player, 'system', '無法施放非本職業技能。');
      return;
    }

    const readyAt = player.skillCooldowns[skill.id] ?? 0;
    if (readyAt > now) return;
    if (player.mp < skill.mpCost) {
      this.sendChatTo(player, 'system', `魔力不足！施放【${skill.name}】需要 ${skill.mpCost} MP。`);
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
      }
      this.recalcDerivedStats(player);
      this.emitCombatEvent({
        attackerType: 'player',
        attackerId: player.id,
        targetType: 'player',
        targetId: player.id,
        x: player.x,
        y: player.y,
        vfxType: vfx,
        text: skill.name,
        color: '#fbbf24',
      });
      this.sendChatTo(player, 'system', `施放【${skill.name}】成功！`);
      player.dirty = true;
      this.emitSelfStats(player);
      return;
    }

    if (skill.type === 'heal') {
      player.mp -= skill.mpCost;
      player.skillCooldowns[skill.id] = now + skill.cooldownMs;
      const healAmt = Math.round(player.maxHp * (skill.healPercent ?? 0.45));
      player.hp = Math.min(player.maxHp, player.hp + healAmt);
      this.emitCombatEvent({
        attackerType: 'player',
        attackerId: player.id,
        targetType: 'player',
        targetId: player.id,
        x: player.x,
        y: player.y,
        heal: healAmt,
        vfxType: 'heal',
        text: `+${healAmt}`,
        color: '#4ade80',
      });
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

    if ((!targetMob || targetMob.isDead) && (!targetPlayer || targetPlayer.isDead)) {
      let nearest: RuntimeMonster | undefined;
      let bestDist = skill.range + 0.8;
      for (const m of this.monsters.values()) {
        if (m.isDead) continue;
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
        this.emitCombatEvent({
          attackerType: 'player',
          attackerId: player.id,
          targetType: 'point',
          fromX: player.x,
          fromY: player.y,
          x: cx,
          y: cy,
          vfxType: 'fireball',
        });
        for (const m of this.monsters.values()) {
          if (m.isDead) continue;
          if (Math.hypot(m.x - cx, m.y - cy) <= radius) {
            this.applyDamageToMonster(player, m, skill.multiplier ?? 2.4, 'fireball', skill.stunMs);
          }
        }
      } else {
        let vfx: VfxType = 'slash';
        if (skill.id === 'knight_shock_stun') vfx = 'stun';
        else if (skill.id === 'elf_triple_arrow') vfx = 'triple_arrow';
        else if (skill.id === 'royal_true_target') vfx = 'true_target';
        this.applyDamageToMonster(player, targetMob, skill.multiplier ?? 2.0, vfx, skill.stunMs);
      }

      player.dirty = true;
      this.emitSelfStats(player);
      return;
    }

    if (targetPlayer && !targetPlayer.isDead && targetPlayer.id !== player.id) {
      if (!player.pvpEnabled || isInSafeZone(player.x, player.y) || isInSafeZone(targetPlayer.x, targetPlayer.y)) {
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
      let vfx: VfxType = 'slash';
      if (skill.id === 'knight_shock_stun') vfx = 'stun';
      else if (skill.id === 'elf_triple_arrow') vfx = 'triple_arrow';
      else if (skill.id === 'wizard_fireball') vfx = 'fireball';
      else if (skill.id === 'royal_true_target') vfx = 'true_target';
      this.applyDamageToPlayer(player, targetPlayer, skill.multiplier ?? 1.8, vfx, skill.stunMs);
      player.dirty = true;
      this.emitSelfStats(player);
      return;
    }

    this.sendChatTo(player, 'system', `範圍內沒有可攻擊的目標來施放【${skill.name}】。`);
  }

  handleUseItem(player: RuntimePlayer, payload: { inventoryItemId?: string; itemTemplateId?: string }): void {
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
        this.emitCombatEvent({
          attackerType: 'system',
          targetType: 'player',
          targetId: player.id,
          x: player.x,
          y: player.y,
          heal: healAmt,
          vfxType: 'heal',
          text: `+${healAmt}`,
          color: '#4ade80',
        });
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
        this.emitCombatEvent({
          attackerType: 'system',
          targetType: 'player',
          targetId: player.id,
          x: player.x,
          y: player.y,
          vfxType: 'buff_haste',
          text: '加速效果！',
          color: '#34d399',
        });
        this.sendChatTo(player, 'system', '喝下自我加速藥水，你的動作變得無比敏捷！');
        void this.persistPlayer(player);
        this.emitSelfStats(player);
        return;
      }
    }

    if (tpl.category === 'scroll_return') {
      player.inventory = consumeItemFromInventoryArray(player.inventory, item.id, 1);
      player.x = SAFE_ZONE.spawnX;
      player.y = SAFE_ZONE.spawnY;
      player.path = [];
      player.targetType = null;
      player.targetId = null;
      this.emitCombatEvent({
        attackerType: 'system',
        targetType: 'player',
        targetId: player.id,
        x: player.x,
        y: player.y,
        vfxType: 'return_scroll',
        text: '返回新手村',
        color: '#60a5fa',
      });
      this.sendChatTo(player, 'system', '使用了回家卷軸，已安全返回說話之島新手村。');
      void this.persistPlayer(player);
      this.emitSelfStats(player);
    }
  }

  handleEquipItem(player: RuntimePlayer, inventoryItemId: string): void {
    const item = player.inventory.find((i) => i.id === inventoryItemId);
    if (!item) return;
    const tpl = getItemTemplate(item.itemTemplateId);
    if (!tpl || !tpl.equipSlot) return;

    const shouldEquip = !item.isEquipped;
    player.inventory = player.inventory.map((it) => {
      if (it.id === item.id) {
        return { ...it, isEquipped: shouldEquip, equipSlot: shouldEquip ? tpl.equipSlot! : null };
      }
      if (shouldEquip && it.equipSlot === tpl.equipSlot) {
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
    const scroll = player.inventory.find((i) => i.id === scrollItemId);
    const target = player.inventory.find((i) => i.id === targetItemId);
    if (!scroll || !target) {
      this.sendChatTo(player, 'system', '找不到指定的卷軸或裝備。');
      return;
    }

    const scrollTpl = getItemTemplate(scroll.itemTemplateId);
    const targetTpl = getItemTemplate(target.itemTemplateId);
    if (!scrollTpl || !targetTpl) return;

    const isWeaponScroll = scrollTpl.category === 'scroll_weapon';
    const isArmorScroll = scrollTpl.category === 'scroll_armor';
    const isTargetWeapon = targetTpl.category === 'weapon';
    const isTargetArmor =
      targetTpl.category === 'armor' || targetTpl.category === 'helmet' || targetTpl.category === 'shield';

    if (isWeaponScroll && !isTargetWeapon) {
      this.sendChatTo(player, 'system', '對武器施法的卷軸只能強化武器！');
      return;
    }
    if (isArmorScroll && !isTargetArmor) {
      this.sendChatTo(player, 'system', '對盔甲施法的卷軸只能強化盔甲、頭盔或盾牌！');
      return;
    }
    if (!isWeaponScroll && !isArmorScroll) {
      this.sendChatTo(player, 'system', '所選道具不是強化卷軸。');
      return;
    }

    // Consume 1 scroll
    player.inventory = consumeItemFromInventoryArray(player.inventory, scroll.id, 1);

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
      const nextLevel = target.enchantLevel + 1;
      player.inventory = player.inventory.map((it) =>
        it.id === target.id ? { ...it, enchantLevel: nextLevel } : it,
      );
      this.recalcDerivedStats(player);
      void this.persistPlayer(player);

      this.emitCombatEvent({
        attackerType: 'system',
        targetType: 'player',
        targetId: player.id,
        x: player.x,
        y: player.y,
        vfxType: 'enchant_success',
        text: `+${nextLevel} ${targetTpl.name} 成功!`,
        color: '#facc15',
      });

      this.sendChatTo(
        player,
        'enchant',
        `[強化成功] 【+${nextLevel} ${targetTpl.name}】散發出耀眼藍金光芒！(成功率 ${chance}%)`,
      );

      void this.logEvent(
        'enchant',
        `玩家 ${player.name} 成功強化 +${nextLevel} ${targetTpl.name} (機率 ${chance}%)`,
        { characterId: player.id, item: targetTpl.name, enchantLevel: nextLevel, success: true },
      );

      if (nextLevel >= 7) {
        const msg = `[全服賀電] 冒險者【${player.name}】成功強化出【+${nextLevel} ${targetTpl.name}】！`;
        this.broadcastChat('enchant', msg);
        this.broadcastAnnouncement(msg, 'gold');
      }
    } else {
      const oldLevel = target.enchantLevel;
      // Remove item completely (clears equipped slot & prevents ghost stats)
      player.inventory = player.inventory.filter((it) => it.id !== target.id);
      this.recalcDerivedStats(player);
      void this.persistPlayer(player);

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
    }

    this.emitSelfStats(player);
  }

  handlePickup(player: RuntimePlayer, groundItemId: string): void {
    if (player.isDead) return;
    const gi = this.groundItems.get(groundItemId);
    if (!gi) return;

    const dist = Math.hypot(gi.x - player.x, gi.y - player.y);
    if (dist > 3.2) {
      player.path = findPath(player.x, player.y, gi.x, gi.y);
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

    const walkable = findNearestWalkable(dest.x, dest.y, 8);
    if (!walkable) {
      this.sendChatTo(player, 'system', '目標傳送陣暫時無法定位安全落點。');
      return;
    }

    player.gold -= dest.cost;
    player.x = walkable.x;
    player.y = walkable.y;
    player.path = [];
    player.targetType = null;
    player.targetId = null;
    player.dirty = true;

    const now = Date.now();
    this.maintainDynamicSpawns(now);
    void this.persistPlayer(player);
    this.emitSelfStats(player);

    this.emitCombatEvent({
      attackerType: 'system',
      targetType: 'player',
      targetId: player.id,
      x: player.x,
      y: player.y,
      vfxType: 'return_scroll',
      text: `傳送至 ${dest.name}`,
      color: '#e8c468',
    });

    player.socket.emit('world:tick', {
      serverTime: now,
      players: this.getAoiPlayers(player),
      monsters: this.getAoiMonsters(player),
      groundItems: this.getAoiGroundItems(player),
    });

    this.sendChatTo(
      player,
      'system',
      `[空間傳送] 支付 ${dest.cost.toLocaleString()} 金幣，已傳送至【${dest.name}】(${walkable.x}, ${walkable.y})。`,
    );
  }

  handleRespawn(player: RuntimePlayer): void {
    if (!player.isDead) return;
    player.isDead = false;
    player.x = SAFE_ZONE.spawnX;
    player.y = SAFE_ZONE.spawnY;
    player.hp = Math.round(player.maxHp * 0.7);
    player.mp = Math.round(player.maxMp * 0.6);
    player.path = [];
    player.targetType = null;
    player.targetId = null;
    void this.persistPlayer(player);
    this.emitSelfStats(player);
    this.sendChatTo(player, 'system', '你已在說話之島主城噴泉廣場復活。');
  }

  handleChat(player: RuntimePlayer, rawMessage: string): void {
    const message = rawMessage.trim().slice(0, 160);
    if (!message) return;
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
      // No players online: recycle all idle dynamic non-boss monsters after timeout
      for (const [id, mob] of this.monsters.entries()) {
        if (mob.isDynamicSpawn && !mob.isBoss && now - mob.lastPlayerNearAt > DYNAMIC_DESPAWN_MS) {
          this.monsters.delete(id);
        }
      }
      return;
    }

    // 1. Mark living proximity & despawn stale dynamic monsters > 30s away from all players
    for (const [id, mob] of this.monsters.entries()) {
      let nearAny = false;
      for (const p of onlinePlayers) {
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

    // 2. Maintain healthy monster density around each online player within radius 45
    const maxTotalDynamic = Math.min(240, onlinePlayers.length * 24 + 24);
    for (const player of onlinePlayers) {
      if (this.monsters.size >= maxTotalDynamic) break;

      let nearbyCount = 0;
      for (const mob of this.monsters.values()) {
        if (mob.isDead) continue;
        if (Math.hypot(mob.x - player.x, mob.y - player.y) <= DYNAMIC_SPAWN_RADIUS) {
          nearbyCount++;
        }
      }

      const targetDensity = isInSafeZone(player.x, player.y) ? 10 : 16;
      const needed = Math.min(4, targetDensity - nearbyCount);
      for (let i = 0; i < needed; i++) {
        // Attempt up to 8 random walkable samples at radius 14..42 outside Safe Zone
        for (let attempt = 0; attempt < 8; attempt++) {
          const ang = Math.random() * Math.PI * 2;
          const dist = isInSafeZone(player.x, player.y)
            ? 24 + Math.random() * 20
            : 12 + Math.random() * 30;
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
          if (isInSafeZone(sx, sy) || !isWalkable(sx, sy)) continue;

          const kind = pickMonsterKindForLocation(sx, sy, Math.random());
          this.spawnScaledWildMonster(kind, sx, sy, now);
          break;
        }
      }
    }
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
    }
    const spawnsMs = performance.now() - tSpawn0;

    const tPlayers0 = performance.now();
    for (const player of this.players.values()) {
      if (player.isDead) continue;

      this.recalcDerivedStats(player);

      // Auto-potion check with cooldown & alive guard
      if (
        player.autoPotionEnabled &&
        player.hp > 0 &&
        (player.hp / player.maxHp) * 100 <= player.autoPotionThreshold &&
        now - player.lastPotionTime >= POTION_COOLDOWN_MS
      ) {
        const pot =
          player.inventory.find((i) => i.itemTemplateId === 'pot_red') ??
          player.inventory.find((i) => i.itemTemplateId === 'pot_orange');
        if (pot) {
          this.handleUseItem(player, { inventoryItemId: pot.id });
        }
      }

      // Passive HP/MP Regeneration (3x faster in Safe Zone)
      if (now - player.lastRegenTime >= 1500) {
        player.lastRegenTime = now;
        const inSafe = isInSafeZone(player.x, player.y);
        const hpGain = inSafe ? Math.max(8, Math.round(player.maxHp * 0.06)) : 2;
        const mpGain = inSafe ? Math.max(5, Math.round(player.maxMp * 0.06)) : 2;
        if (player.hp < player.maxHp || player.mp < player.maxMp) {
          player.hp = Math.min(player.maxHp, player.hp + hpGain);
          player.mp = Math.min(player.maxMp, player.mp + mpGain);
          player.dirty = true;
          this.emitSelfStats(player);
        }
      }

      if (player.buffs.stunUntil > now) continue;

      if (player.targetType === 'monster' && player.targetId) {
        const mob = this.monsters.get(player.targetId);
        if (!mob || mob.isDead) {
          player.targetType = null;
          player.targetId = null;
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
            player.path = findPath(player.x, player.y, mob.x, mob.y);
          }
        }
      } else if (player.targetType === 'player' && player.targetId) {
        const targetP = this.players.get(player.targetId);
        if (
          !targetP ||
          targetP.isDead ||
          !player.pvpEnabled ||
          isInSafeZone(player.x, player.y) ||
          isInSafeZone(targetP.x, targetP.y)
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
            player.path = findPath(player.x, player.y, targetP.x, targetP.y);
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
          if (isWalkable(next.x, next.y)) {
            player.x = next.x;
            player.y = next.y;
          }
          player.path.shift();
        } else {
          const candX = player.x + (dx / dist) * step;
          const candY = player.y + (dy / dist) * step;
          if (isWalkable(candX, candY)) {
            player.x = candX;
            player.y = candY;
          } else if (isWalkable(candX, player.y)) {
            player.x = candX;
          } else if (isWalkable(player.x, candY)) {
            player.y = candY;
          } else {
            player.path.shift();
          }
        }

        // Obstacle-stuck Watchdog: if player advances < 0.01 tiles for > 2 ticks, auto-nudge to nearest walkable neighbor
        if (Math.hypot(player.x - prevX, player.y - prevY) < 0.01) {
          player.stuckTicks++;
          if (player.stuckTicks > 2) {
            const unstuck = findNearestWalkable(player.x, player.y, 2);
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

    // Update Monsters with strict >= 500ms A* pathfinding cooldown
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
            const msg = `[首領降臨] 區域首領【${mob.name}】已在深淵祭壇 (${mob.x}, ${mob.y}) 重新甦醒！`;
            this.broadcastChat('boss', msg);
            this.broadcastAnnouncement(msg, 'boss');
            void this.logEvent('boss', `區域 Boss ${mob.name} 已於 (${mob.x}, ${mob.y}) 重生`);
          }
        }
        continue;
      }

      if (mob.stunUntil > now) continue;

      let target = mob.targetPlayerId ? this.players.get(mob.targetPlayerId) : undefined;
      if (!target || target.isDead || isInSafeZone(target.x, target.y) || Math.hypot(target.x - mob.homeX, target.y - mob.homeY) > 18) {
        mob.targetPlayerId = null;
        mob.path = [];
        mob.pathFailCount = 0;
        target = undefined;
      }

      if (!target && this.tickCounter % 8 === 0) {
        let closest: RuntimePlayer | undefined;
        let closestDist = mob.kind === 'slime' ? 2.6 : tpl.aggroRange;
        for (const p of this.players.values()) {
          if (p.isDead || isInSafeZone(p.x, p.y)) continue;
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
          if (isWalkable(nx, ny) && !isInSafeZone(nx, ny)) {
            mob.facing = nx >= mob.x ? 1 : -1;
            mob.x = nx;
            mob.y = ny;
            mob.path = [];
            mob.pathFailCount = 0;
          } else {
            // Obstacle encountered: use throttled A* (>= 500ms cooldown) or axis slide; give up after 3 fails
            if (mob.path.length === 0 && now - mob.lastPathCalcAt >= 500) {
              mob.lastPathCalcAt = now;
              const p = findPath(mob.x, mob.y, target.x, target.y);
              if (p.length > 0 && !isInSafeZone(p[0].x, p[0].y)) {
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
                if (isWalkable(wp.x, wp.y) && !isInSafeZone(wp.x, wp.y)) {
                  mob.x = wp.x;
                  mob.y = wp.y;
                }
                mob.path.shift();
              } else {
                const wx = mob.x + (wdx / wdist) * step;
                const wy = mob.y + (wdy / wdist) * step;
                if (isWalkable(wx, wy) && !isInSafeZone(wx, wy)) {
                  mob.facing = wdx >= 0 ? 1 : -1;
                  mob.x = wx;
                  mob.y = wy;
                } else {
                  mob.path = [];
                }
              }
            } else if (isWalkable(nx, mob.y) && !isInSafeZone(nx, mob.y)) {
              mob.facing = nx >= mob.x ? 1 : -1;
              mob.x = nx;
            } else if (isWalkable(mob.x, ny) && !isInSafeZone(mob.x, ny)) {
              mob.y = ny;
            }
          }
        }
      } else {
        if (now >= mob.nextWanderTime) {
          mob.nextWanderTime = now + 3500 + Math.random() * 4000;
          const wx = Math.round(mob.homeX + (Math.random() * 6 - 3));
          const wy = Math.round(mob.homeY + (Math.random() * 6 - 3));
          if (isWalkable(wx, wy) && !isInSafeZone(wx, wy)) {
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
            if (isWalkable(nx, ny) && !isInSafeZone(nx, ny)) {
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

    // Strict Per-Player AOI Broadcast (radius 32 tiles) at 10 Hz
    const tBroadcast0 = performance.now();
    if (this.tickCounter % 2 === 0 && this.players.size > 0) {
      for (const player of this.players.values()) {
        player.socket.emit('world:tick', {
          serverTime: now,
          players: this.getAoiPlayers(player),
          monsters: this.getAoiMonsters(player),
          groundItems: this.getAoiGroundItems(player),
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

    this.emitCombatEvent({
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
    });

    if (mob.hp <= 0) {
      this.handleMonsterKilled(attacker, mob);
    }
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
    const expGain = Math.max(1, Math.round(tpl.expReward * mob.expMult * config.expRate));
    const alignGain = tpl.alignmentReward;

    killer.exp += expGain;
    killer.alignment = Math.min(ALIGNMENT_MAX, killer.alignment + alignGain);

    let leveledUp = false;
    while (killer.exp >= expForNextLevel(killer.level)) {
      killer.exp -= expForNextLevel(killer.level);
      killer.level += 1;
      leveledUp = true;
      this.recalcDerivedStats(killer);
      killer.hp = killer.maxHp;
      killer.mp = killer.maxMp;
    }

    if (leveledUp) {
      this.emitCombatEvent({
        attackerType: 'system',
        targetType: 'player',
        targetId: killer.id,
        x: killer.x,
        y: killer.y,
        vfxType: 'level_up',
        text: `LEVEL UP! Lv.${killer.level}`,
        color: '#fde047',
      });
      this.sendChatTo(killer, 'enchant', `[等級提升] 等級晉升至 Lv.${killer.level}，HP 與 MP 已完全恢復。`);
    }

    this.emitCombatEvent({
      attackerType: 'system',
      targetType: 'player',
      targetId: killer.id,
      x: killer.x,
      y: killer.y - 0.5,
      text: `+${expGain} EXP`,
      color: '#c4b5fd',
    });

    const goldAmt = Math.round(
      (tpl.goldMin + Math.random() * (tpl.goldMax - tpl.goldMin)) *
        mob.goldMult *
        Math.max(1, config.dropRate * 0.75),
    );
    this.spawnGroundItem('gold', '金幣', goldAmt, 0, mob.x, mob.y);

    const droppedNames: string[] = [`${goldAmt} 金幣`];
    for (const drop of tpl.drops) {
      const effectiveChance = Math.min(1, drop.chance * mob.dropMult * config.dropRate);
      if (Math.random() <= effectiveChance) {
        const itemTpl = getItemTemplate(drop.itemTemplateId);
        if (!itemTpl) continue;
        const minQ = drop.minQty ?? 1;
        const maxQ = drop.maxQty ?? 1;
        const qty = minQ + Math.floor(Math.random() * (maxQ - minQ + 1));
        this.spawnGroundItem(itemTpl.id, itemTpl.name, qty, 0, mob.x, mob.y);
        droppedNames.push(`${itemTpl.name}x${qty}`);
      }
    }

    this.sendChatTo(
      killer,
      'loot',
      `擊殺【${mob.name}】，獲得 ${expGain} 經驗值、正義值 +${alignGain}；掉落：${droppedNames.join('、')}。`,
    );

    if (mob.isBoss) {
      const msg = `[首領討伐] 英雄【${killer.name}】成功擊倒區域首領【${mob.name}】！戰利品：${droppedNames.join('、')}`;
      this.broadcastChat('boss', msg);
      this.broadcastAnnouncement(msg, 'boss');
      void this.logEvent('boss', `玩家 ${killer.name} 擊殺了 Boss ${mob.name}，掉落：${droppedNames.join('、')}`, {
        characterId: killer.id,
        bossId: mob.id,
      });
    }

    void this.persistPlayer(killer);
    this.emitSelfStats(killer);
    void this.pushAdminMetrics();
  }

  private applyMonsterAttack(mob: RuntimeMonster, target: RuntimePlayer): void {
    if (target.isDead || isInSafeZone(target.x, target.y)) return;
    const variance = 0.85 + Math.random() * 0.3;
    const damage = Math.max(2, Math.round((mob.atk - target.def * 0.65) * variance));
    target.hp = Math.max(0, target.hp - damage);

    this.emitCombatEvent({
      attackerType: 'monster',
      attackerId: mob.id,
      targetType: 'player',
      targetId: target.id,
      fromX: mob.x,
      fromY: mob.y,
      x: target.x,
      y: target.y,
      damage,
      vfxType: 'slash',
      text: `-${damage}`,
      color: '#fb7185',
    });

    if (target.hp <= 0) {
      target.isDead = true;
      target.path = [];
      target.targetType = null;
      target.targetId = null;
      mob.targetPlayerId = null;
      this.sendChatTo(target, 'pvp', `你被【${mob.name}】擊倒了！請點擊復活按鈕返回說話之島主城。`);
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
    if (victim.isDead || isInSafeZone(attacker.x, attacker.y) || isInSafeZone(victim.x, victim.y)) return;
    const now = Date.now();
    if (victim.alignment >= 0 && attacker.alignment >= 0) {
      attacker.buffs.purpleUntil = now + 20000;
    }

    const damage = Math.max(3, Math.round((attacker.atk * multiplier - victim.def * 0.6) * (0.9 + Math.random() * 0.2)));
    victim.hp = Math.max(0, victim.hp - damage);
    if (stunMs && stunMs > 0) victim.buffs.stunUntil = now + stunMs;

    this.emitCombatEvent({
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
    });

    if (victim.hp <= 0) {
      victim.isDead = true;
      victim.path = [];
      victim.targetType = null;
      victim.targetId = null;

      if (victim.alignment >= 0) {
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
      void this.persistPlayer(attacker);
      void this.persistPlayer(victim);
      this.emitSelfStats(attacker);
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
  ): Promise<{ ok: boolean; error?: string; x?: number; y?: number; id?: string }> {
    if (isInSafeZone(x, y)) {
      return { ok: false, error: '無法在說話之島主城安全區內召喚首領，請指定野外座標（例如 10036, 10000 或 10220, 10220）。' };
    }
    const clampedX = Math.max(WORLD_BORDER_MARGIN + 2, Math.min(MAP_WIDTH - WORLD_BORDER_MARGIN - 2, Math.round(x)));
    const clampedY = Math.max(WORLD_BORDER_MARGIN + 2, Math.min(MAP_HEIGHT - WORLD_BORDER_MARGIN - 2, Math.round(y)));
    const walkable = findNearestWalkable(clampedX, clampedY, 8);
    if (!walkable || isInSafeZone(walkable.x, walkable.y)) {
      return { ok: false, error: '該座標附近無可通行的野外地形，請換一組座標。' };
    }

    const now = Date.now();
    const tpl = MONSTERS.death_knight;
    const scale = getWildernessScaling(walkable.x, walkable.y);
    const maxHp = Math.round(tpl.maxHp * scale.hpMult);
    const id = `boss_dk_gm_${now.toString(36)}`;
    this.monsters.set(id, {
      id,
      kind: 'death_knight',
      name: scale.tier >= 2 ? `[${scale.tier}階] ${tpl.name}` : tpl.name,
      level: tpl.level + scale.levelBonus,
      hp: maxHp,
      maxHp,
      atk: Math.round(tpl.atk * scale.atkMult),
      def: tpl.def + scale.defBonus,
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

    const regionName = getRegionNameAt(walkable.x, walkable.y);
    const msg = `[首領警訊] 王國中樞於【${regionName}】(${walkable.x}, ${walkable.y}) 召喚了【死亡騎士 Boss】！全服勇士請速往討伐！`;
    this.broadcastAnnouncement(msg, 'boss');
    this.broadcastChat('boss', msg);
    await this.logEvent('boss', `GM 於 ${regionName} (${walkable.x}, ${walkable.y}) 召喚了死亡騎士 Boss`, {
      id,
      x: walkable.x,
      y: walkable.y,
    });
    void this.pushAdminMetrics();
    return { ok: true, x: walkable.x, y: walkable.y, id };
  }

  // ==================== Helpers & AOI Filters ====================

  private emitCombatEvent(evt: Omit<CombatEvent, 'id'>): void {
    const payload: CombatEvent = { id: crypto.randomUUID(), ...evt };
    for (const p of this.players.values()) {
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
      x: Number(player.x.toFixed(2)),
      y: Number(player.y.toFixed(2)),
      facing: player.facing,
      isMoving: player.path.length > 0,
      isAttacking: player.lastAttackAnimUntil > now,
      isDead: player.isDead,
      pvpEnabled: player.pvpEnabled,
      buffs: { ...player.buffs },
      weaponEnchant: player.weaponEnchant,
    };
  }

  private toPrivateState(player: RuntimePlayer): PlayerPrivateState {
    return {
      ...this.toPublicState(player),
      ownerId: player.ownerId,
      exp: player.exp,
      expToNext: expForNextLevel(player.level),
      gold: Math.round(player.gold),
      atk: player.atk,
      def: player.def,
      attackRange: player.attackRange,
      attackSpeedMs: player.attackSpeedMs,
      autoPotionEnabled: player.autoPotionEnabled,
      autoPotionThreshold: player.autoPotionThreshold,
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
      if (Math.abs(m.x - viewer.x) <= AOI_RADIUS + 2 && Math.abs(m.y - viewer.y) <= AOI_RADIUS + 2) {
        out.push(this.toMonsterState(m, now));
      }
    }
    return out;
  }

  private getAoiGroundItems(viewer: RuntimePlayer): GroundItemState[] {
    const out: GroundItemState[] = [];
    for (const gi of this.groundItems.values()) {
      if (Math.abs(gi.x - viewer.x) <= AOI_RADIUS && Math.abs(gi.y - viewer.y) <= AOI_RADIUS) {
        out.push(gi);
      }
    }
    return out;
  }
}
