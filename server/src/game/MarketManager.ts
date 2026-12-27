import { randomUUID } from 'node:crypto';
import {
  getItemTemplate,
  isInSafeZone,
  MARKET_FEE_RATE,
  type StallItemEntry,
  type StallPublicView,
} from '@lineage/shared';
import {
  execMarketBuyListingTx,
  execMarketCancelListingTx,
  execMarketCreateListingTx,
  execStallBuyTx,
  listMarketListingsDoc,
} from '../db/phase3Repo.js';
import { saveCharacterDoc } from '../db/supabaseRepo.js';
import { auditLogger } from './AuditLogger.js';
import type { MailManager } from './MailManager.js';
import type { SocialHost, SocialPlayerRef } from './SocialTypes.js';
import { txLock } from './TransactionLock.js';

export interface MarketPlayerRef extends SocialPlayerRef {
  mapId: string;
  stallTitle: string | null;
}

export interface MarketHost extends SocialHost {
  getOnlineMarketPlayer(charId: string): MarketPlayerRef | undefined;
  addInventoryItem(player: SocialPlayerRef, itemTemplateId: string, quantity: number, enchantLevel: number): void;
}

interface ActiveStall {
  sellerCharId: string;
  title: string;
  items: StallItemEntry[];
}

export class MarketManager {
  private stalls = new Map<string, ActiveStall>();

  constructor(
    private host: MarketHost,
    private mailManager: MailManager,
  ) {}

  getStallTitle(charId: string): string | null {
    return this.stalls.get(charId)?.title ?? null;
  }

  closeStallOnDisconnectOrMove(charId: string): void {
    const existing = this.stalls.get(charId);
    if (!existing) return;
    this.stalls.delete(charId);
    const p = this.host.getOnlineMarketPlayer(charId);
    if (p) {
      p.stallTitle = null;
      this.host.sendChat(p, 'system', '已收起個人攤位。');
    }
  }

  // ==================== Personal Safe-Zone Stalls ====================

  openStall(
    player: MarketPlayerRef,
    titleRaw: string,
    rawItems: Array<{ inventoryItemId: string; quantity: number; unitPrice: number }>,
  ): void {
    if (player.isDead) return;
    if (player.mapId !== 'world' || !isInSafeZone(player.x, player.y)) {
      this.host.sendChat(player, 'system', '僅可在說話之島主城安全區內開設個人商店街攤位。');
      return;
    }
    const title = titleRaw.trim().slice(0, 18) || `${player.name} 的商舖`;
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      this.host.sendChat(player, 'system', '請至少選擇 1 件背包道具並設定單價再開始擺攤。');
      return;
    }

    const entries: StallItemEntry[] = [];
    for (const req of rawItems.slice(0, 8)) {
      const inv = player.inventory.find((i) => i.id === req.inventoryItemId && !i.isEquipped);
      if (!inv) continue;
      const tpl = getItemTemplate(inv.itemTemplateId);
      if (!tpl) continue;
      const qty = Math.max(1, Math.min(inv.quantity, Math.floor(req.quantity || 1)));
      const unitPrice = Math.max(1, Math.min(99_999_999, Math.floor(req.unitPrice || 1)));
      entries.push({
        inventoryItemId: inv.id,
        itemTemplateId: inv.itemTemplateId,
        name: tpl.name,
        quantity: qty,
        enchantLevel: inv.enchantLevel,
        unitPrice,
      });
    }

    if (entries.length === 0) {
      this.host.sendChat(player, 'system', '沒有可擺攤的有效未穿戴道具。');
      return;
    }

    this.stalls.set(player.id, {
      sellerCharId: player.id,
      title,
      items: entries,
    });
    player.stallTitle = title;
    this.host.sendChat(player, 'system', `已於主城安全區開張個人攤位「${title}」（共 ${entries.length} 項商品）。移動將自動收攤。`);
  }

  closeStall(player: MarketPlayerRef): void {
    if (!this.stalls.has(player.id)) return;
    this.stalls.delete(player.id);
    player.stallTitle = null;
    this.host.sendChat(player, 'system', '已關閉個人攤位。');
  }

  viewStall(viewer: MarketPlayerRef, sellerCharId: string): void {
    const stall = this.stalls.get(sellerCharId);
    const seller = this.host.getOnlineMarketPlayer(sellerCharId);
    if (!stall || !seller) {
      viewer.socket.emit('stall:detail', null);
      this.host.sendChat(viewer, 'system', '該攤位已收攤。');
      return;
    }
    const view: StallPublicView = {
      sellerCharId: seller.id,
      sellerName: seller.name,
      title: stall.title,
      x: seller.x,
      y: seller.y,
      items: stall.items.map((it) => ({ ...it })),
    };
    viewer.socket.emit('stall:detail', view);
  }

  async buyFromStall(
    buyer: MarketPlayerRef,
    sellerCharId: string,
    inventoryItemId: string,
    quantityRaw: number,
  ): Promise<void> {
    if (buyer.id === sellerCharId) {
      this.host.sendChat(buyer, 'system', '無法購買自己攤位的商品。');
      return;
    }
    const qty = Math.max(1, Math.floor(quantityRaw || 1));

    await txLock.withLock([`char:${buyer.id}`, `char:${sellerCharId}`], async () => {
      const stall = this.stalls.get(sellerCharId);
      const seller = this.host.getOnlineMarketPlayer(sellerCharId);
      if (!stall || !seller) {
        this.host.sendChat(buyer, 'system', '攤位已關閉或賣家已離線。');
        buyer.socket.emit('stall:detail', null);
        return;
      }

      const entryIdx = stall.items.findIndex((i) => i.inventoryItemId === inventoryItemId);
      if (entryIdx < 0) {
        this.host.sendChat(buyer, 'system', '該商品已售罄。');
        this.viewStall(buyer, sellerCharId);
        return;
      }
      const entry = stall.items[entryIdx];
      const buyQty = Math.min(qty, entry.quantity);
      const inv = seller.inventory.find((i) => i.id === inventoryItemId && !i.isEquipped);
      if (!inv || inv.quantity < buyQty) {
        stall.items.splice(entryIdx, 1);
        this.host.sendChat(buyer, 'system', '賣家背包道具數量異動，該商品已下架。');
        this.viewStall(buyer, sellerCharId);
        return;
      }

      const totalCost = entry.unitPrice * buyQty;
      if (buyer.gold < totalCost) {
        this.host.sendChat(buyer, 'system', `金幣不足（需要 ${totalCost.toLocaleString()} 金幣）。`);
        return;
      }

      const enchStr = entry.enchantLevel > 0 ? `+${entry.enchantLevel} ` : '';
      const audit = auditLogger.prepare({
        type: 'stall_buy',
        actorCharId: buyer.id,
        actorName: buyer.name,
        targetCharId: seller.id,
        targetName: seller.name,
        summary: `攤位交易：${enchStr}${entry.name} x${buyQty}（${totalCost} 金幣）`,
        goldDelta: totalCost,
      });

      await Promise.all([
        saveCharacterDoc({ id: buyer.id, gold: Math.round(buyer.gold), inventory: buyer.inventory }),
        saveCharacterDoc({ id: seller.id, gold: Math.round(seller.gold), inventory: seller.inventory }),
      ]);

      const txRes = await execStallBuyTx({
        buyerCharId: buyer.id,
        sellerCharId: seller.id,
        inventoryItemId,
        qty: buyQty,
        unitPrice: entry.unitPrice,
        auditId: audit.id,
        auditSummary: audit.summary,
        auditFlagged: audit.flagged,
        auditFlagReason: audit.flagReason,
      });

      buyer.gold = txRes.buyerGold;
      buyer.inventory = txRes.buyerInventory;
      seller.gold = txRes.sellerGold;
      seller.inventory = txRes.sellerInventory;

      entry.quantity -= buyQty;
      if (entry.quantity <= 0) {
        stall.items.splice(entryIdx, 1);
      }
      if (stall.items.length === 0) {
        this.stalls.delete(sellerCharId);
        seller.stallTitle = null;
        this.host.sendChat(seller, 'system', '您攤位上的所有商品皆已售罄，攤位已自動關閉。');
      }

      this.host.sendChat(
        buyer,
        'loot',
        `向「${seller.name}」的攤位購得 ${enchStr}${entry.name} x${buyQty}（花費 ${totalCost.toLocaleString()} 金幣）。`,
      );
      this.host.sendChat(
        seller,
        'loot',
        `玩家「${buyer.name}」買走了您的 ${enchStr}${entry.name} x${buyQty}，收入 ${totalCost.toLocaleString()} 金幣！`,
      );

      auditLogger.emitPrepared(audit);
      this.host.recalcStats(buyer);
      this.host.recalcStats(seller);
      await Promise.all([this.host.persistAndSync(buyer), this.host.persistAndSync(seller)]);
      this.viewStall(buyer, sellerCharId);
    });
  }

  // ==================== Global Exchange Board NPC ====================

  async listMarket(
    player: MarketPlayerRef,
    filters?: { query?: string; category?: string; sortBy?: 'price_asc' | 'price_desc' | 'newest' },
  ): Promise<void> {
    let list = await listMarketListingsDoc();
    const q = (filters?.query ?? '').trim().toLowerCase();
    const cat = (filters?.category ?? 'all').trim();
    if (q) {
      list = list.filter((l) => l.itemName.toLowerCase().includes(q) || l.sellerName.toLowerCase().includes(q));
    }
    if (cat && cat !== 'all') {
      list = list.filter(
        (l) =>
          l.category === cat ||
          (cat === 'scroll' && l.category.startsWith('scroll')) ||
          (cat === 'potion' && l.category.startsWith('potion')),
      );
    }
    if (filters?.sortBy === 'price_asc') {
      list.sort((a, b) => a.price - b.price);
    } else if (filters?.sortBy === 'price_desc') {
      list.sort((a, b) => b.price - a.price);
    } else {
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    player.socket.emit('market:listings', { listings: list.slice(0, 120) });
  }

  async createListing(
    player: MarketPlayerRef,
    inventoryItemId: string,
    quantityRaw: number,
    priceRaw: number,
  ): Promise<void> {
    const qty = Math.max(1, Math.floor(quantityRaw || 1));
    const price = Math.max(10, Math.min(99_999_999, Math.floor(priceRaw || 10)));

    await txLock.withLock([`char:${player.id}`, 'market:global'], async () => {
      const inv = player.inventory.find((i) => i.id === inventoryItemId && !i.isEquipped);
      if (!inv || inv.quantity < qty) {
        this.host.sendChat(player, 'system', '上架失敗：道具不存在、已穿戴或數量不足。');
        return;
      }
      const tpl = getItemTemplate(inv.itemTemplateId);
      if (!tpl) return;

      await saveCharacterDoc({ id: player.id, gold: Math.round(player.gold), inventory: player.inventory });
      const txRes = await execMarketCreateListingTx({
        charId: player.id,
        listingId: `mkt_${randomUUID().slice(0, 12)}`,
        inventoryItemId,
        qty,
        price,
        itemName: tpl.name,
        category: tpl.category,
      });

      player.inventory = txRes.charInventory;
      const listing = txRes.listing;
      const enchStr = listing.enchantLevel > 0 ? `+${listing.enchantLevel} ` : '';
      this.host.sendChat(
        player,
        'system',
        `已於亞丁交易所上架：${enchStr}${listing.itemName} x${qty}（總價 ${price.toLocaleString()} 金幣）。`,
      );
      this.host.recalcStats(player);
      await this.host.persistAndSync(player);
      await this.listMarket(player);
    });
  }

  async buyListing(buyer: MarketPlayerRef, listingId: string): Promise<void> {
    await txLock.withLock([`char:${buyer.id}`, `market:${listingId}`], async () => {
      await saveCharacterDoc({ id: buyer.id, gold: Math.round(buyer.gold), inventory: buyer.inventory });

      const mailId = `mail_${randomUUID().slice(0, 12)}`;
      const auditId = `aud_${randomUUID().slice(0, 10)}`;

      try {
        const txRes = await execMarketBuyListingTx({
          buyerCharId: buyer.id,
          listingId,
          feeRate: MARKET_FEE_RATE,
          mailId,
          mailSender: '亞丁交易所仲介・巴爾斯',
          auditId,
          auditFlagged: false,
        });

        const listing = txRes.listing;
        buyer.gold = txRes.buyerGold;
        buyer.inventory = txRes.buyerInventory;

        const enchStr = listing.enchantLevel > 0 ? `+${listing.enchantLevel} ` : '';
        this.host.sendChat(
          buyer,
          'loot',
          `已於交易所購得 ${enchStr}${listing.itemName} x${listing.quantity}（花費 ${listing.price.toLocaleString()} 金幣）。`,
        );

        const onlineSeller = this.host.getOnlinePlayer(listing.sellerCharId);
        if (onlineSeller) {
          this.host.sendChat(
            onlineSeller,
            'system',
            `您收到來自「${txRes.mail.senderName}」的新信件：《${txRes.mail.subject}》，請開啟信箱領取！`,
          );
          await this.mailManager.syncMails(onlineSeller);
        }

        const preparedAudit = auditLogger.prepare({
          type: 'market_buy',
          actorCharId: buyer.id,
          actorName: buyer.name,
          targetCharId: listing.sellerCharId,
          targetName: listing.sellerName,
          summary: `交易所成交：${enchStr}${listing.itemName} x${listing.quantity}（${listing.price} 金幣，稅 ${txRes.fee}）`,
          goldDelta: listing.price,
        });
        auditLogger.emitPrepared({ ...preparedAudit, id: auditId });

        this.host.recalcStats(buyer);
        await this.host.persistAndSync(buyer);
        await this.listMarket(buyer);
      } catch (err) {
        const msg = String((err as { message?: string })?.message ?? '');
        if (msg.includes('LISTING_NOT_FOUND')) {
          this.host.sendChat(buyer, 'system', '該商品已被其他冒險者搶先買走或下架。');
          await this.listMarket(buyer);
          return;
        }
        if (msg.includes('CANNOT_BUY_OWN_LISTING')) {
          this.host.sendChat(buyer, 'system', '無法購買自己上架的商品，請改用「下架取回」。');
          return;
        }
        if (msg.includes('INSUFFICIENT_GOLD')) {
          this.host.sendChat(buyer, 'system', '金幣不足，無法購買該商品。');
          return;
        }
        throw err;
      }
    });
  }

  async cancelListing(player: MarketPlayerRef, listingId: string): Promise<void> {
    await txLock.withLock([`char:${player.id}`, `market:${listingId}`], async () => {
      await saveCharacterDoc({ id: player.id, gold: Math.round(player.gold), inventory: player.inventory });
      try {
        const txRes = await execMarketCancelListingTx({
          charId: player.id,
          listingId,
        });
        player.inventory = txRes.charInventory;
        this.host.sendChat(
          player,
          'system',
          `已下架並取回 ${txRes.listing.itemName} x${txRes.listing.quantity}。`,
        );
        this.host.recalcStats(player);
        await this.host.persistAndSync(player);
        await this.listMarket(player);
      } catch (err) {
        const msg = String((err as { message?: string })?.message ?? '');
        if (msg.includes('LISTING_NOT_FOUND')) {
          this.host.sendChat(player, 'system', '無法取消該上架商品（可能已售出）。');
          await this.listMarket(player);
          return;
        }
        throw err;
      }
    });
  }
}
