import {
  getItemTemplate,
  TELEPORT_DESTINATIONS,
  type InventoryItem,
  type NpcDef,
  type PlayerPrivateState,
} from '@lineage/shared';
import { getSvgIcon } from '../engine/ItemIcons.js';

export interface ShopModalCallbacks {
  onBuy: (npcId: string, itemTemplateId: string, quantity: number) => void;
  onSell: (npcId: string, inventoryItemId: string, quantity: number) => void;
  onTeleport: (destinationId: string) => void;
}

export class ShopModal {
  private overlay: HTMLElement;
  private callbacks: ShopModalCallbacks;
  private currentNpc: NpcDef | null = null;
  private tab: 'buy' | 'sell' = 'buy';
  private self: PlayerPrivateState | null = null;
  private inventory: InventoryItem[] = [];

  constructor(overlay: HTMLElement, callbacks: ShopModalCallbacks) {
    this.overlay = overlay;
    this.callbacks = callbacks;
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });
  }

  updateData(self: PlayerPrivateState, inventory: InventoryItem[]): void {
    this.self = self;
    this.inventory = inventory;
    if (this.currentNpc) this.render();
  }

  open(npc: NpcDef): void {
    this.currentNpc = npc;
    this.tab = 'buy';
    this.overlay.classList.add('open');
    this.render();
  }

  close(): void {
    this.currentNpc = null;
    this.overlay.classList.remove('open');
  }

  private render(): void {
    if (!this.currentNpc || !this.self) return;
    const npc = this.currentNpc;

    if (npc.role === 'teleporter') {
      this.renderTeleporter(npc);
      return;
    }

    const sellable = this.inventory.filter((i) => !i.isEquipped);

    this.overlay.innerHTML = `
      <div class="medieval-panel modal-box">
        <div class="modal-header">
          <div class="modal-title-group">
            <h3>[${npc.title}] ${npc.name}</h3>
            <span class="modal-subtitle">說話之島主城商會交易</span>
          </div>
          <div class="modal-header-right">
            <span class="gold-readout">金幣 ${this.self.gold.toLocaleString()}</span>
            <button class="medieval-btn" id="shop-close-btn">關閉</button>
          </div>
        </div>
        <div class="modal-body">
          <div class="npc-greeting-box">「${npc.greeting}」</div>
          <div class="tab-row">
            <button class="tab-btn ${this.tab === 'buy' ? 'active' : ''}" id="shop-tab-buy">購買物資</button>
            <button class="tab-btn ${this.tab === 'sell' ? 'active' : ''}" id="shop-tab-sell">出售行囊道具 (${sellable.length})</button>
          </div>

          ${
            this.tab === 'buy'
              ? `
            <div class="shop-list">
              ${npc.shopItemIds
                .map((id) => {
                  const tpl = getItemTemplate(id);
                  if (!tpl) return '';
                  return `
                  <div class="shop-row">
                    <div class="icon-box">${getSvgIcon(tpl.iconKey)}</div>
                    <div style="flex:1;min-width:0;">
                      <div style="font-size:13px;font-weight:700;color:#efe2c4;">${tpl.name}</div>
                      <div style="font-size:11px;color:#9b8c74;">${tpl.description}</div>
                      <div style="font-size:12px;color:#e0b85c;font-weight:700;margin-top:3px;">${tpl.price.toLocaleString()} 金幣</div>
                    </div>
                    <div style="display:flex;flex-direction:column;gap:4px;">
                      <button class="medieval-btn primary" data-buy-id="${tpl.id}" data-buy-qty="1" style="padding:4px 10px;font-size:11px;">購買</button>
                      ${
                        tpl.stackable
                          ? `<button class="medieval-btn" data-buy-id="${tpl.id}" data-buy-qty="10" style="padding:3px 8px;font-size:10px;">買 10 個</button>`
                          : ''
                      }
                    </div>
                  </div>
                `;
                })
                .join('')}
            </div>
          `
              : `
            <div class="shop-list">
              ${
                sellable.length === 0
                  ? '<div style="color:#78716c;font-size:12px;grid-column:1/-1;text-align:center;padding:24px;">目前沒有可出售的道具</div>'
                  : sellable
                      .map((item) => {
                        const tpl = getItemTemplate(item.itemTemplateId);
                        if (!tpl) return '';
                        const unitRefund = tpl.sellPrice + item.enchantLevel * 200;
                        return `
                        <div class="shop-row">
                          <div class="icon-box">${getSvgIcon(tpl.iconKey)}</div>
                          <div style="flex:1;min-width:0;">
                            <div style="font-size:13px;font-weight:700;color:#efe2c4;">
                              ${item.enchantLevel > 0 ? `+${item.enchantLevel} ` : ''}${tpl.name} ${item.quantity > 1 ? `x${item.quantity}` : ''}
                            </div>
                            <div style="font-size:11px;color:#7ec896;">單價回收：${unitRefund.toLocaleString()} 金幣</div>
                          </div>
                          <button class="medieval-btn" data-sell-id="${item.id}" data-sell-qty="1" style="padding:5px 10px;font-size:11px;">售出 1 個</button>
                        </div>
                      `;
                      })
                      .join('')
              }
            </div>
          `
          }
        </div>
      </div>
    `;

    this.overlay.querySelector('#shop-close-btn')?.addEventListener('click', () => this.close());
    this.overlay.querySelector('#shop-tab-buy')?.addEventListener('click', () => {
      this.tab = 'buy';
      this.render();
    });
    this.overlay.querySelector('#shop-tab-sell')?.addEventListener('click', () => {
      this.tab = 'sell';
      this.render();
    });

    this.overlay.querySelectorAll<HTMLElement>('[data-buy-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onBuy(npc.id, btn.dataset.buyId!, Number(btn.dataset.buyQty || 1));
      });
    });

    this.overlay.querySelectorAll<HTMLElement>('[data-sell-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onSell(npc.id, String(btn.dataset.sellId), Number(btn.dataset.sellQty || 1));
      });
    });
  }

  private renderTeleporter(npc: NpcDef): void {
    const self = this.self!;
    this.overlay.innerHTML = `
      <div class="medieval-panel modal-box">
        <div class="modal-header">
          <div class="modal-title-group">
            <h3>[${npc.title}] ${npc.name}</h3>
            <span class="modal-subtitle">亞丁大陸空間傳送陣・直達核心地標與遠方荒野</span>
          </div>
          <div class="modal-header-right">
            <span class="gold-readout">金幣 ${self.gold.toLocaleString()}</span>
            <button class="medieval-btn" id="shop-close-btn">關閉</button>
          </div>
        </div>
        <div class="modal-body">
          <div class="npc-greeting-box">「${npc.greeting}」</div>
          <div class="tp-grid">
            ${TELEPORT_DESTINATIONS.map((d) => {
              const canAfford = self.gold >= d.cost;
              return `
                <div class="tp-row">
                  <div style="flex:1;min-width:0;">
                    <div class="tp-title">
                      <span>${d.name}</span>
                      <span class="tp-level-tag">${d.recommendedLevel}</span>
                    </div>
                    <div class="tp-meta">${d.region}・座標 (${d.x}, ${d.y})</div>
                    <div class="tp-desc">${d.description}</div>
                  </div>
                  <div class="tp-action">
                    <div class="tp-cost">${d.cost === 0 ? '免費' : `${d.cost.toLocaleString()} 金幣`}</div>
                    <button class="medieval-btn primary" data-tp-id="${d.id}" ${canAfford ? '' : 'disabled'}>傳送</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    this.overlay.querySelector('#shop-close-btn')?.addEventListener('click', () => this.close());
    this.overlay.querySelectorAll<HTMLElement>('[data-tp-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const destId = btn.dataset.tpId;
        if (destId) {
          this.callbacks.onTeleport(destId);
          this.close();
        }
      });
    });
  }
}
