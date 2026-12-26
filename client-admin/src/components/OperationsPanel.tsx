import { useState } from 'react';
import { MAP_HEIGHT, MAP_WIDTH, SAFE_ZONE, WORLD_BORDER_MARGIN } from '@lineage/shared';
import { ScrollText, Skull } from 'lucide-react';
import { adminApi } from '../services/adminApi';

interface Props {
  onNotify: (msg: string, isError?: boolean) => void;
}

const BOSS_PRESETS = [
  { label: '東門森林近郊', x: 10036, y: 10000 },
  { label: '古魯丁溪流石橋', x: 10064, y: 10000 },
  { label: '妖魔部落要塞', x: 10140, y: 9940 },
  { label: '死亡騎士深淵祭壇', x: 10220, y: 10220 },
];

export function OperationsPanel({ onNotify }: Props) {
  const [announcement, setAnnouncement] = useState('');
  const [bossX, setBossX] = useState('10036');
  const [bossY, setBossY] = useState('10000');

  const handleAnnounce = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!announcement.trim()) return;
    try {
      await adminApi.sendAnnouncement(announcement.trim());
      onNotify(`已頒布全服跑馬燈詔書：「${announcement.trim()}」`);
      setAnnouncement('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '公告發送失敗', true);
    }
  };

  const handleSpawnBoss = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await adminApi.spawnBoss(Number(bossX), Number(bossY));
      onNotify(`已於座標 (${res.x}, ${res.y}) 召喚【死亡騎士 Boss】並向全服發出警訊。`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '召喚失敗', true);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Global Royal Decree Announcement */}
      <div className="aden-panel p-6">
        <div className="mb-4 flex items-center gap-3 border-b border-[#4a3820] pb-4">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-[#cfa85a] bg-[#2e210e] text-[#f0cf72]">
            <ScrollText className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold tracking-wide text-[#f2dba2]">頒布全服王國詔書</h3>
            <p className="text-xs text-[#9e8e74]">即時顯示於所有在線玩家畫面頂部跑馬燈與系統頻道</p>
          </div>
        </div>

        <form onSubmit={handleAnnounce} className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {[
              '王國慶典開啟：全服經驗與掉寶加倍祝福現正降臨亞丁大陸。',
              '緊急警訊：死亡騎士軍團將於說話之島東門外古魯丁森林現身！',
              '王國中樞正在派發武器與盔甲強化卷軸，請各位冒險者檢視行囊。',
            ].map((tpl) => (
              <button
                key={tpl}
                type="button"
                onClick={() => setAnnouncement(tpl)}
                className="aden-btn px-2.5 py-1 text-xs"
              >
                套用範本：{tpl.slice(0, 12)}...
              </button>
            ))}
          </div>

          <textarea
            rows={4}
            value={announcement}
            onChange={(e) => setAnnouncement(e.target.value)}
            placeholder="輸入欲廣播的全服王國詔書內容..."
            className="aden-input"
          />

          <button type="submit" className="aden-btn aden-btn-primary px-5 py-2.5 text-sm">
            <ScrollText className="h-4 w-4" />
            立即頒布全服詔書
          </button>
        </form>
      </div>

      {/* One-Click Death Knight Boss Spawner (20,000 x 20,000 compatible) */}
      <div className="aden-panel p-6">
        <div className="mb-4 flex items-center gap-3 border-b border-[#4a3820] pb-4">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-[#b8443c] bg-[#36110e] text-[#f59892]">
            <Skull className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold tracking-wide text-[#f2dba2]">召喚「死亡騎士首領」</h3>
            <p className="text-xs text-[#9e8e74]">於兩萬里大陸指定野外座標即時降臨區域首領，遠征區域將依距離強化階級</p>
          </div>
        </div>

        <form onSubmit={handleSpawnBoss} className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {BOSS_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setBossX(String(p.x));
                  setBossY(String(p.y));
                }}
                className="aden-btn px-3 py-1.5 text-xs"
              >
                {p.label} ({p.x}, {p.y})
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#c4b08c]">
                野外 X 座標 ({WORLD_BORDER_MARGIN + 2}~{MAP_WIDTH - WORLD_BORDER_MARGIN - 2})
              </label>
              <input
                type="number"
                min={WORLD_BORDER_MARGIN + 2}
                max={MAP_WIDTH - WORLD_BORDER_MARGIN - 2}
                value={bossX}
                onChange={(e) => setBossX(e.target.value)}
                className="aden-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#c4b08c]">
                野外 Y 座標 ({WORLD_BORDER_MARGIN + 2}~{MAP_HEIGHT - WORLD_BORDER_MARGIN - 2})
              </label>
              <input
                type="number"
                min={WORLD_BORDER_MARGIN + 2}
                max={MAP_HEIGHT - WORLD_BORDER_MARGIN - 2}
                value={bossY}
                onChange={(e) => setBossY(e.target.value)}
                className="aden-input"
              />
            </div>
          </div>

          <p className="aden-inset px-3 py-2 text-xs text-[#a8967a]">
            安全區保護：說話之島主城（X: {SAFE_ZONE.minX}~{SAFE_ZONE.maxX}, Y: {SAFE_ZONE.minY}~{SAFE_ZONE.maxY}）禁止召喚首領。
          </p>

          <button type="submit" className="aden-btn aden-btn-crimson px-5 py-2.5 text-sm">
            <Skull className="h-4 w-4" />
            立即召喚死亡騎士首領
          </button>
        </form>
      </div>
    </div>
  );
}
