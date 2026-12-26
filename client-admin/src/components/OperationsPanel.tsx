import { useState } from 'react';
import { Megaphone, Skull } from 'lucide-react';
import { adminApi } from '../services/adminApi';

interface Props {
  onNotify: (msg: string, isError?: boolean) => void;
}

export function OperationsPanel({ onNotify }: Props) {
  const [announcement, setAnnouncement] = useState('');
  const [bossX, setBossX] = useState('30');
  const [bossY, setBossY] = useState('17');

  const handleAnnounce = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!announcement.trim()) return;
    try {
      await adminApi.sendAnnouncement(announcement.trim());
      onNotify(`已發送全服頂部跑馬燈公告：「${announcement.trim()}」`);
      setAnnouncement('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '公告發送失敗', true);
    }
  };

  const handleSpawnBoss = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await adminApi.spawnBoss(Number(bossX), Number(bossY));
      onNotify(`已在古魯丁野外 (${res.x}, ${res.y}) 成功召喚【死亡騎士 Boss】並廣播全服！`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '召喚失敗', true);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Global Marquee Announcement */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
            <Megaphone className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold text-slate-900">全服頂部跑馬燈公告</h3>
            <p className="text-xs text-slate-500">即時推播至所有在線玩家的遊戲畫面頂部與系統聊天室</p>
          </div>
        </div>

        <form onSubmit={handleAnnounce} className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {[
              '慶祝開服！全服經驗與掉寶加倍活動現正進行中！',
              '警告！死亡騎士軍團即將降臨古魯丁東門野外！',
              'GM 正在線上派發武防卷福利，請檢查您的背包！',
            ].map((tpl) => (
              <button
                key={tpl}
                type="button"
                onClick={() => setAnnouncement(tpl)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100"
              >
                套用範本：{tpl.slice(0, 14)}...
              </button>
            ))}
          </div>

          <textarea
            rows={3}
            value={announcement}
            onChange={(e) => setAnnouncement(e.target.value)}
            placeholder="輸入欲廣播的全服跑馬燈公告內容..."
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
          />

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700"
          >
            <Megaphone className="h-4 w-4" />
            立即發送全服公告
          </button>
        </form>
      </div>

      {/* One-Click Death Knight Boss Spawner */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
            <Skull className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold text-slate-900">一鍵召喚「死亡騎士 Boss」</h3>
            <p className="text-xs text-slate-500">於指定古魯丁野外座標立即生成 Lv.15 區域首領並觸發全服紅字警報</p>
          </div>
        </div>

        <form onSubmit={handleSpawnBoss} className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setBossX('30');
                setBossY('17');
              }}
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              東門野外近郊 (30, 17)
            </button>
            <button
              type="button"
              onClick={() => {
                setBossX('17');
                setBossY('30');
              }}
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              南門野外草地 (17, 30)
            </button>
            <button
              type="button"
              onClick={() => {
                setBossX('47');
                setBossY('47');
              }}
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              古魯丁遺跡廣場 (47, 47)
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">野外 X 座標 (1~62)</label>
              <input
                type="number"
                min={1}
                max={62}
                value={bossX}
                onChange={(e) => setBossX(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">野外 Y 座標 (1~62)</label>
              <input
                type="number"
                min={1}
                max={62}
                value={bossY}
                onChange={(e) => setBossY(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <p className="text-xs text-slate-500">
            注意：安全區範圍為 X: 8~24, Y: 8~24，為保護新手村無法於安全區內召喚 Boss。
          </p>

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-700"
          >
            <Skull className="h-4 w-4" />
            立即召喚死亡騎士 Boss
          </button>
        </form>
      </div>
    </div>
  );
}
