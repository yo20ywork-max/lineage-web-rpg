import {
  CLASSES,
  getItemTemplate,
  PLEDGE_CREATE_COST,
  PLEDGE_EMBLEMS,
  type InventoryItem,
  type PlayerPrivateState,
  type PledgeDoc,
  type PledgeRank,
  type PledgeSummary,
} from '@lineage/shared';
import { getSvgIcon } from '../engine/ItemIcons.js';

export interface PledgeModalCallbacks {
  onOpenRequest: () => void;
  onCreate: (name: string, emblem: string) => void;
  onInvite: (targetName: string) => void;
  onLeave: () => void;
  onKick: (targetCharId: string) => void;
  onSetRank: (targetCharId: string, rank: PledgeRank) => void;
  onDisband: () => void;
  onDeposit: (payload: { inventoryItemId?: string; gold?: number }) => void;
  onWithdraw: (payload: { warehouseItemId?: string; gold?: number }) => void;
  onDeclareWar: (targetPledgeId: string) => void;
  onEndWar: (targetPledgeId: string) => void;
}

const RANK_LABEL: Record<PledgeRank, string> = {
  monarch: '君主',
  guardian: '守護騎士',
  member: '一般成員',
};

export class PledgeModal {
  private overlay: HTMLElement;
  private callbacks: PledgeModalCallbacks;
  private isOpen = false;
  private tab: 'members' | 'vault' | 'wars' = 'members';
  private selectedEmblem: string = PLEDGE_EMBLEMS[0];
  private self: PlayerPrivateState | null = null;
  private inventory: InventoryItem[] = [];
  private pledge: PledgeDoc | null = null;
  private allPledges: PledgeSummary[] = [];

  constructor(overlay: HTMLElement, callbacks: PledgeModalCallbacks) {
    this.overlay = overlay;
    this.callbacks = callbacks;
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });
  }

  updatePlayer(self: PlayerPrivateState, inventory: InventoryItem[]): void {
    this.self = self;
    this.inventory = inventory;
    if (this.isOpen) this.render();
  }

  setState(pledge: PledgeDoc | null, allPledges: PledgeSummary[]): void {
    this.pledge = pledge;
    this.allPledges = allPledges;
    if (this.isOpen) this.render();
  }

  open(): void {
    this.isOpen = true;
    this.overlay.classList.add('open');
    this.callbacks.onOpenRequest();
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

  private render(): void {
    if (!this.self) return;
    const self = this.self;
    const pledge = this.pledge;

    if (!pledge) {
      const isRoyal = self.classType === 'royal';
      this.overlay.innerHTML = `
        <div class="medieval-panel modal-box" style="max-width:620px;">
          <div class="modal-header">
            <div class="modal-title-group">
              <h3>亞丁血盟事務殿</h3>
              <span class="modal-subtitle">唯有王族可創立血盟・聊天室輸入 %訊息 使用血盟頻道</span>
            </div>
            <div class="modal-header-right">
              <span class="gold-readout">金幣 ${self.gold.toLocaleString()}</span>
              <button class="medieval-btn" id="plg-close-btn">關閉</button>
            </div>
          </div>
          <div class="modal-body">
            <div class="npc-greeting-box">
              ${
                isRoyal
                  ? `您身負王族血脈，支付 ${PLEDGE_CREATE_COST.toLocaleString()} 金幣即可創立專屬血盟並開啟血盟倉庫與盟戰！`
                  : '您目前尚未加入任何血盟。請等待王族君主或守護騎士向您發送入盟邀請（唯有王族職業可創立血盟）。'
              }
            </div>

            ${
              isRoyal
                ? `
              <div class="plg-create-card">
                <div style="font-size:12px;color:#e0bc68;font-weight:700;margin-bottom:8px;">創立新血盟（費用 ${PLEDGE_CREATE_COST.toLocaleString()} 金幣）</div>
                <div class="bm-add-row">
                  <input id="plg-name-input" type="text" maxlength="14" placeholder="輸入血盟名稱（2~14 字）..." />
                  <button class="medieval-btn primary" id="plg-create-btn">創立血盟</button>
                </div>
                <div style="font-size:11px;color:#9e8d74;margin:10px 0 6px;">選擇血盟紋章：</div>
                <div class="emblem-picker">
                  ${PLEDGE_EMBLEMS.map(
                    (em) =>
                      `<button type="button" class="medieval-btn ${this.selectedEmblem === em ? 'primary' : ''}" data-emblem="${em}">${em}</button>`,
                  ).join('')}
                </div>
              </div>
            `
                : ''
            }

            <div style="margin-top:14px;">
              <div style="font-size:12px;color:#cbb896;font-weight:700;margin-bottom:6px;">全服血盟名錄（${this.allPledges.length}）</div>
              <div class="tp-grid">
                ${
                  this.allPledges.length === 0
                    ? '<div style="color:#78716c;font-size:12px;text-align:center;padding:16px;">目前尚未有王族創立血盟</div>'
                    : this.allPledges
                        .map(
                          (p) => `
                        <div class="tp-row">
                          <div style="flex:1;">
                            <div class="tp-title"><span>〔${p.emblem}〕${p.name}</span><span class="tp-level-tag">${p.memberCount} 人</span></div>
                            <div class="tp-meta">君主：${p.monarchName}</div>
                          </div>
                        </div>
                      `,
                        )
                        .join('')
                }
              </div>
            </div>
          </div>
        </div>
      `;

      this.overlay.querySelector('#plg-close-btn')?.addEventListener('click', () => this.close());
      this.overlay.querySelectorAll<HTMLElement>('[data-emblem]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selectedEmblem = btn.dataset.emblem!;
          this.render();
        });
      });
      this.overlay.querySelector('#plg-create-btn')?.addEventListener('click', () => {
        const inp = this.overlay.querySelector('#plg-name-input') as HTMLInputElement | null;
        const name = inp?.value.trim() ?? '';
        if (name) this.callbacks.onCreate(name, this.selectedEmblem);
      });
      return;
    }

    const isMonarch = self.pledgeRank === 'monarch';
    const isOfficer = isMonarch || self.pledgeRank === 'guardian';
    const bagItems = this.inventory.filter((i) => !i.isEquipped);
    const otherPledges = this.allPledges.filter((p) => p.id !== pledge.id);

    this.overlay.innerHTML = `
      <div class="medieval-panel modal-box" style="max-width:720px;">
        <div class="modal-header">
          <div class="modal-title-group">
            <h3>〔${pledge.emblem}〕${pledge.name}</h3>
            <span class="modal-subtitle">君主：${pledge.monarchName}・成員 ${pledge.members.length} 人・聊天輸入 %訊息 盟頻發言</span>
          </div>
          <div class="modal-header-right">
            <span class="gold-readout">盟倉 ${pledge.warehouseGold.toLocaleString()} 金</span>
            <button class="medieval-btn" id="plg-close-btn">關閉</button>
          </div>
        </div>
        <div class="modal-body">
          <div class="tab-row">
            <button class="tab-btn ${this.tab === 'members' ? 'active' : ''}" id="plg-tab-mem">血盟成員</button>
            <button class="tab-btn ${this.tab === 'vault' ? 'active' : ''}" id="plg-tab-vault">血盟倉庫 (${pledge.warehouseItems.length})</button>
            <button class="tab-btn ${this.tab === 'wars' ? 'active' : ''}" id="plg-tab-wars">血盟宣戰 (${pledge.warTargetIds.length})</button>
          </div>

          ${
            this.tab === 'members'
              ? `
            ${
              isOfficer
                ? `
              <div class="bm-add-row" style="margin-bottom:10px;">
                <input id="plg-inv-name" type="text" placeholder="輸入線上玩家角色名稱邀請入盟..." />
                <button class="medieval-btn primary" id="plg-inv-btn">招收盟員</button>
              </div>
            `
                : ''
            }
            <div class="tp-grid">
              ${pledge.members
                .map(
                  (m) => `
                <div class="tp-row">
                  <div style="flex:1;">
                    <div class="tp-title">
                      <span>${m.name} <span style="font-size:11px;color:${m.online ? '#68d388' : '#78716c'};">(${m.online ? '線上' : '離線'})</span></span>
                      <span class="tp-level-tag">${RANK_LABEL[m.rank]}</span>
                    </div>
                    <div class="tp-meta">Lv.${m.level} ${CLASSES[m.classType].name}</div>
                  </div>
                  <div style="display:flex;gap:5px;">
                    ${
                      isMonarch && m.rank !== 'monarch'
                        ? `<button class="medieval-btn" data-plg-rank="${m.charId}" data-next-rank="${m.rank === 'guardian' ? 'member' : 'guardian'}" style="padding:3px 8px;font-size:11px;">
                            ${m.rank === 'guardian' ? '降為成員' : '升守護騎士'}
                          </button>`
                        : ''
                    }
                    ${
                      isOfficer && m.rank !== 'monarch' && m.charId !== self.id
                        ? `<button class="medieval-btn danger" data-plg-kick="${m.charId}" style="padding:3px 8px;font-size:11px;">逐出</button>`
                        : ''
                    }
                  </div>
                </div>
              `,
                )
                .join('')}
            </div>
            <div style="margin-top:12px;display:flex;justify-content:flex-end;gap:8px;">
              ${
                isMonarch
                  ? '<button class="medieval-btn danger" id="plg-disband-btn">解散血盟</button>'
                  : '<button class="medieval-btn danger" id="plg-leave-btn">退出血盟</button>'
              }
            </div>
          `
              : this.tab === 'vault'
                ? `
            <div class="wh-gold-bar">
              <span style="font-size:12px;color:#cbb896;">盟倉金幣：${pledge.warehouseGold.toLocaleString()}</span>
              <div style="display:flex;gap:6px;">
                <input id="plg-gold-amt" type="number" min="1" placeholder="金幣數量" style="width:120px;" />
                <button class="medieval-btn primary" id="plg-dep-gold">捐獻</button>
                ${isOfficer ? '<button class="medieval-btn" id="plg-wdr-gold">提領</button>' : ''}
              </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px;">
              <div>
                <div style="font-size:11px;color:#e0bc68;margin-bottom:6px;">盟倉物品（君主／守護可領）</div>
                <div class="tp-grid">
                  ${
                    pledge.warehouseItems.length === 0
                      ? '<div style="font-size:11px;color:#78716c;padding:12px;">盟倉尚無物品</div>'
                      : pledge.warehouseItems
                          .map((it) => {
                            const tpl = getItemTemplate(it.itemTemplateId);
                            if (!tpl) return '';
                            return `
                            <div class="shop-row">
                              <div class="icon-box" style="width:32px;height:32px;">${getSvgIcon(tpl.iconKey)}</div>
                              <div style="flex:1;font-size:12px;color:#efe2c4;">${it.enchantLevel > 0 ? `+${it.enchantLevel} ` : ''}${tpl.name}${it.quantity > 1 ? ` x${it.quantity}` : ''}</div>
                              ${isOfficer ? `<button class="medieval-btn primary" data-plg-wdr="${it.id}" style="padding:2px 8px;font-size:10px;">領出</button>` : ''}
                            </div>
                          `;
                          })
                          .join('')
                  }
                </div>
              </div>
              <div>
                <div style="font-size:11px;color:#cbb896;margin-bottom:6px;">存入行囊物品至盟倉</div>
                <div class="tp-grid">
                  ${
                    bagItems.length === 0
                      ? '<div style="font-size:11px;color:#78716c;padding:12px;">無可存入道具</div>'
                      : bagItems
                          .map((it) => {
                            const tpl = getItemTemplate(it.itemTemplateId);
                            if (!tpl) return '';
                            return `
                            <div class="shop-row">
                              <div class="icon-box" style="width:32px;height:32px;">${getSvgIcon(tpl.iconKey)}</div>
                              <div style="flex:1;font-size:12px;color:#efe2c4;">${it.enchantLevel > 0 ? `+${it.enchantLevel} ` : ''}${tpl.name}${it.quantity > 1 ? ` x${it.quantity}` : ''}</div>
                              <button class="medieval-btn" data-plg-dep="${it.id}" style="padding:2px 8px;font-size:10px;">存入</button>
                            </div>
                          `;
                          })
                          .join('')
                  }
                </div>
              </div>
            </div>
          `
                : `
            <div class="npc-greeting-box">與敵對血盟宣戰後，雙方成員於野外擊殺彼此將不扣除正義值、亦不轉為紅人。</div>
            <div class="tp-grid">
              ${
                otherPledges.length === 0
                  ? '<div style="font-size:12px;color:#78716c;text-align:center;padding:20px;">目前伺服器沒有其他血盟可宣戰</div>'
                  : otherPledges
                      .map(
                        (op) => `
                      <div class="tp-row">
                        <div style="flex:1;">
                          <div class="tp-title"><span>〔${op.emblem}〕${op.name}</span><span class="tp-level-tag">${op.atWar ? '交戰中' : `${op.memberCount} 人`}</span></div>
                          <div class="tp-meta">君主：${op.monarchName}</div>
                        </div>
                        ${
                          isMonarch
                            ? op.atWar
                              ? `<button class="medieval-btn" data-war-end="${op.id}">締結停戰</button>`
                              : `<button class="medieval-btn danger" data-war-start="${op.id}">正式宣戰</button>`
                            : ''
                        }
                      </div>
                    `,
                      )
                      .join('')
              }
            </div>
          `
          }
        </div>
      </div>
    `;

    this.overlay.querySelector('#plg-close-btn')?.addEventListener('click', () => this.close());
    this.overlay.querySelector('#plg-tab-mem')?.addEventListener('click', () => {
      this.tab = 'members';
      this.render();
    });
    this.overlay.querySelector('#plg-tab-vault')?.addEventListener('click', () => {
      this.tab = 'vault';
      this.render();
    });
    this.overlay.querySelector('#plg-tab-wars')?.addEventListener('click', () => {
      this.tab = 'wars';
      this.render();
    });

    this.overlay.querySelector('#plg-inv-btn')?.addEventListener('click', () => {
      const inp = this.overlay.querySelector('#plg-inv-name') as HTMLInputElement | null;
      const val = inp?.value.trim() ?? '';
      if (val) {
        this.callbacks.onInvite(val);
        if (inp) inp.value = '';
      }
    });
    this.overlay.querySelector('#plg-leave-btn')?.addEventListener('click', () => this.callbacks.onLeave());
    this.overlay.querySelector('#plg-disband-btn')?.addEventListener('click', () => this.callbacks.onDisband());
    this.overlay.querySelectorAll<HTMLElement>('[data-plg-kick]').forEach((b) =>
      b.addEventListener('click', () => this.callbacks.onKick(b.dataset.plgKick!)),
    );
    this.overlay.querySelectorAll<HTMLElement>('[data-plg-rank]').forEach((b) =>
      b.addEventListener('click', () => this.callbacks.onSetRank(b.dataset.plgRank!, b.dataset.nextRank as PledgeRank)),
    );

    const goldInput = this.overlay.querySelector('#plg-gold-amt') as HTMLInputElement | null;
    this.overlay.querySelector('#plg-dep-gold')?.addEventListener('click', () => {
      const v = Number(goldInput?.value ?? 0);
      if (v > 0) this.callbacks.onDeposit({ gold: v });
    });
    this.overlay.querySelector('#plg-wdr-gold')?.addEventListener('click', () => {
      const v = Number(goldInput?.value ?? 0);
      if (v > 0) this.callbacks.onWithdraw({ gold: v });
    });
    this.overlay.querySelectorAll<HTMLElement>('[data-plg-dep]').forEach((b) =>
      b.addEventListener('click', () => this.callbacks.onDeposit({ inventoryItemId: b.dataset.plgDep! })),
    );
    this.overlay.querySelectorAll<HTMLElement>('[data-plg-wdr]').forEach((b) =>
      b.addEventListener('click', () => this.callbacks.onWithdraw({ warehouseItemId: b.dataset.plgWdr! })),
    );
    this.overlay.querySelectorAll<HTMLElement>('[data-war-start]').forEach((b) =>
      b.addEventListener('click', () => this.callbacks.onDeclareWar(b.dataset.warStart!)),
    );
    this.overlay.querySelectorAll<HTMLElement>('[data-war-end]').forEach((b) =>
      b.addEventListener('click', () => this.callbacks.onEndWar(b.dataset.warEnd!)),
    );
  }
}
