import { useEffect, useState } from 'react';
import type {
  AdminDashboardMetrics,
  AdminPlayerSummary,
  EventLogEntry,
  ServerConfig,
} from '@lineage/shared';
import {
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Shield,
  Sliders,
  Users,
} from 'lucide-react';
import { ConfigPanel } from './components/ConfigPanel';
import { DashboardPanel } from './components/DashboardPanel';
import { OperationsPanel } from './components/OperationsPanel';
import { PlayersPanel } from './components/PlayersPanel';
import { adminApi } from './services/adminApi';

type NavTab = 'dashboard' | 'players' | 'config' | 'operations';

export function App() {
  const [authed, setAuthed] = useState(Boolean(adminApi.token));
  const [username, setUsername] = useState('gm');
  const [password, setPassword] = useState('gm1234');
  const [loginErr, setLoginErr] = useState<string | null>(null);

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

  useEffect(() => {
    if (!authed) return;

    let cancelled = false;
    const loadInitial = async () => {
      try {
        const [dash, plist] = await Promise.all([adminApi.getDashboard(), adminApi.getPlayers()]);
        if (cancelled) return;
        setMetrics(dash);
        setLogs(dash.recentLogs);
        setConfig(dash.config);
        setPlayers(plist);
      } catch {
        if (!cancelled) {
          adminApi.logout();
          setAuthed(false);
        }
      }
    };
    void loadInitial();

    const socket = adminApi.connectSocket();
    socket.on('admin:metrics', (m) => {
      setMetrics(m);
      setConfig(m.config);
    });
    socket.on('admin:eventLog', (entry) => {
      setLogs((prev) => [entry, ...prev.filter((l) => l.id !== entry.id)].slice(0, 80));
    });

    const playerPoll = window.setInterval(() => {
      adminApi
        .getPlayers()
        .then((list) => {
          if (!cancelled) setPlayers(list);
        })
        .catch(() => {});
    }, 4000);

    return () => {
      cancelled = true;
      window.clearInterval(playerPoll);
      socket.disconnect();
    };
  }, [authed]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErr(null);
    try {
      await adminApi.login(username.trim(), password);
      setAuthed(true);
    } catch (err) {
      setLoginErr(err instanceof Error ? err.message : '登入失敗');
    }
  };

  const handleLogout = () => {
    adminApi.logout();
    setAuthed(false);
    setMetrics(null);
  };

  if (!authed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-lg">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">亞丁紀元 GM 管理後台</h1>
              <p className="text-xs text-slate-500">即時監控、線上干預與熱更新控制台</p>
            </div>
          </div>

          {loginErr && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {loginErr}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">GM 管理員帳號</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">密碼</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                required
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              登入 GM 控制台
            </button>
          </form>

          <div className="mt-5 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            預設管理員帳號：<code className="font-bold text-slate-900">gm</code> ／ 密碼：
            <code className="font-bold text-slate-900">gm1234</code>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: '即時監控儀表板', icon: LayoutDashboard },
    { id: 'players', label: '玩家管理與干預', icon: Users },
    { id: 'config', label: '全服數值熱調整', icon: Sliders },
    { id: 'operations', label: '公告與召喚 Boss', icon: Megaphone },
  ];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Light Clean Sidebar */}
      <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="flex items-center gap-2.5 border-b border-slate-200 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">亞丁紀元 GM 後台</div>
            <div className="text-[11px] font-medium text-emerald-600">● Live Hot-Reload</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-sm font-semibold transition ${
                  active
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-slate-200 p-3">
          <a
            href="http://localhost:5173"
            target="_blank"
            rel="noreferrer"
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            開啟遊戲前端 (5173)
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <LogOut className="h-3.5 w-3.5" />
            登出後台
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-6 lg:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              {navItems.find((n) => n.id === tab)?.label}
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              所有變更皆即時同步至遊戲核心記憶體與 SQLite 資料庫，無需重啟伺服器
            </p>
          </div>
          {metrics && (
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold shadow-sm">
              <span className="text-emerald-600">在線：{metrics.onlineCount} 人</span>
              <span className="text-slate-300">|</span>
              <span className="text-amber-700">金幣：{metrics.totalGoldInCirculation.toLocaleString()}</span>
              <span className="text-slate-300">|</span>
              <span className="text-indigo-700">EXP {config.expRate}x</span>
            </div>
          )}
        </div>

        {toast && (
          <div
            className={`mb-5 rounded-xl border px-4 py-3 text-sm font-semibold shadow-sm ${
              toast.isError
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {toast.msg}
          </div>
        )}

        {tab === 'dashboard' && <DashboardPanel metrics={metrics} logs={logs} />}
        {tab === 'players' && (
          <PlayersPanel players={players} onPlayersChange={setPlayers} onNotify={notify} />
        )}
        {tab === 'config' && (
          <ConfigPanel config={config} onConfigUpdated={setConfig} onNotify={notify} />
        )}
        {tab === 'operations' && <OperationsPanel onNotify={notify} />}
      </main>
    </div>
  );
}
export default App;
