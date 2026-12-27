import { getItemTemplate, WAREHOUSE_FEE } from '@lineage/shared';
import { execWarehouseDepositTx, execWarehouseWithdrawTx, getWarehouseDoc } from '../db/phase2Repo.js';
import { saveCharacterDoc } from '../db/supabaseRepo.js';
import { auditLogger } from './AuditLogger.js';
import type { SocialHost, SocialPlayerRef } from './SocialTypes.js';
import { txLock } from './TransactionLock.js';

export class WarehouseManager {
  private host: SocialHost;

  constructor(host: SocialHost) {
    this.host = host;
  }

  async open(player: SocialPlayerRef): Promise<void> {
    const wh = await getWarehouseDoc(player.ownerId);
    player.socket.emit('warehouse:state', wh);
  }

  async deposit(
    player: SocialPlayerRef,
    payload: { inventoryItemId?: string; quantity?: number; gold?: number },
  ): Promise<void> {
    await txLock.withLock([`char:${player.id}`, `wh:${player.ownerId}`], async () => {
      if (payload.gold && payload.gold > 0) {
        const amt = Math.min(Math.floor(player.gold), Math.floor(payload.gold));
        if (amt <= 0) {
          this.host.sendChat(player, 'system', '存入金幣數量無效。');
          return;
        }
        const audit = auditLogger.prepare({
          type: 'warehouse_deposit',
          actorCharId: player.id,
          actorName: player.name,
          goldDelta: amt,
          summary: `存入矮人倉庫 ${amt.toLocaleString()} 金幣`,
        });
        await saveCharacterDoc({ id: player.id, gold: Math.round(player.gold), inventory: player.inventory });
        const txRes = await execWarehouseDepositTx({
          charId: player.id,
          ownerUid: player.ownerId,
          gold: amt,
          auditId: audit.id,
          auditSummary: audit.summary,
          auditFlagged: audit.flagged,
          auditFlagReason: audit.flagReason,
        });
        player.gold = txRes.charGold;
        player.inventory = txRes.charInventory;
        await this.host.persistAndSync(player);
        player.socket.emit('warehouse:state', txRes.warehouse);
        this.host.sendChat(player, 'system', `[矮人倉庫] 已存入 ${amt.toLocaleString()} 金幣（帳號分身共用）。`);
        auditLogger.emitPrepared(audit);
        return;
      }

      if (payload.inventoryItemId) {
        const item = player.inventory.find((i) => i.id === payload.inventoryItemId);
        if (!item || item.isEquipped) {
          this.host.sendChat(player, 'system', '請先卸下裝備再存入矮人倉庫。');
          return;
        }
        const wh = await getWarehouseDoc(player.ownerId);
        if (wh.items.length >= 60) {
          this.host.sendChat(player, 'system', '矮人倉庫空間已滿（上限 60 格）。');
          return;
        }
        const tpl = getItemTemplate(item.itemTemplateId);
        if (!tpl) return;
        const qty = Math.max(1, Math.min(item.quantity, Math.floor(payload.quantity ?? item.quantity)));
        const enchStr = item.enchantLevel > 0 ? `+${item.enchantLevel} ` : '';
        const audit = auditLogger.prepare({
          type: 'warehouse_deposit',
          actorCharId: player.id,
          actorName: player.name,
          summary: `存入矮人倉庫【${enchStr}${tpl.name}】x${qty}`,
        });

        await saveCharacterDoc({ id: player.id, gold: Math.round(player.gold), inventory: player.inventory });
        try {
          const txRes = await execWarehouseDepositTx({
            charId: player.id,
            ownerUid: player.ownerId,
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
          player.socket.emit('warehouse:state', txRes.warehouse);
          this.host.sendChat(player, 'system', `[矮人倉庫] 已存入【${enchStr}${tpl.name}】x${qty}。`);
          auditLogger.emitPrepared(audit);
        } catch (err) {
          const msg = String((err as { message?: string })?.message ?? '');
          if (msg.includes('WAREHOUSE_FULL')) {
            this.host.sendChat(player, 'system', '矮人倉庫空間已滿（上限 60 格）。');
          } else {
            throw err;
          }
        }
      }
    });
  }

  async withdraw(
    player: SocialPlayerRef,
    payload: { warehouseItemId?: string; quantity?: number; gold?: number },
  ): Promise<void> {
    await txLock.withLock([`char:${player.id}`, `wh:${player.ownerId}`], async () => {
      const wh = await getWarehouseDoc(player.ownerId);

      if (payload.gold && payload.gold > 0) {
        const amt = Math.min(Math.floor(wh.gold), Math.floor(payload.gold));
        if (amt <= 0) {
          this.host.sendChat(player, 'system', '倉庫金幣餘額不足。');
          return;
        }
        const audit = auditLogger.prepare({
          type: 'warehouse_withdraw',
          actorCharId: player.id,
          actorName: player.name,
          goldDelta: amt,
          summary: `從矮人倉庫領出 ${amt.toLocaleString()} 金幣`,
        });

        await saveCharacterDoc({ id: player.id, gold: Math.round(player.gold), inventory: player.inventory });
        const txRes = await execWarehouseWithdrawTx({
          charId: player.id,
          ownerUid: player.ownerId,
          gold: amt,
          fee: WAREHOUSE_FEE,
          auditId: audit.id,
          auditSummary: audit.summary,
          auditFlagged: audit.flagged,
          auditFlagReason: audit.flagReason,
        });
        player.gold = txRes.charGold;
        player.inventory = txRes.charInventory;
        await this.host.persistAndSync(player);
        player.socket.emit('warehouse:state', txRes.warehouse);
        this.host.sendChat(player, 'system', `[矮人倉庫] 已領出 ${amt.toLocaleString()} 金幣。`);
        auditLogger.emitPrepared(audit);
        return;
      }

      if (payload.warehouseItemId) {
        const wItem = wh.items.find((i) => i.id === payload.warehouseItemId);
        if (!wItem) {
          this.host.sendChat(player, 'system', '倉庫中找不到該道具。');
          return;
        }
        if (player.gold < WAREHOUSE_FEE) {
          this.host.sendChat(player, 'system', `金幣不足！領取倉庫道具需支付 ${WAREHOUSE_FEE} 金幣手續費。`);
          return;
        }
        const tpl = getItemTemplate(wItem.itemTemplateId);
        if (!tpl) return;
        const qty = Math.max(1, Math.min(wItem.quantity, Math.floor(payload.quantity ?? wItem.quantity)));
        const enchStr = wItem.enchantLevel > 0 ? `+${wItem.enchantLevel} ` : '';
        const audit = auditLogger.prepare({
          type: 'warehouse_withdraw',
          actorCharId: player.id,
          actorName: player.name,
          summary: `從矮人倉庫領出【${enchStr}${tpl.name}】x${qty}`,
        });

        await saveCharacterDoc({ id: player.id, gold: Math.round(player.gold), inventory: player.inventory });
        const txRes = await execWarehouseWithdrawTx({
          charId: player.id,
          ownerUid: player.ownerId,
          itemId: wItem.id,
          qty,
          fee: WAREHOUSE_FEE,
          auditId: audit.id,
          auditSummary: audit.summary,
          auditFlagged: audit.flagged,
          auditFlagReason: audit.flagReason,
        });
        player.gold = txRes.charGold;
        player.inventory = txRes.charInventory;
        this.host.recalcStats(player);
        await this.host.persistAndSync(player);
        player.socket.emit('warehouse:state', txRes.warehouse);
        this.host.sendChat(
          player,
          'system',
          `[矮人倉庫] 支付 ${WAREHOUSE_FEE} 金幣手續費，領出【${enchStr}${tpl.name}】x${qty}。`,
        );
        auditLogger.emitPrepared(audit);
      }
    });
  }
}
