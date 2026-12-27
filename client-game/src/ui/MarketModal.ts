import {
  getItemTemplate,
  type InventoryItem,
  type MarketListingDoc,
  type StallPublicView,
} from '@lineage/shared';
import { getSvgIcon } from '../engine/ItemIcons.js';

export interface MarketModalCallbacks {
  onSearch: (filters: { query?: string; category?: string; sortBy?: 'price_asc' | 'price_desc' | 'newest' }) => void;
  onCreateListing: (inventoryItemId: string, quantity: number, price: number) => void;
  onBuyListing: (listingId: string) => void;
  onCancelListing: (listingId: string) => void;
  onOpenStall: (title: string, items: Array<{ inventoryItemId: string; quantity: number; unitPrice: number }>) => void;
  onCloseStall: () => void;
  onBuyFromStall: (sellerCharId: string, inventoryItemId: string, quantity: number) => void;
}

export class MarketModal {
  private root: HTMLElement;
  private cb: MarketModalCallbacks;
  private visible = false;
  private tab: 'exchange' | 'sell' | 'stall' | 'view_stall' = 'exchange';
  private listings: MarketListingDoc[] = [];
  private inventory: InventoryItem[] = [];
  private selfCharId = '';
  private selfGold = 0;
  private selfStallTitle: string | null = null;
  private viewedStall: StallPublicView | null = null;
  private searchQuery = '';
  private categoryFilter = 'all';
  private sortBy: 'price_asc' | 'price_desc' | 'newest' = 'newest';
  private draftStallItems = new Map<string, { quantity: number; unitPrice: number }>();

  constructor(container: HTMLElement, cb: MarketModalCallbacks) {
    this.cb = cb;
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop hidden';
    container.appendChild(this.root);
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  openExchange(selfCharId: string, gold: number, inventory: InventoryItem[], stallTitle: string | null): void {
    this.selfCharId = selfCharId;
    this.selfGold = gold;
    this.inventory = inventory;
    this.selfStallTitle = stallTitle;
    this.tab = 'exchange';
    this.visible = true;
    this.root.classList.remove('hidden');
    this.cb.onSearch({ query: this.searchQuery, category: this.categoryFilter, sortBy: this.sortBy });
    this.render();
  }

  openStallSetup(selfCharId: string, gold: number, inventory: InventoryItem[], stallTitle: string | null): void {
    this.selfCharId = selfCharId;
    this.selfGold = gold;
    this.inventory = inventory;
    this.selfStallTitle = stallTitle;
    this.tab = 'stall';
    this.visible = true;
    this.root.classList.remove('hidden');
    this.render();
  }

  openStallViewer(view: StallPublicView | null, selfGold: number): void {
    this.selfGold = selfGold;
    this.viewedStall = view;
    if (!view) {
      if (this.tab === 'view_stall') this.close();
      return;
    }
    this.tab = 'view_stall';
    this.visible = true;
    this.root.classList.remove('hidden');
    this.render();
  }

  updateState(selfCharId: string, gold: number, inventory: InventoryItem[], stallTitle: string | null): void {
    this.selfCharId = selfCharId;
    this.selfGold = gold;
    this.inventory = inventory;
    this.selfStallTitle = stallTitle;
    if (this.visible) this.render();
  }

  setListings(listings: MarketListingDoc[]): void {
    this.listings = listings;
    if (this.visible && (this.tab === 'exchange' || this.tab === 'sell')) {
      this.render();
    }
  }

  close(): void {
    this.visible = false;
    this.root.classList.add('hidden');
  }

  private render(): void {
    const bagItems = this.inventory.filter((i) => !i.isEquipped);

    let bodyHtml = '';
    if (this.tab === 'exchange') {
      const rows = this.listings
        .map((l) => {
          const tpl = getItemTemplate(l.itemTemplateId);
          const isMine = l.sellerCharId === this.selfCharId;
          const ench = l.enchantLevel > 0 ? `+${l.enchantLevel} ` : '';
          return `
            <div class="p3-list-row">
              <div class="p3-row-icon">${getSvgIcon(tpl?.iconKey ?? 'wpn_sword_iron')}</div>
              <div class="p3-row-main">
                <div class="p3-row-title">${ench}${l.itemName}${l.quantity > 1 ? ` x${l.quantity}` : ''}</div>
                <div class="p3-row-sub">賣家：${l.sellerName}</div>
              </div>
              <div class="p3-row-price">${l.price.toLocaleString()} 金幣</div>
              <div class="p3-row-actions">
                ${
                  isMine
                    ? `<button class="btn-bronze-sm" data-cancel-id="${l.id}">下架取回</button>`
                    : `<button class="btn-gold-sm" data-buy-id="${l.id}">購買</button>`
                }
              </div>
            </div>
          `;
        })
        .join('');

      bodyHtml = `
        <div class="p3-filter-bar">
          <input id="mkt-q" class="dark-input" type="text" placeholder="搜尋道具或賣家名稱..." value="${this.searchQuery}" />
          <select id="mkt-cat" class="dark-select">
            <option value="all" ${this.categoryFilter === 'all' ? 'selected' : ''}>全部類別</option>
            <option value="weapon" ${this.categoryFilter === 'weapon' ? 'selected' : ''}>武器</option>
            <option value="armor" ${this.categoryFilter === 'armor' ? 'selected' : ''}>盔甲防具</option>
            <option value="skill_book" ${this.categoryFilter === 'skill_book' ? 'selected' : ''}>魔法書／水晶</option>
            <option value="scroll" ${this.categoryFilter === 'scroll' ? 'selected' : ''}>強化／傳送卷軸</option>
            <option value="potion" ${this.categoryFilter === 'potion' ? 'selected' : ''}>藥水消耗品</option>
          </select>
          <select id="mkt-sort" class="dark-select">
            <option value="newest" ${this.sortBy === 'newest' ? 'selected' : ''}>最新上架</option>
            <option value="price_asc" ${this.sortBy === 'price_asc' ? 'selected' : ''}>價格由低至高</option>
            <option value="price_desc" ${this.sortBy === 'price_desc' ? 'selected' : ''}>價格由高至低</option>
          </select>
          <button id="mkt-search-btn" class="btn-gold-sm">查詢</button>
        </div>
        <div class="p3-scroll-list">
          ${rows || '<div class="p3-empty">目前交易所尚無符合條件的上架商品。</div>'}
        </div>
      `;
    } else if (this.tab === 'sell') {
      const options = bagItems
        .map((it) => {
          const tpl = getItemTemplate(it.itemTemplateId);
          const ench = it.enchantLevel > 0 ? `+${it.enchantLevel} ` : '';
          return `<option value="${it.id}">${ench}${tpl?.name ?? it.itemTemplateId} (持有 ${it.quantity})</option>`;
        })
        .join('');

      bodyHtml = `
        <div class="p3-form-box">
          <div class="p3-hint">選擇未穿戴的背包道具上架至亞丁自由交易所（成交自動扣除 5% 系統手續費，款項由信箱送達）。</div>
          ${
            bagItems.length === 0
              ? '<div class="p3-empty">背包中沒有可上架的未穿戴道具。</div>'
              : `
            <div class="p3-form-row">
              <label>上架道具</label>
              <select id="mkt-sell-item" class="dark-select">${options}</select>
            </div>
            <div class="p3-form-row">
              <label>上架數量</label>
              <input id="mkt-sell-qty" class="dark-input" type="number" min="1" value="1" />
            </div>
            <div class="p3-form-row">
              <label>總售價（金幣）</label>
              <input id="mkt-sell-price" class="dark-input" type="number" min="10" value="500" />
            </div>
            <button id="mkt-create-btn" class="btn-gold-sm">確認上架拍賣</button>
          `
          }
        </div>
      `;
    } else if (this.tab === 'stall') {
      const rows = bagItems
        .map((it) => {
          const tpl = getItemTemplate(it.itemTemplateId);
          const ench = it.enchantLevel > 0 ? `+${it.enchantLevel} ` : '';
          const draft = this.draftStallItems.get(it.id);
          return `
            <div class="p3-list-row">
              <div class="p3-row-icon">${getSvgIcon(tpl?.iconKey ?? 'wpn_sword_iron')}</div>
              <div class="p3-row-main">
                <div class="p3-row-title">${ench}${tpl?.name ?? it.itemTemplateId} x${it.quantity}</div>
                <div class="p3-row-sub">${draft ? `已加入攤位：單價 ${draft.unitPrice.toLocaleString()} 金幣 (x${draft.quantity})` : '未加入攤位'}</div>
              </div>
              <div class="p3-row-actions">
                <input class="dark-input p3-mini-num" type="number" min="1" value="${draft?.unitPrice ?? Math.max(100, tpl?.price ?? 200)}" data-price-for="${it.id}" />
                <button class="btn-bronze-sm" data-toggle-stall="${it.id}">${draft ? '移出' : '加入'}</button>
              </div>
            </div>
          `;
        })
        .join('');

      bodyHtml = `
        <div class="p3-form-box">
          <div class="p3-hint">於說話之島主城安全區可開啟個人攤位，頭頂將立起青銅商舖木牌供其他玩家點擊直購（移動將自動收攤）。</div>
          <div class="p3-filter-bar">
            <input id="stall-title-input" class="dark-input" type="text" maxlength="18" placeholder="輸入商舖招牌名稱..." value="${this.selfStallTitle ?? '亞丁珍寶專賣鋪'}" />
            ${
              this.selfStallTitle
                ? `<button id="stall-close-btn" class="btn-danger-sm">關閉攤位</button>`
                : `<button id="stall-open-btn" class="btn-gold-sm">開張擺攤 (${this.draftStallItems.size})</button>`
            }
          </div>
          <div class="p3-scroll-list">${rows || '<div class="p3-empty">沒有可擺攤的未穿戴道具。</div>'}</div>
        </div>
      `;
    } else if (this.tab === 'view_stall' && this.viewedStall) {
      const s = this.viewedStall;
      const rows = s.items
        .map((it) => {
          const tpl = getItemTemplate(it.itemTemplateId);
          const ench = it.enchantLevel > 0 ? `+${it.enchantLevel} ` : '';
          return `
            <div class="p3-list-row">
              <div class="p3-row-icon">${getSvgIcon(tpl?.iconKey ?? 'wpn_sword_iron')}</div>
              <div class="p3-row-main">
                <div class="p3-row-title">${ench}${it.name}（庫存 ${it.quantity}）</div>
                <div class="p3-row-sub">單價：${it.unitPrice.toLocaleString()} 金幣</div>
              </div>
              <div class="p3-row-actions">
                <button class="btn-gold-sm" data-stall-buy="${it.inventoryItemId}">購買 1 件</button>
              </div>
            </div>
          `;
        })
        .join('');

      bodyHtml = `
        <div class="p3-form-box">
          <div class="p3-hint">店主：【${s.sellerName}】・商舖招牌：「${s.title}」</div>
          <div class="p3-scroll-list">${rows || '<div class="p3-empty">商品已全數售罄。</div>'}</div>
        </div>
      `;
    }

    this.root.innerHTML = `
      <div class="modal-card dark-medieval-panel p3-wide-modal">
        <div class="modal-header">
          <div>
            <h3>亞丁自由交易所與個人商店街</h3>
            <span class="modal-subtitle">持有金幣：${this.selfGold.toLocaleString()} 金幣</span>
          </div>
          <button class="modal-close" id="mkt-close">關閉</button>
        </div>
        ${
          this.tab !== 'view_stall'
            ? `
          <div class="p3-tabs">
            <button class="p3-tab ${this.tab === 'exchange' ? 'active' : ''}" data-tab="exchange">全服交易所布告欄</button>
            <button class="p3-tab ${this.tab === 'sell' ? 'active' : ''}" data-tab="sell">上架拍賣道具</button>
            <button class="p3-tab ${this.tab === 'stall' ? 'active' : ''}" data-tab="stall">個人安全區擺攤</button>
          </div>
        `
            : ''
        }
        ${bodyHtml}
      </div>
    `;

    this.root.querySelector('#mkt-close')?.addEventListener('click', () => this.close());
    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.tab = btn.dataset.tab as 'exchange' | 'sell' | 'stall';
        if (this.tab === 'exchange') {
          this.cb.onSearch({ query: this.searchQuery, category: this.categoryFilter, sortBy: this.sortBy });
        }
        this.render();
      });
    });

    this.root.querySelector('#mkt-search-btn')?.addEventListener('click', () => {
      this.searchQuery = (this.root.querySelector('#mkt-q') as HTMLInputElement)?.value ?? '';
      this.categoryFilter = (this.root.querySelector('#mkt-cat') as HTMLSelectElement)?.value ?? 'all';
      this.sortBy = ((this.root.querySelector('#mkt-sort') as HTMLSelectElement)?.value ?? 'newest') as 'price_asc' | 'price_desc' | 'newest';
      this.cb.onSearch({ query: this.searchQuery, category: this.categoryFilter, sortBy: this.sortBy });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-buy-id]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onBuyListing(b.dataset.buyId!));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-cancel-id]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onCancelListing(b.dataset.cancelId!));
    });

    this.root.querySelector('#mkt-create-btn')?.addEventListener('click', () => {
      const itemId = (this.root.querySelector('#mkt-sell-item') as HTMLSelectElement)?.value;
      const qty = Number((this.root.querySelector('#mkt-sell-qty') as HTMLInputElement)?.value || 1);
      const price = Number((this.root.querySelector('#mkt-sell-price') as HTMLInputElement)?.value || 100);
      if (itemId) {
        this.cb.onCreateListing(itemId, qty, price);
        this.tab = 'exchange';
      }
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-toggle-stall]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.toggleStall!;
        if (this.draftStallItems.has(id)) {
          this.draftStallItems.delete(id);
        } else {
          const it = bagItems.find((i) => i.id === id);
          const priceInput = this.root.querySelector<HTMLInputElement>(`[data-price-for="${id}"]`);
          const unitPrice = Math.max(1, Number(priceInput?.value || 200));
          if (it) this.draftStallItems.set(id, { quantity: it.quantity, unitPrice });
        }
        this.render();
      });
    });

    this.root.querySelector('#stall-open-btn')?.addEventListener('click', () => {
      const title = (this.root.querySelector('#stall-title-input') as HTMLInputElement)?.value ?? '亞丁商舖';
      const items = Array.from(this.draftStallItems.entries()).map(([inventoryItemId, v]) => ({
        inventoryItemId,
        quantity: v.quantity,
        unitPrice: v.unitPrice,
      }));
      this.cb.onOpenStall(title, items);
      this.close();
    });

    this.root.querySelector('#stall-close-btn')?.addEventListener('click', () => {
      this.cb.onCloseStall();
      this.render();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-stall-buy]').forEach((b) => {
      b.addEventListener('click', () => {
        if (!this.viewedStall) return;
        this.cb.onBuyFromStall(this.viewedStall.sellerCharId, b.dataset.stallBuy!, 1);
      });
    });
  }
}
