import crypto from 'node:crypto';
import type { PartyLootMode, PartyMemberView, PartyState } from '@lineage/shared';
import type { SocialHost, SocialPlayerRef } from './SocialTypes.js';

interface PartyInternal {
  partyId: string;
  leaderId: string;
  lootMode: PartyLootMode;
  memberIds: string[];
  rrIndex: number;
}

export class PartyManager {
  private host: SocialHost;
  private parties = new Map<string, PartyInternal>();
  private pendingInvites = new Map<string, { fromCharId: string; expiresAt: number }>();

  constructor(host: SocialHost) {
    this.host = host;
  }

  invite(from: SocialPlayerRef, targetCharId: string): void {
    if (from.id === targetCharId) return;
    const target = this.host.getOnlinePlayer(targetCharId);
    if (!target) {
      this.host.sendChat(from, 'system', '找不到該玩家或在線狀態已改變。');
      return;
    }
    if (target.partyId) {
      this.host.sendChat(from, 'system', `【${target.name}】目前已在其他隊伍中。`);
      return;
    }
    if (from.partyId) {
      const party = this.parties.get(from.partyId);
      if (!party || party.leaderId !== from.id) {
        this.host.sendChat(from, 'system', '只有隊長才能邀請新成員加入隊伍。');
        return;
      }
      if (party.memberIds.length >= 6) {
        this.host.sendChat(from, 'system', '隊伍人數已達上限（最多 6 人）。');
        return;
      }
    }
    this.pendingInvites.set(target.id, { fromCharId: from.id, expiresAt: Date.now() + 30_000 });
    target.socket.emit('party:inviteReceived', { fromCharId: from.id, fromName: from.name });
    this.host.sendChat(from, 'party', `[隊伍] 已向【${target.name}】發出組隊邀請。`);
  }

  respond(target: SocialPlayerRef, fromCharId: string, accept: boolean): void {
    const inv = this.pendingInvites.get(target.id);
    if (!inv || inv.fromCharId !== fromCharId || inv.expiresAt < Date.now()) {
      this.pendingInvites.delete(target.id);
      this.host.sendChat(target, 'system', '組隊邀請已過期或不存在。');
      return;
    }
    this.pendingInvites.delete(target.id);
    const leader = this.host.getOnlinePlayer(fromCharId);
    if (!leader) return;
    if (!accept) {
      this.host.sendChat(leader, 'party', `[隊伍] 【${target.name}】拒絕了組隊邀請。`);
      return;
    }
    if (target.partyId) return;

    let party = leader.partyId ? this.parties.get(leader.partyId) : undefined;
    if (!party) {
      const pid = `pty_${crypto.randomUUID().slice(0, 8)}`;
      party = { partyId: pid, leaderId: leader.id, lootMode: 'free', memberIds: [leader.id], rrIndex: 0 };
      this.parties.set(pid, party);
      leader.partyId = pid;
    }
    if (party.memberIds.length >= 6) {
      this.host.sendChat(target, 'system', '隊伍人數已滿。');
      return;
    }
    party.memberIds.push(target.id);
    target.partyId = party.partyId;
    this.broadcastChatToParty(party, `【${target.name}】加入了隊伍！（同圖隊友享經驗加成）`);
    this.broadcastPartyState(party);
  }

  leave(player: SocialPlayerRef): void {
    if (!player.partyId) return;
    const party = this.parties.get(player.partyId);
    player.partyId = null;
    player.socket.emit('party:state', null);
    if (!party) return;

    party.memberIds = party.memberIds.filter((id) => id !== player.id);
    if (party.memberIds.length <= 1) {
      // Disband remaining solo party
      for (const remId of party.memberIds) {
        const rem = this.host.getOnlinePlayer(remId);
        if (rem) {
          rem.partyId = null;
          rem.socket.emit('party:state', null);
          this.host.sendChat(rem, 'party', '[隊伍] 隊伍人數不足，隊伍已自動解散。');
        }
      }
      this.parties.delete(party.partyId);
      return;
    }
    if (party.leaderId === player.id) {
      party.leaderId = party.memberIds[0];
    }
    this.broadcastChatToParty(party, `【${player.name}】離開了隊伍。`);
    this.broadcastPartyState(party);
  }

  kick(leader: SocialPlayerRef, targetCharId: string): void {
    if (!leader.partyId || leader.id === targetCharId) return;
    const party = this.parties.get(leader.partyId);
    if (!party || party.leaderId !== leader.id) {
      this.host.sendChat(leader, 'system', '只有隊長可以移出隊員。');
      return;
    }
    const target = this.host.getOnlinePlayer(targetCharId);
    if (target) {
      this.host.sendChat(target, 'party', '[隊伍] 你已被隊長移出隊伍。');
      this.leave(target);
    } else {
      party.memberIds = party.memberIds.filter((id) => id !== targetCharId);
      this.broadcastPartyState(party);
    }
  }

  setLootMode(leader: SocialPlayerRef, lootMode: PartyLootMode): void {
    if (!leader.partyId) return;
    const party = this.parties.get(leader.partyId);
    if (!party || party.leaderId !== leader.id) {
      this.host.sendChat(leader, 'system', '只有隊長可切換戰利品分配模式。');
      return;
    }
    party.lootMode = lootMode === 'round_robin' ? 'round_robin' : 'free';
    this.broadcastChatToParty(
      party,
      `隊長已將分配模式切換為：【${party.lootMode === 'round_robin' ? '輪流分配' : '自由拾取'}】。`,
    );
    this.broadcastPartyState(party);
  }

  sendPartyChat(sender: SocialPlayerRef, message: string): boolean {
    if (!sender.partyId) {
      this.host.sendChat(sender, 'system', '您目前未加入任何隊伍。');
      return false;
    }
    const party = this.parties.get(sender.partyId);
    if (!party) return false;
    for (const id of party.memberIds) {
      const m = this.host.getOnlinePlayer(id);
      if (m) this.host.sendChat(m, 'party', `[隊伍] ${sender.name}：${message}`);
    }
    return true;
  }

  getNearbyMembers(player: SocialPlayerRef, radius = 26): SocialPlayerRef[] {
    if (!player.partyId) return [player];
    const party = this.parties.get(player.partyId);
    if (!party) return [player];
    const list: SocialPlayerRef[] = [];
    for (const id of party.memberIds) {
      const m = this.host.getOnlinePlayer(id);
      if (m && !m.isDead && Math.hypot(m.x - player.x, m.y - player.y) <= radius) {
        list.push(m);
      }
    }
    return list.length > 0 ? list : [player];
  }

  isSameParty(a: SocialPlayerRef, b: SocialPlayerRef): boolean {
    return Boolean(a.partyId && a.partyId === b.partyId);
  }

  getLootMode(player: SocialPlayerRef): PartyLootMode {
    if (!player.partyId) return 'free';
    return this.parties.get(player.partyId)?.lootMode ?? 'free';
  }

  pickRoundRobinRecipient(player: SocialPlayerRef, radius = 26): SocialPlayerRef {
    if (!player.partyId) return player;
    const party = this.parties.get(player.partyId);
    if (!party || party.lootMode !== 'round_robin') return player;
    const near = this.getNearbyMembers(player, radius);
    if (near.length === 0) return player;
    const recipient = near[party.rrIndex % near.length];
    party.rrIndex = (party.rrIndex + 1) % near.length;
    return recipient;
  }

  tickSyncAllParties(): void {
    for (const party of this.parties.values()) {
      this.broadcastPartyState(party);
    }
  }

  onDisconnect(player: SocialPlayerRef): void {
    this.pendingInvites.delete(player.id);
    if (player.partyId) {
      this.leave(player);
    }
  }

  private broadcastChatToParty(party: PartyInternal, msg: string): void {
    for (const id of party.memberIds) {
      const m = this.host.getOnlinePlayer(id);
      if (m) this.host.sendChat(m, 'party', `[隊伍] ${msg}`);
    }
  }

  private broadcastPartyState(party: PartyInternal): void {
    const members: PartyMemberView[] = [];
    for (const id of party.memberIds) {
      const p = this.host.getOnlinePlayer(id);
      if (!p) continue;
      members.push({
        charId: p.id,
        name: p.name,
        classType: p.classType,
        level: p.level,
        hp: Math.round(p.hp),
        maxHp: Math.round(p.maxHp),
        mp: Math.round(p.mp),
        maxMp: Math.round(p.maxMp),
        x: Math.round(p.x),
        y: Math.round(p.y),
        isLeader: p.id === party.leaderId,
        isDead: p.isDead,
      });
    }
    const state: PartyState = {
      partyId: party.partyId,
      leaderId: party.leaderId,
      lootMode: party.lootMode,
      members,
    };
    for (const id of party.memberIds) {
      this.host.getOnlinePlayer(id)?.socket.emit('party:state', state);
    }
  }
}
