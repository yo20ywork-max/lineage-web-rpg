import { io, type Socket } from 'socket.io-client';
import type {
  AdminDashboardMetrics,
  AdminPlayerSummary,
  AdminServerToClientEvents,
  ServerConfig,
} from '@lineage/shared';

export const ADMIN_API_BASE = 'http://localhost:3001';

export class AdminApiClient {
  public token: string | null = localStorage.getItem('lineage_gm_token');

  private headers(): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token) h.Authorization = `Bearer ${this.token}`;
    return h;
  }

  async login(username: string, password: string): Promise<{ token: string; account: { username: string } }> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'GM 登入失敗');
    this.token = data.token;
    localStorage.setItem('lineage_gm_token', data.token);
    return data;
  }

  logout(): void {
    this.token = null;
    localStorage.removeItem('lineage_gm_token');
  }

  connectSocket(): Socket<AdminServerToClientEvents> {
    return io(`${ADMIN_API_BASE}/admin`, {
      auth: { token: this.token },
      transports: ['websocket', 'polling'],
      withCredentials: true,
    });
  }

  async getDashboard(): Promise<AdminDashboardMetrics> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/dashboard`, { headers: this.headers() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '無法載入儀表板');
    return data as AdminDashboardMetrics;
  }

  async getPlayers(): Promise<AdminPlayerSummary[]> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/players`, { headers: this.headers() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '無法載入玩家列表');
    return data.players as AdminPlayerSummary[];
  }

  async modifyPlayer(
    charId: number,
    patch: { level?: number; gold?: number; hp?: number; mp?: number; alignment?: number },
  ): Promise<AdminPlayerSummary[]> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/players/${charId}`, {
      method: 'PATCH',
      headers: this.headers(),
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '修改玩家數值失敗');
    return data.players as AdminPlayerSummary[];
  }

  async grantItem(
    charId: number,
    itemTemplateId: string,
    quantity: number,
    enchantLevel: number,
  ): Promise<AdminPlayerSummary[]> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/players/${charId}/grant-item`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ itemTemplateId, quantity, enchantLevel }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '派發道具失敗');
    return data.players as AdminPlayerSummary[];
  }

  async kickPlayer(charId: number, reason: string): Promise<void> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/players/${charId}/kick`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ reason }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '踢除玩家失敗');
  }

  async banAccount(accountId: number, isBanned: boolean, reason?: string): Promise<AdminPlayerSummary[]> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/accounts/${accountId}/ban`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ isBanned, reason }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '帳號處置失敗');
    return data.players as AdminPlayerSummary[];
  }

  async updateConfig(config: ServerConfig): Promise<ServerConfig> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/config`, {
      method: 'PUT',
      headers: this.headers(),
      body: JSON.stringify(config),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '熱更新設定失敗');
    return data as ServerConfig;
  }

  async sendAnnouncement(message: string): Promise<void> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/announce`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ message }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '發送全服公告失敗');
  }

  async spawnBoss(x: number, y: number): Promise<{ ok: boolean; x: number; y: number; id: string }> {
    const res = await fetch(`${ADMIN_API_BASE}/api/admin/spawn-boss`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ x, y }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '召喚死亡騎士失敗');
    return data;
  }
}

export const adminApi = new AdminApiClient();
