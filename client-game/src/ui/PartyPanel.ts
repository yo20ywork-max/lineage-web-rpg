import { CLASSES, type PartyLootMode, type PartyState } from '@lineage/shared';

export interface PartyPanelCallbacks {
  onLeave: () => void;
  onKick: (targetCharId: string) => void;
  onSetLootMode: (mode: PartyLootMode) => void;
}

export class PartyPanel {
  private container: HTMLElement;
  private callbacks: PartyPanelCallbacks;
  private state: PartyState | null = null;
  private selfCharId = '';

  constructor(container: HTMLElement, callbacks: PartyPanelCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  setSelfId(charId: string): void {
    this.selfCharId = charId;
  }

  setState(state: PartyState | null): void {
    this.state = state;
    this.render();
  }

  private render(): void {
    if (!this.state || this.state.members.length === 0) {
      this.container.innerHTML = '';
      this.container.style.display = 'none';
      return;
    }

    const p = this.state;
    const isLeader = p.leaderId === this.selfCharId;
    this.container.style.display = 'block';
    this.container.innerHTML = `
      <div class="medieval-panel party-sidebar">
        <div class="party-head">
          <span>組隊成員 (${p.members.length}/6)</span>
          <span class="party-loot-tag">${p.lootMode === 'round_robin' ? '輪流分配' : '自由拾取'}</span>
        </div>
        <div class="party-members-list">
          ${p.members
            .map((m) => {
              const hpPct = Math.max(0, Math.min(100, (m.hp / Math.max(1, m.maxHp)) * 100));
              return `
                <div class="party-member-row">
                  <div class="party-member-top">
                    <span style="color:${m.isDead ? '#9ca3af' : '#f0e2c4'};font-weight:700;">
                      ${m.isLeader ? '[隊長] ' : ''}${m.name}
                    </span>
                    <span style="color:#a89678;font-size:10px;">Lv.${m.level} ${CLASSES[m.classType].name}</span>
                  </div>
                  <div class="party-hp-track"><div class="party-hp-fill" style="width:${hpPct}%;"></div></div>
                  <div class="party-member-bot">
                    <span>${m.hp}/${m.maxHp}</span>
                    <span>(${m.x}, ${m.y})</span>
                    ${
                      isLeader && m.charId !== this.selfCharId
                        ? `<button type="button" class="party-kick-btn" data-pty-kick="${m.charId}">踢除</button>`
                        : ''
                    }
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
        <div class="party-actions">
          ${
            isLeader
              ? `<button type="button" class="medieval-btn" id="pty-mode-btn" style="padding:2px 6px;font-size:10px;flex:1;">切換分配</button>`
              : ''
          }
          <button type="button" class="medieval-btn danger" id="pty-leave-btn" style="padding:2px 6px;font-size:10px;">退隊</button>
        </div>
      </div>
    `;

    this.container.querySelector('#pty-leave-btn')?.addEventListener('click', () => this.callbacks.onLeave());
    this.container.querySelector('#pty-mode-btn')?.addEventListener('click', () => {
      this.callbacks.onSetLootMode(p.lootMode === 'free' ? 'round_robin' : 'free');
    });
    this.container.querySelectorAll<HTMLElement>('[data-pty-kick]').forEach((btn) => {
      btn.addEventListener('click', () => this.callbacks.onKick(btn.dataset.ptyKick!));
    });
  }
}
