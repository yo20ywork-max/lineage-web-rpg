import {
  POLYMORPH_LIST,
  type InventoryItem,
  type PlayerPrivateState,
  type PolymorphId,
} from '@lineage/shared';
import { getSvgIcon } from '../engine/ItemIcons.js';

export interface PolymorphModalCallbacks {
  onPolymorph: (polyId: PolymorphId, scrollItemId?: string) => void;
}

export class PolymorphModal {
  private overlay: HTMLElement;
  private callbacks: PolymorphModalCallbacks;
  private isOpen = false;
  private self: PlayerPrivateState | null = null;
  private inventory: InventoryItem[] = [];
  private preselectedScrollId?: string;

  constructor(overlay: HTMLElement, callbacks: PolymorphModalCallbacks) {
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
    const totalScrolls = this.inventory
      .filter((i) => i.itemTemplateId === 'scr_poly')
      .reduce((acc, i) => acc + i.quantity, 0);
    const activePolyId =
      self.buffs.polyId && (self.buffs.polyUntil ?? 0) > Date.now() ? self.buffs.polyId : null;

    this.overlay.innerHTML = `
      <div class="medieval-panel modal-box" style="max-width:620px;">
        <div class="modal-header">
          <div class="modal-title-group">
            <h3>變身法典</h3>
            <span class="modal-subtitle">消耗 1 張變身卷軸化身為經典魔物・大幅強化攻速與移速</span>
          </div>
          <div class="modal-header-right">
            <span class="gold-readout">變身卷軸 x${totalScrolls}</span>
            <button class="medieval-btn" id="poly-close-btn">關閉</button>
          </div>
        </div>
        <div class="modal-body">
          <div class="npc-greeting-box">
            變身期間攻速與移速會與綠水／二段加速疊加；且同階以下非首領主動怪物將不會主動攻擊您。
          </div>
          <div class="tp-grid">
            ${POLYMORPH_LIST.map((p) => {
              const unlocked = self.level >= p.minLevel;
              const isActive = activePolyId === p.id;
              const atkBonus = Math.round((1 / p.atkSpeedMult - 1) * 100);
              const moveBonus = Math.round((p.moveSpeedMult - 1) * 100);
              return `
                <div class="tp-row ${isActive ? 'poly-active-row' : ''}">
                  <div class="icon-box" style="width:42px;height:42px;">${getSvgIcon('scr_poly')}</div>
                  <div style="flex:1;min-width:0;">
                    <div class="tp-title">
                      <span>${p.name}${isActive ? '（變身中）' : ''}</span>
                      <span class="tp-level-tag">需 Lv.${p.minLevel}</span>
                    </div>
                    <div class="tp-meta">攻速 +${atkBonus}%・移速 +${moveBonus}%・免主動怪 ≤ Lv.${p.maxMonsterLevelAvoid}</div>
                    <div class="tp-desc">${p.description}</div>
                  </div>
                  <div class="tp-action">
                    <button
                      class="medieval-btn primary"
                      data-poly-id="${p.id}"
                      ${unlocked && totalScrolls > 0 ? '' : 'disabled'}
                    >${unlocked ? '變身' : `Lv.${p.minLevel}`}</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    this.overlay.querySelector('#poly-close-btn')?.addEventListener('click', () => this.close());
    this.overlay.querySelectorAll<HTMLElement>('[data-poly-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const polyId = btn.dataset.polyId as PolymorphId;
        this.callbacks.onPolymorph(polyId, this.preselectedScrollId);
        this.close();
      });
    });
  }
}
