import { io, type Socket } from 'socket.io-client';
import type {
  CharacterDoc,
  ClassType,
  ClientToServerEvents,
  ServerToClientEvents,
  UserProfile,
} from '@lineage/shared';
import { auth, signOutGoogle } from '../firebase.js';

export const API_BASE =
  typeof window !== 'undefined' && window.location.port === '5173'
    ? 'http://localhost:8080'
    : '';

export interface SessionResponse {
  user: UserProfile;
  characters: CharacterDoc[];
}

export class GameClient {
  public socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;

  async getIdToken(forceRefresh = false): Promise<string> {
    const user = auth.currentUser;
    if (!user) throw new Error('請先使用 Google 帳號登入。');
    return user.getIdToken(forceRefresh);
  }

  async initSession(): Promise<SessionResponse> {
    const token = await this.getIdToken();
    const res = await fetch(`${API_BASE}/api/auth/session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '登入初始化失敗');
    return data as SessionResponse;
  }

  async fetchCharacters(): Promise<SessionResponse> {
    const token = await this.getIdToken();
    const res = await fetch(`${API_BASE}/api/auth/characters`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '無法載入角色列表');
    return data as SessionResponse;
  }

  async createCharacter(name: string, classType: ClassType): Promise<CharacterDoc> {
    const token = await this.getIdToken();
    const res = await fetch(`${API_BASE}/api/auth/characters`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name, classType }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '創角失敗');
    return data.character as CharacterDoc;
  }

  connectSocket(): Socket<ServerToClientEvents, ClientToServerEvents> {
    if (this.socket) {
      this.socket.disconnect();
    }
    this.socket = io(API_BASE || window.location.origin, {
      transports: ['websocket', 'polling'],
      withCredentials: true,
    });
    return this.socket;
  }

  async logout(): Promise<void> {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    await signOutGoogle();
  }
}
