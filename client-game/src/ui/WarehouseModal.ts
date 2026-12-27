import {
  getItemTemplate,
  WAREHOUSE_FEE,
  type InventoryItem,
  type PlayerPrivateState,
  type WarehouseDoc,
} from '@lineage/shared';
import { getSvgIcon } from '../engine/ItemIcons.js';

export interface WarehouseModalCallbacks {
  onOpenRequest: () => void;
  onDeposit: (payload: { inventoryItemId?: string; quantity?: number; gold?: number }) => void;
  onWithdraw: (payload: { warehouseItemId?: string; quantity?: number; gold?: number }) => void;
}

export class WarehouseModal {
  private overlay: HTMLElement;
  private callbacks: WarehouseModalCallbacks;
  private isOpen = false;
  private tab: 'withdraw' | 'deposit' = 'withdraw';
  private warehouse: WarehouseDoc | null = null;
  private self: PlayerPrivateState | null = null;
  private inventory: InventoryItem[] = [];

  constructor(overlay: HTMLElement, callbacks: WarehouseModalCallbacks) {
    this.overlay = overlay;
    this.callbacks = callbacks;
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });
  }

  updatePlayer(self: PlayerPrivateState, inventory: InventoryItem[]): void {
    this.self = self;
    this.inventory = inventory;
    if (this.isOpen) this.render();
  }

  setWarehouse(doc: WarehouseDoc): void {
    this.warehouse = doc;
    if (this.isOpen) this.render();
  }

  open(): void {
    this.isOpen = true;
    this.tab = 'withdraw';
    this.overlay.classList.add('open');
    this.callbacks.onOpenRequest();
    this.render();
  }

  close(): void {
    this.isOpen = false;
    this.overlay.classList.remove('open');
  }

  private render(): void {
    const wh = this.warehouse ?? { ownerId: '', gold: 0, items: [], updatedAt: '' };
    const bagDepositable = this.inventory.filter((i) => !i.isEquipped);
    const selfGold = this.self?.gold ?? 0;

    this.overlay.innerHTML = `
      <div class="medieval-panel modal-box" style="max-width:680px;">
        <div class="modal-header">
          <div class="modal-title-group">
            <h3>[矮人金庫] 多林的帳號共用倉庫</h3>
            <span class="modal-subtitle">同帳號下所有分身角色互通存取・領取道具手續費 ${WAREHOUSE_FEE} 金幣</span>
          </div>
          <div class="modal-header-right">
            <span class="gold-readout">倉庫金幣 ${wh.gold.toLocaleString()}</span>
            <button class="medieval-btn" id="wh-close-btn">關閉</button>
          </div>
        </div>
        <div class="modal-body">
          <div class="wh-gold-bar">
            <span style="font-size:12px;color:#cbb896;">身上金幣：${selfGold.toLocaleString()}</span>
            <div style="display:flex;gap:6px;align-items:center;">
              <input id="wh-gold-amt" type="number" min="1" placeholder="輸入金幣數額" style="width:130px;" />
              <button class="medieval-btn primary" id="wh-dep-gold">存入金幣</button>
              <button class="medieval-btn" id="wh-wdr-gold">領出金幣</button>
            </div>
          </div>

          <div class="tab-row" style="margin-top:10px;">
            <button class="tab-btn ${this.tab === 'withdraw' ? 'active' : ''}" id="wh-tab-wdr">領出倉庫物品 (${wh.items.length}/60)</button>
            <button class="tab-btn ${this.tab === 'deposit' ? 'active' : ''}" id="wh-tab-dep">存入行囊物品 (${bagDepositable.length})</button>
          </div>

          <div class="shop-list">
            ${
              this.tab === 'withdraw'
                ? wh.items.length === 0
                  ? '<div style="grid-column:1/-1;text-align:center;color:#78716c;padding:24px;font-size:12px;">矮人倉庫目前空空如也</div>'
                  : wh.items
                      .map((it) => {
                        const tpl = getItemTemplate(it.itemTemplateId);
                        if (!tpl) return '';
                        return `
                          <div class="shop-row">
                            <div class="icon-box">${getSvgIcon(tpl.iconKey)}</div>
                            <div style="flex:1;min-width:0;">
                              <div style="font-size:13px;font-weight:700;color:#efe2c4;">
                                ${it.enchantLevel > 0 ? `+${it.enchantLevel} ` : ''}${tpl.name}${it.quantity > 1 ? ` x${it.quantity}` : ''}
                              </div>
                              <div style="font-size:11px;color:#9b8c74;">領取費：${WAREHOUSE_FEE} 金幣</div>
                            </div>
                            <button class="medieval-btn primary" data-wh-wdr="${it.id}" style="padding:4px 10px;font-size:11px;">領出</button>
                          </div>
                        `;
                      })
                      .join('')
                : bagDepositable.length === 0
                  ? '<div style="grid-column:1/-1;text-align:center;color:#78716c;padding:24px;font-size:12px;">沒有可存入的未穿戴道具</div>'
                  : bagDepositable
                      .map((it) => {
                        const tpl = getItemTemplate(it.itemTemplateId);
                        if (!tpl) return '';
                        return `
                          <div class="shop-row">
                            <div class="icon-box">${getSvgIcon(tpl.iconKey)}</div>
                            <div style="flex:1;min-width:0;">
                              <div style="font-size:13px;font-weight:700;color:#efe2c4;">
                                ${it.enchantLevel > 0 ? `+${it.enchantLevel} ` : ''}${tpl.name}${it.quantity > 1 ? ` x${it.quantity}` : ''}
                              </div>
                              <div style="font-size:11px;color:#9b8c74;">免費存入金庫</div>
                            </div>
                            <button class="medieval-btn" data-wh-dep="${it.id}" style="padding:4px 10px;font-size:11px;">存入</button>
                          </div>
                        `;
                      })
                      .join('')
            }
          </div>
        </div>
      </div>
    `;

    this.overlay.querySelector('#wh-close-btn')?.addEventListener('click', () => this.close());
    this.overlay.querySelector('#wh-tab-wdr')?.addEventListener('click', () => {
      this.tab = 'withdraw';
      this.render();
    });
    this.overlay.querySelector('#wh-tab-dep')?.addEventListener('click', () => {
      this.tab = 'deposit';
      this.render();
    });
    const amtInput = this.overlay.querySelector('#wh-gold-amt') as HTMLInputElement | null;
    this.overlay.querySelector('#wh-dep-gold')?.addEventListener('click', () => {
      const val = Number(amtInput?.value ?? 0);
      if (val > 0) this.callbacks.onDeposit({ gold: val });
    });
    this.overlay.querySelector('#wh-wdr-gold')?.addEventListener('click', () => {
      const val = Number(amtInput?.value ?? 0);
      if (val > 0) this.callbacks.onWithdraw({ gold: val });
    });
    this.overlay.querySelectorAll<HTMLElement>('[data-wh-wdr]').forEach((btn) => {
      btn.addEventListener('click', () => this.callbacks.onWithdraw({ warehouseItemId: btn.dataset.whWdr! }));
    });
    this.overlay.querySelectorAll<HTMLElement>('[data-wh-dep]').forEach((btn) => {
      btn.addEventListener('click', () => this.callbacks.onDeposit({ inventoryItemId: btn.dataset.whDep! }));
    });
  }
}
