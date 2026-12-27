import { DEFAULT_PSS_CONFIG, type PlayerPrivateState, type PssConfig } from '@lineage/shared';

export interface PssModalCallbacks {
  onSave: (patch: Partial<PssConfig>) => void;
}

export class PssModal {
  private overlay: HTMLElement;
  private callbacks: PssModalCallbacks;
  private isOpen = false;
  private self: PlayerPrivateState | null = null;
  private draft: PssConfig = { ...DEFAULT_PSS_CONFIG };

  constructor(overlay: HTMLElement, callbacks: PssModalCallbacks) {
    this.overlay = overlay;
    this.callbacks = callbacks;
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });
  }

  updateData(self: PlayerPrivateState): void {
    this.self = self;
    if (!this.isOpen) {
      this.draft = { ...DEFAULT_PSS_CONFIG, ...(self.pssConfig ?? {}) };
    }
  }

  open(): void {
    if (this.self) {
      this.draft = { ...DEFAULT_PSS_CONFIG, ...(this.self.pssConfig ?? {}) };
    }
    this.isOpen = true;
    this.overlay.classList.add('open');
    this.render();
  }

  close(): void {
    this.isOpen = false;
    this.overlay.classList.remove('open');
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  private renderSwitch(id: string, checked: boolean, label: string): string {
    return `
      <button type="button" id="${id}" class="bronze-switch ${checked ? 'active' : ''}" role="switch" aria-checked="${checked ? 'true' : 'false'}">
        <span class="bronze-switch-track"><span class="bronze-switch-thumb"></span></span>
        <span class="bronze-switch-label">${label}</span>
      </button>
    `;
  }

  private renderStepper(key: 'autoReturnPct' | 'autoTelePct', value: number): string {
    return `
      <div class="pss-stepper">
        <button type="button" class="medieval-btn" data-step-key="${key}" data-step-delta="-5" style="padding:2px 8px;">-5%</button>
        <span class="pss-pct-val">${value}%</span>
        <button type="button" class="medieval-btn" data-step-key="${key}" data-step-delta="5" style="padding:2px 8px;">+5%</button>
      </div>
    `;
  }

  private render(): void {
    const d = this.draft;
    const braveLabel =
      this.self?.classType === 'wizard'
        ? '自動補喝慎重藥水（法師回魔）'
        : this.self?.classType === 'elf'
          ? '自動補吃精靈餅乾（二段加速）'
          : '自動補喝勇敢藥水（二段加速）';

    this.overlay.innerHTML = `
      <div class="medieval-panel modal-box" style="max-width:520px;">
        <div class="modal-header">
          <div class="modal-title-group">
            <h3>PSS 簡易防猝死與輔助</h3>
            <span class="modal-subtitle">自動回卷逃生・自動瞬移脫困・自動維持加速藥水</span>
          </div>
          <div class="modal-header-right">
            <button class="medieval-btn" id="pss-close-btn">關閉</button>
          </div>
        </div>
        <div class="modal-body">
          <div class="pss-list">
            <div class="pss-row">
              <div>
                ${this.renderSwitch('pss-sw-return', d.autoReturnEnabled, '瀕死自動使用回家卷軸')}
                <div class="pss-hint">野外血量低於設定百分比時立即飛回說話之島主城安全區</div>
              </div>
              ${this.renderStepper('autoReturnPct', d.autoReturnPct)}
            </div>

            <div class="pss-row">
              <div>
                ${this.renderSwitch('pss-sw-tele', d.autoTeleEnabled, '危機自動使用瞬間移動卷軸')}
                <div class="pss-hint">野外血量低於設定百分比時自動隨機瞬移避開怪物圍攻</div>
              </div>
              ${this.renderStepper('autoTelePct', d.autoTelePct)}
            </div>

            <div class="pss-row">
              <div>
                ${this.renderSwitch('pss-sw-green', d.autoGreenPot, '自動補喝綠水（一段加速）')}
                <div class="pss-hint">加速狀態剩餘不足 3 秒時自動消耗背包中的自我加速藥水</div>
              </div>
            </div>

            <div class="pss-row">
              <div>
                ${this.renderSwitch('pss-sw-brave', d.autoBravePot, braveLabel)}
                <div class="pss-hint">二段加速或慎重狀態即將結束時自動補充對應職業藥水</div>
              </div>
            </div>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
            <button class="medieval-btn" id="pss-cancel-btn">取消</button>
            <button class="medieval-btn primary" id="pss-save-btn">套用並儲存</button>
          </div>
        </div>
      </div>
    `;

    this.overlay.querySelector('#pss-close-btn')?.addEventListener('click', () => this.close());
    this.overlay.querySelector('#pss-cancel-btn')?.addEventListener('click', () => this.close());
    this.overlay.querySelector('#pss-save-btn')?.addEventListener('click', () => {
      this.callbacks.onSave({ ...this.draft });
      this.close();
    });

    const bindSwitch = (id: string, key: 'autoReturnEnabled' | 'autoTeleEnabled' | 'autoGreenPot' | 'autoBravePot') => {
      this.overlay.querySelector(`#${id}`)?.addEventListener('click', () => {
        this.draft[key] = !this.draft[key];
        this.render();
      });
    };
    bindSwitch('pss-sw-return', 'autoReturnEnabled');
    bindSwitch('pss-sw-tele', 'autoTeleEnabled');
    bindSwitch('pss-sw-green', 'autoGreenPot');
    bindSwitch('pss-sw-brave', 'autoBravePot');

    this.overlay.querySelectorAll<HTMLElement>('[data-step-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.stepKey as 'autoReturnPct' | 'autoTelePct';
        const delta = Number(btn.dataset.stepDelta ?? 0);
        this.draft[key] = Math.max(10, Math.min(85, this.draft[key] + delta));
        this.render();
      });
    });
  }
}
