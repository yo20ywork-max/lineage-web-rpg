import { useEffect, useState } from 'react';
import type { CastleId, CastlePublicState, PledgeDoc } from '@lineage/shared';
import { Castle, Crown, RefreshCw, Shield, Swords } from 'lucide-react';
import { adminApi } from '../services/adminApi';

interface Props {
  onNotify: (msg: string, isError?: boolean) => void;
}

export function SiegePanel({ onNotify }: Props) {
  const [castles, setCastles] = useState<CastlePublicState[]>([]);
  const [pledges, setPledges] = useState<PledgeDoc[]>([]);
  const [durationMin, setDurationMin] = useState('30');
  const [taxInputs, setTaxInputs] = useState<Record<string, string>>({ kent: '5', giran: '5' });
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await adminApi.getPledgesAndSiege();
      setCastles(data.castles);
      setPledges(data.pledges);
      const nextTax: Record<string, string> = {};
      for (const c of data.castles) nextTax[c.id] = String(c.taxRate);
      setTaxInputs((prev) => ({ ...prev, ...nextTax }));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '無法載入攻城與血盟資訊', true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleStartSiege = async (castleId: CastleId) => {
    try {
      const updated = await adminApi.startSiege(castleId, Number(durationMin) || 30);
      setCastles(updated);
      onNotify(`已宣布【${castleId === 'kent' ? '肯特城' : '奇岩城'}】攻城戰正式開戰！`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '開啟攻城戰失敗', true);
    }
  };

  const handleEndSiege = async (castleId: CastleId) => {
    try {
      const updated = await adminApi.endSiege(castleId);
      setCastles(updated);
      onNotify(`已強制結束【${castleId === 'kent' ? '肯特城' : '奇岩城'}】攻城戰並結算城主歸屬。`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '結束攻城戰失敗', true);
    }
  };

  const handleSetTax = async (castleId: CastleId) => {
    try {
      const rate = Number(taxInputs[castleId] ?? 5);
      const updated = await adminApi.setSiegeTax(castleId, rate);
      setCastles(updated);
      onNotify(`已將【${castleId === 'kent' ? '肯特城' : '奇岩城'}】商店稅率調整為 ${rate}%。`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '調整稅率失敗', true);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="aden-panel flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-[#cfa85a] bg-[#2e210e] text-[#f0cf72]">
            <Castle className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold text-[#f2dba2]">城堡攻城戰與稅務中樞</h3>
            <p className="text-xs text-[#9e8e74]">
              即時監控肯特城與奇岩城城門／守護塔血量、國庫稅金，一鍵宣布攻城開戰或結算
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs text-[#c4b08c]">開戰時長(分)：</label>
          <input
            type="number"
            min={5}
            max={180}
            value={durationMin}
            onChange={(e) => setDurationMin(e.target.value)}
            className="aden-input w-20 py-1.5 text-center"
          />
          <button type="button" onClick={() => void load()} disabled={loading} className="aden-btn px-3 py-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            同步狀態
          </button>
        </div>
      </div>

      {/* Castles Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {castles.map((c) => {
          const gatePct = Math.round((c.gateHp / Math.max(1, c.gateMaxHp)) * 100);
          const towerPct = Math.round((c.towerHp / Math.max(1, c.towerMaxHp)) * 100);
          return (
            <div
              key={c.id}
              className={`aden-panel space-y-4 p-5 ${c.siegeActive ? 'border-[#c8362c]' : ''}`}
            >
              <div className="flex items-center justify-between border-b border-[#4a3820] pb-3">
                <div className="flex items-center gap-2">
                  <Crown className="h-5 w-5 text-[#e8c468]" />
                  <h4 className="text-lg font-bold text-[#f4dfa8]">{c.name}</h4>
                </div>
                <span
                  className={`rounded-sm border px-2.5 py-0.5 text-xs font-bold ${
                    c.siegeActive
                      ? 'border-[#c8362c] bg-[#45110e] text-[#fca5a5]'
                      : 'border-[#5ea878] bg-[#132e1e] text-[#86efac]'
                  }`}
                >
                  {c.siegeActive ? '攻城戰進行中' : '和平守備期'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="aden-inset p-2.5">
                  <div className="text-[#9e8e74]">城主血盟</div>
                  <div className="mt-1 font-bold text-[#f2dba2]">
                    {c.ownerPledgeName ? `〔${c.ownerEmblem ?? '冠'}〕${c.ownerPledgeName}` : '尚無佔領'}
                  </div>
                </div>
                <div className="aden-inset p-2.5">
                  <div className="text-[#9e8e74]">城堡國庫</div>
                  <div className="mt-1 font-bold text-[#e8c468]">{c.treasuryGold.toLocaleString()} 金幣</div>
                </div>
                <div className="aden-inset p-2.5">
                  <div className="text-[#9e8e74]">王座王冠</div>
                  <div className="mt-1 font-bold text-[#93c5fd]">
                    {c.crownUnlocked ? '封印已破・可奪城' : '守護塔保護中'}
                  </div>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div>
                  <div className="mb-1 flex justify-between text-[#c4b08c]">
                    <span>外城門耐久</span>
                    <span>
                      {c.gateHp} / {c.gateMaxHp} ({gatePct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden border border-[#594426] bg-[#120e0b]">
                    <div className="h-full bg-gradient-to-r from-[#8f5b14] to-[#e0a238]" style={{ width: `${gatePct}%` }} />
                  </div>
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[#c4b08c]">
                    <span>守護塔生命</span>
                    <span>
                      {c.towerHp} / {c.towerMaxHp} ({towerPct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden border border-[#594426] bg-[#120e0b]">
                    <div className="h-full bg-gradient-to-r from-[#8c1e18] to-[#dc382c]" style={{ width: `${towerPct}%` }} />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#4a3820] pt-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#c4b08c]">稅率 (0-15%)：</span>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={taxInputs[c.id] ?? String(c.taxRate)}
                    onChange={(e) => setTaxInputs((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    className="aden-input w-16 py-1 text-center text-xs"
                  />
                  <button type="button" onClick={() => void handleSetTax(c.id)} className="aden-btn px-2.5 py-1 text-xs">
                    套用稅率
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {!c.siegeActive ? (
                    <button
                      type="button"
                      onClick={() => void handleStartSiege(c.id)}
                      className="aden-btn aden-btn-crimson px-3.5 py-1.5 text-xs"
                    >
                      <Swords className="h-3.5 w-3.5" />
                      一鍵宣布開戰
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleEndSiege(c.id)}
                      className="aden-btn aden-btn-primary px-3.5 py-1.5 text-xs"
                    >
                      結算並結束攻城
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Blood Pledges Roster */}
      <div className="aden-panel p-5">
        <div className="mb-3 flex items-center gap-2 border-b border-[#4a3820] pb-3">
          <Shield className="h-4 w-4 text-[#e8c468]" />
          <h4 className="text-base font-bold text-[#f2dba2]">亞丁全服血盟名冊 ({pledges.length})</h4>
        </div>
        {pledges.length === 0 ? (
          <div className="aden-inset py-8 text-center text-xs text-[#9e8e74]">目前尚無王族創立血盟。</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#594426] text-[#cfa85a]">
                  <th className="px-3 py-2">盟徽／血盟名稱</th>
                  <th className="px-3 py-2">王族君主</th>
                  <th className="px-3 py-2">成員人數</th>
                  <th className="px-3 py-2">盟倉金幣</th>
                  <th className="px-3 py-2">交戰狀態</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#332618]">
                {pledges.map((pl) => (
                  <tr key={pl.id} className="hover:bg-[#1f1912]">
                    <td className="px-3 py-2.5 font-bold text-[#f4dfa8]">
                      〔{pl.emblem}〕{pl.name}
                    </td>
                    <td className="px-3 py-2.5 text-[#dfd0b4]">{pl.monarchName}</td>
                    <td className="px-3 py-2.5 text-[#c4b08c]">{pl.members.length} 人</td>
                    <td className="px-3 py-2.5 font-mono text-[#e8c468]">
                      {pl.warehouseGold.toLocaleString()} 金幣
                    </td>
                    <td className="px-3 py-2.5 text-[#fca5a5]">
                      {pl.warTargetIds.length > 0 ? `宣戰中 (${pl.warTargetIds.length} 盟)` : '和平'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
