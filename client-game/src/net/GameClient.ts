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

const STALE_STORAGE_KEYS = ['token', 'auth_token', 'lineage_token', 'session_token', 'gm_token', 'lineage_gm_token'];

export function clearStaleLocalTokens(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const k of STALE_STORAGE_KEYS) {
      window.localStorage.removeItem(k);
      window.sessionStorage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

export class GameClient {
  public socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;

  async getIdToken(forceRefresh = false): Promise<string> {
    const user = auth.currentUser;
    if (!user) throw new Error('請先使用 Google 帳號登入。');
    return user.getIdToken(forceRefresh);
  }

  private async fetchAuthed(
    url: string,
    init: RequestInit = {},
    forceFreshInitially = false,
  ): Promise<Response> {
    const token = await this.getIdToken(forceFreshInitially);
    const makeHeaders = (t: string): Record<string, string> => ({
      ...(init.headers as Record<string, string> | undefined),
      Authorization: `Bearer ${t}`,
    });

    let res = await fetch(url, { ...init, headers: makeHeaders(token) });
    if (res.status === 401) {
      clearStaleLocalTokens();
      try {
        const freshToken = await this.getIdToken(true);
        res = await fetch(url, { ...init, headers: makeHeaders(freshToken) });
      } catch {
        // Fall through to sign-out cleanup below
      }
      if (res.status === 401) {
        clearStaleLocalTokens();
        try {
          await signOutGoogle();
        } catch {
          // Ignore sign-out cleanup errors
        }
      }
    }
    return res;
  }

  async initSession(): Promise<SessionResponse> {
    clearStaleLocalTokens();
    const res = await this.fetchAuthed(
      `${API_BASE}/api/auth/session`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      },
      true,
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '登入初始化失敗');
    return data as SessionResponse;
  }

  async fetchCharacters(): Promise<SessionResponse> {
    const res = await this.fetchAuthed(`${API_BASE}/api/auth/characters`, {}, false);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '無法載入角色列表');
    return data as SessionResponse;
  }

  async createCharacter(name: string, classType: ClassType): Promise<CharacterDoc> {
    const res = await this.fetchAuthed(
      `${API_BASE}/api/auth/characters`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, classType }),
      },
      false,
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '創角失敗');
    return data.character as CharacterDoc;
  }

  connectSocket(): Socket<ServerToClientEvents, ClientToServerEvents> {
    if (this.socket) {
      this.socket.disconnect();
    }
    this.socket = io(API_BASE || window.location.origin, {
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 4000,
      timeout: 15000,
      withCredentials: true,
    });
    return this.socket;
  }

  async logout(): Promise<void> {
    clearStaleLocalTokens();
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    await signOutGoogle();
  }
}
