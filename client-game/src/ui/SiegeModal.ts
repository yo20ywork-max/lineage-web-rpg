import {
  CASTLE_ZONES,
  type CastleId,
  type CastlePublicState,
  type PlayerPrivateState,
} from '@lineage/shared';

export interface SiegeModalCallbacks {
  onSetTax: (castleId: CastleId, taxRate: number) => void;
  onWithdrawTreasury: (castleId: CastleId) => void;
  onTeleportCastle: (destId: string) => void;
}

export class SiegeModal {
  private root: HTMLElement;
  private cb: SiegeModalCallbacks;
  private visible = false;
  private castles: CastlePublicState[] = [];
  private self: PlayerPrivateState | null = null;

  constructor(container: HTMLElement, cb: SiegeModalCallbacks) {
    this.cb = cb;
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop hidden';
    container.appendChild(this.root);
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  open(castles: CastlePublicState[], self: PlayerPrivateState): void {
    this.castles = castles;
    this.self = self;
    this.visible = true;
    this.root.classList.remove('hidden');
    this.render();
  }

  update(castles: CastlePublicState[], self?: PlayerPrivateState | null): void {
    this.castles = castles;
    if (self) this.self = self;
    if (this.visible) this.render();
  }

  close(): void {
    this.visible = false;
    this.root.classList.add('hidden');
  }

  private render(): void {
    const now = Date.now();
    const cards = this.castles
      .map((c) => {
        const z = CASTLE_ZONES[c.id];
        const isLord = Boolean(
          this.self?.pledgeId &&
            c.ownerPledgeId === this.self.pledgeId &&
            this.self.pledgeRank === 'monarch',
        );
        const remMin = c.siegeActive && c.siegeEndsAt > now ? Math.ceil((c.siegeEndsAt - now) / 60000) : 0;
        const gatePct = Math.round((c.gateHp / Math.max(1, c.gateMaxHp)) * 100);
        const towerPct = Math.round((c.towerHp / Math.max(1, c.towerMaxHp)) * 100);
        return `
          <div class="p3-castle-card ${c.siegeActive ? 'siege-live' : ''}">
            <div class="p3-castle-head">
              <div class="p3-castle-name">${c.name} <span class="p3-badge">${c.siegeActive ? `攻城戰進行中（剩餘 ${remMin} 分）` : '和平守備'}</span></div>
              <button class="btn-bronze-sm" data-tp="${c.id === 'kent' ? 'tp_kent_castle' : 'tp_giran_castle'}">傳送南門 (${z.attackerSpawnX}, ${z.attackerSpawnY})</button>
            </div>
            <div class="p3-castle-meta">
              <span>城主血盟：<strong>${c.ownerPledgeName ? `〔${c.ownerEmblem ?? '冠'}〕${c.ownerPledgeName}` : '尚無佔領血盟'}</strong></span>
              <span>商店稅率：<strong>${c.taxRate}%</strong></span>
              <span>城堡國庫：<strong>${c.treasuryGold.toLocaleString()} 金幣</strong></span>
            </div>
            <div class="p3-siege-bars">
              <div class="p3-sbar-row"><span>外城門 (${c.gateHp}/${c.gateMaxHp})</span><div class="pet-bar-track"><div class="pet-bar-fill" style="width:${gatePct}%;background:#d97706"></div></div></div>
              <div class="p3-sbar-row"><span>守護塔 (${c.towerHp}/${c.towerMaxHp})</span><div class="pet-bar-track"><div class="pet-bar-fill" style="width:${towerPct}%;background:#dc2626"></div></div></div>
              <div class="p3-sbar-row"><span>王座王冠</span><strong>${c.crownUnlocked ? '已解除封印！請王族君主點擊王冠奪城！' : '守護塔保護中'}</strong></div>
            </div>
            ${
              isLord
                ? `
              <div class="p3-lord-box">
                <span>城主稅務權限：</span>
                <button class="btn-mini-bronze" data-tax="${c.id}" data-val="${Math.max(0, c.taxRate - 1)}">稅率 -1%</button>
                <span class="p3-tax-val">${c.taxRate}%</span>
                <button class="btn-mini-bronze" data-tax="${c.id}" data-val="${Math.min(15, c.taxRate + 1)}">稅率 +1%</button>
                <button class="btn-gold-sm" data-withdraw="${c.id}">提領國庫 (${c.treasuryGold.toLocaleString()})</button>
              </div>
            `
                : ''
            }
          </div>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="modal-card dark-medieval-panel p3-wide-modal">
        <div class="modal-header">
          <div>
            <h3>亞丁王國城堡攻城戰與國庫稅務</h3>
            <span class="modal-subtitle">擊破外城門 → 摧毀守護塔 → 王族君主點擊王冠台佔領城堡・佔領血盟獨享全服商店消費稅分成</span>
          </div>
          <button class="modal-close" id="siege-close">關閉</button>
        </div>
        <div class="p3-scroll-list">${cards}</div>
      </div>
    `;

    this.root.querySelector('#siege-close')?.addEventListener('click', () => this.close());
    this.root.querySelectorAll<HTMLButtonElement>('[data-tp]').forEach((b) => {
      b.addEventListener('click', () => {
        this.cb.onTeleportCastle(b.dataset.tp!);
        this.close();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-tax]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onSetTax(b.dataset.tax as CastleId, Number(b.dataset.val)));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-withdraw]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onWithdrawTreasury(b.dataset.withdraw as CastleId));
    });
  }
}
