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

const STALE_ADMIN_KEYS = ['token', 'auth_token', 'lineage_token', 'session_token', 'gm_token', 'lineage_gm_token'];

function clearStaleAdminTokens(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const k of STALE_ADMIN_KEYS) {
      window.localStorage.removeItem(k);
      window.sessionStorage.removeItem(k);
    }
  } catch {
    // Ignore restricted storage errors
  }
}

export class AdminApiClient {
  private async headers(forceRefresh = false): Promise<Record<string, string>> {
    const user = auth.currentUser;
    if (!user) throw new Error('請先使用 GM Google 帳號登入。');
    const token = await user.getIdToken(forceRefresh);
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  }

  private async fetchAuthed(
    url: string,
    init: RequestInit = {},
    forceFreshInitially = false,
  ): Promise<Response> {
    let res = await fetch(url, {
      ...init,
      headers: await this.headers(forceFreshInitially),
    });
    if (res.status === 401) {
      clearStaleAdminTokens();
      try {
        res = await fetch(url, {
          ...init,
          headers: await this.headers(true),
        });
      } catch {
        // Fall through to sign-out cleanup
      }
      if (res.status === 401) {
        clearStaleAdminTokens();
        try {
          await signOutGoogle();
        } catch {
          // Ignore sign-out errors
        }
      }
    }
    return res;
  }

  async verifyGm(): Promise<UserProfile> {
    clearStaleAdminTokens();
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/me`, {}, true);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '此帳號不具 GM 管理權限');
    return data.user as UserProfile;
  }

  async logout(): Promise<void> {
    clearStaleAdminTokens();
    await signOutGoogle();
  }

  async connectSocket(): Promise<Socket<AdminServerToClientEvents>> {
    const user = auth.currentUser;
    const token = user ? await user.getIdToken(true) : '';
    const origin = ADMIN_API_BASE || window.location.origin;
    const socket = io(`${origin}/admin`, {
      auth: { token },
      transports: ['websocket'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 15000,
      withCredentials: true,
    });
    socket.io.on('reconnect_attempt', () => {
      const u = auth.currentUser;
      if (u) {
        void u.getIdToken(true).then((fresh) => {
          socket.auth = { token: fresh };
        });
      }
    });
    return socket;
  }

  async getDashboard(): Promise<AdminDashboardMetrics> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/dashboard`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '無法載入儀表板');
    return data as AdminDashboardMetrics;
  }

  async getPlayers(): Promise<AdminPlayerSummary[]> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/players`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '無法載入玩家列表');
    return data.players as AdminPlayerSummary[];
  }

  async modifyPlayer(
    charId: string,
    patch: { level?: number; gold?: number; hp?: number; mp?: number; alignment?: number },
  ): Promise<AdminPlayerSummary[]> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/players/${charId}`, {
      method: 'PATCH',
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
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/players/${charId}/grant-item`, {
      method: 'POST',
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
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/players/${charId}/teleport`, {
      method: 'POST',
      body: JSON.stringify({ x, y }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '傳送玩家失敗');
    return data as { ok: boolean; x: number; y: number; players: AdminPlayerSummary[] };
  }

  async kickPlayer(charId: string, reason: string): Promise<void> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/players/${charId}/kick`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '踢除玩家失敗');
  }

  async banAccount(uid: string, isBanned: boolean, reason?: string): Promise<AdminPlayerSummary[]> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/accounts/${uid}/ban`, {
      method: 'POST',
      body: JSON.stringify({ isBanned, reason }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '帳號處置失敗');
    return data.players as AdminPlayerSummary[];
  }

  async updateConfig(config: ServerConfig): Promise<ServerConfig> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/config`, {
      method: 'PUT',
      body: JSON.stringify(config),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '熱更新設定失敗');
    return data as ServerConfig;
  }

  async sendAnnouncement(message: string): Promise<void> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/announce`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '發送全服公告失敗');
  }

  async spawnBoss(
    x: number,
    y: number,
    mapId: import('@lineage/shared').MapId = 'world',
    bossKind: 'death_knight' | 'lich_boss' | 'wyvern_boss' = 'death_knight',
  ): Promise<{ ok: boolean; x: number; y: number; id: string; mapId?: string }> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/spawn-boss`, {
      method: 'POST',
      body: JSON.stringify({ x, y, mapId, bossKind }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '召喚首領失敗');
    return data;
  }

  async getAuditLogs(flaggedOnly = false): Promise<import('@lineage/shared').AuditLogEntry[]> {
    const res = await this.fetchAuthed(
      `${ADMIN_API_BASE}/api/admin/audit?flaggedOnly=${flaggedOnly ? 'true' : 'false'}&limit=120`,
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '無法載入稽核日誌');
    return data.logs ?? [];
  }

  async getPledgesAndSiege(): Promise<{
    pledges: import('@lineage/shared').PledgeDoc[];
    castles: import('@lineage/shared').CastlePublicState[];
  }> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/pledges-siege`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '無法載入血盟與攻城狀態');
    return { pledges: data.pledges ?? [], castles: data.castles ?? [] };
  }

  async startSiege(
    castleId: import('@lineage/shared').CastleId,
    durationMinutes: number,
  ): Promise<import('@lineage/shared').CastlePublicState[]> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/siege/start`, {
      method: 'POST',
      body: JSON.stringify({ castleId, durationMinutes }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '開啟攻城戰失敗');
    return data.castles ?? [];
  }

  async endSiege(
    castleId: import('@lineage/shared').CastleId,
  ): Promise<import('@lineage/shared').CastlePublicState[]> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/siege/end`, {
      method: 'POST',
      body: JSON.stringify({ castleId }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '結束攻城戰失敗');
    return data.castles ?? [];
  }

  async setSiegeTax(
    castleId: import('@lineage/shared').CastleId,
    taxRate: number,
  ): Promise<import('@lineage/shared').CastlePublicState[]> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/siege/tax`, {
      method: 'POST',
      body: JSON.stringify({ castleId, taxRate }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '調整城堡稅率失敗');
    return data.castles ?? [];
  }

  async sendMail(payload: {
    targetCharId: string;
    subject: string;
    body: string;
    gold: number;
    items: import('@lineage/shared').MailAttachmentItem[];
  }): Promise<{ ok: boolean; sentCount: number }> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/mail/send`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '寄送王國信件失敗');
    return data;
  }

  async getEventBonus(): Promise<import('@lineage/shared').EventBonusConfig> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/event-bonus`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '無法載入活動倍率');
    return data.bonus;
  }

  async updateEventBonus(payload: {
    active: boolean;
    name: string;
    expBonusMult: number;
    dropBonusMult: number;
    durationMinutes: number;
  }): Promise<import('@lineage/shared').EventBonusConfig> {
    const res = await this.fetchAuthed(`${ADMIN_API_BASE}/api/admin/event-bonus`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '更新活動倍率失敗');
    return data.bonus;
  }
}

export const adminApi = new AdminApiClient();
