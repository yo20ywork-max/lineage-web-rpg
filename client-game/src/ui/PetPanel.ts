import type { PetCommand, PetState } from '@lineage/shared';

export interface PetPanelCallbacks {
  onCommand: (cmd: PetCommand, petId?: string) => void;
  onFeed: (petId?: string) => void;
  onDismiss: (petId: string) => void;
}

export class PetPanel {
  private root: HTMLElement;
  private cb: PetPanelCallbacks;
  private pets: PetState[] = [];

  constructor(container: HTMLElement, cb: PetPanelCallbacks) {
    this.cb = cb;
    this.root = document.createElement('div');
    this.root.className = 'pet-panel hidden';
    container.appendChild(this.root);
  }

  setPets(pets: PetState[]): void {
    this.pets = pets;
    if (pets.length === 0) {
      this.root.classList.add('hidden');
      return;
    }
    this.root.classList.remove('hidden');
    this.render();
  }

  private render(): void {
    const cards = this.pets
      .map((p) => {
        const hpPct = Math.round((p.hp / Math.max(1, p.maxHp)) * 100);
        const cmdLabel = p.command === 'attack' ? '攻擊' : p.command === 'stay' ? '停留' : '跟隨';
        return `
          <div class="pet-card">
            <div class="pet-card-top">
              <span class="pet-name">${p.isSummon ? '[召喚]' : '[寵物]'} ${p.name}</span>
              <span class="pet-lvl">Lv.${p.level}・${cmdLabel}</span>
            </div>
            <div class="pet-bar-track"><div class="pet-bar-fill" style="width:${hpPct}%"></div></div>
            <div class="pet-hp-text">HP ${p.hp}/${p.maxHp} | 攻 ${p.atk}</div>
            <div class="pet-cmd-row">
              <button class="btn-mini-bronze ${p.command === 'follow' ? 'active' : ''}" data-cmd="follow" data-id="${p.id}">跟隨</button>
              <button class="btn-mini-bronze ${p.command === 'attack' ? 'active' : ''}" data-cmd="attack" data-id="${p.id}">攻擊</button>
              <button class="btn-mini-bronze ${p.command === 'stay' ? 'active' : ''}" data-cmd="stay" data-id="${p.id}">停留</button>
              <button class="btn-mini-bronze" data-feed="${p.id}">餵食</button>
              <button class="btn-mini-danger" data-dismiss="${p.id}">解散</button>
            </div>
          </div>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="pet-panel-title">隨行寵物與召喚獸</div>
      ${cards}
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-cmd]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onCommand(b.dataset.cmd as PetCommand, b.dataset.id));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-feed]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onFeed(b.dataset.feed));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-dismiss]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onDismiss(b.dataset.dismiss!));
    });
  }
}
