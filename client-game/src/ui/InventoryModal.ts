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
import { assets } from '../engine/AssetLoader.js';
import { getSvgIcon } from '../engine/ItemIcons.js';

const SLOT_LABELS: Record<EquipSlot | 'cloak', string> = {
  helmet: '頭盔',
  weapon: '武器',
  armor: '盔甲',
  shield: '盾牌',
  cloak: '斗篷',
};

const CLASS_CLOAK_NAME: Record<string, string> = {
  royal: '王室緋紅斗篷（預設）',
  knight: '騎士鋼紋披風（預設）',
  elf: '精靈暗林斗篷（預設）',
  wizard: '秘法星紋披風（預設）',
};

const RARITY_COLOR: Record<string, string> = {
  common: '#e8dcc4',
  uncommon: '#7ec896',
  rare: '#7cb5ec',
  epic: '#e6b84c',
};

const BACKPACK_SLOTS = 30; // Classic 5x6 high-density cast-iron slot grid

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
  private lastEnchantFlash: { itemId: string; ok: boolean; at: number } | null = null;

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
    // Detect enchant feedback flash when item enchantLevel increased
    if (this.lastEnchantFlash && Date.now() - this.lastEnchantFlash.at > 900) {
      this.lastEnchantFlash = null;
    }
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

  private renderPaperdollSlot(slot: EquipSlot, item: InventoryItem | undefined): string {
    const tpl = item ? getItemTemplate(item.itemTemplateId) : undefined;
    const eligible = item ? this.isEligibleEnchantTarget(item) : false;
    const isFlash = item && this.lastEnchantFlash?.itemId === item.id;

    return `
      <div
        class="pd-slot pd-slot-${slot} ${item ? 'occupied' : 'empty'} ${item && item.enchantLevel >= 7 ? 'enchant-high' : ''} ${eligible ? 'enchant-target' : ''} ${isFlash ? 'enchant-burst' : ''}"
        data-item-id="${item?.id ?? ''}"
        data-slot-kind="equip"
        data-slot-name="${slot}"
        data-eligible="${eligible ? '1' : '0'}"
      >
        <span class="pd-slot-label">${SLOT_LABELS[slot]}</span>
        ${
          item && tpl
            ? `
          <div class="slot-icon-wrap">${getSvgIcon(tpl.iconKey)}</div>
          ${item.enchantLevel > 0 ? `<span class="slot-ench">+${item.enchantLevel}</span>` : ''}
        `
            : `<span class="pd-empty-mark">${SLOT_LABELS[slot]}</span>`
        }
      </div>
    `;
  }

  private buildTooltipHtml(item: InventoryItem, isEquipped: boolean): string {
    const tpl = getItemTemplate(item.itemTemplateId);
    if (!tpl) return '';
    const color = item.enchantLevel >= 7 ? '#fde047' : RARITY_COLOR[tpl.rarity] ?? '#e8dcc4';
    const isScroll = tpl.category === 'scroll_weapon' || tpl.category === 'scroll_armor';
    const isEquip = Boolean(tpl.equipSlot);
    const eligible = this.isEligibleEnchantTarget(item);
    const safeLimit = tpl.safeEnchant ?? (tpl.category === 'weapon' ? SAFE_ENCHANT_WEAPON : SAFE_ENCHANT_ARMOR);
    const lines: string[] = [];

    if (tpl.atk) lines.push(`攻擊力：+${tpl.atk + item.enchantLevel * 3}${item.enchantLevel > 0 ? `（含強化 +${item.enchantLevel * 3}）` : ''}`);
    if (tpl.def) lines.push(`防禦力：+${tpl.def + item.enchantLevel * 2}${item.enchantLevel > 0 ? `（含強化 +${item.enchantLevel * 2}）` : ''}`);
    if (tpl.maxHpBonus) lines.push(`最大體力：+${tpl.maxHpBonus}`);
    if (tpl.maxMpBonus) lines.push(`最大魔力：+${tpl.maxMpBonus}`);
    if (tpl.healHp) lines.push(`立即恢復體力：+${tpl.healHp}`);
    if (tpl.hasteDurationMs) lines.push(`加速效果：持續 ${Math.round(tpl.hasteDurationMs / 1000)} 秒`);
    if (isEquip) lines.push(`安定值：+${safeLimit}（超過失敗將蒸發碎裂）`);

    let hint = '';
    if (eligible) {
      hint = `<div class="tt-hint enchant">單擊此格：立即強化（成功率 ${this.getEnchantChance(item)}%）</div>`;
    } else if (isScroll) {
      hint = '<div class="tt-hint enchant">單擊或雙擊：進入強化選擇模式</div>';
    } else if (isEquip) {
      hint = isEquipped
        ? '<div class="tt-hint">雙擊：卸下裝備放回背包</div>'
        : '<div class="tt-hint">雙擊：立即穿戴此裝備</div>';
    } else {
      hint = '<div class="tt-hint">雙擊：立即使用道具</div>';
    }

    return `
      <div class="tt-title" style="color:${color};">
        ${item.enchantLevel > 0 ? `+${item.enchantLevel} ` : ''}${tpl.name}
        ${item.quantity > 1 ? ` <span style="color:#c8b698;font-weight:400;">x${item.quantity}</span>` : ''}
      </div>
      <div class="tt-desc">${tpl.description}</div>
      ${lines.length ? `<div class="tt-stats">${lines.map((l) => `<div>${l}</div>`).join('')}</div>` : ''}
      ${hint}
    `;
  }

  private render(): void {
    if (!this.self) return;
    const self = this.self;
    const activeScroll = this.activeScrollId ? this.inventory.find((i) => i.id === this.activeScrollId) : undefined;
    const activeScrollTpl = activeScroll ? getItemTemplate(activeScroll.itemTemplateId) : undefined;

    const equippedBySlot = new Map<EquipSlot, InventoryItem>();
    for (const item of this.inventory) {
      if (item.isEquipped && item.equipSlot) {
        equippedBySlot.set(item.equipSlot, item);
      }
    }

    const backpackItems = this.inventory.filter((i) => !i.isEquipped);
    const totalSlots = Math.max(BACKPACK_SLOTS, Math.ceil(backpackItems.length / 5) * 5);

    const gridCellsHtml: string[] = [];
    for (let idx = 0; idx < totalSlots; idx++) {
      const item = backpackItems[idx];
      if (!item) {
        gridCellsHtml.push('<div class="grid-slot empty"></div>');
        continue;
      }
      const tpl = getItemTemplate(item.itemTemplateId);
      if (!tpl) {
        gridCellsHtml.push('<div class="grid-slot empty"></div>');
        continue;
      }
      const eligible = this.isEligibleEnchantTarget(item);
      const isSelectedScroll = this.activeScrollId === item.id;
      const isFlash = this.lastEnchantFlash?.itemId === item.id;

      gridCellsHtml.push(`
        <div
          class="grid-slot occupied ${item.enchantLevel >= 7 ? 'enchant-high' : ''} ${eligible ? 'enchant-target' : ''} ${isSelectedScroll ? 'scroll-active' : ''} ${isFlash ? 'enchant-burst' : ''}"
          data-item-id="${item.id}"
          data-slot-kind="backpack"
          data-eligible="${eligible ? '1' : '0'}"
        >
          <div class="slot-icon-wrap">${getSvgIcon(tpl.iconKey)}</div>
          ${item.enchantLevel > 0 ? `<span class="slot-ench">+${item.enchantLevel}</span>` : ''}
          ${item.quantity > 1 ? `<span class="slot-qty">${item.quantity}</span>` : ''}
        </div>
      `);
    }

    this.overlay.innerHTML = `
      <div class="medieval-panel modal-box inv-classic-box ${activeScroll ? 'enchant-cursor-mode' : ''}">
        <div class="modal-header">
          <div class="modal-title-group">
            <h3>裝備與行囊</h3>
            <span class="modal-subtitle">雙擊穿脫或使用・單擊卷軸啟動強化</span>
          </div>
          <div class="modal-header-right">
            <span class="gold-readout">金幣 ${self.gold.toLocaleString()}</span>
            <button class="medieval-btn" id="inv-close-btn">關閉</button>
          </div>
        </div>

        <div class="modal-body inv-classic-body">
          ${
            activeScroll && activeScrollTpl
              ? `
            <div class="enchant-banner">
              <div>
                <strong>強化施法中</strong>：已備妥【${activeScrollTpl.name}】（餘 ${activeScroll.quantity} 張），請直接單擊發光裝備格進行強化。
              </div>
              <button class="medieval-btn" id="cancel-enchant-btn">取消施法</button>
            </div>
          `
              : ''
          }

          <div class="inv-paperdoll-layout">
            <!-- Left: Classic Lineage Paperdoll + Stat Ledger -->
            <div class="paperdoll-column">
              <div class="paperdoll-stage">
                <canvas id="paperdoll-hero-canvas" width="132" height="156"></canvas>
                ${this.renderPaperdollSlot('helmet', equippedBySlot.get('helmet'))}
                ${this.renderPaperdollSlot('weapon', equippedBySlot.get('weapon'))}
                ${this.renderPaperdollSlot('armor', equippedBySlot.get('armor'))}
                ${this.renderPaperdollSlot('shield', equippedBySlot.get('shield'))}
                <div class="pd-slot pd-slot-cloak occupied cosmetic" data-slot-kind="cloak">
                  <span class="pd-slot-label">${SLOT_LABELS.cloak}</span>
                  <span class="pd-cloak-crest">${CLASSES[self.classType].name}</span>
                </div>
              </div>

              <div class="stat-ledger">
                <div class="ledger-head">
                  <span class="ledger-name">${self.name}</span>
                  <span class="ledger-class">Lv.${self.level} ${CLASSES[self.classType].name}</span>
                </div>
                <div class="ledger-grid">
                  <div class="ledger-cell"><span>攻擊力</span><strong class="val-atk">${self.atk}</strong></div>
                  <div class="ledger-cell"><span>防禦力</span><strong class="val-def">${self.def}</strong></div>
                  <div class="ledger-cell"><span>體力</span><strong>${self.hp}/${self.maxHp}</strong></div>
                  <div class="ledger-cell"><span>魔力</span><strong>${self.mp}/${self.maxMp}</strong></div>
                </div>
                <div class="ledger-align">正義值 ${self.alignment}（${getAlignmentLabel(self.alignment)}）</div>
              </div>
            </div>

            <!-- Right: High-Density 5x6 Cast-Iron Slot Grid -->
            <div class="backpack-column">
              <div class="backpack-bar">
                <span class="bp-title">冒險行囊（${backpackItems.length} / ${totalSlots}）</span>
                <span class="bp-rule">武器安定 +6・防具安定 +4</span>
              </div>
              <div class="inv-slot-grid">
                ${gridCellsHtml.join('')}
              </div>
            </div>
          </div>
        </div>
        <div id="inv-tooltip" class="inv-tooltip"></div>
      </div>
    `;

    // Render hero portrait inside paperdoll niche
    const pdCanvas = this.overlay.querySelector('#paperdoll-hero-canvas') as HTMLCanvasElement | null;
    if (pdCanvas) {
      const pctx = pdCanvas.getContext('2d');
      if (pctx) {
        pctx.clearRect(0, 0, pdCanvas.width, pdCanvas.height);
        const spriteKey = `hero_${self.classType}`;
        const sprite = assets.getSprite(spriteKey);
        // Subtle radial stone backdrop glow
        const g = pctx.createRadialGradient(66, 92, 8, 66, 92, 64);
        g.addColorStop(0, 'rgba(182, 144, 76, 0.16)');
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        pctx.fillStyle = g;
        pctx.fillRect(0, 0, 132, 156);
        // Contact shadow
        pctx.fillStyle = 'rgba(0,0,0,0.55)';
        pctx.beginPath();
        pctx.ellipse(66, 136, 26, 9, 0, 0, Math.PI * 2);
        pctx.fill();
        if (sprite) {
          const row = sprite.spec.rows >= 8 ? 5 : 0;
          const dh = 136;
          const dw = Math.round((sprite.cellW / Math.max(1, sprite.cellH)) * dh);
          pctx.drawImage(
            sprite.img,
            0,
            row * sprite.cellH,
            sprite.cellW,
            sprite.cellH,
            66 - dw * sprite.spec.anchorX,
            138 - dh * sprite.spec.anchorY,
            dw,
            dh,
          );
        }
      }
    }

    const tooltip = this.overlay.querySelector('#inv-tooltip') as HTMLElement;
    const modalBox = this.overlay.querySelector('.inv-classic-box') as HTMLElement;

    const showTooltip = (e: MouseEvent, html: string) => {
      tooltip.innerHTML = html;
      tooltip.style.display = 'block';
      const boxRect = modalBox.getBoundingClientRect();
      let left = e.clientX - boxRect.left + 14;
      let top = e.clientY - boxRect.top + 14;
      const tw = tooltip.offsetWidth || 220;
      const th = tooltip.offsetHeight || 110;
      if (left + tw > boxRect.width - 10) left = e.clientX - boxRect.left - tw - 14;
      if (top + th > boxRect.height - 10) top = boxRect.height - th - 10;
      tooltip.style.left = `${Math.max(8, left)}px`;
      tooltip.style.top = `${Math.max(8, top)}px`;
    };

    const hideTooltip = () => {
      tooltip.style.display = 'none';
    };

    this.overlay.querySelector('#inv-close-btn')?.addEventListener('click', () => this.close());
    this.overlay.querySelector('#cancel-enchant-btn')?.addEventListener('click', () => {
      this.activeScrollId = null;
      this.render();
    });

    // Cloak cosmetic slot tooltip
    const cloakEl = this.overlay.querySelector('[data-slot-kind="cloak"]') as HTMLElement | null;
    if (cloakEl) {
      const cloakHtml = `
        <div class="tt-title" style="color:#d4af52;">${CLASS_CLOAK_NAME[self.classType] ?? '冒險者披風'}</div>
        <div class="tt-desc">各職業專屬制式披風，展現亞丁戰士的榮耀徽記。</div>
      `;
      cloakEl.addEventListener('mouseenter', (e) => showTooltip(e as MouseEvent, cloakHtml));
      cloakEl.addEventListener('mousemove', (e) => showTooltip(e as MouseEvent, cloakHtml));
      cloakEl.addEventListener('mouseleave', hideTooltip);
    }

    // Bind hover Tooltip, single-click Scroll/Enchant, and double-click Equip/Use on all slots
    this.overlay.querySelectorAll<HTMLElement>('[data-item-id]').forEach((el) => {
      const itemId = el.dataset.itemId;
      if (!itemId) return;
      const item = this.inventory.find((i) => i.id === itemId);
      if (!item) return;
      const tpl = getItemTemplate(item.itemTemplateId);
      if (!tpl) return;
      const isEquipped = el.dataset.slotKind === 'equip';

      el.addEventListener('mouseenter', (e) => showTooltip(e as MouseEvent, this.buildTooltipHtml(item, isEquipped)));
      el.addEventListener('mousemove', (e) => showTooltip(e as MouseEvent, this.buildTooltipHtml(item, isEquipped)));
      el.addEventListener('mouseleave', hideTooltip);

      el.addEventListener('click', () => {
        if (this.activeScrollId !== null && el.dataset.eligible === '1') {
          this.lastEnchantFlash = { itemId: item.id, ok: true, at: Date.now() };
          this.callbacks.onEnchant(this.activeScrollId, item.id);
          return;
        }
        if (tpl.category === 'scroll_weapon' || tpl.category === 'scroll_armor') {
          this.activeScrollId = this.activeScrollId === item.id ? null : item.id;
          this.render();
        }
      });

      el.addEventListener('dblclick', () => {
        if (this.activeScrollId !== null) return;
        if (tpl.category === 'scroll_weapon' || tpl.category === 'scroll_armor') {
          this.activeScrollId = item.id;
          this.render();
        } else if (tpl.equipSlot) {
          this.callbacks.onEquip(item.id);
        } else if (tpl.category === 'potion' || tpl.category === 'scroll_return') {
          this.callbacks.onUseItem(item.id);
        }
      });
    });
  }
}
