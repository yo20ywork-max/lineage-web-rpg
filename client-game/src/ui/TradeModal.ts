import { getItemTemplate, type InventoryItem, type TradeSessionState } from '@lineage/shared';
import { getSvgIcon } from '../engine/ItemIcons.js';

export interface TradeModalCallbacks {
  onAddItem: (inventoryItemId: string, quantity?: number) => void;
  onRemoveItem: (inventoryItemId: string) => void;
  onSetGold: (gold: number) => void;
  onLock: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export class TradeModal {
  private overlay: HTMLElement;
  private callbacks: TradeModalCallbacks;
  private state: TradeSessionState | null = null;
  private inventory: InventoryItem[] = [];
  private selfGold = 0;

  constructor(overlay: HTMLElement, callbacks: TradeModalCallbacks) {
    this.overlay = overlay;
    this.callbacks = callbacks;
  }

  updateInventory(inventory: InventoryItem[], selfGold: number): void {
    this.inventory = inventory;
    this.selfGold = selfGold;
    if (this.state) this.render();
  }

  setState(state: TradeSessionState): void {
    this.state = state;
    this.overlay.classList.add('open');
    this.render();
  }

  close(): void {
    this.state = null;
    this.overlay.classList.remove('open');
  }

  private render(): void {
    if (!this.state) return;
    const { selfSide, partnerSide } = this.state;
    const offeredIds = new Set(selfSide.items.map((i) => i.inventoryItemId));
    const bagItems = this.inventory.filter((i) => !i.isEquipped && !offeredIds.has(i.id));

    const renderOfferList = (items: typeof selfSide.items, removable: boolean) =>
      items.length === 0
        ? '<div class="trade-empty">尚未放入任何道具</div>'
        : items
            .map((it) => {
              const tpl = getItemTemplate(it.itemTemplateId);
              return `
                <div class="trade-item-row">
                  <div class="icon-box" style="width:32px;height:32px;">${tpl ? getSvgIcon(tpl.iconKey) : ''}</div>
                  <div style="flex:1;min-width:0;font-size:12px;color:#efe2c4;">
                    ${it.enchantLevel > 0 ? `+${it.enchantLevel} ` : ''}${it.name}${it.quantity > 1 ? ` x${it.quantity}` : ''}
                  </div>
                  ${
                    removable
                      ? `<button class="medieval-btn" data-trd-rem="${it.inventoryItemId}" style="padding:2px 7px;font-size:10px;">移出</button>`
                      : ''
                  }
                </div>
              `;
            })
            .join('');

    this.overlay.innerHTML = `
      <div class="medieval-panel modal-box" style="max-width:740px;">
        <div class="modal-header">
          <div class="modal-title-group">
            <h3>面對面安全交易</h3>
            <span class="modal-subtitle">雙方鎖定內容後再最終確認・後端原子事務鎖防洗裝</span>
          </div>
          <div class="modal-header-right">
            <button class="medieval-btn danger" id="trd-cancel-btn">取消交易</button>
          </div>
        </div>
        <div class="modal-body">
          <div class="trade-columns">
            <div class="trade-col ${selfSide.locked ? 'locked' : ''}">
              <div class="trade-col-head">
                <strong>我方：${selfSide.name}</strong>
                <span class="trade-badge ${selfSide.confirmed ? 'ok' : selfSide.locked ? 'lock' : ''}">
                  ${selfSide.confirmed ? '已最終確認' : selfSide.locked ? '已鎖定' : '編輯中'}
                </span>
              </div>
              <div class="trade-gold-row">
                <span>交付金幣</span>
                <input id="trd-gold-input" type="number" min="0" max="${this.selfGold}" value="${selfSide.gold}" ${selfSide.locked ? 'disabled' : ''} />
                <button class="medieval-btn" id="trd-gold-set" ${selfSide.locked ? 'disabled' : ''} style="padding:3px 8px;font-size:11px;">設定</button>
              </div>
              <div class="trade-items-box">${renderOfferList(selfSide.items, !selfSide.locked)}</div>
            </div>

            <div class="trade-col ${partnerSide.locked ? 'locked' : ''}">
              <div class="trade-col-head">
                <strong>對方：${partnerSide.name}</strong>
                <span class="trade-badge ${partnerSide.confirmed ? 'ok' : partnerSide.locked ? 'lock' : ''}">
                  ${partnerSide.confirmed ? '已最終確認' : partnerSide.locked ? '已鎖定' : '編輯中'}
                </span>
              </div>
              <div class="trade-gold-readout">對方交付金幣：<strong>${partnerSide.gold.toLocaleString()}</strong></div>
              <div class="trade-items-box">${renderOfferList(partnerSide.items, false)}</div>
            </div>
          </div>

          <div class="trade-actions-row">
            <button class="medieval-btn primary" id="trd-lock-btn" ${selfSide.locked ? 'disabled' : ''}>1. 鎖定交易內容</button>
            <button class="medieval-btn primary" id="trd-confirm-btn" ${selfSide.locked && partnerSide.locked && !selfSide.confirmed ? '' : 'disabled'}>2. 最終確認交換</button>
          </div>

          <div style="margin-top:12px;">
            <div style="font-size:11px;color:#b8a586;margin-bottom:6px;">點擊行囊道具放入交易欄（持有金幣 ${this.selfGold.toLocaleString()}）：</div>
            <div class="trade-bag-strip">
              ${
                bagItems.length === 0
                  ? '<div style="font-size:11px;color:#78716c;padding:8px;">沒有可放入的未穿戴道具</div>'
                  : bagItems
                      .map((it) => {
                        const tpl = getItemTemplate(it.itemTemplateId);
                        if (!tpl) return '';
                        return `
                          <button type="button" class="trade-bag-chip" data-trd-add="${it.id}" ${selfSide.locked ? 'disabled' : ''}>
                            <span>${it.enchantLevel > 0 ? `+${it.enchantLevel} ` : ''}${tpl.name}${it.quantity > 1 ? ` x${it.quantity}` : ''}</span>
                          </button>
                        `;
                      })
                      .join('')
              }
            </div>
          </div>
        </div>
      </div>
    `;

    this.overlay.querySelector('#trd-cancel-btn')?.addEventListener('click', () => this.callbacks.onCancel());
    this.overlay.querySelector('#trd-lock-btn')?.addEventListener('click', () => this.callbacks.onLock());
    this.overlay.querySelector('#trd-confirm-btn')?.addEventListener('click', () => this.callbacks.onConfirm());
    this.overlay.querySelector('#trd-gold-set')?.addEventListener('click', () => {
      const inp = this.overlay.querySelector('#trd-gold-input') as HTMLInputElement | null;
      this.callbacks.onSetGold(Number(inp?.value ?? 0));
    });
    this.overlay.querySelectorAll<HTMLElement>('[data-trd-add]').forEach((btn) => {
      btn.addEventListener('click', () => this.callbacks.onAddItem(btn.dataset.trdAdd!, 1));
    });
    this.overlay.querySelectorAll<HTMLElement>('[data-trd-rem]').forEach((btn) => {
      btn.addEventListener('click', () => this.callbacks.onRemoveItem(btn.dataset.trdRem!));
    });
  }
}
