import {
  CLASSES,
  ELF_ELEMENTS,
  SKILLS,
  type ElfElement,
  type HotbarSlot,
  type PlayerPrivateState,
} from '@lineage/shared';
import { getSvgIcon } from '../engine/ItemIcons.js';

export interface SkillsElementCallbacks {
  onCastSkill: (skillId: string) => void;
  onBindHotbar: (hotbar: HotbarSlot[]) => void;
  onChooseElfElement: (element: ElfElement) => void;
}

export class SkillsElementModal {
  private root: HTMLElement;
  private cb: SkillsElementCallbacks;
  private visible = false;
  private self: PlayerPrivateState | null = null;
  private focusElementTab = false;

  constructor(container: HTMLElement, cb: SkillsElementCallbacks) {
    this.cb = cb;
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop hidden';
    container.appendChild(this.root);
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  open(self: PlayerPrivateState, focusElfElement = false): void {
    this.self = self;
    this.focusElementTab = focusElfElement;
    this.visible = true;
    this.root.classList.remove('hidden');
    this.render();
  }

  updateSelf(self: PlayerPrivateState): void {
    this.self = self;
    if (this.visible) this.render();
  }

  close(): void {
    this.visible = false;
    this.root.classList.add('hidden');
  }

  private render(): void {
    if (!this.self) return;
    const s = this.self;
    const learned = new Set([...CLASSES[s.classType].skills, ...(s.learnedSkills ?? [])]);
    const classSkills = Object.values(SKILLS).filter((sk) => sk.classType === s.classType);

    const skillCards = classSkills
      .map((sk) => {
        const has = learned.has(sk.id);
        return `
          <div class="p3-list-row ${has ? '' : 'locked'}">
            <div class="p3-row-icon">${getSvgIcon(sk.iconKey)}</div>
            <div class="p3-row-main">
              <div class="p3-row-title">${sk.name} <span class="p3-badge">${has ? '已習得' : `未習得 (Lv.${sk.minLevel ?? 1})`}</span></div>
              <div class="p3-row-sub">消耗 ${sk.mpCost} MP・冷卻 ${(sk.cooldownMs / 1000).toFixed(1)}s — ${sk.description}</div>
            </div>
            <div class="p3-row-actions">
              ${
                has
                  ? `
                <button class="btn-gold-sm" data-cast="${sk.id}">施放</button>
                <select class="dark-select p3-bind-sel" data-bind-skill="${sk.id}">
                  <option value="">綁定快捷...</option>
                  ${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<option value="${n}">設為 F${n}</option>`).join('')}
                </select>
              `
                  : `<span class="p3-muted">打怪掉落秘典學習</span>`
              }
            </div>
          </div>
        `;
      })
      .join('');

    const elfSection =
      s.classType === 'elf'
        ? `
      <div class="p3-section-title">精靈四大屬性專精（目前：${s.elfElement ? ELF_ELEMENTS[s.elfElement].name : '尚未選擇'}）</div>
      <div class="p3-elem-grid">
        ${(['fire', 'water', 'wind', 'earth'] as ElfElement[])
          .map((elKey) => {
            const info = ELF_ELEMENTS[elKey];
            const active = s.elfElement === elKey;
            return `
              <div class="p3-elem-card ${active ? 'active' : ''}">
                <div class="p3-elem-name">${info.name}・${info.title}</div>
                <div class="p3-elem-desc">${info.description}</div>
                <button class="btn-gold-sm" data-choose-el="${elKey}" ${active ? 'disabled' : ''}>${active ? '已專精' : '選擇屬性'}</button>
              </div>
            `;
          })
          .join('')}
      </div>
    `
        : this.focusElementTab
          ? '<div class="p3-hint">精靈導師艾莉絲僅傳授四大元素屬性予「妖精」職業冒險者。</div>'
          : '';

    this.root.innerHTML = `
      <div class="modal-card dark-medieval-panel p3-wide-modal">
        <div class="modal-header">
          <div>
            <h3>職業秘典技能書與屬性專精</h3>
            <span class="modal-subtitle">${CLASSES[s.classType].name} Lv.${s.level}・已習得 ${learned.size} 項技能</span>
          </div>
          <button class="modal-close" id="sk-close">關閉</button>
        </div>
        ${this.focusElementTab ? elfSection : ''}
        <div class="p3-section-title">本職業技能列表（可將秘典習得技能綁定至 F1～F8）</div>
        <div class="p3-scroll-list">${skillCards}</div>
        ${!this.focusElementTab ? elfSection : ''}
      </div>
    `;

    this.root.querySelector('#sk-close')?.addEventListener('click', () => this.close());
    this.root.querySelectorAll<HTMLButtonElement>('[data-cast]').forEach((b) => {
      b.addEventListener('click', () => {
        this.cb.onCastSkill(b.dataset.cast!);
        this.close();
      });
    });
    this.root.querySelectorAll<HTMLSelectElement>('[data-bind-skill]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const slotNum = Number(sel.value);
        if (!slotNum || !this.self) return;
        const nextHotbar = this.self.hotbar.map((h) =>
          h.slot === slotNum ? { slot: slotNum, kind: 'skill' as const, refId: sel.dataset.bindSkill! } : h,
        );
        this.cb.onBindHotbar(nextHotbar);
        sel.value = '';
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-choose-el]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onChooseElfElement(b.dataset.chooseEl as ElfElement));
    });
  }
}
