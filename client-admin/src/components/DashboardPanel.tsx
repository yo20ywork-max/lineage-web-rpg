import type { AdminDashboardMetrics, EventLogEntry } from '@lineage/shared';
import { Activity, Coins, Crown, Flame, Radio, Users } from 'lucide-react';

interface Props {
  metrics: AdminDashboardMetrics | null;
  logs: EventLogEntry[];
}

const CATEGORY_STYLE: Record<EventLogEntry['category'], { label: string; cls: string }> = {
  login: { label: '登入', cls: 'bg-sky-100 text-sky-800 border-sky-200' },
  enchant: { label: '衝裝', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  boss: { label: 'BOSS', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
  pvp: { label: 'PVP', cls: 'bg-red-100 text-red-800 border-red-200' },
  gm: { label: 'GM操作', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  loot: { label: '掉寶', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  system: { label: '系統', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
};

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}h ${m}m ${s}s`;
}

export function DashboardPanel({ metrics, logs }: Props) {
  if (!metrics) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">
        正在連線至遊戲核心伺服器取得即時監控數據...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">目前在線玩家</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900">{metrics.onlineCount}</span>
            <span className="text-xs text-slate-500">/ 共 {metrics.totalCharacters} 隻角色</span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-600">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            Socket.IO 即時同步中
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">全服金幣流通總量</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <Coins className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900">
            {metrics.totalGoldInCirculation.toLocaleString()}
          </div>
          <div className="mt-2 text-xs text-slate-500">SQLite 真實即時彙總（{metrics.totalAccounts} 組帳號）</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">伺服器運行狀態</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Activity className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900">{formatUptime(metrics.uptimeSeconds)}</div>
          <div className="mt-2 text-xs text-slate-500">
            權威迴圈 {metrics.tickRate} TPS ｜ 存活怪物 {metrics.aliveMonsters} 隻
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">熱更新倍率摘要</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
              <Flame className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-center gap-3 text-sm font-semibold text-slate-900">
            <span>經驗 {metrics.config.expRate}x</span>
            <span className="text-slate-300">|</span>
            <span>掉寶 {metrics.config.dropRate}x</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            過安定衝裝基礎成功率：<strong className="text-indigo-600">{metrics.config.enchantBaseSuccessRate}%</strong>
          </div>
        </div>
      </div>

      {/* Boss Live Status & Event Stream */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <Crown className="h-5 w-5 text-rose-600" />
            <h3 className="text-base font-bold text-slate-900">區域首領 Boss 即時狀態</h3>
          </div>
          <div className="space-y-3">
            {metrics.bossStatus.length === 0 ? (
              <div className="text-sm text-slate-500">目前無 Boss 實例</div>
            ) : (
              metrics.bossStatus.map((b) => (
                <div key={b.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{b.name}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        b.alive ? 'bg-rose-100 text-rose-700' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {b.alive ? '存活中' : `重生倒數 ${b.respawnInSec}s`}
                    </span>
                  </div>
                  <div className="mt-2 text-xs text-slate-600">
                    座標：({b.x}, {b.y}) ｜ HP：{b.hp} / {b.maxHp}
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full bg-rose-500 transition-all"
                      style={{ width: `${Math.round((b.hp / Math.max(1, b.maxHp)) * 100)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Radio className="h-5 w-5 text-indigo-600" />
              <h3 className="text-base font-bold text-slate-900">全服即時事件日誌流</h3>
            </div>
            <span className="text-xs font-medium text-slate-500">登入 / 衝裝 / Boss 擊殺 / GM 干預</span>
          </div>
          <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {logs.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">尚無事件紀錄</div>
            ) : (
              logs.map((log) => {
                const badge = CATEGORY_STYLE[log.category] ?? CATEGORY_STYLE.system;
                return (
                  <div
                    key={log.id}
                    className="flex items-start gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-sm"
                  >
                    <span className={`mt-0.5 shrink-0 rounded border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                      {badge.label}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-slate-800">{log.message}</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">{log.createdAt}</div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
