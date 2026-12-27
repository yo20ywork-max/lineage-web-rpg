import { useState } from 'react';
import { MAP_HEIGHT, MAP_WIDTH, MAPS, SAFE_ZONE, WORLD_BORDER_MARGIN, type MapId } from '@lineage/shared';
import { ScrollText, Skull } from 'lucide-react';
import { adminApi } from '../services/adminApi';

interface Props {
  onNotify: (msg: string, isError?: boolean) => void;
}

type BossKind = 'death_knight' | 'lich_boss' | 'wyvern_boss';

const BOSS_LABELS: Record<BossKind, string> = {
  death_knight: '死亡騎士首領',
  lich_boss: '古魯丁巫妖王',
  wyvern_boss: '傲慢赤炎飛龍',
};

const BOSS_PRESETS: Array<{ label: string; mapId: MapId; bossKind: BossKind; x: number; y: number }> = [
  { label: '東門森林近郊', mapId: 'world', bossKind: 'death_knight', x: 10036, y: 10000 },
  { label: '死亡騎士深淵祭壇', mapId: 'world', bossKind: 'death_knight', x: 10220, y: 10220 },
  { label: '古魯丁地監 3F', mapId: 'dungeon_gludio_3f', bossKind: 'lich_boss', x: 46, y: 46 },
  { label: '傲慢之塔 5F 聖域', mapId: 'tower_insolence_5f', bossKind: 'wyvern_boss', x: 46, y: 46 },
];

export function OperationsPanel({ onNotify }: Props) {
  const [announcement, setAnnouncement] = useState('');
  const [mapId, setMapId] = useState<MapId>('world');
  const [bossKind, setBossKind] = useState<BossKind>('death_knight');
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
      const res = await adminApi.spawnBoss(Number(bossX), Number(bossY), mapId, bossKind);
      onNotify(
        `已於【${MAPS[mapId].name}】座標 (${res.x}, ${res.y}) 召喚【${BOSS_LABELS[bossKind]}】並向全服發出警訊。`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '召喚失敗', true);
    }
  };

  const isWorld = mapId === 'world';
  const curMap = MAPS[mapId];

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
              '攻城號角即將吹響：請各大血盟整備物資，前往肯特城與奇岩城集結！',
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

      {/* Multi-Map World & Dungeon Boss Spawner */}
      <div className="aden-panel p-6">
        <div className="mb-4 flex items-center gap-3 border-b border-[#4a3820] pb-4">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-[#b8443c] bg-[#36110e] text-[#f59892]">
            <Skull className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold tracking-wide text-[#f2dba2]">召喚世界與地監首領</h3>
            <p className="text-xs text-[#9e8e74]">支援於亞丁大陸、古魯丁地監或傲慢之塔即時降臨區域首領</p>
          </div>
        </div>

        <form onSubmit={handleSpawnBoss} className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {BOSS_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setMapId(p.mapId);
                  setBossKind(p.bossKind);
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
              <label className="mb-1 block text-xs font-bold text-[#c4b08c]">目標地圖</label>
              <select
                value={mapId}
                onChange={(e) => {
                  const next = e.target.value as MapId;
                  setMapId(next);
                  if (next !== 'world') {
                    setBossX('42');
                    setBossY('42');
                  } else {
                    setBossX('10036');
                    setBossY('10000');
                  }
                }}
                className="aden-input"
              >
                {Object.values(MAPS).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#c4b08c]">首領類型</label>
              <select
                value={bossKind}
                onChange={(e) => setBossKind(e.target.value as BossKind)}
                className="aden-input"
              >
                <option value="death_knight">死亡騎士首領</option>
                <option value="lich_boss">古魯丁巫妖王</option>
                <option value="wyvern_boss">傲慢赤炎飛龍</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#c4b08c]">
                目標 X ({isWorld ? `${WORLD_BORDER_MARGIN + 2}~${MAP_WIDTH - WORLD_BORDER_MARGIN - 2}` : `4~${curMap.width - 4}`})
              </label>
              <input
                type="number"
                value={bossX}
                onChange={(e) => setBossX(e.target.value)}
                className="aden-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#c4b08c]">
                目標 Y ({isWorld ? `${WORLD_BORDER_MARGIN + 2}~${MAP_HEIGHT - WORLD_BORDER_MARGIN - 2}` : `4~${curMap.height - 4}`})
              </label>
              <input
                type="number"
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
            立即召喚【{BOSS_LABELS[bossKind]}】
          </button>
        </form>
      </div>
    </div>
  );
}
