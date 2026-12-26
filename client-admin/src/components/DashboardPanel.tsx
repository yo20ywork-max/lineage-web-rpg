import { getRegionNameAt, type AdminDashboardMetrics, type EventLogEntry } from '@lineage/shared';
import { Activity, Coins, Crown, Flame, Radio, Users } from 'lucide-react';

interface Props {
  metrics: AdminDashboardMetrics | null;
  logs: EventLogEntry[];
}

const CATEGORY_STYLE: Record<EventLogEntry['category'], { label: string; cls: string }> = {
  login: { label: '降臨', cls: 'border-[#4a6f9c] bg-[#142233] text-[#9ec8f2]' },
  enchant: { label: '衝裝', cls: 'border-[#a88236] bg-[#2e220d] text-[#f2d27a]' },
  boss: { label: '首領', cls: 'border-[#a83630] bg-[#331110] text-[#f6a6a0]' },
  pvp: { label: '血戰', cls: 'border-[#9e2b36] bg-[#300e13] text-[#f59ba6]' },
  gm: { label: '中樞', cls: 'border-[#7c6134] bg-[#261d10] text-[#e8c672]' },
  loot: { label: '戰利品', cls: 'border-[#3b7a54] bg-[#11291b] text-[#8be0ac]' },
  system: { label: '系統', cls: 'border-[#574c3e] bg-[#1c1814] text-[#c7b9a2]' },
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
      <div className="aden-panel p-8 text-center text-sm text-[#a8967a]">
        正在連線至亞丁世界權威中樞取得即時數據...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Gilded Dark-Stone KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="aden-panel p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-widest text-[#b8a27d]">在線冒險者</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#3e7d57] bg-[#122b1c] text-[#6be09a]">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-[#f4e4c2]">{metrics.onlineCount}</span>
            <span className="text-xs text-[#96866c]">/ 總計 {metrics.totalCharacters} 隻角色</span>
          </div>
          <div className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-[#6be09a]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#4ade80] shadow-[0_0_8px_#4ade80]" />
            即時視野同步運作中
          </div>
        </div>

        <div className="aden-panel p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-widest text-[#b8a27d]">王國金幣總流通量</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#9e7c3a] bg-[#2b200d] text-[#edd078]">
              <Coins className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-3xl font-bold text-[#f0cf72]">
            {metrics.totalGoldInCirculation.toLocaleString()}
          </div>
          <div className="mt-2.5 text-xs text-[#96866c]">涵蓋 {metrics.totalAccounts} 位註冊冒險者</div>
        </div>

        <div className="aden-panel p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-widest text-[#b8a27d]">世界運行狀態</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#4d6f94] bg-[#142233] text-[#8ec0f2]">
              <Activity className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-[#f4e4c2]">{formatUptime(metrics.uptimeSeconds)}</div>
          <div className="mt-2.5 text-xs text-[#96866c]">
            權威核心 {metrics.tickRate} TPS ｜ 活躍怪物 {metrics.aliveMonsters} 隻
          </div>
        </div>

        <div className="aden-panel p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-widest text-[#b8a27d]">世界法則倍率</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#9e3e34] bg-[#301210] text-[#f2958a]">
              <Flame className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-center gap-3 text-base font-bold text-[#f4e4c2]">
            <span>經驗 {metrics.config.expRate}x</span>
            <span className="text-[#594426]">|</span>
            <span>掉寶 {metrics.config.dropRate}x</span>
          </div>
          <div className="mt-2.5 text-xs text-[#96866c]">
            過安定強化基礎成功率：<strong className="text-[#f0cf72]">{metrics.config.enchantBaseSuccessRate}%</strong>
          </div>
        </div>
      </div>

      {/* Boss Status & Dark Parchment Event Scroll */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="aden-panel p-5">
          <div className="mb-4 flex items-center gap-2 border-b border-[#4a3820] pb-3">
            <Crown className="h-5 w-5 text-[#df5b52]" />
            <h3 className="text-base font-bold tracking-wide text-[#f2dba2]">區域首領即時動向</h3>
          </div>
          <div className="space-y-3">
            {metrics.bossStatus.length === 0 ? (
              <div className="aden-inset py-6 text-center text-xs text-[#8a7a62]">目前大陸無活躍首領實例</div>
            ) : (
              metrics.bossStatus.map((b) => (
                <div key={b.id} className="aden-inset p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#f5d2ca]">{b.name}</span>
                    <span
                      className={`rounded-sm border px-2 py-0.5 text-[11px] font-bold ${
                        b.alive
                          ? 'border-[#b8443c] bg-[#3d110e] text-[#fca5a5]'
                          : 'border-[#544738] bg-[#1a1612] text-[#9e8e74]'
                      }`}
                    >
                      {b.alive ? '現身討伐中' : `重生倒數 ${b.respawnInSec}s`}
                    </span>
                  </div>
                  <div className="mt-2 text-xs text-[#a8967a]">
                    {getRegionNameAt(b.x, b.y)}（{b.x}, {b.y}）
                  </div>
                  <div className="mt-1 text-xs text-[#cbb896]">
                    體力：{b.hp.toLocaleString()} / {b.maxHp.toLocaleString()}
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-sm border border-[#594426] bg-[#0a0807] p-[1px]">
                    <div
                      className="h-full bg-gradient-to-r from-[#781210] via-[#b8241e] to-[#df4d3f] transition-all"
                      style={{ width: `${Math.round((b.hp / Math.max(1, b.maxHp)) * 100)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="aden-panel p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between border-b border-[#4a3820] pb-3">
            <div className="flex items-center gap-2">
              <Radio className="h-5 w-5 text-[#cfa85a]" />
              <h3 className="text-base font-bold tracking-wide text-[#f2dba2]">亞丁紀事卷軸（即時事件流）</h3>
            </div>
            <span className="text-[11px] text-[#96866c]">降臨・強化・首領・中樞指令</span>
          </div>
          <div className="max-h-[430px] space-y-2 overflow-y-auto pr-1">
            {logs.length === 0 ? (
              <div className="aden-inset py-10 text-center text-sm text-[#8a7a62]">尚無紀事紀錄</div>
            ) : (
              logs.map((log) => {
                const badge = CATEGORY_STYLE[log.category] ?? CATEGORY_STYLE.system;
                return (
                  <div
                    key={log.id}
                    className="aden-inset flex items-start gap-3 px-3.5 py-2.5 text-sm"
                  >
                    <span className={`mt-0.5 shrink-0 rounded-sm border px-2 py-0.5 text-[11px] font-bold ${badge.cls}`}>
                      {badge.label}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[#ece0c6]">{log.message}</div>
                      <div className="mt-0.5 text-[11px] text-[#85765f]">{log.createdAt}</div>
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
