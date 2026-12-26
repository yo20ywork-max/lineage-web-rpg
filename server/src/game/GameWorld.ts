import crypto from 'node:crypto';
import type { Namespace, Server, Socket } from 'socket.io';
import {
  ALIGNMENT_MAX,
  ALIGNMENT_MIN,
  CLASSES,
  expForNextLevel,
  getDefaultHotbar,
  getItemTemplate,
  getWorldMap,
  isInSafeZone,
  isWalkable,
  MONSTERS,
  POTION_COOLDOWN_MS,
  SAFE_ENCHANT_ARMOR,
  SAFE_ENCHANT_WEAPON,
  SAFE_ZONE,
  SKILLS,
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
  addItemToInventoryDb,
  consumeInventoryItemDb,
  deleteInventoryItemDb,
  findCharacterById,
  getCharacterInventory,
  getDatabaseMetrics,
  getRecentEventLogsDb,
  insertEventLogDb,
  listAllCharactersWithAccount,
  saveCharacterState,
  setAccountBan,
  updateInventoryItemEnchantDb,
  updateInventoryItemEquipDb,
} from '../db/repositories.js';
import { ConfigManager } from './ConfigManager.js';
import { findNearestWalkable, findPath, type GridPoint } from './Pathfinding.js';

export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

interface RuntimePlayer {
  socket: GameSocket;
  id: number;
  accountId: number;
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
  targetType: 'monster' | 'player' | null;
  targetId: string | number | null;
  lastAttackTime: number;
  lastAttackAnimUntil: number;
  lastPotionTime: number;
  lastRegenTime: number;
  skillCooldowns: Record<string, number>;
  buffs: ActiveBuffs;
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
  isDynamicSpawn: boolean; // GM spawned bosses don't endlessly respawn
  targetPlayerId: number | null;
  lastAttackTime: number;
  nextWanderTime: number;
  wanderTarget: GridPoint | null;
  stunUntil: number;
}

export class GameWorld {
  private io: Server<ClientToServerEvents, ServerToClientEvents>;
  private adminNs: Namespace<Record<string, never>, AdminServerToClientEvents>;
  public configManager: ConfigManager;

  private players = new Map<number, RuntimePlayer>();
  private socketToCharId = new Map<string, number>();
  private monsters = new Map<string, RuntimeMonster>();
  private groundItems = new Map<string, GroundItemState>();

  private startedAt = Date.now();
  private tickTimer: NodeJS.Timeout | null = null;
  private saveTimer: NodeJS.Timeout | null = null;
  private adminMetricsTimer: NodeJS.Timeout | null = null;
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

  private initMonsters(): void {
    const map = getWorldMap();
    for (const sp of map.monsterSpawns) {
      const tpl = MONSTERS[sp.kind];
      this.monsters.set(sp.id, {
        id: sp.id,
        kind: sp.kind,
        name: tpl.name,
        level: tpl.level,
        hp: tpl.maxHp,
        maxHp: tpl.maxHp,
        atk: tpl.atk,
        def: tpl.def,
        x: sp.x,
        y: sp.y,
        homeX: sp.x,
        homeY: sp.y,
        facing: 1,
        isBoss: tpl.isBoss,
        isDead: false,
        respawnAt: 0,
        isDynamicSpawn: false,
        targetPlayerId: null,
        lastAttackTime: 0,
        nextWanderTime: Date.now() + 2000 + Math.random() * 4000,
        wanderTarget: null,
        stunUntil: 0,
      });
    }
  }

  start(): void {
    this.tickTimer = setInterval(() => this.tick(), WORLD_TICK_MS);
    // Periodic auto-save every 5 seconds
    this.saveTimer = setInterval(() => this.saveAllPlayers(), 5000);
    // Push live metrics to GM dashboard every 2 seconds
    this.adminMetricsTimer = setInterval(() => {
      if (this.adminNs.sockets.size > 0) {
        this.adminNs.emit('admin:metrics', this.getAdminDashboardMetrics());
      }
    }, 2000);
  }

  stop(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.saveTimer) clearInterval(this.saveTimer);
    if (this.adminMetricsTimer) clearInterval(this.adminMetricsTimer);
    this.saveAllPlayers();
  }

  // ==================== Player Lifecycle ====================

  joinPlayer(socket: GameSocket, accountId: number, characterId: number): { ok: boolean; error?: string } {
    const row = findCharacterById(characterId);
    if (!row || row.account_id !== accountId) {
      return { ok: false, error: '找不到該角色或無權限登入。' };
    }

    // Kick any existing active session for this character
    const existing = this.players.get(characterId);
    if (existing) {
      this.persistPlayer(existing);
      existing.socket.emit('system:kicked', { reason: '您的帳號已在其他裝置登入。' });
      existing.socket.disconnect(true);
      this.socketToCharId.delete(existing.socket.id);
      this.players.delete(characterId);
    }

    const inventory = getCharacterInventory(row.id);
    let hotbar: HotbarSlot[];
    try {
      const parsed = JSON.parse(row.hotbar_json) as HotbarSlot[];
      hotbar = Array.isArray(parsed) && parsed.length > 0 ? parsed : getDefaultHotbar(row.class_type);
    } catch {
      hotbar = getDefaultHotbar(row.class_type);
    }

    const player: RuntimePlayer = {
      socket,
      id: row.id,
      accountId: row.account_id,
      name: row.name,
      classType: row.class_type,
      level: row.level,
      exp: row.exp,
      hp: Math.max(1, row.hp),
      maxHp: row.max_hp,
      mp: Math.max(0, row.mp),
      maxMp: row.max_mp,
      atk: 10,
      def: 5,
      attackRange: CLASSES[row.class_type].attackRange,
      attackSpeedMs: CLASSES[row.class_type].attackSpeedMs,
      moveSpeed: CLASSES[row.class_type].moveSpeed,
      gold: row.gold,
      alignment: row.alignment,
      x: isWalkable(row.pos_x, row.pos_y) ? row.pos_x : SAFE_ZONE.spawnX,
      y: isWalkable(row.pos_x, row.pos_y) ? row.pos_y : SAFE_ZONE.spawnY,
      facing: 1,
      isDead: row.hp <= 0,
      pvpEnabled: false,
      autoPotionEnabled: row.auto_potion_enabled === 1,
      autoPotionThreshold: row.auto_potion_threshold,
      hotbar,
      inventory,
      weaponEnchant: 0,
      path: [],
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
    };

    this.recalcDerivedStats(player);
    this.players.set(player.id, player);
    this.socketToCharId.set(socket.id, player.id);

    socket.emit('world:init', {
      self: this.toPrivateState(player),
      inventory: player.inventory,
      players: this.getPublicPlayers(),
      monsters: this.getPublicMonsters(),
      npcs: WORLD_NPCS,
      groundItems: Array.from(this.groundItems.values()),
      config: this.configManager.get(),
    });

    this.broadcastChat('system', `冒險者【${player.name}】(${CLASSES[player.classType].name} Lv.${player.level}) 降臨亞丁大陸！`);
    this.logEvent('login', `玩家 ${player.name} (Lv.${player.level} ${CLASSES[player.classType].name}) 進入遊戲`, {
      characterId: player.id,
      classType: player.classType,
    });
    this.pushAdminMetrics();
    return { ok: true };
  }

  handleDisconnect(socketId: string): void {
    const charId = this.socketToCharId.get(socketId);
    if (charId === undefined) return;
    this.socketToCharId.delete(socketId);

    const player = this.players.get(charId);
    if (!player) return;

    this.persistPlayer(player);
    this.players.delete(charId);
    this.broadcastChat('system', `冒險者【${player.name}】離開了亞丁大陸。`);
    this.logEvent('login', `玩家 ${player.name} 已離線`, { characterId: player.id });
    this.pushAdminMetrics();
  }

  getPlayerBySocket(socketId: string): RuntimePlayer | undefined {
    const charId = this.socketToCharId.get(socketId);
    if (charId === undefined) return undefined;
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

  private persistPlayer(player: RuntimePlayer): void {
    saveCharacterState({
      id: player.id,
      level: player.level,
      exp: player.exp,
      hp: Math.round(player.hp),
      maxHp: Math.round(player.maxHp),
      mp: Math.round(player.mp),
      maxMp: Math.round(player.maxMp),
      gold: Math.round(player.gold),
      alignment: Math.round(player.alignment),
      x: Number(player.x.toFixed(2)),
      y: Number(player.y.toFixed(2)),
      autoPotionEnabled: player.autoPotionEnabled,
      autoPotionThreshold: player.autoPotionThreshold,
      hotbar: player.hotbar,
    });
  }

  private saveAllPlayers(): void {
    for (const player of this.players.values()) {
      this.persistPlayer(player);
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
    if (player.buffs.stunUntil > Date.now()) return;
    player.targetType = null;
    player.targetId = null;
    const path = findPath(player.x, player.y, targetX, targetY);
    player.path = path;
  }

  handleAttackTarget(player: RuntimePlayer, targetType: 'monster' | 'player', targetId: string | number): void {
    if (player.isDead) return;
    if (targetType === 'player') {
      const targetPlayer = this.players.get(Number(targetId));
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
      const mob = this.monsters.get(String(targetId));
      if (!mob || mob.isDead) return;
    }

    player.targetType = targetType;
    player.targetId = targetId;
  }

  handleUseSkill(
    player: RuntimePlayer,
    payload: { skillId: string; targetType?: 'monster' | 'player'; targetId?: string | number; targetX?: number; targetY?: number },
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
    if (readyAt > now) {
      return;
    }
    if (player.mp < skill.mpCost) {
      this.sendChatTo(player, 'system', `魔力不足！施放【${skill.name}】需要 ${skill.mpCost} MP。`);
      return;
    }

    // Self Buff or Heal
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
      this.emitSelfStats(player);
      return;
    }

    // Resolve target for damage / aoe skills
    let targetMob: RuntimeMonster | undefined;
    let targetPlayer: RuntimePlayer | undefined;

    if (payload.targetType === 'monster' && payload.targetId) {
      targetMob = this.monsters.get(String(payload.targetId));
    } else if (payload.targetType === 'player' && payload.targetId) {
      targetPlayer = this.players.get(Number(payload.targetId));
    } else if (player.targetType === 'monster' && player.targetId) {
      targetMob = this.monsters.get(String(player.targetId));
    } else if (player.targetType === 'player' && player.targetId) {
      targetPlayer = this.players.get(Number(player.targetId));
    }

    // Auto-select nearest alive monster in range if none explicitly targeted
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
      this.emitSelfStats(player);
      return;
    }

    this.sendChatTo(player, 'system', `範圍內沒有可攻擊的目標來施放【${skill.name}】。`);
  }

  handleUseItem(player: RuntimePlayer, payload: { inventoryItemId?: number; itemTemplateId?: string }): void {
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
        // Cooldown guard against draining stack at 20 TPS
        if (now - player.lastPotionTime < POTION_COOLDOWN_MS) return;
        if (player.hp >= player.maxHp) return;
        player.lastPotionTime = now;

        this.consumeFromPlayer(player, item.id, 1);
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
        this.persistPlayer(player);
        this.emitSelfStats(player);
        return;
      }

      if (tpl.hasteDurationMs) {
        if (now - player.lastPotionTime < POTION_COOLDOWN_MS) return;
        player.lastPotionTime = now;
        this.consumeFromPlayer(player, item.id, 1);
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
        this.emitSelfStats(player);
        return;
      }
    }

    if (tpl.category === 'scroll_return') {
      this.consumeFromPlayer(player, item.id, 1);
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
      this.persistPlayer(player);
      this.emitSelfStats(player);
    }
  }

  handleEquipItem(player: RuntimePlayer, inventoryItemId: number): void {
    const item = player.inventory.find((i) => i.id === inventoryItemId);
    if (!item) return;
    const tpl = getItemTemplate(item.itemTemplateId);
    if (!tpl || !tpl.equipSlot) return;

    const shouldEquip = !item.isEquipped;
    updateInventoryItemEquipDb(player.id, item.id, shouldEquip, shouldEquip ? tpl.equipSlot : null);
    player.inventory = getCharacterInventory(player.id);
    this.recalcDerivedStats(player);
    this.persistPlayer(player);
    this.emitSelfStats(player);

    const enchStr = item.enchantLevel > 0 ? `+${item.enchantLevel} ` : '';
    this.sendChatTo(
      player,
      'system',
      shouldEquip ? `已裝備【${enchStr}${tpl.name}】。` : `已卸下【${enchStr}${tpl.name}】。`,
    );
  }

  handleEnchantItem(player: RuntimePlayer, scrollItemId: number, targetItemId: number): void {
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

    // Consume scroll first
    this.consumeFromPlayer(player, scroll.id, 1);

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
      updateInventoryItemEnchantDb(target.id, nextLevel);
      player.inventory = getCharacterInventory(player.id);
      this.recalcDerivedStats(player);
      this.persistPlayer(player);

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
        `✨ 強化成功！【+${nextLevel} ${targetTpl.name}】散發出耀眼藍金光芒！(成功率 ${chance}%)`,
      );

      this.logEvent(
        'enchant',
        `玩家 ${player.name} 成功強化 +${nextLevel} ${targetTpl.name} (機率 ${chance}%)`,
        { characterId: player.id, item: targetTpl.name, enchantLevel: nextLevel, success: true },
      );

      // Classic Lineage +7 server-wide golden broadcast!
      if (nextLevel >= 7) {
        const msg = `🔥 全服狂賀！冒險者【${player.name}】奇蹟般地強化出【+${nextLevel} ${targetTpl.name}】！`;
        this.broadcastChat('enchant', msg);
        this.broadcastAnnouncement(msg, 'gold');
      }
    } else {
      // Evaporation! Completely remove from DB and memory, clearing any equipped slot cleanly
      const oldLevel = target.enchantLevel;
      deleteInventoryItemDb(target.id);
      player.inventory = getCharacterInventory(player.id);
      this.recalcDerivedStats(player);
      this.persistPlayer(player);

      this.emitCombatEvent({
        attackerType: 'system',
        targetType: 'player',
        targetId: player.id,
        x: player.x,
        y: player.y,
        vfxType: 'enchant_fail',
        text: `💥 +${oldLevel} ${targetTpl.name} 蒸發碎裂!`,
        color: '#ef4444',
      });

      this.sendChatTo(
        player,
        'pvp',
        `💥 強化失敗！【+${oldLevel} ${targetTpl.name}】發出強烈紅光後蒸發碎裂了！(成功率 ${chance}%)`,
      );

      this.logEvent(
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
      // Walk towards ground item
      player.path = findPath(player.x, player.y, gi.x, gi.y);
      this.sendChatTo(player, 'system', '距離掉落物太遠，正在移動過去拾取...');
      return;
    }

    this.groundItems.delete(groundItemId);
    if (gi.itemTemplateId === 'gold') {
      player.gold += gi.quantity;
      this.persistPlayer(player);
      this.sendChatTo(player, 'loot', `拾取了 ${gi.quantity.toLocaleString()} 金幣。`);
    } else {
      addItemToInventoryDb(player.id, gi.itemTemplateId, gi.quantity, gi.enchantLevel, false);
      player.inventory = getCharacterInventory(player.id);
      const ench = gi.enchantLevel > 0 ? `+${gi.enchantLevel} ` : '';
      this.sendChatTo(player, 'loot', `獲得道具：【${ench}${gi.name}】x${gi.quantity}。`);
    }
    this.emitSelfStats(player);
    this.pushAdminMetrics();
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
    addItemToInventoryDb(player.id, itemTemplateId, actualQty, 0, false);
    player.inventory = getCharacterInventory(player.id);
    this.persistPlayer(player);
    this.emitSelfStats(player);
    this.sendChatTo(player, 'system', `向 ${npc.name} 購買了【${tpl.name}】x${actualQty}（花費 ${totalCost.toLocaleString()} 金幣）。`);
    this.pushAdminMetrics();
  }

  handleShopSell(player: RuntimePlayer, npcId: string, inventoryItemId: number, quantity: number): void {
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

    this.consumeFromPlayer(player, item.id, sellQty);
    player.gold += refund;
    this.persistPlayer(player);
    this.emitSelfStats(player);
    this.sendChatTo(player, 'system', `售出【${tpl.name}】x${sellQty}，獲得 ${refund.toLocaleString()} 金幣。`);
    this.pushAdminMetrics();
  }

  handleSetAutoPotion(player: RuntimePlayer, enabled: boolean, threshold: number): void {
    player.autoPotionEnabled = Boolean(enabled);
    player.autoPotionThreshold = Math.max(10, Math.min(95, Math.round(threshold)));
    this.persistPlayer(player);
    this.emitSelfStats(player);
  }

  handleSetHotbar(player: RuntimePlayer, hotbar: HotbarSlot[]): void {
    if (!Array.isArray(hotbar)) return;
    player.hotbar = hotbar.slice(0, 8);
    this.persistPlayer(player);
    this.emitSelfStats(player);
  }

  handleTogglePvp(player: RuntimePlayer, enabled: boolean): void {
    player.pvpEnabled = Boolean(enabled);
    this.sendChatTo(
      player,
      'pvp',
      player.pvpEnabled
        ? '⚔️ 已開啟野外 PVP 模式！主動擊殺白/藍名玩家將大幅扣除正義值並變為紅人。'
        : '🛡️ 已關閉 PVP 模式。',
    );
    this.emitSelfStats(player);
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
    this.persistPlayer(player);
    this.emitSelfStats(player);
    this.sendChatTo(player, 'system', '你已在說話之島新手村復活。');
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

  // ==================== Core 20 TPS Loop ====================

  private tick(): void {
    const now = Date.now();
    const dt = WORLD_TICK_MS / 1000;
    this.tickCounter++;

    // 1. Update Players
    for (const player of this.players.values()) {
      if (player.isDead) continue;

      this.recalcDerivedStats(player);

      // Auto-potion check (with cooldown + alive guard!)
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

      // Passive HP/MP Regeneration (3x faster in Safe Zone!)
      if (now - player.lastRegenTime >= 1500) {
        player.lastRegenTime = now;
        const inSafe = isInSafeZone(player.x, player.y);
        const hpGain = inSafe ? Math.max(8, Math.round(player.maxHp * 0.06)) : 2;
        const mpGain = inSafe ? Math.max(5, Math.round(player.maxMp * 0.06)) : 2;
        if (player.hp < player.maxHp || player.mp < player.maxMp) {
          player.hp = Math.min(player.maxHp, player.hp + hpGain);
          player.mp = Math.min(player.maxMp, player.mp + mpGain);
          this.emitSelfStats(player);
        }
      }

      if (player.buffs.stunUntil > now) {
        continue;
      }

      // Chasing target & Auto-attack
      if (player.targetType === 'monster' && player.targetId) {
        const mob = this.monsters.get(String(player.targetId));
        if (!mob || mob.isDead) {
          player.targetType = null;
          player.targetId = null;
        } else {
          const dist = Math.hypot(mob.x - player.x, mob.y - player.y);
          if (dist <= player.attackRange) {
            player.path = [];
            player.facing = mob.x >= player.x ? 1 : -1;
            if (now - player.lastAttackTime >= player.attackSpeedMs) {
              player.lastAttackTime = now;
              player.lastAttackAnimUntil = now + 280;
              const vfx: VfxType = player.classType === 'elf' ? 'arrow' : 'slash';
              this.applyDamageToMonster(player, mob, 1.0, vfx);
            }
          } else if (this.tickCounter % 6 === 0 || player.path.length === 0) {
            player.path = findPath(player.x, player.y, mob.x, mob.y);
          }
        }
      } else if (player.targetType === 'player' && player.targetId) {
        const targetP = this.players.get(Number(player.targetId));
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
            player.facing = targetP.x >= player.x ? 1 : -1;
            if (now - player.lastAttackTime >= player.attackSpeedMs) {
              player.lastAttackTime = now;
              player.lastAttackAnimUntil = now + 280;
              const vfx: VfxType = player.classType === 'elf' ? 'arrow' : 'slash';
              this.applyDamageToPlayer(player, targetP, 1.0, vfx);
            }
          } else if (this.tickCounter % 6 === 0 || player.path.length === 0) {
            player.path = findPath(player.x, player.y, targetP.x, targetP.y);
          }
        }
      }

      // Move along path
      if (player.path.length > 0) {
        const next = player.path[0];
        const dx = next.x - player.x;
        const dy = next.y - player.y;
        const dist = Math.hypot(dx, dy);
        const step = player.moveSpeed * dt;
        if (dx !== 0) player.facing = dx > 0 ? 1 : -1;
        if (dist <= step) {
          player.x = next.x;
          player.y = next.y;
          player.path.shift();
        } else {
          player.x += (dx / dist) * step;
          player.y += (dy / dist) * step;
        }
      }
    }

    // 2. Update Monsters
    for (const mob of this.monsters.values()) {
      const tpl = MONSTERS[mob.kind];
      if (mob.isDead) {
        if (!mob.isDynamicSpawn && mob.respawnAt > 0 && now >= mob.respawnAt) {
          mob.isDead = false;
          mob.hp = mob.maxHp;
          mob.x = mob.homeX;
          mob.y = mob.homeY;
          mob.targetPlayerId = null;
          if (mob.isBoss) {
            const msg = `💀 區域首領【${mob.name}】已在古魯丁遺跡 (${mob.x}, ${mob.y}) 重新降臨！`;
            this.broadcastChat('boss', msg);
            this.broadcastAnnouncement(msg, 'boss');
            this.logEvent('boss', `區域 Boss ${mob.name} 已於 (${mob.x}, ${mob.y}) 重生`);
          }
        }
        continue;
      }

      if (mob.stunUntil > now) continue;

      // Validate current target
      let target = mob.targetPlayerId ? this.players.get(mob.targetPlayerId) : undefined;
      if (!target || target.isDead || isInSafeZone(target.x, target.y) || Math.hypot(target.x - mob.homeX, target.y - mob.homeY) > 15) {
        mob.targetPlayerId = null;
        target = undefined;
      }

      // Acquire aggro on nearby non-safe-zone players (Boss & Orc/Skeleton aggressive; Slimes retaliate or short aggro)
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
          target = closest;
        }
      }

      if (target) {
        const dist = Math.hypot(target.x - mob.x, target.y - mob.y);
        if (dist <= tpl.attackRange) {
          mob.facing = target.x >= mob.x ? 1 : -1;
          if (now - mob.lastAttackTime >= tpl.attackSpeedMs) {
            mob.lastAttackTime = now;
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
          }
        }
      } else {
        // Gentle idle wandering near home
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

    // 3. Cleanup stale ground items (older than 3 minutes)
    if (this.tickCounter % 100 === 0) {
      for (const [id, gi] of this.groundItems.entries()) {
        if (now - gi.createdAt > 180000) {
          this.groundItems.delete(id);
        }
      }
    }

    // 4. Broadcast world tick at 10 Hz (every 2 ticks) to keep bandwidth light and silky smooth
    if (this.tickCounter % 2 === 0 && this.players.size > 0) {
      this.io.emit('world:tick', {
        serverTime: now,
        players: this.getPublicPlayers(),
        monsters: this.getPublicMonsters(),
        groundItems: Array.from(this.groundItems.values()),
      });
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
    if (stunMs && stunMs > 0) {
      mob.stunUntil = Date.now() + stunMs;
    }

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
      text: stunMs ? `-${damage} 暈眩!` : `-${damage}`,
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
      // Remove GM-spawned boss after death
      setTimeout(() => {
        this.monsters.delete(mob.id);
      }, 2000);
    }

    const config = this.configManager.get();
    const expGain = Math.max(1, Math.round(tpl.expReward * config.expRate));
    const alignGain = tpl.alignmentReward;

    killer.exp += expGain;
    killer.alignment = Math.min(ALIGNMENT_MAX, killer.alignment + alignGain);

    // Level up check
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
      this.sendChatTo(killer, 'enchant', `🎉 恭喜升級！目前等級提升至 Lv.${killer.level}，HP/MP 已完全恢復！`);
    }

    this.emitCombatEvent({
      attackerType: 'system',
      targetType: 'player',
      targetId: killer.id,
      x: killer.x,
      y: killer.y - 0.5,
      text: `+${expGain} EXP`,
      color: '#a78bfa',
    });

    // Gold drop (drop on ground near mob)
    const goldAmt = Math.round(
      (tpl.goldMin + Math.random() * (tpl.goldMax - tpl.goldMin)) * Math.max(1, config.dropRate * 0.75),
    );
    this.spawnGroundItem('gold', '金幣', goldAmt, 0, mob.x, mob.y);

    // Item drops multiplied by dropRate
    const droppedNames: string[] = [`${goldAmt} 金幣`];
    for (const drop of tpl.drops) {
      const effectiveChance = Math.min(1, drop.chance * config.dropRate);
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
      const msg = `👑 英雄【${killer.name}】成功討伐了區域首領【${mob.name}】！戰利品：${droppedNames.join('、')}`;
      this.broadcastChat('boss', msg);
      this.broadcastAnnouncement(msg, 'boss');
      this.logEvent('boss', `玩家 ${killer.name} 擊殺了 Boss ${mob.name}，掉落：${droppedNames.join('、')}`, {
        characterId: killer.id,
        bossId: mob.id,
      });
    }

    this.persistPlayer(killer);
    this.emitSelfStats(killer);
    this.pushAdminMetrics();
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
      this.sendChatTo(target, 'pvp', `你被【${mob.name}】擊倒了！請點擊復活按鈕返回新手村。`);
      this.persistPlayer(target);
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
    // Mark attacker purple if attacking lawful/neutral player
    if (victim.alignment >= 0 && attacker.alignment >= 0) {
      attacker.buffs.purpleUntil = now + 20000;
    }

    const damage = Math.max(3, Math.round((attacker.atk * multiplier - victim.def * 0.6) * (0.9 + Math.random() * 0.2)));
    victim.hp = Math.max(0, victim.hp - damage);
    if (stunMs && stunMs > 0) {
      victim.buffs.stunUntil = now + stunMs;
    }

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
      text: stunMs ? `-${damage} 暈眩!` : `-${damage}`,
      color: '#ef4444',
    });

    if (victim.hp <= 0) {
      victim.isDead = true;
      victim.path = [];
      victim.targetType = null;
      victim.targetId = null;

      if (victim.alignment >= 0) {
        // Deduct alignment heavily -> Red player (Chaotic)
        attacker.alignment = Math.max(ALIGNMENT_MIN, Math.min(-1000, attacker.alignment - 2500));
        const msg = `⚔️【${attacker.name}】在古魯丁野外擊殺了【${victim.name}】，正義值驟降並成為紅人！`;
        this.broadcastChat('pvp', msg);
        this.logEvent('pvp', `${attacker.name} 擊殺了 ${victim.name}，正義值變為 ${attacker.alignment}`);
      } else {
        // Killing a red player rewards alignment
        attacker.alignment = Math.min(ALIGNMENT_MAX, attacker.alignment + 500);
        const msg = `🛡️【${attacker.name}】懲戒了邪惡紅人【${victim.name}】！`;
        this.broadcastChat('pvp', msg);
        this.logEvent('pvp', `${attacker.name} 擊殺了紅人 ${victim.name}`);
      }
      this.persistPlayer(attacker);
      this.persistPlayer(victim);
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
    const x = Number((baseX + offsetX).toFixed(2));
    const y = Number((baseY + offsetY).toFixed(2));
    const id = `gi_${crypto.randomUUID().slice(0, 8)}`;
    this.groundItems.set(id, {
      id,
      itemTemplateId,
      name,
      quantity,
      enchantLevel,
      x,
      y,
      createdAt: Date.now(),
    });
  }

  private consumeFromPlayer(player: RuntimePlayer, inventoryItemId: number, amount = 1): void {
    consumeInventoryItemDb(inventoryItemId, amount);
    player.inventory = getCharacterInventory(player.id);
  }

  // ==================== GM Real-Time Interventions ====================

  getAdminDashboardMetrics(): AdminDashboardMetrics {
    const dbStats = getDatabaseMetrics();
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
      totalAccounts: dbStats.totalAccounts,
      totalCharacters: dbStats.totalCharacters,
      totalGoldInCirculation: dbStats.totalGoldInCirculation,
      uptimeSeconds: Math.floor((now - this.startedAt) / 1000),
      tickRate: WORLD_TICK_RATE,
      aliveMonsters,
      bossStatus,
      config: this.configManager.get(),
      recentLogs: getRecentEventLogsDb(40),
    };
  }

  getAdminPlayersList(): AdminPlayerSummary[] {
    const rows = listAllCharactersWithAccount();
    return rows.map((row) => {
      const live = this.players.get(row.id);
      const inventory = live ? live.inventory : getCharacterInventory(row.id);
      return {
        id: row.id,
        accountId: row.account_id,
        username: row.username,
        accountRole: row.account_role,
        isBanned: row.is_banned === 1,
        banReason: row.ban_reason,
        name: row.name,
        classType: row.class_type,
        level: live ? live.level : row.level,
        exp: live ? live.exp : row.exp,
        hp: live ? Math.round(live.hp) : row.hp,
        maxHp: live ? Math.round(live.maxHp) : row.max_hp,
        mp: live ? Math.round(live.mp) : row.mp,
        maxMp: live ? Math.round(live.maxMp) : row.max_mp,
        gold: live ? Math.round(live.gold) : row.gold,
        alignment: live ? Math.round(live.alignment) : row.alignment,
        x: live ? Number(live.x.toFixed(1)) : Number(row.pos_x.toFixed(1)),
        y: live ? Number(live.y.toFixed(1)) : Number(row.pos_y.toFixed(1)),
        online: Boolean(live),
        inventory,
      };
    });
  }

  adminModifyPlayer(
    charId: number,
    patch: { level?: number; gold?: number; hp?: number; mp?: number; alignment?: number },
  ): { ok: boolean; error?: string } {
    const row = findCharacterById(charId);
    if (!row) return { ok: false, error: '找不到指定角色。' };

    const live = this.players.get(charId);
    const changes: string[] = [];

    if (live) {
      // Update live memory FIRST, then persist to SQLite to guarantee consistency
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
      this.persistPlayer(live);
      this.emitSelfStats(live);
      this.sendChatTo(live, 'gm', `🛠️ GM 調整了你的角色屬性：${changes.join('、')}。`);
    } else {
      const nextLevel = patch.level !== undefined ? Math.max(1, Math.min(99, Math.round(patch.level))) : row.level;
      const cls = CLASSES[row.class_type];
      const inv = getCharacterInventory(charId);
      let bonusHp = 0;
      let bonusMp = 0;
      for (const item of inv) {
        if (!item.isEquipped) continue;
        const tpl = getItemTemplate(item.itemTemplateId);
        if (tpl?.maxHpBonus) bonusHp += tpl.maxHpBonus;
        if (tpl?.maxMpBonus) bonusMp += tpl.maxMpBonus;
      }
      const nextMaxHp = cls.baseHp + (nextLevel - 1) * cls.hpPerLevel + bonusHp;
      const nextMaxMp = cls.baseMp + (nextLevel - 1) * cls.mpPerLevel + bonusMp;
      const nextGold = patch.gold !== undefined ? Math.max(0, Math.round(patch.gold)) : row.gold;
      const nextAlign =
        patch.alignment !== undefined
          ? Math.max(ALIGNMENT_MIN, Math.min(ALIGNMENT_MAX, Math.round(patch.alignment)))
          : row.alignment;
      const nextHp =
        patch.hp !== undefined ? Math.max(1, Math.min(nextMaxHp, Math.round(patch.hp))) : Math.min(row.hp, nextMaxHp);
      const nextMp =
        patch.mp !== undefined ? Math.max(0, Math.min(nextMaxMp, Math.round(patch.mp))) : Math.min(row.mp, nextMaxMp);

      let hotbar: HotbarSlot[];
      try {
        hotbar = JSON.parse(row.hotbar_json) as HotbarSlot[];
      } catch {
        hotbar = getDefaultHotbar(row.class_type);
      }

      saveCharacterState({
        id: row.id,
        level: nextLevel,
        exp: row.exp,
        hp: nextHp,
        maxHp: nextMaxHp,
        mp: nextMp,
        maxMp: nextMaxMp,
        gold: nextGold,
        alignment: nextAlign,
        x: row.pos_x,
        y: row.pos_y,
        autoPotionEnabled: row.auto_potion_enabled === 1,
        autoPotionThreshold: row.auto_potion_threshold,
        hotbar,
      });
      changes.push(`Lv.${nextLevel} / 金幣 ${nextGold.toLocaleString()} / 正義 ${nextAlign}`);
    }

    this.logEvent('gm', `GM 修改了玩家【${row.name}】數值：${changes.join('、')}`, { characterId: charId });
    this.pushAdminMetrics();
    return { ok: true };
  }

  adminGrantItem(
    charId: number,
    itemTemplateId: string,
    quantity = 1,
    enchantLevel = 0,
  ): { ok: boolean; error?: string } {
    const row = findCharacterById(charId);
    if (!row) return { ok: false, error: '找不到指定角色。' };
    const tpl = getItemTemplate(itemTemplateId);
    if (!tpl) return { ok: false, error: '無效的道具模板 ID。' };

    const qty = Math.max(1, Math.min(99, Math.floor(quantity)));
    const ench = tpl.stackable ? 0 : Math.max(0, Math.min(12, Math.floor(enchantLevel)));

    if (tpl.stackable) {
      addItemToInventoryDb(charId, itemTemplateId, qty, 0, false);
    } else {
      for (let i = 0; i < qty; i++) {
        addItemToInventoryDb(charId, itemTemplateId, 1, ench, false);
      }
    }

    // Sync live in-memory inventory immediately so 5s save never desyncs & player can enchant right away
    const live = this.players.get(charId);
    if (live) {
      live.inventory = getCharacterInventory(charId);
      this.emitSelfStats(live);
      live.socket.emit('gm:itemReceived', {
        itemTemplateId,
        itemName: tpl.name,
        quantity: qty,
        enchantLevel: ench,
      });
      const enchStr = ench > 0 ? `+${ench} ` : '';
      this.sendChatTo(live, 'gm', `🎁 收到 GM 派發的獎勵道具：【${enchStr}${tpl.name}】x${qty}（已直接放入背包）！`);
    }

    const enchStr = ench > 0 ? `+${ench} ` : '';
    this.logEvent('gm', `GM 向玩家【${row.name}】發送道具：【${enchStr}${tpl.name}】x${qty}`, {
      characterId: charId,
      itemTemplateId,
      quantity: qty,
      enchantLevel: ench,
    });
    this.pushAdminMetrics();
    return { ok: true };
  }

  adminKickPlayer(charId: number, reason = '已被 GM 強制請離伺服器。'): { ok: boolean; error?: string } {
    const live = this.players.get(charId);
    if (!live) return { ok: false, error: '該玩家目前不在線上。' };

    this.persistPlayer(live);
    live.socket.emit('system:kicked', { reason });
    live.socket.disconnect(true);
    this.socketToCharId.delete(live.socket.id);
    this.players.delete(charId);

    this.logEvent('gm', `GM 將玩家【${live.name}】踢下線（原因：${reason}）`, { characterId: charId });
    this.pushAdminMetrics();
    return { ok: true };
  }

  adminBanAccount(accountId: number, isBanned: boolean, reason?: string): { ok: boolean } {
    setAccountBan(accountId, isBanned, reason ?? null);
    if (isBanned) {
      for (const player of Array.from(this.players.values())) {
        if (player.accountId === accountId) {
          this.adminKickPlayer(player.id, `帳號已被封鎖：${reason || '違反遊戲規章'}`);
        }
      }
    }
    this.logEvent('gm', `GM ${isBanned ? '封鎖' : '解除封鎖'}了帳號 #${accountId}${reason ? `（${reason}）` : ''}`);
    this.pushAdminMetrics();
    return { ok: true };
  }

  adminUpdateConfig(patch: Partial<ServerConfig>): ServerConfig {
    const updated = this.configManager.update(patch);
    this.io.emit('config:updated', updated);
    this.broadcastChat(
      'gm',
      `⚙️ 全服數值已熱更新：經驗倍率 ${updated.expRate}x、掉寶倍率 ${updated.dropRate}x、過安定衝裝率 ${updated.enchantBaseSuccessRate}%！`,
    );
    this.logEvent(
      'gm',
      `GM 熱更新全服參數：EXP ${updated.expRate}x / DROP ${updated.dropRate}x / ENCHANT ${updated.enchantBaseSuccessRate}%`,
    );
    this.pushAdminMetrics();
    return updated;
  }

  adminSendAnnouncement(message: string): void {
    const clean = message.trim().slice(0, 200);
    if (!clean) return;
    this.broadcastAnnouncement(`📢 [GM 全服公告] ${clean}`, 'gm');
    this.broadcastChat('gm', `📢 [GM 全服公告] ${clean}`);
    this.logEvent('gm', `GM 發送全服公告：${clean}`);
  }

  adminSpawnDeathKnight(x: number, y: number): { ok: boolean; error?: string; x?: number; y?: number; id?: string } {
    if (isInSafeZone(x, y)) {
      return { ok: false, error: '無法在新手村安全區內召喚 Boss，請指定古魯丁野外座標（例如 X: 30, Y: 17）。' };
    }
    const walkable = findNearestWalkable(x, y, 5);
    if (!walkable || isInSafeZone(walkable.x, walkable.y)) {
      return { ok: false, error: '該座標附近無可通行的野外地形，請換一組座標。' };
    }

    const tpl = MONSTERS.death_knight;
    const id = `boss_dk_gm_${Date.now().toString(36)}`;
    this.monsters.set(id, {
      id,
      kind: 'death_knight',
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
      isBoss: true,
      isDead: false,
      respawnAt: 0,
      isDynamicSpawn: true,
      targetPlayerId: null,
      lastAttackTime: 0,
      nextWanderTime: Date.now() + 2500,
      wanderTarget: null,
      stunUntil: 0,
    });

    const msg = `🔥 警訊！GM 已於古魯丁野外 (${walkable.x}, ${walkable.y}) 召喚了【死亡騎士 Boss】！全服勇士請前往討伐！`;
    this.broadcastAnnouncement(msg, 'boss');
    this.broadcastChat('boss', msg);
    this.logEvent('boss', `GM 於 (${walkable.x}, ${walkable.y}) 召喚了死亡騎士 Boss`, { id, x: walkable.x, y: walkable.y });
    this.pushAdminMetrics();
    return { ok: true, x: walkable.x, y: walkable.y, id };
  }

  // ==================== Helpers ====================

  private emitCombatEvent(evt: Omit<CombatEvent, 'id'>): void {
    this.io.emit('combat:event', {
      id: crypto.randomUUID(),
      ...evt,
    });
  }

  private broadcastChat(channel: ChatChannel, message: string): void {
    const payload: ChatMessage = {
      id: crypto.randomUUID(),
      channel,
      message,
      timestamp: Date.now(),
    };
    this.io.emit('chat:message', payload);
  }

  private sendChatTo(player: RuntimePlayer, channel: ChatChannel, message: string): void {
    player.socket.emit('chat:message', {
      id: crypto.randomUUID(),
      channel,
      message,
      timestamp: Date.now(),
    });
  }

  private broadcastAnnouncement(message: string, level: AnnouncementEvent['level']): void {
    this.io.emit('system:announcement', {
      id: crypto.randomUUID(),
      message,
      level,
      timestamp: Date.now(),
    });
  }

  private logEvent(
    category: EventLogEntry['category'],
    message: string,
    metadata?: Record<string, unknown>,
  ): void {
    const entry = insertEventLogDb(category, message, metadata);
    this.adminNs.emit('admin:eventLog', entry);
  }

  private pushAdminMetrics(): void {
    if (this.adminNs.sockets.size > 0) {
      this.adminNs.emit('admin:metrics', this.getAdminDashboardMetrics());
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
      accountId: player.accountId,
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

  private getPublicPlayers(): PlayerPublicState[] {
    return Array.from(this.players.values()).map((p) => this.toPublicState(p));
  }

  private getPublicMonsters(): MonsterState[] {
    return Array.from(this.monsters.values()).map((m) => ({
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
      stunUntil: m.stunUntil,
      targetPlayerId: m.targetPlayerId,
    }));
  }
}
