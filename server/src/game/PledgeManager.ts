import crypto from 'node:crypto';
import {
  getItemTemplate,
  PLEDGE_CREATE_COST,
  PLEDGE_EMBLEMS,
  type PledgeDoc,
  type PledgeRank,
  type PledgeSummary,
} from '@lineage/shared';
import { saveCharacterDoc } from '../db/supabaseRepo.js';
import {
  deletePledgeDoc,
  execPledgeDepositTx,
  execPledgeWithdrawTx,
  getPledgeByIdDoc,
  listAllPledgesDoc,
  savePledgeDoc,
} from '../db/phase2Repo.js';
import { auditLogger } from './AuditLogger.js';
import type { SocialHost, SocialPlayerRef } from './SocialTypes.js';
import { txLock } from './TransactionLock.js';

export class PledgeManager {
  private host: SocialHost;
  private pendingInvites = new Map<string, { pledgeId: string; inviterName: string; expiresAt: number }>();

  constructor(host: SocialHost) {
    this.host = host;
  }

  async hydratePlayerPledge(player: SocialPlayerRef, pledgeId: string | null | undefined): Promise<void> {
    if (!pledgeId) {
      player.pledgeId = null;
      player.pledgeName = null;
      player.pledgeEmblem = null;
      player.pledgeRank = null;
      return;
    }
    const pledge = await getPledgeByIdDoc(pledgeId);
    const member = pledge?.members.find((m) => m.charId === player.id);
    if (!pledge || !member) {
      player.pledgeId = null;
      player.pledgeName = null;
      player.pledgeEmblem = null;
      player.pledgeRank = null;
      return;
    }
    member.level = player.level;
    player.pledgeId = pledge.id;
    player.pledgeName = pledge.name;
    player.pledgeEmblem = pledge.emblem;
    player.pledgeRank = member.rank;
  }

  async sendPledgeState(player: SocialPlayerRef): Promise<void> {
    const all = await listAllPledgesDoc();
    const myPledge = player.pledgeId ? all.find((p) => p.id === player.pledgeId) ?? null : null;
    if (myPledge) {
      myPledge.members = myPledge.members.map((m) => {
        const live = this.host.getOnlinePlayer(m.charId);
        return { ...m, level: live ? live.level : m.level, online: Boolean(live) };
      });
    }
    const summaries: PledgeSummary[] = all.map((p) => ({
      id: p.id,
      name: p.name,
      emblem: p.emblem,
      monarchName: p.monarchName,
      memberCount: p.members.length,
      atWar: Boolean(myPledge && myPledge.warTargetIds.includes(p.id)),
    }));
    player.socket.emit('pledge:state', { pledge: myPledge, allPledges: summaries });
  }

  async create(player: SocialPlayerRef, rawName: string, rawEmblem: string): Promise<void> {
    if (player.classType !== 'royal') {
      this.host.sendChat(player, 'system', '唯有【王族】職業才能創立血盟！');
      return;
    }
    if (player.pledgeId) {
      this.host.sendChat(player, 'system', '您目前已經隸屬於血盟之中。');
      return;
    }
    const name = rawName.trim().slice(0, 14);
    if (name.length < 2) {
      this.host.sendChat(player, 'system', '血盟名稱至少需 2 個字元。');
      return;
    }
    const emblem = (PLEDGE_EMBLEMS as readonly string[]).includes(rawEmblem) ? rawEmblem : PLEDGE_EMBLEMS[0];
    if (player.gold < PLEDGE_CREATE_COST) {
      this.host.sendChat(player, 'system', `創立血盟需要 ${PLEDGE_CREATE_COST.toLocaleString()} 金幣。`);
      return;
    }

    await txLock.withLock([`char:${player.id}`, 'pledge:create'], async () => {
      const all = await listAllPledgesDoc();
      if (all.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
        this.host.sendChat(player, 'system', `血盟名稱【${name}】已被使用，請更換名稱。`);
        return;
      }

      player.gold -= PLEDGE_CREATE_COST;
      const nowIso = new Date().toISOString();
      const pledge: PledgeDoc = {
        id: `plg_${crypto.randomUUID().slice(0, 8)}`,
        name,
        emblem,
        monarchCharId: player.id,
        monarchName: player.name,
        notice: `歡迎加入【${name}】血盟，同心征戰亞丁大陸！`,
        members: [
          {
            charId: player.id,
            name: player.name,
            classType: player.classType,
            level: player.level,
            rank: 'monarch',
            online: true,
            joinedAt: nowIso,
          },
        ],
        warehouseGold: 0,
        warehouseItems: [],
        warTargetIds: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await savePledgeDoc(pledge);

      player.pledgeId = pledge.id;
      player.pledgeName = pledge.name;
      player.pledgeEmblem = pledge.emblem;
      player.pledgeRank = 'monarch';
      await this.host.persistAndSync(player);
      await this.sendPledgeState(player);
      this.host.broadcastChat('pledge', `[血盟成立] 王族君主【${player.name}】高舉〔${emblem}〕盟旗，正式創立【${name}】血盟！`);
    });
  }

  async invite(inviter: SocialPlayerRef, targetName: string): Promise<void> {
    if (!inviter.pledgeId || (inviter.pledgeRank !== 'monarch' && inviter.pledgeRank !== 'guardian')) {
      this.host.sendChat(inviter, 'system', '只有血盟君主或守護騎士才能招收盟員。');
      return;
    }
    const target = this.host.findOnlinePlayerByName(targetName.trim());
    if (!target) {
      this.host.sendChat(inviter, 'system', `找不到在線玩家【${targetName}】。`);
      return;
    }
    if (target.pledgeId) {
      this.host.sendChat(inviter, 'system', `【${target.name}】已加入其他血盟。`);
      return;
    }
    const pledge = await getPledgeByIdDoc(inviter.pledgeId);
    if (!pledge) return;
    this.pendingInvites.set(target.id, {
      pledgeId: pledge.id,
      inviterName: inviter.name,
      expiresAt: Date.now() + 45_000,
    });
    target.socket.emit('pledge:inviteReceived', {
      pledgeId: pledge.id,
      pledgeName: pledge.name,
      inviterName: inviter.name,
    });
    this.host.sendChat(inviter, 'pledge', `[血盟] 已向【${target.name}】發出入盟邀請。`);
  }

  async respond(player: SocialPlayerRef, pledgeId: string, accept: boolean): Promise<void> {
    const inv = this.pendingInvites.get(player.id);
    if (!inv || inv.pledgeId !== pledgeId || inv.expiresAt < Date.now()) {
      this.pendingInvites.delete(player.id);
      this.host.sendChat(player, 'system', '血盟邀請已過期或不存在。');
      return;
    }
    this.pendingInvites.delete(player.id);
    if (!accept) {
      this.host.sendChat(player, 'pledge', '已婉拒該血盟的入盟邀請。');
      return;
    }
    if (player.pledgeId) return;

    await txLock.withLock([`char:${player.id}`, `pledge:${pledgeId}`], async () => {
      const pledge = await getPledgeByIdDoc(pledgeId);
      if (!pledge) return;
      if (pledge.members.length >= 40) {
        this.host.sendChat(player, 'system', '該血盟人數已達上限。');
        return;
      }
      pledge.members.push({
        charId: player.id,
        name: player.name,
        classType: player.classType,
        level: player.level,
        rank: 'member',
        online: true,
        joinedAt: new Date().toISOString(),
      });
      await savePledgeDoc(pledge);

      player.pledgeId = pledge.id;
      player.pledgeName = pledge.name;
      player.pledgeEmblem = pledge.emblem;
      player.pledgeRank = 'member';
      await this.host.persistAndSync(player);
      await this.broadcastPledgeChat(pledge, `歡迎【${player.name}】加入【${pledge.name}】血盟！`);
      await this.broadcastPledgeState(pledge);
    });
  }

  async leave(player: SocialPlayerRef): Promise<void> {
    if (!player.pledgeId) return;
    if (player.pledgeRank === 'monarch') {
      this.host.sendChat(player, 'system', '君主無法直接退出血盟，請選擇「解散血盟」。');
      return;
    }
    const pledgeId = player.pledgeId;
    await txLock.withLock([`char:${player.id}`, `pledge:${pledgeId}`], async () => {
      const pledge = await getPledgeByIdDoc(pledgeId);
      if (pledge) {
        pledge.members = pledge.members.filter((m) => m.charId !== player.id);
        await savePledgeDoc(pledge);
        await this.broadcastPledgeChat(pledge, `【${player.name}】離開了血盟。`);
        await this.broadcastPledgeState(pledge);
      }
      player.pledgeId = null;
      player.pledgeName = null;
      player.pledgeEmblem = null;
      player.pledgeRank = null;
      await this.host.persistAndSync(player);
      await this.sendPledgeState(player);
    });
  }

  async kick(actor: SocialPlayerRef, targetCharId: string): Promise<void> {
    if (!actor.pledgeId || (actor.pledgeRank !== 'monarch' && actor.pledgeRank !== 'guardian')) return;
    if (actor.id === targetCharId) return;
    const pledgeId = actor.pledgeId;
    await txLock.withLock([`pledge:${pledgeId}`, `char:${targetCharId}`], async () => {
      const pledge = await getPledgeByIdDoc(pledgeId);
      if (!pledge) return;
      const targetMember = pledge.members.find((m) => m.charId === targetCharId);
      if (!targetMember || targetMember.rank === 'monarch') return;
      if (actor.pledgeRank === 'guardian' && targetMember.rank !== 'member') return;

      pledge.members = pledge.members.filter((m) => m.charId !== targetCharId);
      await savePledgeDoc(pledge);

      const liveTarget = this.host.getOnlinePlayer(targetCharId);
      if (liveTarget) {
        liveTarget.pledgeId = null;
        liveTarget.pledgeName = null;
        liveTarget.pledgeEmblem = null;
        liveTarget.pledgeRank = null;
        await this.host.persistAndSync(liveTarget);
        this.host.sendChat(liveTarget, 'pledge', `[血盟] 你已被逐出【${pledge.name}】血盟。`);
        await this.sendPledgeState(liveTarget);
      } else {
        await saveCharacterDoc({ id: targetCharId, pledgeId: null, pledgeRank: null });
      }
      await this.broadcastPledgeChat(pledge, `【${targetMember.name}】已被逐出血盟。`);
      await this.broadcastPledgeState(pledge);
    });
  }

  async setRank(actor: SocialPlayerRef, targetCharId: string, rank: PledgeRank): Promise<void> {
    if (!actor.pledgeId || actor.pledgeRank !== 'monarch' || rank === 'monarch') return;
    const pledge = await getPledgeByIdDoc(actor.pledgeId);
    if (!pledge) return;
    const member = pledge.members.find((m) => m.charId === targetCharId);
    if (!member || member.rank === 'monarch') return;
    member.rank = rank;
    await savePledgeDoc(pledge);
    const live = this.host.getOnlinePlayer(targetCharId);
    if (live) {
      live.pledgeRank = rank;
      await this.host.persistAndSync(live);
    } else {
      await saveCharacterDoc({ id: targetCharId, pledgeRank: rank });
    }
    await this.broadcastPledgeChat(pledge, `君主已任命【${member.name}】為【${rank === 'guardian' ? '守護騎士' : '一般成員'}】。`);
    await this.broadcastPledgeState(pledge);
  }

  async disband(actor: SocialPlayerRef): Promise<void> {
    if (!actor.pledgeId || actor.pledgeRank !== 'monarch') return;
    const pledgeId = actor.pledgeId;
    await txLock.withLock([`pledge:${pledgeId}`], async () => {
      const pledge = await getPledgeByIdDoc(pledgeId);
      if (!pledge) return;
      const memberIds = pledge.members.map((m) => m.charId);
      await deletePledgeDoc(pledgeId);
      for (const cid of memberIds) {
        const live = this.host.getOnlinePlayer(cid);
        if (live) {
          live.pledgeId = null;
          live.pledgeName = null;
          live.pledgeEmblem = null;
          live.pledgeRank = null;
          await this.host.persistAndSync(live);
          this.host.sendChat(live, 'pledge', `[血盟] 血盟【${pledge.name}】已正式解散。`);
          await this.sendPledgeState(live);
        } else {
          await saveCharacterDoc({ id: cid, pledgeId: null, pledgeRank: null });
        }
      }
      this.host.broadcastChat('pledge', `[血盟解散] 血盟【${pledge.name}】已由君主解散。`);
    });
  }

  async deposit(
    player: SocialPlayerRef,
    payload: { inventoryItemId?: string; quantity?: number; gold?: number },
  ): Promise<void> {
    if (!player.pledgeId) return;
    const pledgeId = player.pledgeId;
    await txLock.withLock([`char:${player.id}`, `pledge:${pledgeId}`], async () => {
      const pledge = await getPledgeByIdDoc(pledgeId);
      if (!pledge) return;

      if (payload.gold && payload.gold > 0) {
        const amt = Math.min(Math.floor(player.gold), Math.floor(payload.gold));
        if (amt <= 0) return;
        const audit = auditLogger.prepare({
          type: 'pledge_deposit',
          actorCharId: player.id,
          actorName: player.name,
          goldDelta: amt,
          summary: `向血盟【${pledge.name}】盟倉存入 ${amt.toLocaleString()} 金幣`,
        });

        await saveCharacterDoc({ id: player.id, gold: Math.round(player.gold), inventory: player.inventory });
        const txRes = await execPledgeDepositTx({
          charId: player.id,
          pledgeId,
          gold: amt,
          auditId: audit.id,
          auditSummary: audit.summary,
          auditFlagged: audit.flagged,
          auditFlagReason: audit.flagReason,
        });
        player.gold = txRes.charGold;
        player.inventory = txRes.charInventory;
        await this.host.persistAndSync(player);
        await this.broadcastPledgeState(txRes.pledge);
        await this.broadcastPledgeChat(txRes.pledge, `【${player.name}】向盟倉捐獻了 ${amt.toLocaleString()} 金幣。`);
        auditLogger.emitPrepared(audit);
        return;
      }

      if (payload.inventoryItemId) {
        const item = player.inventory.find((i) => i.id === payload.inventoryItemId && !i.isEquipped);
        if (!item) return;
        const tpl = getItemTemplate(item.itemTemplateId);
        if (!tpl) return;
        const qty = Math.max(1, Math.min(item.quantity, Math.floor(payload.quantity ?? item.quantity)));
        const ench = item.enchantLevel > 0 ? `+${item.enchantLevel} ` : '';
        const audit = auditLogger.prepare({
          type: 'pledge_deposit',
          actorCharId: player.id,
          actorName: player.name,
          summary: `存入血盟【${pledge.name}】盟倉【${ench}${tpl.name}】x${qty}`,
        });

        await saveCharacterDoc({ id: player.id, gold: Math.round(player.gold), inventory: player.inventory });
        const txRes = await execPledgeDepositTx({
          charId: player.id,
          pledgeId,
          itemId: item.id,
          qty,
          auditId: audit.id,
          auditSummary: audit.summary,
          auditFlagged: audit.flagged,
          auditFlagReason: audit.flagReason,
        });
        player.gold = txRes.charGold;
        player.inventory = txRes.charInventory;
        this.host.recalcStats(player);
        await this.host.persistAndSync(player);
        await this.broadcastPledgeState(txRes.pledge);
        await this.broadcastPledgeChat(txRes.pledge, `【${player.name}】存入盟倉：【${ench}${tpl.name}】x${qty}。`);
        auditLogger.emitPrepared(audit);
      }
    });
  }

  async withdraw(
    player: SocialPlayerRef,
    payload: { warehouseItemId?: string; quantity?: number; gold?: number },
  ): Promise<void> {
    if (!player.pledgeId) return;
    if (player.pledgeRank !== 'monarch' && player.pledgeRank !== 'guardian') {
      this.host.sendChat(player, 'system', '只有君主或守護騎士才能從血盟倉庫領取物資。');
      return;
    }
    const pledgeId = player.pledgeId;
    await txLock.withLock([`char:${player.id}`, `pledge:${pledgeId}`], async () => {
      const pledge = await getPledgeByIdDoc(pledgeId);
      if (!pledge) return;

      if (payload.gold && payload.gold > 0) {
        const amt = Math.min(Math.floor(pledge.warehouseGold), Math.floor(payload.gold));
        if (amt <= 0) return;
        const audit = auditLogger.prepare({
          type: 'pledge_withdraw',
          actorCharId: player.id,
          actorName: player.name,
          goldDelta: amt,
          summary: `從血盟【${pledge.name}】盟倉領出 ${amt.toLocaleString()} 金幣`,
        });

        await saveCharacterDoc({ id: player.id, gold: Math.round(player.gold), inventory: player.inventory });
        const txRes = await execPledgeWithdrawTx({
          charId: player.id,
          pledgeId,
          gold: amt,
          auditId: audit.id,
          auditSummary: audit.summary,
          auditFlagged: audit.flagged,
          auditFlagReason: audit.flagReason,
        });
        player.gold = txRes.charGold;
        player.inventory = txRes.charInventory;
        await this.host.persistAndSync(player);
        await this.broadcastPledgeState(txRes.pledge);
        await this.broadcastPledgeChat(txRes.pledge, `【${player.name}】從盟倉提領了 ${amt.toLocaleString()} 金幣。`);
        auditLogger.emitPrepared(audit);
        return;
      }

      if (payload.warehouseItemId) {
        const wItem = pledge.warehouseItems.find((i) => i.id === payload.warehouseItemId);
        if (!wItem) return;
        const tpl = getItemTemplate(wItem.itemTemplateId);
        if (!tpl) return;
        const qty = Math.max(1, Math.min(wItem.quantity, Math.floor(payload.quantity ?? wItem.quantity)));
        const ench = wItem.enchantLevel > 0 ? `+${wItem.enchantLevel} ` : '';
        const audit = auditLogger.prepare({
          type: 'pledge_withdraw',
          actorCharId: player.id,
          actorName: player.name,
          summary: `從血盟【${pledge.name}】盟倉領出【${ench}${tpl.name}】x${qty}`,
        });

        await saveCharacterDoc({ id: player.id, gold: Math.round(player.gold), inventory: player.inventory });
        const txRes = await execPledgeWithdrawTx({
          charId: player.id,
          pledgeId,
          itemId: wItem.id,
          qty,
          auditId: audit.id,
          auditSummary: audit.summary,
          auditFlagged: audit.flagged,
          auditFlagReason: audit.flagReason,
        });
        player.gold = txRes.charGold;
        player.inventory = txRes.charInventory;
        this.host.recalcStats(player);
        await this.host.persistAndSync(player);
        await this.broadcastPledgeState(txRes.pledge);
        await this.broadcastPledgeChat(txRes.pledge, `【${player.name}】從盟倉領出：【${ench}${tpl.name}】x${qty}。`);
        auditLogger.emitPrepared(audit);
      }
    });
  }

  async declareWar(actor: SocialPlayerRef, targetPledgeId: string): Promise<void> {
    if (!actor.pledgeId || actor.pledgeRank !== 'monarch' || actor.pledgeId === targetPledgeId) return;
    const myPledge = await getPledgeByIdDoc(actor.pledgeId);
    const enemy = await getPledgeByIdDoc(targetPledgeId);
    if (!myPledge || !enemy) return;
    if (!myPledge.warTargetIds.includes(enemy.id)) myPledge.warTargetIds.push(enemy.id);
    if (!enemy.warTargetIds.includes(myPledge.id)) enemy.warTargetIds.push(myPledge.id);
    await Promise.all([savePledgeDoc(myPledge), savePledgeDoc(enemy)]);
    this.host.broadcastChat(
      'pvp',
      `[血盟宣戰] 血盟【${myPledge.name}】向【${enemy.name}】正式宣戰！雙方成員野外交戰不扣正義值！`,
    );
    await Promise.all([this.broadcastPledgeState(myPledge), this.broadcastPledgeState(enemy)]);
  }

  async endWar(actor: SocialPlayerRef, targetPledgeId: string): Promise<void> {
    if (!actor.pledgeId || actor.pledgeRank !== 'monarch') return;
    const myPledge = await getPledgeByIdDoc(actor.pledgeId);
    const enemy = await getPledgeByIdDoc(targetPledgeId);
    if (!myPledge || !enemy) return;
    myPledge.warTargetIds = myPledge.warTargetIds.filter((id) => id !== enemy.id);
    enemy.warTargetIds = enemy.warTargetIds.filter((id) => id !== myPledge.id);
    await Promise.all([savePledgeDoc(myPledge), savePledgeDoc(enemy)]);
    this.host.broadcastChat('pledge', `[血盟停戰] 血盟【${myPledge.name}】與【${enemy.name}】已締結停戰協議。`);
    await Promise.all([this.broadcastPledgeState(myPledge), this.broadcastPledgeState(enemy)]);
  }

  async arePledgesAtWar(pledgeIdA: string | null | undefined, pledgeIdB: string | null | undefined): Promise<boolean> {
    if (!pledgeIdA || !pledgeIdB || pledgeIdA === pledgeIdB) return false;
    const pA = await getPledgeByIdDoc(pledgeIdA);
    return Boolean(pA && pA.warTargetIds.includes(pledgeIdB));
  }

  async sendPledgeChat(sender: SocialPlayerRef, message: string): Promise<boolean> {
    if (!sender.pledgeId) {
      this.host.sendChat(sender, 'system', '您目前未加入任何血盟。');
      return false;
    }
    const pledge = await getPledgeByIdDoc(sender.pledgeId);
    if (!pledge) return false;
    await this.broadcastPledgeChat(pledge, `${sender.name}：${message}`);
    return true;
  }

  private async broadcastPledgeChat(pledge: PledgeDoc, message: string): Promise<void> {
    for (const m of pledge.members) {
      const live = this.host.getOnlinePlayer(m.charId);
      if (live) this.host.sendChat(live, 'pledge', `[血盟:${pledge.name}] ${message}`);
    }
  }

  private async broadcastPledgeState(pledge: PledgeDoc): Promise<void> {
    for (const m of pledge.members) {
      const live = this.host.getOnlinePlayer(m.charId);
      if (live) await this.sendPledgeState(live);
    }
  }
}
