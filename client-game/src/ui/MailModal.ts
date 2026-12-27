import { getItemTemplate, type MailDoc } from '@lineage/shared';
import { getSvgIcon } from '../engine/ItemIcons.js';

export interface MailModalCallbacks {
  onRefresh: () => void;
  onClaim: (mailId: string) => void;
}

export class MailModal {
  private root: HTMLElement;
  private cb: MailModalCallbacks;
  private visible = false;
  private mails: MailDoc[] = [];

  constructor(container: HTMLElement, cb: MailModalCallbacks) {
    this.cb = cb;
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop hidden';
    container.appendChild(this.root);
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  open(): void {
    this.visible = true;
    this.root.classList.remove('hidden');
    this.cb.onRefresh();
    this.render();
  }

  setMails(mails: MailDoc[]): void {
    this.mails = mails;
    if (this.visible) this.render();
  }

  close(): void {
    this.visible = false;
    this.root.classList.add('hidden');
  }

  private render(): void {
    const rows = this.mails
      .map((m) => {
        const attItems = m.items
          .map((it) => {
            const tpl = getItemTemplate(it.itemTemplateId);
            const ench = it.enchantLevel > 0 ? `+${it.enchantLevel} ` : '';
            return `<span class="p3-att-chip">${getSvgIcon(tpl?.iconKey ?? 'wpn_sword_iron')} ${ench}${tpl?.name ?? it.itemTemplateId} x${it.quantity}</span>`;
          })
          .join('');
        return `
          <div class="p3-mail-card ${m.claimed ? 'claimed' : ''}">
            <div class="p3-mail-top">
              <div class="p3-row-title">${m.subject}</div>
              <div class="p3-row-sub">寄件者：${m.senderName}・${new Date(m.createdAt).toLocaleString()}</div>
            </div>
            <div class="p3-mail-body">${m.body}</div>
            <div class="p3-mail-foot">
              <div class="p3-att-list">
                ${m.gold > 0 ? `<span class="p3-att-gold">${m.gold.toLocaleString()} 金幣</span>` : ''}
                ${attItems}
              </div>
              ${
                m.claimed
                  ? '<span class="p3-muted">已領取</span>'
                  : `<button class="btn-gold-sm" data-claim-mail="${m.id}">一鍵領取附件</button>`
              }
            </div>
          </div>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="modal-card dark-medieval-panel p3-wide-modal">
        <div class="modal-header">
          <div>
            <h3>亞丁王國信箱</h3>
            <span class="modal-subtitle">交易所售出款項與王國中樞活動獎勵皆由此安全派發</span>
          </div>
          <button class="modal-close" id="mail-close">關閉</button>
        </div>
        <div class="p3-scroll-list">
          ${rows || '<div class="p3-empty">目前信箱內尚無信件。</div>'}
        </div>
      </div>
    `;

    this.root.querySelector('#mail-close')?.addEventListener('click', () => this.close());
    this.root.querySelectorAll<HTMLButtonElement>('[data-claim-mail]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onClaim(b.dataset.claimMail!));
    });
  }
}
