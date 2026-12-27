import crypto from 'node:crypto';
import { getItemTemplate, type TradeOfferItem, type TradeSessionState } from '@lineage/shared';
import { addItemToInventoryArray, consumeItemFromInventoryArray } from '../db/firestoreRepo.js';
import { auditLogger } from './AuditLogger.js';
import type { SocialHost, SocialPlayerRef } from './SocialTypes.js';
import { txLock } from './TransactionLock.js';

interface TradeSideInternal {
  charId: string;
  gold: number;
  items: TradeOfferItem[];
  locked: boolean;
  confirmed: boolean;
}

interface TradeSessionInternal {
  tradeId: string;
  a: TradeSideInternal;
  b: TradeSideInternal;
}

export class TradeManager {
  private host: SocialHost;
  private sessions = new Map<string, TradeSessionInternal>();
  private charToTrade = new Map<string, string>();
  private pendingInvites = new Map<string, { fromCharId: string; expiresAt: number }>();

  constructor(host: SocialHost) {
    this.host = host;
  }

  requestTrade(from: SocialPlayerRef, targetCharId: string): void {
    if (from.id === targetCharId) return;
    const target = this.host.getOnlinePlayer(targetCharId);
    if (!target || target.isDead) {
      this.host.sendChat(from, 'system', '找不到交易對象或對方目前無法交易。');
      return;
    }
    if (Math.hypot(from.x - target.x, from.y - target.y) > 10) {
      this.host.sendChat(from, 'system', '距離交易對象太遠，請靠近後再發起交易。');
      return;
    }
    if (this.charToTrade.has(from.id) || this.charToTrade.has(target.id)) {
      this.host.sendChat(from, 'system', '您或對方目前正在進行其他交易。');
      return;
    }
    this.pendingInvites.set(target.id, { fromCharId: from.id, expiresAt: Date.now() + 30_000 });
    target.socket.emit('trade:invite', { fromCharId: from.id, fromName: from.name });
    this.host.sendChat(from, 'system', `[交易] 已向【${target.name}】發出面對面交易邀請。`);
  }

  respondTrade(target: SocialPlayerRef, fromCharId: string, accept: boolean): void {
    const invite = this.pendingInvites.get(target.id);
    if (!invite || invite.fromCharId !== fromCharId || invite.expiresAt < Date.now()) {
      this.pendingInvites.delete(target.id);
      this.host.sendChat(target, 'system', '交易邀請已過期或不存在。');
      return;
    }
    this.pendingInvites.delete(target.id);
    const from = this.host.getOnlinePlayer(fromCharId);
    if (!from) {
      this.host.sendChat(target, 'system', '對方已離線。');
      return;
    }
    if (!accept) {
      this.host.sendChat(from, 'system', `[交易] 【${target.name}】婉拒了您的交易邀請。`);
      return;
    }
    if (this.charToTrade.has(from.id) || this.charToTrade.has(target.id)) {
      this.host.sendChat(target, 'system', '交易無法建立：其中一方已在交易中。');
      return;
    }

    const tradeId = `trd_${crypto.randomUUID().slice(0, 8)}`;
    const session: TradeSessionInternal = {
      tradeId,
      a: { charId: from.id, gold: 0, items: [], locked: false, confirmed: false },
      b: { charId: target.id, gold: 0, items: [], locked: false, confirmed: false },
    };
    this.sessions.set(tradeId, session);
    this.charToTrade.set(from.id, tradeId);
    this.charToTrade.set(target.id, tradeId);
    this.emitState(session);
  }

  private getSessionAndSide(player: SocialPlayerRef): {
    session: TradeSessionInternal;
    selfSide: TradeSideInternal;
    otherSide: TradeSideInternal;
  } | null {
    const tid = this.charToTrade.get(player.id);
    if (!tid) return null;
    const session = this.sessions.get(tid);
    if (!session) return null;
    if (session.a.charId === player.id) return { session, selfSide: session.a, otherSide: session.b };
    if (session.b.charId === player.id) return { session, selfSide: session.b, otherSide: session.a };
    return null;
  }

  addItem(player: SocialPlayerRef, inventoryItemId: string, quantity = 1): void {
    const ctx = this.getSessionAndSide(player);
    if (!ctx) return;
    if (ctx.selfSide.locked) {
      this.host.sendChat(player, 'system', '您已鎖定交易內容，無法再變更。');
      return;
    }
    const item = player.inventory.find((i) => i.id === inventoryItemId);
    if (!item || item.isEquipped) {
      this.host.sendChat(player, 'system', '已穿戴的裝備或不存在的道具無法放入交易欄。');
      return;
    }
    const tpl = getItemTemplate(item.itemTemplateId);
    if (!tpl) return;
    const qty = Math.max(1, Math.min(item.quantity, Math.floor(quantity)));
    const existing = ctx.selfSide.items.find((x) => x.inventoryItemId === item.id);
    if (existing) {
      existing.quantity = Math.min(item.quantity, qty);
    } else {
      if (ctx.selfSide.items.length >= 12) {
        this.host.sendChat(player, 'system', '單次交易最多放入 12 格道具。');
        return;
      }
      ctx.selfSide.items.push({
        inventoryItemId: item.id,
        itemTemplateId: item.itemTemplateId,
        name: tpl.name,
        quantity: qty,
        enchantLevel: item.enchantLevel,
      });
    }
    ctx.otherSide.locked = false;
    ctx.otherSide.confirmed = false;
    this.emitState(ctx.session);
  }

  removeItem(player: SocialPlayerRef, inventoryItemId: string): void {
    const ctx = this.getSessionAndSide(player);
    if (!ctx || ctx.selfSide.locked) return;
    ctx.selfSide.items = ctx.selfSide.items.filter((x) => x.inventoryItemId !== inventoryItemId);
    ctx.otherSide.locked = false;
    ctx.otherSide.confirmed = false;
    this.emitState(ctx.session);
  }

  setGold(player: SocialPlayerRef, rawGold: number): void {
    const ctx = this.getSessionAndSide(player);
    if (!ctx || ctx.selfSide.locked) return;
    const gold = Math.max(0, Math.min(Math.floor(player.gold), Math.floor(Number(rawGold) || 0)));
    ctx.selfSide.gold = gold;
    ctx.otherSide.locked = false;
    ctx.otherSide.confirmed = false;
    this.emitState(ctx.session);
  }

  lock(player: SocialPlayerRef): void {
    const ctx = this.getSessionAndSide(player);
    if (!ctx) return;
    ctx.selfSide.locked = true;
    this.emitState(ctx.session);
  }

  async confirm(player: SocialPlayerRef): Promise<void> {
    const ctx = this.getSessionAndSide(player);
    if (!ctx) return;
    if (!ctx.selfSide.locked || !ctx.otherSide.locked) {
      this.host.sendChat(player, 'system', '必須雙方皆先「鎖定內容」後才能最終確認交易。');
      return;
    }
    ctx.selfSide.confirmed = true;
    this.emitState(ctx.session);

    if (!ctx.session.a.confirmed || !ctx.session.b.confirmed) return;

    const { session } = ctx;
    // Atomic dual-character lock to guarantee zero duplication or double-spend
    await txLock.withLock([`char:${session.a.charId}`, `char:${session.b.charId}`], async () => {
      if (!this.sessions.has(session.tradeId)) return;
      const pA = this.host.getOnlinePlayer(session.a.charId);
      const pB = this.host.getOnlinePlayer(session.b.charId);
      if (!pA || !pB) {
        this.closeSession(session, '其中一方已離線，交易取消。', false);
        return;
      }

      // Re-verify gold & items under lock
      if (pA.gold < session.a.gold || pB.gold < session.b.gold) {
        this.closeSession(session, '金幣餘額不足，交易已中止。', false);
        return;
      }
      for (const offer of session.a.items) {
        const inv = pA.inventory.find((i) => i.id === offer.inventoryItemId && !i.isEquipped);
        if (!inv || inv.quantity < offer.quantity) {
          this.closeSession(session, '道具狀態已異動，交易已中止。', false);
          return;
        }
      }
      for (const offer of session.b.items) {
        const inv = pB.inventory.find((i) => i.id === offer.inventoryItemId && !i.isEquipped);
        if (!inv || inv.quantity < offer.quantity) {
          this.closeSession(session, '道具狀態已異動，交易已中止。', false);
          return;
        }
      }

      // Execute atomic swap
      pA.gold = pA.gold - session.a.gold + session.b.gold;
      pB.gold = pB.gold - session.b.gold + session.a.gold;

      for (const offer of session.a.items) {
        pA.inventory = consumeItemFromInventoryArray(pA.inventory, offer.inventoryItemId, offer.quantity);
        pB.inventory = addItemToInventoryArray(pB.id, pB.inventory, offer.itemTemplateId, offer.quantity, offer.enchantLevel);
      }
      for (const offer of session.b.items) {
        pB.inventory = consumeItemFromInventoryArray(pB.inventory, offer.inventoryItemId, offer.quantity);
        pA.inventory = addItemToInventoryArray(pA.id, pA.inventory, offer.itemTemplateId, offer.quantity, offer.enchantLevel);
      }

      this.host.recalcStats(pA);
      this.host.recalcStats(pB);
      await Promise.all([this.host.persistAndSync(pA), this.host.persistAndSync(pB)]);

      const aSummary = `${session.a.gold.toLocaleString()}金 + ${session.a.items.length}項`;
      const bSummary = `${session.b.gold.toLocaleString()}金 + ${session.b.items.length}項`;
      void auditLogger.record({
        type: 'trade',
        actorCharId: pA.id,
        actorName: pA.name,
        targetCharId: pB.id,
        targetName: pB.name,
        goldDelta: Math.abs(session.a.gold - session.b.gold),
        summary: `面對面交易完成：${pA.name} (${aSummary}) ⇄ ${pB.name} (${bSummary})`,
      });

      this.host.sendChat(pA, 'system', `[交易完成] 與【${pB.name}】的安全交易已完成！`);
      this.host.sendChat(pB, 'system', `[交易完成] 與【${pA.name}】的安全交易已完成！`);
      this.closeSession(session, '交易已完成。', true);
    });
  }

  cancel(player: SocialPlayerRef, reason = '交易已取消。'): void {
    const ctx = this.getSessionAndSide(player);
    if (!ctx) return;
    this.closeSession(ctx.session, `${player.name} 取消了交易：${reason}`, false);
  }

  onDisconnect(charId: string): void {
    this.pendingInvites.delete(charId);
    const tid = this.charToTrade.get(charId);
    if (!tid) return;
    const session = this.sessions.get(tid);
    if (session) {
      this.closeSession(session, '對方已離線，交易自動中止。', false);
    }
  }

  private emitState(session: TradeSessionInternal): void {
    const pA = this.host.getOnlinePlayer(session.a.charId);
    const pB = this.host.getOnlinePlayer(session.b.charId);
    if (!pA || !pB) return;

    const sideA = { ...session.a, name: pA.name };
    const sideB = { ...session.b, name: pB.name };

    const stateForA: TradeSessionState = { tradeId: session.tradeId, selfSide: sideA, partnerSide: sideB };
    const stateForB: TradeSessionState = { tradeId: session.tradeId, selfSide: sideB, partnerSide: sideA };
    pA.socket.emit('trade:state', stateForA);
    pB.socket.emit('trade:state', stateForB);
  }

  private closeSession(session: TradeSessionInternal, reason: string, completed: boolean): void {
    this.sessions.delete(session.tradeId);
    this.charToTrade.delete(session.a.charId);
    this.charToTrade.delete(session.b.charId);
    const pA = this.host.getOnlinePlayer(session.a.charId);
    const pB = this.host.getOnlinePlayer(session.b.charId);
    pA?.socket.emit('trade:closed', { reason, completed });
    pB?.socket.emit('trade:closed', { reason, completed });
  }
}
