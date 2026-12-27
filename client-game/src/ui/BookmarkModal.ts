import {
  getRegionNameAt,
  MAX_BOOKMARKS,
  type InventoryItem,
  type PlayerPrivateState,
} from '@lineage/shared';

export interface BookmarkModalCallbacks {
  onAdd: (name: string) => void;
  onDelete: (bookmarkId: string) => void;
  onTeleport: (bookmarkId: string, scrollItemId?: string) => void;
}

export class BookmarkModal {
  private overlay: HTMLElement;
  private callbacks: BookmarkModalCallbacks;
  private isOpen = false;
  private self: PlayerPrivateState | null = null;
  private inventory: InventoryItem[] = [];
  private preselectedScrollId?: string;

  constructor(overlay: HTMLElement, callbacks: BookmarkModalCallbacks) {
    this.overlay = overlay;
    this.callbacks = callbacks;
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });
  }

  updateData(self: PlayerPrivateState, inventory: InventoryItem[]): void {
    this.self = self;
    this.inventory = inventory;
    if (this.isOpen) this.render();
  }

  open(scrollItemId?: string): void {
    this.preselectedScrollId = scrollItemId;
    this.isOpen = true;
    this.overlay.classList.add('open');
    this.render();
  }

  close(): void {
    this.isOpen = false;
    this.preselectedScrollId = undefined;
    this.overlay.classList.remove('open');
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  private render(): void {
    if (!this.self) return;
    const self = this.self;
    const blessedCount = this.inventory
      .filter((i) => i.itemTemplateId === 'scr_teleport_blessed')
      .reduce((acc, i) => acc + i.quantity, 0);
    const curX = Math.round(self.x);
    const curY = Math.round(self.y);
    const curRegion = getRegionNameAt(curX, curY);

    this.overlay.innerHTML = `
      <div class="medieval-panel modal-box" style="max-width:600px;">
        <div class="modal-header">
          <div class="modal-title-group">
            <h3>記憶座標書（${self.bookmarks.length} / ${MAX_BOOKMARKS}）</h3>
            <span class="modal-subtitle">亦可於聊天室輸入 /記憶 名稱 迅速儲存目前位置</span>
          </div>
          <div class="modal-header-right">
            <span class="gold-readout">祝福瞬卷 x${blessedCount}</span>
            <button class="medieval-btn" id="bm-close-btn">關閉</button>
          </div>
        </div>
        <div class="modal-body">
          <form id="bm-add-form" class="bm-add-row">
            <input id="bm-name-input" type="text" maxlength="18" placeholder="為目前座標 (${curX}, ${curY} ${curRegion}) 命名..." />
            <button type="submit" class="medieval-btn primary">記憶目前座標</button>
          </form>
          <div class="tp-grid" style="margin-top:12px;">
            ${
              self.bookmarks.length === 0
                ? '<div style="color:#8d7f68;font-size:12px;text-align:center;padding:24px;">尚未記錄任何座標點。請於上方輸入名稱記憶，或於聊天室輸入「/記憶 練功點」。</div>'
                : self.bookmarks
                    .map(
                      (bm) => `
                  <div class="tp-row">
                    <div style="flex:1;min-width:0;">
                      <div class="tp-title">
                        <span>${this.escapeHtml(bm.name)}</span>
                        <span class="tp-level-tag">(${bm.x}, ${bm.y})</span>
                      </div>
                      <div class="tp-meta">${getRegionNameAt(bm.x, bm.y)}</div>
                    </div>
                    <div style="display:flex;gap:6px;align-items:center;">
                      <button class="medieval-btn primary" data-bm-tp="${bm.id}" ${blessedCount > 0 ? '' : 'disabled'}>祝福瞬移</button>
                      <button class="medieval-btn danger" data-bm-del="${bm.id}">刪除</button>
                    </div>
                  </div>
                `,
                    )
                    .join('')
            }
          </div>
        </div>
      </div>
    `;

    this.overlay.querySelector('#bm-close-btn')?.addEventListener('click', () => this.close());
    const form = this.overlay.querySelector('#bm-add-form') as HTMLFormElement | null;
    const input = this.overlay.querySelector('#bm-name-input') as HTMLInputElement | null;
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = input?.value.trim() ?? '';
      if (!val) return;
      this.callbacks.onAdd(val);
      if (input) input.value = '';
    });

    this.overlay.querySelectorAll<HTMLElement>('[data-bm-tp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.bmTp!;
        this.callbacks.onTeleport(id, this.preselectedScrollId);
        this.close();
      });
    });

    this.overlay.querySelectorAll<HTMLElement>('[data-bm-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onDelete(btn.dataset.bmDel!);
      });
    });
  }

  private escapeHtml(str: string): string {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
}
