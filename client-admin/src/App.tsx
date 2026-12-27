import { useEffect, useState } from 'react';
import type { Unsubscribe } from 'firebase/firestore';
import type {
  AdminDashboardMetrics,
  AdminPlayerSummary,
  EventLogEntry,
  ServerConfig,
  UserProfile,
} from '@lineage/shared';
import {
  Castle,
  Crown,
  ExternalLink,
  LogOut,
  Mail,
  ScrollText,
  Shield,
  ShieldAlert,
  Sliders,
  Users,
} from 'lucide-react';
import { AuditPanel } from './components/AuditPanel';
import { ConfigPanel } from './components/ConfigPanel';
import { DashboardPanel } from './components/DashboardPanel';
import { MailPanel } from './components/MailPanel';
import { OperationsPanel } from './components/OperationsPanel';
import { PlayersPanel } from './components/PlayersPanel';
import { SiegePanel } from './components/SiegePanel';
import {
  auth,
  getStandaloneUrl,
  isEmbeddedPreview,
  onAuthStateChanged,
  signInWithGoogle,
} from './firebase';
import { adminApi } from './services/adminApi';

type NavTab = 'dashboard' | 'players' | 'audit' | 'siege' | 'mail' | 'config' | 'operations';

export function App() {
  const [gmUser, setGmUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loginErr, setLoginErr] = useState<string | null>(null);
  const [showBrowserLink, setShowBrowserLink] = useState(isEmbeddedPreview());

  const [tab, setTab] = useState<NavTab>('dashboard');
  const [metrics, setMetrics] = useState<AdminDashboardMetrics | null>(null);
  const [logs, setLogs] = useState<EventLogEntry[]>([]);
  const [players, setPlayers] = useState<AdminPlayerSummary[]>([]);
  const [config, setConfig] = useState<ServerConfig>({
    expRate: 1,
    dropRate: 1,
    enchantBaseSuccessRate: 33,
  });
  const [toast, setToast] = useState<{ msg: string; isError: boolean } | null>(null);

  const notify = (msg: string, isError = false) => {
    setToast({ msg, isError });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 5000);
  };

  const hydrateGmUser = async (
    fbUser: { uid: string; getIdToken: (force?: boolean) => Promise<string> },
    setProfileUnsub?: (unsub: Unsubscribe | null) => void,
  ) => {
    setAuthLoading(true);
    setLoginErr(null);
    try {
      await fbUser.getIdToken(true);
      const verified = await adminApi.verifyGm();
      setGmUser(verified);
      setProfileUnsub?.(null);
    } catch (err) {
      setGmUser(null);
      setLoginErr(err instanceof Error ? err.message : '此 Google 帳號不具王國中樞管理員權限。');
    } finally {
      setAuthLoading(false);
    }
  };

  useEffect(() => {
    let profileUnsub: Unsubscribe | null = null;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      profileUnsub?.();
      profileUnsub = null;

      if (!fbUser) {
        setGmUser(null);
        setAuthLoading(false);
        return;
      }

      await hydrateGmUser(fbUser, (u) => {
        profileUnsub?.();
        profileUnsub = u;
      });
    });

    return () => {
      profileUnsub?.();
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!gmUser) return;

    let cancelled = false;
    let activeSocket: Awaited<ReturnType<typeof adminApi.connectSocket>> | null = null;

    const startLive = async () => {
      try {
        const [dash, plist] = await Promise.all([adminApi.getDashboard(), adminApi.getPlayers()]);
        if (cancelled) return;
        setMetrics(dash);
        setLogs(dash.recentLogs);
        setConfig(dash.config);
        setPlayers(plist);

        const socket = await adminApi.connectSocket();
        if (cancelled) {
          socket.disconnect();
          return;
        }
        activeSocket = socket;
        socket.on('admin:metrics', (m) => {
          setMetrics(m);
          setConfig(m.config);
        });
        socket.on('admin:eventLog', (entry) => {
          setLogs((prev) => [entry, ...prev.filter((l) => l.id !== entry.id)].slice(0, 80));
        });
      } catch (err) {
        if (!cancelled) {
          notify(err instanceof Error ? err.message : '即時連線失敗', true);
        }
      }
    };
    void startLive();

    const playerPoll = window.setInterval(() => {
      adminApi
        .getPlayers()
        .then((list) => {
          if (!cancelled) setPlayers(list);
        })
        .catch(() => {});
    }, 15000);

    return () => {
      cancelled = true;
      window.clearInterval(playerPoll);
      activeSocket?.disconnect();
    };
  }, [gmUser?.uid]);

  const handleGoogleSignIn = async () => {
    setLoginErr(null);
    try {
      const user = await signInWithGoogle();
      if (user) {
        await hydrateGmUser(user);
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setShowBrowserLink(true);
      }
      setLoginErr(err instanceof Error ? err.message : 'Google 登入失敗，請重試。');
    }
  };

  const handleLogout = async () => {
    await adminApi.logout();
    setGmUser(null);
    setMetrics(null);
  };

  const gameHref = typeof window !== 'undefined' && window.location.port === '5174' ? 'http://localhost:5173' : '/';

  if (!gmUser) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="aden-panel w-full max-w-md p-8">
          <div className="mb-6 flex items-center gap-3.5 border-b border-[#4a3820] pb-5">
            <div className="flex h-12 w-12 items-center justify-center rounded-sm border border-[#cfa85a] bg-gradient-to-b from-[#5e4118] to-[#2b1c09] text-[#f4d890] shadow-inner">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-wider text-[#f2dba2]">亞丁王國中樞控制台</h1>
              <p className="mt-0.5 text-xs text-[#9e8e74]">即時世界監控・冒險者干預・法則調校</p>
            </div>
          </div>

          {loginErr && (
            <div className="mb-4 rounded-sm border border-[#a8322c] bg-[#2e0e0c]/90 px-3.5 py-2.5 text-sm text-[#f7c8c4]">
              {loginErr}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={authLoading}
            className="aden-btn aden-btn-primary w-full py-3 text-sm"
          >
            {authLoading ? '正在核驗王國管理官憑證...' : '使用 Google 帳號登入亞丁中樞'}
          </button>

          {showBrowserLink && (
            <div className="mt-3 text-center">
              <a
                href={getStandaloneUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#dfc078] hover:underline"
              >
                Open in Browser to Sign In
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          )}

          <div className="aden-inset mt-5 flex items-center justify-between p-3 text-xs text-[#9e8e74]">
            <span>僅限授權 GM 帳號進入</span>
            <a href={gameHref} className="font-bold text-[#dfc078] hover:text-[#f8e2a8]">
              返回亞丁紀元世界
            </a>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: NavTab; label: string; desc: string; icon: typeof Crown }> = [
    {
      id: 'dashboard',
      label: '亞丁中樞總覽',
      desc: '全服在線動態、王國金幣總量、區域首領動向與即時事件卷軸',
      icon: Crown,
    },
    {
      id: 'players',
      label: '冒險者名冊與干預',
      desc: '檢視全服冒險者座標與裝備，即時修改數值、空間傳送、派發武防卷與懲處',
      icon: Users,
    },
    {
      id: 'audit',
      label: '經濟與稽核日誌',
      desc: '即時查詢交易、擺攤、交易所、倉庫與衝裝紀錄，監控高頻異常與反外掛警示',
      icon: ShieldAlert,
    },
    {
      id: 'siege',
      label: '血盟與攻城中樞',
      desc: '檢視全服血盟名冊、肯特城與奇岩城歸屬國庫，一鍵宣布攻城開戰、結算與調稅',
      icon: Castle,
    },
    {
      id: 'mail',
      label: '全服信箱與活動',
      desc: '向全服或指定角色信箱派發金幣、祝福卷軸、魔法書，並控制限時經驗掉寶加倍活動',
      icon: Mail,
    },
    {
      id: 'config',
      label: '世界法則調校',
      desc: '即時熱更新全服經驗倍率、掉寶倍率與過安定值衝裝基礎成功率',
      icon: Sliders,
    },
    {
      id: 'operations',
      label: '王國詔書與首領降臨',
      desc: '頒布全服頂部跑馬燈詔書，於兩萬里大陸與地監任意座標召喚世界與樓層首領',
      icon: ScrollText,
    },
  ];

  const activeNav = navItems.find((n) => n.id === tab)!;

  return (
    <div className="flex min-h-screen text-[#ece0c6]">
      {/* Left Cast-Iron Navigation Rail */}
      <aside className="flex w-68 shrink-0 flex-col border-r border-[#5c4526] bg-[#100d0a]/95 shadow-[4px_0_24px_rgba(0,0,0,0.85)]">
        <div className="flex items-center gap-3 border-b border-[#4e3a20] bg-gradient-to-b from-[#1e1812] to-[#120e0b] px-5 py-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-sm border border-[#cfa85a] bg-gradient-to-b from-[#66471b] to-[#2e1e0a] text-[#f4d890] shadow-inner">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-wider text-[#f2dba2]">亞丁王國中樞</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#5fd18c]">
              <span className="inline-block h-2 w-2 rounded-full bg-[#4ade80] shadow-[0_0_8px_#4ade80]" />
              即時連線監控中
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-sm border px-3.5 py-2.5 text-left text-sm font-bold tracking-wide transition ${
                  active
                    ? 'border-[#cfa85a] bg-gradient-to-r from-[#3a2a14] via-[#2b1f10] to-[#1a130b] text-[#fae6b0] shadow-[inset_0_0_12px_rgba(207,168,90,0.16)]'
                    : 'border-transparent text-[#a8967a] hover:border-[#4f3c22] hover:bg-[#1c1610] hover:text-[#ece0c6]'
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? 'text-[#e8c468]' : 'text-[#877459]'}`} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-[#4e3a20] bg-[#0e0b09] p-3">
          <div className="truncate px-2 text-[11px] text-[#9e8e74]">
            管理官：{gmUser.displayName} ({gmUser.email})
          </div>
          <a
            href={gameHref}
            target="_blank"
            rel="noreferrer"
            className="aden-btn w-full px-3 py-2 text-xs text-[#e8c468]"
          >
            開啟亞丁紀元世界
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            onClick={handleLogout}
            className="aden-btn w-full px-3 py-2 text-xs text-[#a8967a]"
          >
            <LogOut className="h-3.5 w-3.5" />
            登出中樞
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto p-6 lg:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#4a3820]/80 pb-4">
          <div>
            <h2 className="text-2xl font-bold tracking-wider text-[#f4dfa8]">{activeNav.label}</h2>
            <p className="mt-1 text-xs text-[#a8967a]">{activeNav.desc}</p>
          </div>
          {metrics && (
            <div className="aden-panel flex items-center gap-3.5 px-4 py-2 text-xs font-bold">
              <span className="flex items-center gap-1.5 text-[#68db94]">
                <span className="h-2 w-2 rounded-full bg-[#4ade80] shadow-[0_0_6px_#4ade80]" />
                在線 {metrics.onlineCount} 人
              </span>
              <span className="text-[#594426]">|</span>
              <span className="text-[#e6c264]">金幣 {metrics.totalGoldInCirculation.toLocaleString()}</span>
              <span className="text-[#594426]">|</span>
              <span className="text-[#9cc2ee]">EXP {config.expRate}x</span>
              <span className="text-[#594426]">|</span>
              <span className="text-[#e8988e]">DROP {config.dropRate}x</span>
            </div>
          )}
        </div>

        {toast && (
          <div
            className={`mb-5 rounded-sm border px-4 py-3 text-sm font-bold shadow-lg ${
              toast.isError
                ? 'border-[#b8443c] bg-[#36100e]/95 text-[#fce0dc]'
                : 'border-[#5ea878] bg-[#132e1e]/95 text-[#d8f7e2]'
            }`}
          >
            {toast.msg}
          </div>
        )}

        {tab === 'dashboard' && <DashboardPanel metrics={metrics} logs={logs} />}
        {tab === 'players' && (
          <PlayersPanel players={players} onPlayersChange={setPlayers} onNotify={notify} />
        )}
        {tab === 'audit' && <AuditPanel onNotify={notify} />}
        {tab === 'siege' && <SiegePanel onNotify={notify} />}
        {tab === 'mail' && <MailPanel players={players} onNotify={notify} />}
        {tab === 'config' && (
          <ConfigPanel config={config} onConfigUpdated={setConfig} onNotify={notify} />
        )}
        {tab === 'operations' && <OperationsPanel onNotify={notify} />}
      </main>
    </div>
  );
}
export default App;
