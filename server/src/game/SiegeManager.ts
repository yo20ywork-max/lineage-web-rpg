import {
  CASTLE_ZONES,
  SIEGE_DEFAULT_DURATION_MS,
  type CastleDoc,
  type CastleId,
  type CastlePublicState,
  type MapId,
} from '@lineage/shared';
import { execSiegeWithdrawTreasuryTx, listCastlesDoc, saveCastleDoc } from '../db/phase3Repo.js';
import { saveCharacterDoc } from '../db/supabaseRepo.js';
import { txLock } from './TransactionLock.js';
import type { SocialHost, SocialPlayerRef } from './SocialTypes.js';

export interface SiegeHost extends SocialHost {
  broadcastAnnouncement(message: string, level: 'gold' | 'boss' | 'gm'): void;
  broadcastSiegeState(castles: CastlePublicState[]): void;
  broadcastCombatHit(mapId: MapId, x: number, y: number, damage: number, text?: string): void;
}

export class SiegeManager {
  private castles = new Map<CastleId, CastleDoc>();
  private initialized = false;

  constructor(private host: SiegeHost) {}

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    const docs = await listCastlesDoc();
    for (const d of docs) {
      this.castles.set(d.id, d);
    }
  }

  getCastle(id: CastleId): CastleDoc | undefined {
    return this.castles.get(id);
  }

  getPublicStates(): CastlePublicState[] {
    return Array.from(this.castles.values()).map((c) => ({
      id: c.id,
      name: c.name,
      ownerPledgeId: c.ownerPledgeId,
      ownerPledgeName: c.ownerPledgeName,
      ownerEmblem: c.ownerEmblem,
      taxRate: c.taxRate,
      treasuryGold: c.treasuryGold,
      siegeActive: c.siegeActive,
      siegeEndsAt: c.siegeEndsAt,
      gateHp: c.gateHp,
      gateMaxHp: c.gateMaxHp,
      towerHp: c.towerHp,
      towerMaxHp: c.towerMaxHp,
      crownUnlocked: c.crownUnlocked,
    }));
  }

  isTileBlockedByCastleGate(mapId: MapId, tx: number, ty: number): boolean {
    if (mapId !== 'world') return false;
    for (const [id, c] of this.castles.entries()) {
      if (!c.siegeActive || c.gateHp <= 0) continue;
      const z = CASTLE_ZONES[id];
      if (ty === z.maxY && Math.abs(tx - z.gateX) <= 3) {
        return true;
      }
    }
    return false;
  }

  isInActiveSiegeZone(mapId: MapId, x: number, y: number): CastleDoc | null {
    if (mapId !== 'world') return null;
    for (const [id, c] of this.castles.entries()) {
      if (!c.siegeActive) continue;
      const z = CASTLE_ZONES[id];
      if (x >= z.minX - 18 && x <= z.maxX + 18 && y >= z.minY - 18 && y <= z.maxY + 24) {
        return c;
      }
    }
    return null;
  }

  async startSiege(castleId: CastleId, durationMs = SIEGE_DEFAULT_DURATION_MS): Promise<CastleDoc> {
    await this.init();
    const castle = this.castles.get(castleId)!;
    castle.siegeActive = true;
    castle.siegeEndsAt = Date.now() + Math.max(60_000, durationMs);
    castle.gateHp = castle.gateMaxHp;
    castle.towerHp = castle.towerMaxHp;
    castle.crownUnlocked = false;
    await saveCastleDoc(castle);

    this.host.broadcastAnnouncement(
      `【攻城戰開打】${castle.name}攻城戰正式開啟！各路血盟請集結南門攻破城門、擊毀守護塔，由王族君主奪取王冠！`,
      'boss',
    );
    this.host.broadcastSiegeState(this.getPublicStates());
    return castle;
  }

  async endSiege(castleId: CastleId): Promise<CastleDoc> {
    await this.init();
    const castle = this.castles.get(castleId)!;
    castle.siegeActive = false;
    castle.siegeEndsAt = 0;
    castle.gateHp = castle.gateMaxHp;
    castle.towerHp = castle.towerMaxHp;
    castle.crownUnlocked = false;
    await saveCastleDoc(castle);

    const winnerMsg = castle.ownerPledgeName
      ? `【攻城戰落幕】恭喜「${castle.ownerPledgeName}」血盟成功守住王冠，正式登基成為 ${castle.name} 城主！`
      : `【攻城戰落幕】${castle.name}攻城戰結束，目前城堡暫無城主血盟。`;
    this.host.broadcastAnnouncement(winnerMsg, 'gold');
    this.host.broadcastSiegeState(this.getPublicStates());
    return castle;
  }

  tick(now: number): void {
    for (const castle of this.castles.values()) {
      if (castle.siegeActive && castle.siegeEndsAt > 0 && now >= castle.siegeEndsAt) {
        void this.endSiege(castle.id);
      }
    }
  }

  async attackStructure(
    player: SocialPlayerRef & { atk: number; mapId: MapId },
    castleId: CastleId,
    target: 'gate' | 'tower',
  ): Promise<void> {
    await this.init();
    const castle = this.castles.get(castleId);
    if (!castle || !castle.siegeActive) {
      this.host.sendChat(player, 'system', '該城堡目前未處於攻城戰期間。');
      return;
    }
    if (player.mapId !== 'world' || player.isDead) return;
    if (!player.pledgeId) {
      this.host.sendChat(player, 'system', '必須加入血盟才能參與攻城戰攻擊城門或守護塔。');
      return;
    }
    if (castle.ownerPledgeId && castle.ownerPledgeId === player.pledgeId) {
      this.host.sendChat(player, 'system', '您是守城血盟成員，無法破壞己方城防！');
      return;
    }

    const z = CASTLE_ZONES[castleId];
    if (target === 'gate') {
      if (castle.gateHp <= 0) {
        this.host.sendChat(player, 'system', `${castle.name}外城門已經被擊破！請進城摧毀守護塔。`);
        return;
      }
      if (Math.hypot(player.x - z.gateX, player.y - z.gateY) > 7.5) {
        this.host.sendChat(player, 'system', '請靠近城門（7 格內）再發動攻城攻擊。');
        return;
      }
      const dmg = Math.max(45, Math.round(player.atk * (1.2 + Math.random() * 0.4)));
      castle.gateHp = Math.max(0, castle.gateHp - dmg);
      this.host.broadcastCombatHit('world', z.gateX, z.gateY, dmg, `-${dmg}`);
      if (castle.gateHp <= 0) {
        this.host.broadcastAnnouncement(`【城門攻破】${castle.name}外城門已被「${player.pledgeName ?? player.name}」擊碎！進軍內城守護塔！`, 'boss');
      }
      await saveCastleDoc(castle);
      this.host.broadcastSiegeState(this.getPublicStates());
      return;
    }

    // Guardian Tower
    if (castle.gateHp > 0) {
      this.host.sendChat(player, 'system', '必須先擊破外城門，才能攻擊內城守護塔！');
      return;
    }
    if (castle.towerHp <= 0) {
      this.host.sendChat(player, 'system', '守護塔已倒塌，王冠已現身！請王族君主立刻點擊王冠佔領城堡！');
      return;
    }
    if (Math.hypot(player.x - z.towerX, player.y - z.towerY) > 7.5) {
      this.host.sendChat(player, 'system', '請靠近守護塔（7 格內）再發動攻擊。');
      return;
    }
    const dmg = Math.max(50, Math.round(player.atk * (1.25 + Math.random() * 0.35)));
    castle.towerHp = Math.max(0, castle.towerHp - dmg);
    this.host.broadcastCombatHit('world', z.towerX, z.towerY, dmg, `-${dmg}`);
    if (castle.towerHp <= 0) {
      castle.crownUnlocked = true;
      this.host.broadcastAnnouncement(
        `【守護塔崩塌】${castle.name}守護塔已倒下，王座上的王冠現身！請王族君主點擊王冠台宣告佔領！`,
        'gold',
      );
    }
    await saveCastleDoc(castle);
    this.host.broadcastSiegeState(this.getPublicStates());
  }

  async captureCrown(player: SocialPlayerRef & { mapId: MapId }, castleId: CastleId): Promise<void> {
    await this.init();
    await txLock.withLock([`castle:${castleId}`], async () => {
      const castle = this.castles.get(castleId);
      if (!castle || !castle.siegeActive) {
        this.host.sendChat(player, 'system', '目前非攻城戰期間。');
        return;
      }
      if (!castle.crownUnlocked || castle.towerHp > 0) {
        this.host.sendChat(player, 'system', '守護塔尚未倒塌，無法觸碰王冠！');
        return;
      }
      if (player.classType !== 'royal' || !player.pledgeId || player.pledgeRank !== 'monarch') {
        this.host.sendChat(player, 'system', '唯有血盟的「王族君主」能觸碰王冠宣告佔領城堡！');
        return;
      }
      const z = CASTLE_ZONES[castleId];
      if (player.mapId !== 'world' || Math.hypot(player.x - z.crownX, player.y - z.crownY) > 6.5) {
        this.host.sendChat(player, 'system', '請靠近王座王冠台（6 格內）再宣告佔領！');
        return;
      }

      castle.ownerPledgeId = player.pledgeId;
      castle.ownerPledgeName = player.pledgeName ?? '無名血盟';
      castle.ownerEmblem = player.pledgeEmblem ?? '王冠';
      // Reset tower for counter-siege defense until siege timer ends!
      castle.towerHp = Math.round(castle.towerMaxHp * 0.65);
      castle.crownUnlocked = false;
      await saveCastleDoc(castle);

      this.host.broadcastAnnouncement(
        `【王冠易主】王族君主「${player.name}」高舉王冠！血盟「${castle.ownerPledgeName}」暫時佔領了 ${castle.name}！`,
        'gold',
      );
      this.host.broadcastSiegeState(this.getPublicStates());
    });
  }

  async setTaxRate(player: SocialPlayerRef | null, castleId: CastleId, taxRateRaw: number): Promise<CastleDoc | null> {
    await this.init();
    const castle = this.castles.get(castleId);
    if (!castle) return null;
    if (player) {
      if (!player.pledgeId || castle.ownerPledgeId !== player.pledgeId || player.pledgeRank !== 'monarch') {
        this.host.sendChat(player, 'system', '僅有城堡城主血盟的王族君主可調整稅率。');
        return null;
      }
    }
    castle.taxRate = Math.max(0, Math.min(15, Math.round(taxRateRaw)));
    await saveCastleDoc(castle);
    if (player) {
      this.host.sendChat(player, 'system', `已將 ${castle.name} 商業稅率調整為 ${castle.taxRate}%。`);
    }
    this.host.broadcastSiegeState(this.getPublicStates());
    return castle;
  }

  async withdrawTreasury(player: SocialPlayerRef, castleId: CastleId): Promise<void> {
    await this.init();
    await txLock.withLock([`char:${player.id}`, `castle:${castleId}`], async () => {
      const castle = this.castles.get(castleId);
      if (!castle) return;
      if (!player.pledgeId || castle.ownerPledgeId !== player.pledgeId || player.pledgeRank !== 'monarch') {
        this.host.sendChat(player, 'system', '僅有城主血盟的王族君主可提領城堡國庫稅金。');
        return;
      }
      if (castle.treasuryGold <= 0) {
        this.host.sendChat(player, 'system', `${castle.name} 國庫目前尚無累積稅金。`);
        return;
      }
      await saveCharacterDoc({ id: player.id, gold: Math.round(player.gold), inventory: player.inventory });
      await saveCastleDoc(castle);
      const txRes = await execSiegeWithdrawTreasuryTx({ charId: player.id, castleId });
      this.castles.set(castleId, txRes.castle);
      player.gold = txRes.charGold;
      this.host.sendChat(player, 'loot', `已自 ${castle.name} 國庫提領稅收 ${txRes.amount.toLocaleString()} 金幣！`);
      await this.host.persistAndSync(player);
      this.host.broadcastSiegeState(this.getPublicStates());
    });
  }

  /**
   * Called whenever any player buys from NPC stores; splits tax evenly to owned castles.
   */
  depositShopTax(purchaseTotalGold: number): number {
    if (purchaseTotalGold <= 0) return 0;
    const owned = Array.from(this.castles.values()).filter((c) => Boolean(c.ownerPledgeId) && c.taxRate > 0);
    if (owned.length === 0) return 0;
    let totalTax = 0;
    for (const c of owned) {
      const tax = Math.max(1, Math.round((purchaseTotalGold * c.taxRate) / 100 / owned.length));
      c.treasuryGold += tax;
      totalTax += tax;
      void saveCastleDoc(c);
    }
    return totalTax;
  }
}
