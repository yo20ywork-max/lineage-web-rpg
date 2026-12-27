import type { Socket } from 'socket.io';
import type {
  ChatChannel,
  ClassType,
  ClientToServerEvents,
  InventoryItem,
  PledgeRank,
  ServerToClientEvents,
} from '@lineage/shared';

export type GameSocketLike = Socket<ClientToServerEvents, ServerToClientEvents>;

export interface SocialPlayerRef {
  socket: GameSocketLike;
  id: string;
  ownerId: string;
  name: string;
  classType: ClassType;
  level: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  gold: number;
  x: number;
  y: number;
  isDead: boolean;
  inventory: InventoryItem[];
  pledgeId: string | null;
  pledgeName: string | null;
  pledgeEmblem: string | null;
  pledgeRank: PledgeRank | null;
  partyId: string | null;
}

export interface SocialHost {
  getOnlinePlayer(charId: string): SocialPlayerRef | undefined;
  findOnlinePlayerByName(name: string): SocialPlayerRef | undefined;
  sendChat(player: SocialPlayerRef, channel: ChatChannel, message: string, sender?: string): void;
  broadcastChat(channel: ChatChannel, message: string): void;
  persistAndSync(player: SocialPlayerRef): Promise<void>;
  recalcStats(player: SocialPlayerRef): void;
}
