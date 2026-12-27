import { randomUUID } from 'node:crypto';
import { getItemTemplate, type MailAttachmentItem, type MailDoc } from '@lineage/shared';
import { execClaimMailTx, listMailsByCharDoc, saveMailDoc } from '../db/phase3Repo.js';
import { listAllCharacters, saveCharacterDoc } from '../db/supabaseRepo.js';
import type { SocialHost, SocialPlayerRef } from './SocialTypes.js';
import { txLock } from './TransactionLock.js';

export interface MailHost extends SocialHost {
  addInventoryItem(player: SocialPlayerRef, itemTemplateId: string, quantity: number, enchantLevel: number): void;
}

export class MailManager {
  constructor(private host: MailHost) {}

  async getUnreadCount(charId: string): Promise<number> {
    const mails = await listMailsByCharDoc(charId);
    return mails.filter((m) => !m.claimed).length;
  }

  async sendMailToChar(params: {
    recipientCharId: string;
    senderName: string;
    subject: string;
    body: string;
    gold?: number;
    items?: MailAttachmentItem[];
  }): Promise<MailDoc> {
    const mail: MailDoc = {
      id: `mail_${randomUUID().slice(0, 12)}`,
      recipientCharId: params.recipientCharId,
      senderName: params.senderName,
      subject: params.subject,
      body: params.body,
      gold: Math.max(0, Math.floor(params.gold ?? 0)),
      items: params.items ?? [],
      claimed: false,
      createdAt: new Date().toISOString(),
    };
    await saveMailDoc(mail);

    const online = this.host.getOnlinePlayer(params.recipientCharId);
    if (online) {
      this.host.sendChat(online, 'system', `您收到來自「${mail.senderName}」的新信件：《${mail.subject}》，請開啟信箱領取！`);
      await this.syncMails(online);
    }
    return mail;
  }

  async sendServerWideMail(params: {
    senderName: string;
    subject: string;
    body: string;
    gold?: number;
    items?: MailAttachmentItem[];
  }): Promise<number> {
    const allChars = await listAllCharacters();
    let count = 0;
    for (const ch of allChars) {
      await this.sendMailToChar({
        recipientCharId: ch.id,
        senderName: params.senderName,
        subject: params.subject,
        body: params.body,
        gold: params.gold,
        items: params.items,
      });
      count++;
    }
    return count;
  }

  async syncMails(player: SocialPlayerRef): Promise<void> {
    const mails = await listMailsByCharDoc(player.id);
    const unreadCount = mails.filter((m) => !m.claimed).length;
    player.socket.emit('mail:state', { mails, unreadCount });
  }

  async claimMail(player: SocialPlayerRef, mailId: string): Promise<void> {
    await txLock.withLock([`char:${player.id}`, `mail:${mailId}`], async () => {
      await saveCharacterDoc({ id: player.id, gold: Math.round(player.gold), inventory: player.inventory });

      try {
        const txRes = await execClaimMailTx({ charId: player.id, mailId });
        if (txRes.alreadyClaimed) {
          this.host.sendChat(player, 'system', '該信件附件已領取。');
          await this.syncMails(player);
          return;
        }

        const mail = txRes.mail;
        if (typeof txRes.charGold === 'number') player.gold = txRes.charGold;
        if (Array.isArray(txRes.charInventory)) player.inventory = txRes.charInventory;

        const receivedNames: string[] = [];
        for (const att of mail.items) {
          const tpl = getItemTemplate(att.itemTemplateId);
          if (!tpl) continue;
          const ench = att.enchantLevel > 0 ? `+${att.enchantLevel} ` : '';
          receivedNames.push(`${ench}${tpl.name} x${att.quantity}`);
        }

        const parts: string[] = [];
        if (mail.gold > 0) parts.push(`${mail.gold.toLocaleString()} 金幣`);
        if (receivedNames.length > 0) parts.push(receivedNames.join('、'));
        this.host.sendChat(
          player,
          'loot',
          parts.length > 0 ? `已領取信件《${mail.subject}》附件：${parts.join('，')}。` : `已閱覽並封存信件《${mail.subject}》。`,
        );
        this.host.recalcStats(player);
        await this.host.persistAndSync(player);
        await this.syncMails(player);
      } catch (err) {
        const msg = String((err as { message?: string })?.message ?? '');
        if (msg.includes('MAIL_NOT_FOUND')) {
          this.host.sendChat(player, 'system', '找不到指定信件。');
          return;
        }
        throw err;
      }
    });
  }
}
