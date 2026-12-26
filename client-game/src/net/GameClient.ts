import { io, type Socket } from 'socket.io-client';
import type {
  ClassType,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@lineage/shared';

export const API_BASE = 'http://localhost:3001';

export interface AuthCharacterSummary {
  id: number;
  name: string;
  class_type: ClassType;
  level: number;
  gold: number;
  alignment: number;
}

export interface AuthResponse {
  token: string;
  account: { id: number; username: string; role: string };
  characters: AuthCharacterSummary[];
}

export class GameClient {
  public socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
  public token: string | null = localStorage.getItem('lineage_token');

  async login(username: string, password: string): Promise<AuthResponse> {
    const res = await fetch(`${API_BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '登入失敗');
    this.token = data.token;
    localStorage.setItem('lineage_token', data.token);
    return data as AuthResponse;
  }

  async register(username: string, password: string): Promise<AuthResponse> {
    const res = await fetch(`${API_BASE}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '註冊失敗');
    this.token = data.token;
    localStorage.setItem('lineage_token', data.token);
    return data as AuthResponse;
  }

  async fetchCharacters(): Promise<AuthCharacterSummary[]> {
    if (!this.token) throw new Error('尚未登入');
    const res = await fetch(`${API_BASE}/api/auth/characters`, {
      headers: { Authorization: `Bearer ${this.token}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '無法載入角色列表');
    return data.characters as AuthCharacterSummary[];
  }

  async createCharacter(name: string, classType: ClassType): Promise<AuthCharacterSummary> {
    if (!this.token) throw new Error('尚未登入');
    const res = await fetch(`${API_BASE}/api/auth/characters`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.token}`,
      },
      body: JSON.stringify({ name, classType }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '創角失敗');
    return data.character as AuthCharacterSummary;
  }

  connectSocket(): Socket<ServerToClientEvents, ClientToServerEvents> {
    if (this.socket) {
      this.socket.disconnect();
    }
    this.socket = io(API_BASE, {
      transports: ['websocket', 'polling'],
      withCredentials: true,
    });
    return this.socket;
  }

  logout(): void {
    this.token = null;
    localStorage.removeItem('lineage_token');
    localStorage.removeItem('lineage_last_char_id');
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }
}
