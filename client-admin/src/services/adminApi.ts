import { io, type Socket } from 'socket.io-client';
import type {
  AdminDashboardMetrics,
  AdminPlayerSummary,
  AdminServerToClientEvents,
  ServerConfig,
  UserProfile,
} from '@lineage/shared';
import { auth, signOutGoogle } from '../firebase';

export const ADMIN_API_BASE =
  typeof window !== 'undefined' && window.location.port === '5174'
    ? 'http://localhost:8080'
    : '';

export class AdminApiClient {
  private async headers(): Promise<Record<string, string>> {
    const user = auth.currentUser;
    if (!user) throw new Error('請先使用 GM Google 帳號登入。');
    const token = await user.getIdToken();
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  }

  async verifyGm(): Promise<UserProfile> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/me`, { headers: await this.headers() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '此帳號不具 GM 管理權限');
    return data.user as UserProfile;
  }

  async logout(): Promise<void> {
    await signOutGoogle();
  }

  async connectSocket(): Promise<Socket<AdminServerToClientEvents>> {
    const user = auth.currentUser;
    const token = user ? await user.getIdToken() : '';
    const origin = ADMIN_API_BASE || window.location.origin;
    return io(`${origin}/admin`, {
      auth: { token },
      transports: ['websocket', 'polling'],
      withCredentials: true,
    });
  }

  async getDashboard(): Promise<AdminDashboardMetrics> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/dashboard`, { headers: await this.headers() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '無法載入儀表板');
    return data as AdminDashboardMetrics;
  }

  async getPlayers(): Promise<AdminPlayerSummary[]> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/players`, { headers: await this.headers() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '無法載入玩家列表');
    return data.players as AdminPlayerSummary[];
  }

  async modifyPlayer(
    charId: string,
    patch: { level?: number; gold?: number; hp?: number; mp?: number; alignment?: number },
  ): Promise<AdminPlayerSummary[]> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/players/${charId}`, {
      method: 'PATCH',
      headers: await this.headers(),
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '修改玩家數值失敗');
    return data.players as AdminPlayerSummary[];
  }

  async grantItem(
    charId: string,
    itemTemplateId: string,
    quantity: number,
    enchantLevel: number,
  ): Promise<AdminPlayerSummary[]> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/players/${charId}/grant-item`, {
      method: 'POST',
      headers: await this.headers(),
      body: JSON.stringify({ itemTemplateId, quantity, enchantLevel }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '派發道具失敗');
    return data.players as AdminPlayerSummary[];
  }

  async teleportPlayer(
    charId: string,
    x: number,
    y: number,
  ): Promise<{ ok: boolean; x: number; y: number; players: AdminPlayerSummary[] }> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/players/${charId}/teleport`, {
      method: 'POST',
      headers: await this.headers(),
      body: JSON.stringify({ x, y }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '傳送玩家失敗');
    return data as { ok: boolean; x: number; y: number; players: AdminPlayerSummary[] };
  }

  async kickPlayer(charId: string, reason: string): Promise<void> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/players/${charId}/kick`, {
      method: 'POST',
      headers: await this.headers(),
      body: JSON.stringify({ reason }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '踢除玩家失敗');
  }

  async banAccount(uid: string, isBanned: boolean, reason?: string): Promise<AdminPlayerSummary[]> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/accounts/${uid}/ban`, {
      method: 'POST',
      headers: await this.headers(),
      body: JSON.stringify({ isBanned, reason }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '帳號處置失敗');
    return data.players as AdminPlayerSummary[];
  }

  async updateConfig(config: ServerConfig): Promise<ServerConfig> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/config`, {
      method: 'PUT',
      headers: await this.headers(),
      body: JSON.stringify(config),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '熱更新設定失敗');
    return data as ServerConfig;
  }

  async sendAnnouncement(message: string): Promise<void> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/announce`, {
      method: 'POST',
      headers: await this.headers(),
      body: JSON.stringify({ message }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '發送全服公告失敗');
  }

  async spawnBoss(x: number, y: number): Promise<{ ok: boolean; x: number; y: number; id: string }> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/spawn-boss`, {
      method: 'POST',
      headers: await this.headers(),
      body: JSON.stringify({ x, y }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '召喚死亡騎士失敗');
    return data;
  }
}

export const adminApi = new AdminApiClient();
