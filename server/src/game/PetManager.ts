import { randomUUID } from 'node:crypto';
import {
  expForNextLevel,
  PET_TEMPLATES,
  type MapId,
  type MonsterKind,
  type PetCommand,
  type PetDoc,
  type PetKind,
  type PetState,
} from '@lineage/shared';
import { deletePetDoc, listPetsByOwnerDoc, savePetDoc } from '../db/phase3Repo.js';
import { isWalkableFast } from './Pathfinding.js';
import type { SocialHost, SocialPlayerRef } from './SocialTypes.js';

export interface PetHostPlayer extends SocialPlayerRef {
  mapId: MapId;
  targetType: 'monster' | 'player' | null;
  targetId: string | null;
}

export interface PetTargetMonster {
  id: string;
  kind: MonsterKind;
  name: string;
  hp: number;
  maxHp: number;
  mapId: MapId;
  x: number;
  y: number;
  isDead: boolean;
  targetPlayerId: string | null;
}

export interface PetHost extends SocialHost {
  getOnlinePetPlayer(charId: string): PetHostPlayer | undefined;
  getMonsterById(monsterId: string): PetTargetMonster | undefined;
  damageMonsterFromPet(pet: PetState, monster: PetTargetMonster, dmg: number): void;
  consumeInventoryItem(player: SocialPlayerRef, itemTemplateId: string, preferredId?: string): boolean;
  removeTamedMonster(monsterId: string): void;
}

interface ActivePet extends PetState {
  lastAttackAt: number;
  lastSavedAt: number;
}

export class PetManager {
  private activePets = new Map<string, ActivePet>(); // petId -> ActivePet

  constructor(private host: PetHost) {}

  async loadPlayerPets(player: PetHostPlayer): Promise<void> {
    const docs = await listPetsByOwnerDoc(player.id);
    for (const d of docs.slice(0, 2)) {
      if (this.activePets.has(d.id)) continue;
      this.activePets.set(d.id, {
        id: d.id,
        ownerCharId: player.id,
        ownerName: player.name,
        kind: d.kind,
        name: d.name,
        level: d.level,
        exp: d.exp,
        expToNext: expForNextLevel(d.level),
        hp: Math.max(1, d.hp),
        maxHp: d.maxHp,
        atk: d.atk,
        def: d.def,
        mapId: player.mapId,
        x: player.x + (Math.random() - 0.5) * 1.6,
        y: player.y + (Math.random() - 0.5) * 1.6,
        facing: 0,
        command: 'follow',
        isSummon: false,
        isDead: false,
        isAttacking: false,
        lastAttackAt: 0,
        lastSavedAt: Date.now(),
      });
    }
    this.emitOwnerPets(player);
  }

  unloadPlayerPets(charId: string): void {
    for (const [id, pet] of this.activePets.entries()) {
      if (pet.ownerCharId === charId) {
        if (!pet.isSummon) {
          void this.persistPet(pet);
        }
        this.activePets.delete(id);
      }
    }
  }

  relocateOwnerPets(ownerCharId: string, mapId: MapId, x: number, y: number): void {
    for (const pet of this.activePets.values()) {
      if (pet.ownerCharId !== ownerCharId) continue;
      pet.mapId = mapId;
      pet.x = x + (Math.random() - 0.5) * 1.5;
      pet.y = y + (Math.random() - 0.5) * 1.5;
    }
  }

  getPetsForOwner(ownerCharId: string): PetState[] {
    return Array.from(this.activePets.values())
      .filter((p) => p.ownerCharId === ownerCharId)
      .map((p) => this.toPublic(p));
  }

  getPetsInAoi(mapId: MapId, cx: number, cy: number, radius = 32): PetState[] {
    const out: PetState[] = [];
    for (const p of this.activePets.values()) {
      if (p.mapId !== mapId) continue;
      if (Math.hypot(p.x - cx, p.y - cy) <= radius) {
        out.push(this.toPublic(p));
      }
    }
    return out;
  }

  emitOwnerPets(player: SocialPlayerRef): void {
    player.socket.emit('pet:list', { pets: this.getPetsForOwner(player.id) });
  }

  async tameMonster(
    player: PetHostPlayer,
    monster: PetTargetMonster,
    petKind: 'wolf' | 'doberman' | 'bear',
    whistleItemId?: string,
  ): Promise<void> {
    const ownedTamed = Array.from(this.activePets.values()).filter((p) => p.ownerCharId === player.id && !p.isSummon);
    if (ownedTamed.length >= 2) {
      this.host.sendChat(player, 'system', '最多同時攜帶 2 隻馴服寵物，請先解散既有寵物。');
      return;
    }
    if (monster.isDead || monster.mapId !== player.mapId) {
      this.host.sendChat(player, 'system', '目標怪物無效。');
      return;
    }
    if (Math.hypot(player.x - monster.x, player.y - monster.y) > 5.5) {
      this.host.sendChat(player, 'system', '請靠近野獸（5 格內）再吹響馴獸哨子。');
      return;
    }
    if (monster.hp / Math.max(1, monster.maxHp) > 0.65) {
      this.host.sendChat(player, 'system', `請先將「${monster.name}」的生命值削弱至 65% 以下再進行馴服！`);
      return;
    }
    if (!this.host.consumeInventoryItem(player, 'item_pet_whistle', whistleItemId)) {
      this.host.sendChat(player, 'system', '背包中沒有「馴獸哨子」，請向雜貨商潘朵拉購買。');
      return;
    }

    const successChance = 0.65 + (1 - monster.hp / Math.max(1, monster.maxHp)) * 0.3;
    if (Math.random() > successChance) {
      this.host.sendChat(player, 'system', `馴服「${monster.name}」失敗！野獸掙脫了哨音，請再試一次。`);
      await this.host.persistAndSync(player);
      return;
    }

    const tpl = PET_TEMPLATES[petKind];
    const petId = `pet_${randomUUID().slice(0, 10)}`;
    const nowIso = new Date().toISOString();
    const petDoc: PetDoc = {
      id: petId,
      ownerCharId: player.id,
      kind: petKind,
      name: `${tpl.name}`,
      level: 1,
      exp: 0,
      hp: tpl.baseHp,
      maxHp: tpl.baseHp,
      atk: tpl.baseAtk,
      def: tpl.baseDef,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await savePetDoc(petDoc);
    this.host.removeTamedMonster(monster.id);

    this.activePets.set(petId, {
      ...petDoc,
      ownerName: player.name,
      expToNext: expForNextLevel(1),
      mapId: player.mapId,
      x: monster.x,
      y: monster.y,
      facing: 0,
      command: 'follow',
      isSummon: false,
      isDead: false,
      isAttacking: false,
      lastAttackAt: 0,
      lastSavedAt: Date.now(),
    });

    this.host.sendChat(player, 'loot', `馴服成功！「${tpl.name}」已成為您的忠誠戰寵，將隨行並肩作戰！`);
    await this.host.persistAndSync(player);
    this.emitOwnerPets(player);
  }

  summonCreature(player: PetHostPlayer, kind: 'summon_skeleton' | 'summon_fatty'): void {
    // Replace existing summon of this owner
    for (const [id, p] of this.activePets.entries()) {
      if (p.ownerCharId === player.id && p.isSummon) {
        this.activePets.delete(id);
      }
    }
    const tpl = PET_TEMPLATES[kind];
    const lvl = Math.max(1, Math.floor(player.level * 0.8));
    const maxHp = tpl.baseHp + (lvl - 1) * tpl.hpPerLevel;
    const atk = tpl.baseAtk + (lvl - 1) * tpl.atkPerLevel;
    const id = `sum_${randomUUID().slice(0, 10)}`;

    this.activePets.set(id, {
      id,
      ownerCharId: player.id,
      ownerName: player.name,
      kind,
      name: `${tpl.name}`,
      level: lvl,
      exp: 0,
      expToNext: expForNextLevel(lvl),
      hp: maxHp,
      maxHp,
      atk,
      def: tpl.baseDef,
      mapId: player.mapId,
      x: player.x + 1.1,
      y: player.y + 0.6,
      facing: 0,
      command: 'attack',
      isSummon: true,
      expiresAt: Date.now() + 10 * 60 * 1000,
      isDead: false,
      isAttacking: false,
      lastAttackAt: 0,
      lastSavedAt: Date.now(),
    });
    this.host.sendChat(player, 'system', `已召喚 Lv.${lvl}「${tpl.name}」為您效命（持續 10 分鐘）！`);
    this.emitOwnerPets(player);
  }

  setCommand(player: PetHostPlayer, command: PetCommand, petId?: string): void {
    let changed = 0;
    for (const p of this.activePets.values()) {
      if (p.ownerCharId !== player.id) continue;
      if (petId && p.id !== petId) continue;
      p.command = command;
      changed++;
    }
    if (changed > 0) {
      const label = command === 'attack' ? '主動攻擊' : command === 'stay' ? '原地待機' : '跟隨護衛';
      this.host.sendChat(player, 'system', `已下達寵物指令：【${label}】。`);
      this.emitOwnerPets(player);
    }
  }

  async feedPet(player: PetHostPlayer, petId?: string, foodItemId?: string): Promise<void> {
    const targets = Array.from(this.activePets.values()).filter(
      (p) => p.ownerCharId === player.id && (!petId || p.id === petId),
    );
    if (targets.length === 0) {
      this.host.sendChat(player, 'system', '目前沒有隨行寵物可餵食。');
      return;
    }
    if (!this.host.consumeInventoryItem(player, 'item_pet_food', foodItemId)) {
      this.host.sendChat(player, 'system', '背包中沒有「精製肉塊（寵物飼料）」。');
      return;
    }
    for (const p of targets) {
      p.isDead = false;
      p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.6));
      if (!p.isSummon) void this.persistPet(p);
    }
    this.host.sendChat(player, 'system', '已餵食寵物精製肉塊，寵物體力大幅恢復！');
    await this.host.persistAndSync(player);
    this.emitOwnerPets(player);
  }

  async dismissPet(player: PetHostPlayer, petId: string): Promise<void> {
    const pet = this.activePets.get(petId);
    if (!pet || pet.ownerCharId !== player.id) return;
    this.activePets.delete(petId);
    if (!pet.isSummon) {
      await deletePetDoc(petId);
    }
    this.host.sendChat(player, 'system', `已解散寵物「${pet.name}」。`);
    this.emitOwnerPets(player);
  }

  grantPetExp(ownerCharId: string, monsterExp: number): void {
    const gain = Math.max(6, Math.round(monsterExp * 0.35));
    for (const pet of this.activePets.values()) {
      if (pet.ownerCharId !== ownerCharId || pet.isDead || pet.isSummon) continue;
      pet.exp += gain;
      const tpl = PET_TEMPLATES[pet.kind];
      while (pet.exp >= pet.expToNext && pet.level < 50) {
        pet.exp -= pet.expToNext;
        pet.level += 1;
        pet.expToNext = expForNextLevel(pet.level);
        pet.maxHp += tpl.hpPerLevel;
        pet.hp = pet.maxHp;
        pet.atk += tpl.atkPerLevel;
        const owner = this.host.getOnlinePetPlayer(ownerCharId);
        if (owner) {
          this.host.sendChat(owner, 'loot', `您的寵物「${pet.name}」升級至 Lv.${pet.level}！HP 與攻擊力提升。`);
        }
      }
      void this.persistPet(pet);
    }
  }

  damagePet(petId: string, amount: number): void {
    const pet = this.activePets.get(petId);
    if (!pet || pet.isDead) return;
    const net = Math.max(1, amount - Math.floor(pet.def * 0.4));
    pet.hp = Math.max(0, pet.hp - net);
    if (pet.hp <= 0) {
      pet.isDead = true;
      const owner = this.host.getOnlinePetPlayer(pet.ownerCharId);
      if (owner) {
        this.host.sendChat(owner, 'system', `您的${pet.isSummon ? '召喚獸' : '寵物'}「${pet.name}」已重傷倒下（可使用飼料復活）。`);
        this.emitOwnerPets(owner);
      }
      if (pet.isSummon) {
        this.activePets.delete(petId);
      }
    }
  }

  tick(dt: number, now: number): void {
    for (const [id, pet] of this.activePets.entries()) {
      if (pet.isSummon && pet.expiresAt && now >= pet.expiresAt) {
        const owner = this.host.getOnlinePetPlayer(pet.ownerCharId);
        this.activePets.delete(id);
        if (owner) {
          this.host.sendChat(owner, 'system', `召喚獸「${pet.name}」召喚時間已到，回歸異界。`);
          this.emitOwnerPets(owner);
        }
        continue;
      }
      if (pet.isDead) continue;

      const owner = this.host.getOnlinePetPlayer(pet.ownerCharId);
      if (!owner) continue;
      if (pet.mapId !== owner.mapId) {
        pet.mapId = owner.mapId;
        pet.x = owner.x + 1;
        pet.y = owner.y + 1;
      }

      pet.isAttacking = now - pet.lastAttackAt < 340;
      const tpl = PET_TEMPLATES[pet.kind];

      // Determine target monster if command is attack or owner is fighting a monster
      let targetMob: PetTargetMonster | undefined;
      if (pet.command !== 'stay' && owner.targetType === 'monster' && owner.targetId) {
        const m = this.host.getMonsterById(owner.targetId);
        if (m && !m.isDead && m.mapId === pet.mapId && Math.hypot(m.x - owner.x, m.y - owner.y) <= 12) {
          targetMob = m;
        }
      }

      if (targetMob) {
        const dist = Math.hypot(targetMob.x - pet.x, targetMob.y - pet.y);
        pet.facing = Math.atan2(targetMob.y - pet.y, targetMob.x - pet.x);
        if (dist <= 1.8) {
          if (now - pet.lastAttackAt >= tpl.attackSpeedMs) {
            pet.lastAttackAt = now;
            pet.isAttacking = true;
            const dmg = Math.max(4, Math.round(pet.atk * (0.9 + Math.random() * 0.25)));
            this.host.damageMonsterFromPet(this.toPublic(pet), targetMob, dmg);
          }
        } else {
          const step = tpl.moveSpeed * dt;
          const nx = pet.x + ((targetMob.x - pet.x) / dist) * Math.min(step, dist);
          const ny = pet.y + ((targetMob.y - pet.y) / dist) * Math.min(step, dist);
          if (isWalkableFast(nx, ny, pet.mapId)) {
            pet.x = nx;
            pet.y = ny;
          }
        }
      } else if (pet.command !== 'stay') {
        // Follow owner closely
        const distToOwner = Math.hypot(owner.x - pet.x, owner.y - pet.y);
        if (distToOwner > 14) {
          pet.x = owner.x + 0.9;
          pet.y = owner.y + 0.9;
        } else if (distToOwner > 2.1) {
          pet.facing = Math.atan2(owner.y - pet.y, owner.x - pet.x);
          const step = tpl.moveSpeed * dt;
          const nx = pet.x + ((owner.x - pet.x) / distToOwner) * Math.min(step, distToOwner - 1.5);
          const ny = pet.y + ((owner.y - pet.y) / distToOwner) * Math.min(step, distToOwner - 1.5);
          if (isWalkableFast(nx, ny, pet.mapId)) {
            pet.x = nx;
            pet.y = ny;
          }
        }
      }

      // Gentle HP regen out of combat
      if (!targetMob && pet.hp < pet.maxHp && now % 2000 < 60) {
        pet.hp = Math.min(pet.maxHp, pet.hp + 3);
      }
    }
  }

  private async persistPet(pet: ActivePet): Promise<void> {
    if (pet.isSummon) return;
    const doc: PetDoc = {
      id: pet.id,
      ownerCharId: pet.ownerCharId,
      kind: pet.kind as Exclude<PetKind, 'summon_skeleton' | 'summon_fatty'>,
      name: pet.name,
      level: pet.level,
      exp: pet.exp,
      hp: pet.hp,
      maxHp: pet.maxHp,
      atk: pet.atk,
      def: pet.def,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await savePetDoc(doc);
  }

  private toPublic(p: ActivePet): PetState {
    return {
      id: p.id,
      ownerCharId: p.ownerCharId,
      ownerName: p.ownerName,
      kind: p.kind,
      name: p.name,
      level: p.level,
      exp: p.exp,
      expToNext: p.expToNext,
      hp: p.hp,
      maxHp: p.maxHp,
      atk: p.atk,
      def: p.def,
      mapId: p.mapId,
      x: p.x,
      y: p.y,
      facing: p.facing,
      command: p.command,
      isSummon: p.isSummon,
      expiresAt: p.expiresAt,
      isDead: p.isDead,
      isAttacking: p.isAttacking,
    };
  }
}
