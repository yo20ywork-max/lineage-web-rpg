import { useEffect, useState } from 'react';
import {
  CLASSES,
  getItemTemplate,
  getRegionNameAt,
  ITEM_LIST,
  MAP_HEIGHT,
  MAP_WIDTH,
  WORLD_BORDER_MARGIN,
  WORLD_LANDMARKS,
  type AdminPlayerSummary,
} from '@lineage/shared';
import { Ban, Compass, Gift, LogOut, RefreshCw, Save, ShieldCheck, Sliders } from 'lucide-react';
import { adminApi } from '../services/adminApi';

interface Props {
  players: AdminPlayerSummary[];
  onPlayersChange: (players: AdminPlayerSummary[]) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function PlayersPanel({ players, onPlayersChange, onNotify }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(players[0]?.id ?? null);
  const [refreshing, setRefreshing] = useState(false);

  const [editLevel, setEditLevel] = useState('');
  const [editGold, setEditGold] = useState('');
  const [editHp, setEditHp] = useState('');
  const [editMp, setEditMp] = useState('');
  const [editAlignment, setEditAlignment] = useState('');

  const [tpX, setTpX] = useState('10000');
  const [tpY, setTpY] = useState('10000');

  const [grantItemId, setGrantItemId] = useState('scr_weapon');
  const [grantQty, setGrantQty] = useState('3');
  const [grantEnchant, setGrantEnchant] = useState('0');

  const selected = players.find((p) => p.id === selectedId) ?? players[0] ?? null;

  useEffect(() => {
    if (!selected) return;
    setSelectedId(selected.id);
    setEditLevel(String(selected.level));
    setEditGold(String(selected.gold));
    setEditHp(String(selected.hp));
    setEditMp(String(selected.mp));
    setEditAlignment(String(selected.alignment));
  }, [selected?.id, selected?.level, selected?.gold, selected?.hp, selected?.mp, selected?.alignment]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const list = await adminApi.getPlayers();
      onPlayersChange(list);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '重新整理失敗', true);
    } finally {
      setRefreshing(false);
    }
  };

  const handleModifyStats = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    try {
      const updated = await adminApi.modifyPlayer(selected.id, {
        level: Number(editLevel),
        gold: Number(editGold),
        hp: Number(editHp),
        mp: Number(editMp),
        alignment: Number(editAlignment),
      });
      onPlayersChange(updated);
      onNotify(`已即時更新【${selected.name}】的角色數值並同步存檔。`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '修改失敗', true);
    }
  };

  const handleTeleportPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    try {
      const res = await adminApi.teleportPlayer(selected.id, Number(tpX), Number(tpY));
      onPlayersChange(res.players);
      onNotify(`已將【${selected.name}】空間傳送至 (${res.x}, ${res.y})。`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '傳送玩家失敗', true);
    }
  };

  const handleGrantItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    try {
      const updated = await adminApi.grantItem(
        selected.id,
        grantItemId,
        Number(grantQty || 1),
        Number(grantEnchant || 0),
      );
      onPlayersChange(updated);
      const itemName = getItemTemplate(grantItemId)?.name ?? grantItemId;
      onNotify(`已即時派發【${itemName}】x${grantQty} 給【${selected.name}】。`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '派發道具失敗', true);
    }
  };

  const handleKick = async () => {
    if (!selected) return;
    try {
      await adminApi.kickPlayer(selected.id, '王國中樞管理官已將您請離伺服器。');
      const list = await adminApi.getPlayers();
      onPlayersChange(list);
      onNotify(`已將【${selected.name}】強制離線。`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '踢人失敗', true);
    }
  };

  const handleToggleBan = async () => {
    if (!selected) return;
    try {
      const nextBan = !selected.isBanned;
      const updated = await adminApi.banAccount(
        selected.ownerId,
        nextBan,
        nextBan ? '王國中樞手動封鎖' : undefined,
      );
      onPlayersChange(updated);
      onNotify(`帳號 ${selected.email || selected.displayName} 已${nextBan ? '封鎖' : '解除封鎖'}。`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '操作失敗', true);
    }
  };

  const selectedGrantTpl = getItemTemplate(grantItemId);

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left: Adventurer Roster Table */}
      <div className="aden-panel xl:col-span-7">
        <div className="flex items-center justify-between border-b border-[#4a3820] px-5 py-4">
          <div>
            <h3 className="text-base font-bold tracking-wide text-[#f2dba2]">全服冒險者名冊</h3>
            <p className="text-xs text-[#9e8e74]">點選任一冒險者即可於右側即時修改數值、空間傳送、派發武防卷或懲處</p>
          </div>
          <button onClick={handleRefresh} disabled={refreshing} className="aden-btn px-3 py-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            重新整理
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#4a3820] bg-[#120e0b] text-xs font-bold tracking-wider text-[#b8a27d]">
              <tr>
                <th className="px-4 py-3">狀態</th>
                <th className="px-4 py-3">角色 / 帳號</th>
                <th className="px-4 py-3">職業 / 等級</th>
                <th className="px-4 py-3">金幣</th>
                <th className="px-4 py-3">位置座標</th>
                <th className="px-4 py-3">正義值</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#332718]">
              {players.map((p) => {
                const isSelected = selected?.id === p.id;
                return (
                  <tr
                    key={p.id}
                    onClick={() => setSelectedId(p.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#2e2212]/90 shadow-[inset_3px_0_0_#cfa85a]'
                        : 'hover:bg-[#1c1610]'
                    }`}
                  >
                    <td className="px-4 py-3">
                      {p.isBanned ? (
                        <span className="inline-flex items-center rounded-sm border border-[#a83630] bg-[#36110e] px-2 py-0.5 text-xs font-bold text-[#fca5a5]">
                          已封鎖
                        </span>
                      ) : p.online ? (
                        <span className="inline-flex items-center gap-1.5 rounded-sm border border-[#3d7c56] bg-[#112a1c] px-2 py-0.5 text-xs font-bold text-[#6be09a]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#4ade80] shadow-[0_0_5px_#4ade80]" />
                          在線
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-sm border border-[#4a3e30] bg-[#171310] px-2 py-0.5 text-xs text-[#8f7f67]">
                          離線
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#f2e2c4]">{p.name}</div>
                      <div className="text-xs text-[#8f7f67]">{p.email || p.displayName}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-[#e6d5b8]">{CLASSES[p.classType].name}</span>
                      <span className="ml-1.5 rounded-sm border border-[#5c4627] bg-[#1c160f] px-1.5 py-0.5 text-xs font-bold text-[#e8c468]">
                        Lv.{p.level}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-bold text-[#f0cf72]">{p.gold.toLocaleString()}</td>
                    <td className="px-4 py-3 text-xs text-[#b8a586]">
                      <div>
                        ({Math.round(p.x)}, {Math.round(p.y)})
                      </div>
                      <div className="text-[10px] text-[#85765f]">{getRegionNameAt(p.x, p.y)}</div>
                    </td>
                    <td className="px-4 py-3 font-bold">
                      <span
                        className={
                          p.alignment < 0
                            ? 'text-[#f0766e]'
                            : p.alignment >= 1000
                              ? 'text-[#84bdf5]'
                              : 'text-[#d8cab0]'
                        }
                      >
                        {p.alignment}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Right: Intervention Console */}
      <div className="space-y-5 xl:col-span-5">
        {!selected ? (
          <div className="aden-panel p-8 text-center text-sm text-[#9e8e74]">
            請從左側名冊點選一位冒險者進行即時干預。
          </div>
        ) : (
          <>
            {/* Character Summary & Equipped Gear */}
            <div className="aden-panel p-5">
              <div className="flex items-start justify-between gap-3 border-b border-[#4a3820] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-lg font-bold text-[#f4dfa8]">{selected.name}</h4>
                    <span className="rounded-sm border border-[#75592e] bg-[#241b10] px-2 py-0.5 text-xs font-bold text-[#e8c468]">
                      Lv.{selected.level} {CLASSES[selected.classType].name}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[#9e8e74]">
                    帳號：{selected.email || selected.displayName} ｜ HP {selected.hp}/{selected.maxHp} ｜ MP{' '}
                    {selected.mp}/{selected.maxMp}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={handleKick}
                    disabled={!selected.online}
                    className="aden-btn px-2.5 py-1.5 text-xs"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    踢下線
                  </button>
                  <button
                    onClick={handleToggleBan}
                    className={`aden-btn px-2.5 py-1.5 text-xs ${
                      selected.isBanned ? 'aden-btn-emerald' : 'aden-btn-crimson'
                    }`}
                  >
                    {selected.isBanned ? <ShieldCheck className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                    {selected.isBanned ? '解封' : '封鎖'}
                  </button>
                </div>
              </div>

              <div className="mt-3">
                <div className="mb-1.5 text-xs font-bold text-[#b8a27d]">已穿戴裝備</div>
                <div className="flex flex-wrap gap-1.5">
                  {(() => {
                    const equippedItems = selected.inventory.filter((i) => i.isEquipped);
                    if (equippedItems.length === 0) {
                      return <span className="text-xs text-[#7c6e58]">未穿戴任何裝備</span>;
                    }
                    return equippedItems.map((eq) => {
                      const tpl = getItemTemplate(eq.itemTemplateId);
                      return (
                        <span
                          key={eq.id}
                          className={`rounded-sm border px-2 py-0.5 text-xs font-bold ${
                            eq.enchantLevel >= 7
                              ? 'border-[#d4af52] bg-[#2e230e] text-[#fce288]'
                              : 'border-[#5c4627] bg-[#17130e] text-[#e6d5b8]'
                          }`}
                        >
                          {eq.enchantLevel > 0 ? `+${eq.enchantLevel} ` : ''}
                          {tpl?.name ?? eq.itemTemplateId}
                        </span>
                      );
                    });
                  })()}
                </div>
              </div>
            </div>

            {/* Instant GM Teleport */}
            <div className="aden-panel p-5">
              <div className="mb-3 flex items-center gap-2 border-b border-[#4a3820] pb-2.5">
                <Compass className="h-4 w-4 text-[#84bdf5]" />
                <h4 className="text-sm font-bold text-[#f2dba2]">空間傳送玩家至任意座標</h4>
              </div>
              <form onSubmit={handleTeleportPlayer} className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {WORLD_LANDMARKS.map((lm) => (
                    <button
                      key={lm.id}
                      type="button"
                      onClick={() => {
                        setTpX(String(lm.x));
                        setTpY(String(lm.y));
                      }}
                      className="aden-btn px-2 py-1 text-[11px]"
                    >
                      {lm.name}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs text-[#a8967a]">目標 X</label>
                    <input
                      type="number"
                      min={WORLD_BORDER_MARGIN + 2}
                      max={MAP_WIDTH - WORLD_BORDER_MARGIN - 2}
                      value={tpX}
                      onChange={(e) => setTpX(e.target.value)}
                      className="aden-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#a8967a]">目標 Y</label>
                    <input
                      type="number"
                      min={WORLD_BORDER_MARGIN + 2}
                      max={MAP_HEIGHT - WORLD_BORDER_MARGIN - 2}
                      value={tpY}
                      onChange={(e) => setTpY(e.target.value)}
                      className="aden-input"
                    />
                  </div>
                </div>
                <button type="submit" className="aden-btn aden-btn-primary w-full py-2 text-xs">
                  <Compass className="h-3.5 w-3.5" />
                  立即傳送【{selected.name}】至 ({tpX}, {tpY})
                </button>
              </form>
            </div>

            {/* Instant Grant Item */}
            <div className="aden-panel p-5">
              <div className="mb-3 flex items-center gap-2 border-b border-[#4a3820] pb-2.5">
                <Gift className="h-4 w-4 text-[#f0cf72]" />
                <h4 className="text-sm font-bold text-[#f2dba2]">即時派發道具與武防卷</h4>
              </div>
              <form onSubmit={handleGrantItem} className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'scr_weapon', label: '武卷 x5', qty: '5' },
                    { id: 'scr_armor', label: '防卷 x5', qty: '5' },
                    { id: 'pot_red', label: '紅水 x30', qty: '30' },
                    { id: 'wpn_dk_flameblade', label: '死亡騎士炎劍', qty: '1' },
                  ].map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => {
                        setGrantItemId(q.id);
                        setGrantQty(q.qty);
                      }}
                      className="aden-btn px-2 py-1 text-[11px]"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#a8967a]">選擇道具</label>
                  <select
                    value={grantItemId}
                    onChange={(e) => setGrantItemId(e.target.value)}
                    className="aden-input"
                  >
                    {ITEM_LIST.map((item) => (
                      <option key={item.id} value={item.id} className="bg-[#120e0b] text-[#ece0c6]">
                        {item.name}（{item.category}）
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs text-[#a8967a]">數量</label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={grantQty}
                      onChange={(e) => setGrantQty(e.target.value)}
                      className="aden-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#a8967a]">強化值 (+0~+12)</label>
                    <input
                      type="number"
                      min={0}
                      max={12}
                      disabled={selectedGrantTpl?.stackable}
                      value={selectedGrantTpl?.stackable ? '0' : grantEnchant}
                      onChange={(e) => setGrantEnchant(e.target.value)}
                      className="aden-input disabled:opacity-45"
                    />
                  </div>
                </div>
                <button type="submit" className="aden-btn aden-btn-primary w-full py-2 text-xs">
                  <Gift className="h-3.5 w-3.5" />
                  立即派發至【{selected.name}】行囊
                </button>
              </form>
            </div>

            {/* Instant Modify Stats */}
            <div className="aden-panel p-5">
              <div className="mb-3 flex items-center gap-2 border-b border-[#4a3820] pb-2.5">
                <Sliders className="h-4 w-4 text-[#cfa85a]" />
                <h4 className="text-sm font-bold text-[#f2dba2]">即時修改角色數值</h4>
              </div>
              <form onSubmit={handleModifyStats} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs text-[#a8967a]">等級 (1~99)</label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={editLevel}
                      onChange={(e) => setEditLevel(e.target.value)}
                      className="aden-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#a8967a]">金幣</label>
                    <input
                      type="number"
                      min={0}
                      value={editGold}
                      onChange={(e) => setEditGold(e.target.value)}
                      className="aden-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#a8967a]">目前 HP</label>
                    <input
                      type="number"
                      min={1}
                      value={editHp}
                      onChange={(e) => setEditHp(e.target.value)}
                      className="aden-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#a8967a]">目前 MP</label>
                    <input
                      type="number"
                      min={0}
                      value={editMp}
                      onChange={(e) => setEditMp(e.target.value)}
                      className="aden-input"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#a8967a]">正義值 (-32767 ~ 32767)</label>
                  <input
                    type="number"
                    min={-32767}
                    max={32767}
                    value={editAlignment}
                    onChange={(e) => setEditAlignment(e.target.value)}
                    className="aden-input"
                  />
                </div>
                <button type="submit" className="aden-btn aden-btn-primary w-full py-2 text-xs">
                  <Save className="h-3.5 w-3.5" />
                  套用修改並即時同步
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
