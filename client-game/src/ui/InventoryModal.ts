import {
  CLASSES,
  getAlignmentLabel,
  getItemTemplate,
  getItemWeight,
  isArmorEnchantableCategory,
  SAFE_ENCHANT_ARMOR,
  SAFE_ENCHANT_WEAPON,
  type EquipSlot,
  type InventoryItem,
  type PlayerPrivateState,
  type ServerConfig,
  type StatKey,
} from '@lineage/shared';
import { assets } from '../engine/AssetLoader.js';
import { getSvgIcon } from '../engine/ItemIcons.js';

const SLOT_LABELS: Record<EquipSlot, string> = {
  helmet: '頭盔',
  necklace: '項鍊',
  earring_l: '左耳',
  earring_r: '右耳',
  weapon: '武器',
  armor: '盔甲',
  shield: '盾牌',
  cloak: '斗篷',
  undershirt: '內衣',
  gloves: '手套',
  belt: '腰帶',
  boots: '長靴',
  ring_l: '左戒',
  ring_r: '右戒',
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
  onAllocateStat?: (stat: StatKey) => void;
  onOpenPolymorph?: (scrollItemId: string) => void;
  onOpenBookmarks?: (scrollItemId: string) => void;
}

function isEnchantScrollCategory(cat: string): boolean {
  return (
    cat === 'scroll_weapon' ||
    cat === 'scroll_armor' ||
    cat === 'scroll_weapon_blessed' ||
    cat === 'scroll_armor_blessed' ||
    cat === 'scroll_weapon_cursed' ||
    cat === 'scroll_armor_cursed'
  );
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
    const activeScroll = this.activeScrollId ? this.inventory.find((i) => i.id === this.activeScrollId) : undefined;
    const sTpl = activeScroll ? getItemTemplate(activeScroll.itemTemplateId) : undefined;
    if (sTpl && (sTpl.category === 'scroll_weapon_cursed' || sTpl.category === 'scroll_armor_cursed')) {
      return 100;
    }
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
    const isWeaponScr =
      sTpl.category === 'scroll_weapon' ||
      sTpl.category === 'scroll_weapon_blessed' ||
      sTpl.category === 'scroll_weapon_cursed';
    const isArmorScr =
      sTpl.category === 'scroll_armor' ||
      sTpl.category === 'scroll_armor_blessed' ||
      sTpl.category === 'scroll_armor_cursed';
    const isCursed = sTpl.category === 'scroll_weapon_cursed' || sTpl.category === 'scroll_armor_cursed';
    if (isCursed && item.enchantLevel <= 0) return false;
    if (isWeaponScr) return tTpl.category === 'weapon';
    if (isArmorScr) return isArmorEnchantableCategory(tTpl.category);
    return false;
  }

  private renderSlot(slot: EquipSlot, item: InventoryItem | undefined): string {
    const tpl = item ? getItemTemplate(item.itemTemplateId) : undefined;
    const eligible = item ? this.isEligibleEnchantTarget(item) : false;
    const isFlash = item && this.lastEnchantFlash?.itemId === item.id;
    const isDamaged = Boolean(item && (item.damageCount ?? 0) > 0);

    return `
      <div
        class="pd12-slot ${item ? 'occupied' : 'empty'} ${item && item.enchantLevel >= 7 ? 'enchant-high' : ''} ${eligible ? 'enchant-target' : ''} ${isFlash ? 'enchant-burst' : ''} ${isDamaged ? 'weapon-dull' : ''}"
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
          ${isDamaged ? `<span class="slot-dull-mark">損${item.damageCount}</span>` : ''}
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
    const isScroll = isEnchantScrollCategory(tpl.category);
    const isEquip = Boolean(tpl.equipSlot);
    const eligible = this.isEligibleEnchantTarget(item);
    const safeLimit = tpl.safeEnchant ?? (tpl.category === 'weapon' ? SAFE_ENCHANT_WEAPON : SAFE_ENCHANT_ARMOR);
    const lines: string[] = [];

    if (tpl.atk) lines.push(`攻擊力：+${tpl.atk + item.enchantLevel * 3}${item.enchantLevel > 0 ? `（含強化 +${item.enchantLevel * 3}）` : ''}`);
    if (tpl.def) lines.push(`防禦力：+${tpl.def + item.enchantLevel * 2}${item.enchantLevel > 0 ? `（含強化 +${item.enchantLevel * 2}）` : ''}`);
    if (tpl.acBonus) lines.push(`物理防禦 AC：${tpl.acBonus - item.enchantLevel}`);
    if (tpl.mrBonus) lines.push(`魔法防禦 MR：+${tpl.mrBonus}%`);
    if (tpl.strBonus) lines.push(`力量 STR：+${tpl.strBonus}`);
    if (tpl.dexBonus) lines.push(`敏捷 DEX：+${tpl.dexBonus}`);
    if (tpl.conBonus) lines.push(`體質 CON：+${tpl.conBonus}`);
    if (tpl.intBonus) lines.push(`智力 INT：+${tpl.intBonus}`);
    if (tpl.wisBonus) lines.push(`精神 WIS：+${tpl.wisBonus}`);
    if (tpl.maxWeightBonus) lines.push(`負重上限：+${tpl.maxWeightBonus}`);
    if (tpl.fireRes) lines.push(`火屬性抗性：+${tpl.fireRes}%`);
    if (tpl.waterRes) lines.push(`水屬性抗性：+${tpl.waterRes}%`);
    if (tpl.windRes) lines.push(`風屬性抗性：+${tpl.windRes}%`);
    if (tpl.earthRes) lines.push(`地屬性抗性：+${tpl.earthRes}%`);
    if (tpl.maxHpBonus) lines.push(`最大體力：+${tpl.maxHpBonus}`);
    if (tpl.maxMpBonus) lines.push(`最大魔力：+${tpl.maxMpBonus}`);
    if (tpl.healHp) lines.push(`立即恢復體力：+${tpl.healHp}`);
    if (tpl.hasteDurationMs) lines.push(`一段加速：持續 ${Math.round(tpl.hasteDurationMs / 1000)} 秒`);
    if (tpl.braveDurationMs) lines.push(`二段加速：持續 ${Math.round(tpl.braveDurationMs / 1000)} 秒`);
    if (tpl.wisdomDurationMs) lines.push(`慎重魔導：回魔 2.5 倍、法傷 +12%`);
    if ((item.damageCount ?? 0) > 0) {
      lines.push(`<span style="color:#f87171;">武器受損：-${item.damageCount} 攻（使用磨刀石修復）</span>`);
    }
    lines.push(`重量：${getItemWeight(tpl) * Math.max(1, item.quantity)}`);
    if (isEquip && (tpl.category === 'weapon' || isArmorEnchantableCategory(tpl.category))) {
      lines.push(`安定值：+${safeLimit}（超過失敗將蒸發碎裂）`);
    }

    let hint = '';
    if (eligible) {
      hint = `<div class="tt-hint enchant">單擊此格：立即強化（成功率 ${this.getEnchantChance(item)}%）</div>`;
    } else if (isScroll) {
      hint = '<div class="tt-hint enchant">單擊或雙擊：進入強化選擇模式</div>';
    } else if (tpl.category === 'scroll_poly') {
      hint = '<div class="tt-hint enchant">雙擊：開啟變身法典選擇變身型態</div>';
    } else if (tpl.category === 'scroll_teleport_blessed') {
      hint = '<div class="tt-hint enchant">雙擊：開啟記憶座標書進行指定瞬移</div>';
    } else if (tpl.category === 'whetstone') {
      hint = '<div class="tt-hint enchant">雙擊：修復受損的武器</div>';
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
    const weightPct = Math.min(100, Math.round((self.weight / Math.max(1, self.maxWeight)) * 100));
    const weightWarnText =
      self.weightState === 'overloaded_82'
        ? '超重 82%+（禁止攻擊！）'
        : self.weightState === 'heavy_50'
          ? '負重 50%+（停止自然回血魔）'
          : '負重正常';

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

    const statDefs: Array<{ key: StatKey; label: string }> = [
      { key: 'str', label: 'STR 力量' },
      { key: 'dex', label: 'DEX 敏捷' },
      { key: 'con', label: 'CON 體質' },
      { key: 'int', label: 'INT 智力' },
      { key: 'wis', label: 'WIS 精神' },
      { key: 'cha', label: 'CHA 魅力' },
    ];

    this.overlay.innerHTML = `
      <div class="medieval-panel modal-box inv-classic-box inv-12slot-box ${activeScroll ? 'enchant-cursor-mode' : ''}">
        <div class="modal-header">
          <div class="modal-title-group">
            <h3>14 格經典紙娃娃・屬性配點與行囊</h3>
            <span class="modal-subtitle">雙擊穿脫或使用・單擊卷軸啟動強化・雙擊磨刀石修刃</span>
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

          <div class="inv-paperdoll-layout inv-12-layout">
            <!-- Left: Full 14-Slot Classic Paperdoll + 6-Stat Allocator + AC/MR/Resists -->
            <div class="paperdoll-column">
              <div class="pd12-grid-stage">
                <div class="pd12-col">
                  ${this.renderSlot('helmet', equippedBySlot.get('helmet'))}
                  ${this.renderSlot('weapon', equippedBySlot.get('weapon'))}
                  ${this.renderSlot('armor', equippedBySlot.get('armor'))}
                  ${this.renderSlot('undershirt', equippedBySlot.get('undershirt'))}
                  ${this.renderSlot('gloves', equippedBySlot.get('gloves'))}
                  ${this.renderSlot('ring_l', equippedBySlot.get('ring_l'))}
                  ${this.renderSlot('earring_l', equippedBySlot.get('earring_l'))}
                </div>
                <div class="pd12-center">
                  <canvas id="paperdoll-hero-canvas" width="116" height="164"></canvas>
                  <div class="pd12-ac-badge">AC ${self.ac} ｜ MR ${self.mr}%</div>
                  <div class="pd12-res-row">
                    <span class="res-fire">火${self.resists.fire}</span>
                    <span class="res-water">水${self.resists.water}</span>
                    <span class="res-wind">風${self.resists.wind}</span>
                    <span class="res-earth">地${self.resists.earth}</span>
                  </div>
                </div>
                <div class="pd12-col">
                  ${this.renderSlot('necklace', equippedBySlot.get('necklace'))}
                  ${this.renderSlot('shield', equippedBySlot.get('shield'))}
                  ${this.renderSlot('cloak', equippedBySlot.get('cloak'))}
                  ${this.renderSlot('belt', equippedBySlot.get('belt'))}
                  ${this.renderSlot('boots', equippedBySlot.get('boots'))}
                  ${this.renderSlot('ring_r', equippedBySlot.get('ring_r'))}
                  ${this.renderSlot('earring_r', equippedBySlot.get('earring_r'))}
                </div>
              </div>

              <div class="stat-ledger">
                <div class="ledger-head">
                  <span class="ledger-name">${self.name}</span>
                  <span class="ledger-class">Lv.${self.level} ${CLASSES[self.classType].name}</span>
                </div>
                <div class="ledger-grid">
                  <div class="ledger-cell"><span>攻擊 ATK</span><strong class="val-atk">${self.atk}</strong></div>
                  <div class="ledger-cell"><span>防禦 AC</span><strong class="val-def">${self.ac}</strong></div>
                  <div class="ledger-cell"><span>體力 HP</span><strong>${self.hp}/${self.maxHp}</strong></div>
                  <div class="ledger-cell"><span>魔力 MP</span><strong>${self.mp}/${self.maxMp}</strong></div>
                </div>

                <div class="stat-alloc-head">
                  <span>六大基礎屬性</span>
                  <strong style="color:${self.statPoints > 0 ? '#fde047' : '#8d7f68'};">剩餘配點：${self.statPoints}</strong>
                </div>
                <div class="stat-alloc-grid">
                  ${statDefs
                    .map(
                      (st) => `
                    <div class="stat-alloc-cell">
                      <span>${st.label}</span>
                      <div style="display:flex;align-items:center;gap:4px;">
                        <strong>${self.baseStats[st.key]}</strong>
                        ${
                          self.statPoints > 0
                            ? `<button type="button" class="stat-plus-btn" data-alloc-stat="${st.key}">+</button>`
                            : ''
                        }
                      </div>
                    </div>
                  `,
                    )
                    .join('')}
                </div>
                <div class="ledger-align">正義值 ${self.alignment}（${getAlignmentLabel(self.alignment)}）</div>
              </div>
            </div>

            <!-- Right: High-Density 5x6 Cast-Iron Slot Grid + Weight Gauge -->
            <div class="backpack-column">
              <div class="backpack-bar">
                <span class="bp-title">冒險行囊（${backpackItems.length} / ${totalSlots}）</span>
                <span class="bp-rule">武器安定 +6・防具安定 +4</span>
              </div>
              <div class="weight-bar-wrap ${self.weightState}">
                <div class="weight-bar-head">
                  <span>負重 ${self.weight} / ${self.maxWeight} (${weightPct}%)</span>
                  <span>${weightWarnText}</span>
                </div>
                <div class="weight-track">
                  <div class="weight-fill" style="width:${weightPct}%;"></div>
                </div>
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
        const g = pctx.createRadialGradient(58, 96, 8, 58, 96, 56);
        g.addColorStop(0, 'rgba(182, 144, 76, 0.16)');
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        pctx.fillStyle = g;
        pctx.fillRect(0, 0, 116, 164);
        pctx.fillStyle = 'rgba(0,0,0,0.55)';
        pctx.beginPath();
        pctx.ellipse(58, 144, 24, 8, 0, 0, Math.PI * 2);
        pctx.fill();
        if (sprite) {
          const row = sprite.spec.rows >= 8 ? 5 : 0;
          const dh = 132;
          const dw = Math.round((sprite.cellW / Math.max(1, sprite.cellH)) * dh);
          pctx.drawImage(
            sprite.img,
            0,
            row * sprite.cellH,
            sprite.cellW,
            sprite.cellH,
            58 - dw * sprite.spec.anchorX,
            146 - dh * sprite.spec.anchorY,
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

    this.overlay.querySelectorAll<HTMLElement>('[data-alloc-stat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onAllocateStat?.(btn.dataset.allocStat as StatKey);
      });
    });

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
        if (isEnchantScrollCategory(tpl.category)) {
          this.activeScrollId = this.activeScrollId === item.id ? null : item.id;
          this.render();
        }
      });

      el.addEventListener('dblclick', () => {
        if (this.activeScrollId !== null) return;
        if (isEnchantScrollCategory(tpl.category)) {
          this.activeScrollId = item.id;
          this.render();
        } else if (tpl.category === 'scroll_poly') {
          this.close();
          this.callbacks.onOpenPolymorph?.(item.id);
        } else if (tpl.category === 'scroll_teleport_blessed') {
          this.close();
          this.callbacks.onOpenBookmarks?.(item.id);
        } else if (tpl.equipSlot) {
          this.callbacks.onEquip(item.id);
        } else if (
          tpl.category === 'whetstone' ||
          tpl.category === 'potion' ||
          tpl.category === 'potion_brave' ||
          tpl.category === 'potion_wafer' ||
          tpl.category === 'potion_wisdom' ||
          tpl.category === 'scroll_return' ||
          tpl.category === 'scroll_teleport'
        ) {
          this.callbacks.onUseItem(item.id);
        }
      });
    });
  }
}
