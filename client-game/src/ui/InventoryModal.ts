import {
  CLASSES,
  getAlignmentLabel,
  getItemTemplate,
  SAFE_ENCHANT_ARMOR,
  SAFE_ENCHANT_WEAPON,
  type EquipSlot,
  type InventoryItem,
  type PlayerPrivateState,
  type ServerConfig,
} from '@lineage/shared';
import { getSvgIcon } from '../engine/ItemIcons.js';

const SLOT_LABELS: Record<EquipSlot, string> = {
  weapon: '武器',
  armor: '盔甲',
  helmet: '頭盔',
  shield: '盾牌',
};

export interface InventoryModalCallbacks {
  onEquip: (inventoryItemId: string) => void;
  onUseItem: (inventoryItemId: string) => void;
  onEnchant: (scrollItemId: string, targetItemId: string) => void;
}

export class InventoryModal {
  private overlay: HTMLElement;
  private callbacks: InventoryModalCallbacks;
  private isOpen = false;
  private activeScrollId: string | null = null;

  private self: PlayerPrivateState | null = null;
  private inventory: InventoryItem[] = [];
  private config: ServerConfig = { expRate: 1, dropRate: 1, enchantBaseSuccessRate: 33 };

  constructor(overlay: HTMLElement, callbacks: InventoryModalCallbacks) {
    this.overlay = overlay;
    this.callbacks = callbacks;

    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) {
        this.close();
      }
    });
  }

  updateData(self: PlayerPrivateState, inventory: InventoryItem[], config: ServerConfig): void {
    this.self = self;
    this.inventory = inventory;
    this.config = config;
    if (this.activeScrollId !== null && !this.inventory.some((i) => i.id === this.activeScrollId)) {
      this.activeScrollId = null;
    }
    if (this.isOpen) {
      this.render();
    }
  }

  open(preselectScrollId?: string): void {
    this.isOpen = true;
    if (preselectScrollId !== undefined) {
      this.activeScrollId = preselectScrollId;
    }
    this.overlay.classList.add('open');
    this.render();
  }

  close(): void {
    this.isOpen = false;
    this.activeScrollId = null;
    this.overlay.classList.remove('open');
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  private getEnchantChance(item: InventoryItem): number {
    const tpl = getItemTemplate(item.itemTemplateId);
    if (!tpl) return 0;
    const isWeapon = tpl.category === 'weapon';
    const safeLimit = tpl.safeEnchant ?? (isWeapon ? SAFE_ENCHANT_WEAPON : SAFE_ENCHANT_ARMOR);
    if (item.enchantLevel < safeLimit) return 100;
    const over = item.enchantLevel - safeLimit;
    return Math.max(5, this.config.enchantBaseSuccessRate - over * 8);
  }

  private isEligibleEnchantTarget(item: InventoryItem): boolean {
    if (this.activeScrollId === null) return false;
    const scroll = this.inventory.find((i) => i.id === this.activeScrollId);
    if (!scroll) return false;
    const sTpl = getItemTemplate(scroll.itemTemplateId);
    const tTpl = getItemTemplate(item.itemTemplateId);
    if (!sTpl || !tTpl) return false;
    if (sTpl.category === 'scroll_weapon') return tTpl.category === 'weapon';
    if (sTpl.category === 'scroll_armor') {
      return tTpl.category === 'armor' || tTpl.category === 'helmet' || tTpl.category === 'shield';
    }
    return false;
  }

  private render(): void {
    if (!this.self) return;
    const activeScroll = this.activeScrollId ? this.inventory.find((i) => i.id === this.activeScrollId) : undefined;
    const activeScrollTpl = activeScroll ? getItemTemplate(activeScroll.itemTemplateId) : undefined;

    const equippedBySlot = new Map<EquipSlot, InventoryItem>();
    for (const item of this.inventory) {
      if (item.isEquipped && item.equipSlot) {
        equippedBySlot.set(item.equipSlot, item);
      }
    }

    const backpackItems = this.inventory.filter((i) => !i.isEquipped);

    this.overlay.innerHTML = `
      <div class="medieval-panel modal-box">
        <div class="modal-header">
          <h3>🎒 裝備欄、角色屬性與背包衝裝</h3>
          <div style="display:flex;align-items:center;gap:12px;">
            <span style="color:#facc15;font-weight:700;font-size:13px;">💰 金幣：${this.self.gold.toLocaleString()}</span>
            <button class="medieval-btn" id="inv-close-btn">關閉 (ESC)</button>
          </div>
        </div>
        <div class="modal-body">
          ${
            activeScroll && activeScrollTpl
              ? `
            <div class="enchant-banner">
              <div>
                ✨ <strong>衝裝模式進行中</strong>：已選擇【${activeScrollTpl.name}】(剩餘 ${activeScroll.quantity} 張)，請直接點擊下方發亮的「已穿戴裝備」或「背包裝備」進行強化！
              </div>
              <button class="medieval-btn" id="cancel-enchant-btn">取消衝裝</button>
            </div>
          `
              : ''
          }

          <div class="inv-layout">
            <!-- Left: Character Stats & Equipped Slots -->
            <div>
              <div style="background:#120e0b;border:1px solid #4e3b23;border-radius:4px;padding:10px;margin-bottom:10px;font-size:12px;line-height:1.65;">
                <div style="color:#fde68a;font-weight:700;font-size:14px;">${this.self.name}</div>
                <div style="color:#c8b698;">Lv.${this.self.level} ${CLASSES[this.self.classType].name}</div>
                <div style="margin-top:4px;display:grid;grid-template-columns:1fr 1fr;gap:4px;">
                  <div>攻擊力：<strong style="color:#f87171;">${this.self.atk}</strong></div>
                  <div>防禦力：<strong style="color:#60a5fa;">${this.self.def}</strong></div>
                  <div>HP：${this.self.hp}/${this.self.maxHp}</div>
                  <div>MP：${this.self.mp}/${this.self.maxMp}</div>
                </div>
                <div style="margin-top:4px;color:#93c5fd;">
                  正義值：${this.self.alignment} (${getAlignmentLabel(this.self.alignment)})
                </div>
              </div>

              <div style="font-size:12px;color:#d4af37;font-weight:700;margin-bottom:6px;">已穿戴裝備（支援直接衝裝）</div>
              ${(['weapon', 'armor', 'helmet', 'shield'] as EquipSlot[])
                .map((slot) => {
                  const eq = equippedBySlot.get(slot);
                  const tpl = eq ? getItemTemplate(eq.itemTemplateId) : undefined;
                  const eligible = eq ? this.isEligibleEnchantTarget(eq) : false;
                  const chance = eq ? this.getEnchantChance(eq) : 0;
                  return `
                  <div class="equip-slot-row ${eligible ? 'enchant-target' : ''}" data-eq-item-id="${eq?.id ?? ''}" data-eligible="${eligible ? '1' : '0'}">
                    <div class="icon-box">${tpl ? getSvgIcon(tpl.iconKey) : '<span style="font-size:11px;color:#57534e;">空</span>'}</div>
                    <div style="flex:1;min-width:0;">
                      <div style="font-size:11px;color:#a8987c;">${SLOT_LABELS[slot]}</div>
                      ${
                        eq && tpl
                          ? `
                        <div style="font-size:12px;font-weight:700;color:${eq.enchantLevel >= 7 ? '#fde047' : '#f3e8d2'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                          ${eq.enchantLevel > 0 ? `+${eq.enchantLevel} ` : ''}${tpl.name}
                        </div>
                        <div style="font-size:10px;color:#94a3b8;">
                          ${tpl.atk ? `ATK +${tpl.atk + eq.enchantLevel * 3}` : ''}${tpl.def ? `DEF +${tpl.def + eq.enchantLevel * 2}` : ''}
                          ${eligible ? ` <span style="color:#4ade80;font-weight:700;">[點擊強化 ${chance}%]</span>` : ''}
                        </div>
                      `
                          : '<div style="font-size:12px;color:#57534e;">尚未裝備</div>'
                      }
                    </div>
                    ${
                      eq && !eligible
                        ? `<button class="medieval-btn" data-unequip-id="${eq.id}" style="padding:3px 7px;font-size:11px;">卸下</button>`
                        : ''
                    }
                  </div>
                `;
                })
                .join('')}
            </div>

            <!-- Right: Backpack Grid -->
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <span style="font-size:12px;color:#d4af37;font-weight:700;">冒險背包 (${backpackItems.length} 項)</span>
                <span style="font-size:11px;color:#a8987c;">提示：武器安定 +6 / 防具安定 +4，過安定失敗裝備蒸發</span>
              </div>
              <div class="inv-grid">
                ${
                  backpackItems.length === 0
                    ? '<div style="color:#78716c;font-size:12px;grid-column:1/-1;padding:24px;text-align:center;">背包目前空空如也</div>'
                    : backpackItems
                        .map((item) => {
                          const tpl = getItemTemplate(item.itemTemplateId);
                          if (!tpl) return '';
                          const isScroll = tpl.category === 'scroll_weapon' || tpl.category === 'scroll_armor';
                          const isEquip = Boolean(tpl.equipSlot);
                          const isConsumable = tpl.category === 'potion' || tpl.category === 'scroll_return';
                          const eligible = this.isEligibleEnchantTarget(item);
                          const chance = isEquip ? this.getEnchantChance(item) : 0;
                          const isSelectedScroll = this.activeScrollId === item.id;

                          return `
                          <div class="inv-item-card ${item.enchantLevel >= 7 ? 'enchant-glow' : ''} ${eligible ? 'enchant-target' : ''} ${isSelectedScroll ? 'enchant-glow' : ''}" data-bp-item-id="${item.id}" data-eligible="${eligible ? '1' : '0'}">
                            <div style="display:flex;align-items:center;gap:7px;">
                              <div class="icon-box">${getSvgIcon(tpl.iconKey)}</div>
                              <div style="flex:1;min-width:0;">
                                <div style="font-size:12px;font-weight:700;color:${item.enchantLevel >= 7 ? '#fde047' : '#f3e8d2'};line-height:1.25;">
                                  ${item.enchantLevel > 0 ? `+${item.enchantLevel} ` : ''}${tpl.name}
                                </div>
                                ${item.quantity > 1 ? `<div style="font-size:11px;color:#fbbf24;">數量：x${item.quantity}</div>` : ''}
                              </div>
                            </div>
                            <div style="font-size:10px;color:#a8987c;line-height:1.35;">
                              ${tpl.atk ? `ATK +${tpl.atk + item.enchantLevel * 3} ` : ''}
                              ${tpl.def ? `DEF +${tpl.def + item.enchantLevel * 2} ` : ''}
                              ${!tpl.atk && !tpl.def ? tpl.description.slice(0, 26) : ''}
                            </div>
                            <div style="display:flex;gap:4px;margin-top:auto;">
                              ${
                                eligible
                                  ? `<button class="medieval-btn primary" data-do-enchant-id="${item.id}" style="width:100%;padding:4px;font-size:11px;">強化 (${chance}%)</button>`
                                  : isScroll
                                    ? `<button class="medieval-btn primary" data-select-scroll-id="${item.id}" style="width:100%;padding:4px;font-size:11px;">使用衝裝</button>`
                                    : isEquip
                                      ? `<button class="medieval-btn" data-equip-id="${item.id}" style="width:100%;padding:4px;font-size:11px;">穿戴</button>`
                                      : isConsumable
                                        ? `<button class="medieval-btn" data-use-id="${item.id}" style="width:100%;padding:4px;font-size:11px;">使用</button>`
                                        : ''
                              }
                            </div>
                          </div>
                        `;
                        })
                        .join('')
                }
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    this.overlay.querySelector('#inv-close-btn')?.addEventListener('click', () => this.close());
    this.overlay.querySelector('#cancel-enchant-btn')?.addEventListener('click', () => {
      this.activeScrollId = null;
      this.render();
    });

    // Clicking an eligible equipped item triggers enchant
    this.overlay.querySelectorAll<HTMLElement>('[data-eq-item-id]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        if (el.dataset.eligible === '1' && this.activeScrollId !== null) {
          const targetId = el.dataset.eqItemId;
          if (targetId) {
            this.callbacks.onEnchant(this.activeScrollId, targetId);
          }
        }
      });
    });

    // Unequip buttons
    this.overlay.querySelectorAll<HTMLElement>('[data-unequip-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (btn.dataset.unequipId) this.callbacks.onEquip(btn.dataset.unequipId);
      });
    });

    // Equip buttons
    this.overlay.querySelectorAll<HTMLElement>('[data-equip-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (btn.dataset.equipId) this.callbacks.onEquip(btn.dataset.equipId);
      });
    });

    // Use consumable buttons
    this.overlay.querySelectorAll<HTMLElement>('[data-use-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (btn.dataset.useId) this.callbacks.onUseItem(btn.dataset.useId);
      });
    });

    // Select scroll for enchanting
    this.overlay.querySelectorAll<HTMLElement>('[data-select-scroll-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.activeScrollId = btn.dataset.selectScrollId ?? null;
        this.render();
      });
    });

    // Execute enchant on backpack target
    this.overlay.querySelectorAll<HTMLElement>('[data-do-enchant-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.activeScrollId !== null && btn.dataset.doEnchantId) {
          this.callbacks.onEnchant(this.activeScrollId, btn.dataset.doEnchantId);
        }
      });
    });
  }
}
