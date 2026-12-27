import { getItemTemplate, WAREHOUSE_FEE } from '@lineage/shared';
import { addItemToInventoryArray, consumeItemFromInventoryArray } from '../db/firestoreRepo.js';
import { getWarehouseDoc, saveWarehouseDoc } from '../db/phase2Repo.js';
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
      const wh = await getWarehouseDoc(player.ownerId);

      if (payload.gold && payload.gold > 0) {
        const amt = Math.min(Math.floor(player.gold), Math.floor(payload.gold));
        if (amt <= 0) {
          this.host.sendChat(player, 'system', '存入金幣數量無效。');
          return;
        }
        player.gold -= amt;
        wh.gold += amt;
        await saveWarehouseDoc(wh);
        await this.host.persistAndSync(player);
        player.socket.emit('warehouse:state', wh);
        this.host.sendChat(player, 'system', `[矮人倉庫] 已存入 ${amt.toLocaleString()} 金幣（帳號分身共用）。`);
        void auditLogger.record({
          type: 'warehouse_deposit',
          actorCharId: player.id,
          actorName: player.name,
          goldDelta: amt,
          summary: `存入矮人倉庫 ${amt.toLocaleString()} 金幣`,
        });
        return;
      }

      if (payload.inventoryItemId) {
        const item = player.inventory.find((i) => i.id === payload.inventoryItemId);
        if (!item || item.isEquipped) {
          this.host.sendChat(player, 'system', '請先卸下裝備再存入矮人倉庫。');
          return;
        }
        if (wh.items.length >= 60) {
          this.host.sendChat(player, 'system', '矮人倉庫空間已滿（上限 60 格）。');
          return;
        }
        const tpl = getItemTemplate(item.itemTemplateId);
        if (!tpl) return;
        const qty = Math.max(1, Math.min(item.quantity, Math.floor(payload.quantity ?? item.quantity)));

        player.inventory = consumeItemFromInventoryArray(player.inventory, item.id, qty);
        wh.items = addItemToInventoryArray(player.ownerId, wh.items, item.itemTemplateId, qty, item.enchantLevel);

        this.host.recalcStats(player);
        await saveWarehouseDoc(wh);
        await this.host.persistAndSync(player);
        player.socket.emit('warehouse:state', wh);
        const enchStr = item.enchantLevel > 0 ? `+${item.enchantLevel} ` : '';
        this.host.sendChat(player, 'system', `[矮人倉庫] 已存入【${enchStr}${tpl.name}】x${qty}。`);
        void auditLogger.record({
          type: 'warehouse_deposit',
          actorCharId: player.id,
          actorName: player.name,
          summary: `存入矮人倉庫【${enchStr}${tpl.name}】x${qty}`,
        });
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
        wh.gold -= amt;
        player.gold += amt;
        await saveWarehouseDoc(wh);
        await this.host.persistAndSync(player);
        player.socket.emit('warehouse:state', wh);
        this.host.sendChat(player, 'system', `[矮人倉庫] 已領出 ${amt.toLocaleString()} 金幣。`);
        void auditLogger.record({
          type: 'warehouse_withdraw',
          actorCharId: player.id,
          actorName: player.name,
          goldDelta: amt,
          summary: `從矮人倉庫領出 ${amt.toLocaleString()} 金幣`,
        });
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

        player.gold -= WAREHOUSE_FEE;
        wh.items = consumeItemFromInventoryArray(wh.items, wItem.id, qty);
        player.inventory = addItemToInventoryArray(player.id, player.inventory, wItem.itemTemplateId, qty, wItem.enchantLevel);

        this.host.recalcStats(player);
        await saveWarehouseDoc(wh);
        await this.host.persistAndSync(player);
        player.socket.emit('warehouse:state', wh);
        const enchStr = wItem.enchantLevel > 0 ? `+${wItem.enchantLevel} ` : '';
        this.host.sendChat(player, 'system', `[矮人倉庫] 支付 ${WAREHOUSE_FEE} 金幣手續費，領出【${enchStr}${tpl.name}】x${qty}。`);
        void auditLogger.record({
          type: 'warehouse_withdraw',
          actorCharId: player.id,
          actorName: player.name,
          summary: `從矮人倉庫領出【${enchStr}${tpl.name}】x${qty}`,
        });
      }
    });
  }
}
