import { useEffect, useState } from 'react';
import { CLASSES, getItemTemplate, ITEM_LIST, type AdminPlayerSummary } from '@lineage/shared';
import { Ban, Gift, LogOut, RefreshCw, Save, ShieldCheck, Sliders } from 'lucide-react';
import { adminApi } from '../services/adminApi';

interface Props {
  players: AdminPlayerSummary[];
  onPlayersChange: (players: AdminPlayerSummary[]) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function PlayersPanel({ players, onPlayersChange, onNotify }: Props) {
  const [selectedId, setSelectedId] = useState<number | null>(players[0]?.id ?? null);
  const [refreshing, setRefreshing] = useState(false);

  // Stat editor fields
  const [editLevel, setEditLevel] = useState('');
  const [editGold, setEditGold] = useState('');
  const [editHp, setEditHp] = useState('');
  const [editMp, setEditMp] = useState('');
  const [editAlignment, setEditAlignment] = useState('');

  // Grant item fields (default to Weapon Enchant Scroll for quick GM testing!)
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
      onNotify(`已即時更新【${selected.name}】的角色數值並同步寫入資料庫！`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '修改失敗', true);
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
      onNotify(`已即時派發【${itemName}】x${grantQty} 給【${selected.name}】！`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '派發道具失敗', true);
    }
  };

  const handleKick = async () => {
    if (!selected) return;
    try {
      await adminApi.kickPlayer(selected.id, 'GM 管理員從後台將您請離伺服器。');
      const list = await adminApi.getPlayers();
      onPlayersChange(list);
      onNotify(`已將【${selected.name}】踢下線。`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '踢人失敗', true);
    }
  };

  const handleToggleBan = async () => {
    if (!selected) return;
    try {
      const nextBan = !selected.isBanned;
      const updated = await adminApi.banAccount(
        selected.accountId,
        nextBan,
        nextBan ? 'GM 後台手動封鎖' : undefined,
      );
      onPlayersChange(updated);
      onNotify(`帳號 ${selected.username} 已${nextBan ? '封鎖' : '解除封鎖'}。`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '操作失敗', true);
    }
  };

  const selectedGrantTpl = getItemTemplate(grantItemId);

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left: Player Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm xl:col-span-7">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">全服玩家列表</h3>
            <p className="text-xs text-slate-500">點選任一玩家即可於右側即時修改數值、發送武防卷或封鎖</p>
          </div>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            重新整理
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">狀態</th>
                <th className="px-4 py-3">角色 / 帳號</th>
                <th className="px-4 py-3">職業 / 等級</th>
                <th className="px-4 py-3">金幣</th>
                <th className="px-4 py-3">座標</th>
                <th className="px-4 py-3">正義值</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {players.map((p) => {
                const isSelected = selected?.id === p.id;
                return (
                  <tr
                    key={p.id}
                    onClick={() => setSelectedId(p.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-4 py-3">
                      {p.isBanned ? (
                        <span className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">
                          已封鎖
                        </span>
                      ) : p.online ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          在線
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500">
                          離線
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500">@{p.username}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium text-slate-800">{CLASSES[p.classType].name}</span>
                      <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-700">
                        Lv.{p.level}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-amber-700">{p.gold.toLocaleString()}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      ({p.x}, {p.y})
                    </td>
                    <td className="px-4 py-3 font-semibold">
                      <span className={p.alignment < 0 ? 'text-rose-600' : p.alignment > 0 ? 'text-sky-600' : 'text-slate-600'}>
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

      {/* Right: Live Intervention Panel */}
      <div className="space-y-5 xl:col-span-5">
        {!selected ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">
            請從左側選擇一位玩家
          </div>
        ) : (
          <>
            {/* Player Header & Kick/Ban */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900">{selected.name}</h3>
                    <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                      {CLASSES[selected.classType].name} Lv.{selected.level}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    帳號：{selected.username} ｜ 座標 ({selected.x}, {selected.y}) ｜ HP {selected.hp}/{selected.maxHp} ｜ MP{' '}
                    {selected.mp}/{selected.maxMp}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleKick}
                    disabled={!selected.online}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-40"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    踢下線
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleBan}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      selected.isBanned
                        ? 'border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100'
                    }`}
                  >
                    {selected.isBanned ? <ShieldCheck className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                    {selected.isBanned ? '解除封鎖' : '封鎖帳號'}
                  </button>
                </div>
              </div>

              {/* Equipped & Inventory preview */}
              <div className="mt-4 border-t border-slate-100 pt-3">
                <div className="mb-2 text-xs font-semibold text-slate-500">
                  裝備欄與背包內容 ({selected.inventory.length} 項)
                </div>
                <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                  {selected.inventory.map((item) => {
                    const tpl = getItemTemplate(item.itemTemplateId);
                    return (
                      <span
                        key={item.id}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium ${
                          item.isEquipped
                            ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                            : 'border-slate-200 bg-slate-50 text-slate-700'
                        }`}
                      >
                        {item.isEquipped && <span className="text-[10px] font-bold text-indigo-600">[穿戴]</span>}
                        {item.enchantLevel > 0 ? `+${item.enchantLevel} ` : ''}
                        {tpl?.name ?? item.itemTemplateId}
                        {item.quantity > 1 ? ` x${item.quantity}` : ''}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Grant Item / Enchant Scroll Form */}
            <form onSubmit={handleGrantItem} className="rounded-xl border border-indigo-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2">
                <Gift className="h-5 w-5 text-indigo-600" />
                <h4 className="text-sm font-bold text-slate-900">即時發送道具 / 武防卷（Socket 立即到帳）</h4>
              </div>

              {/* Quick select pills */}
              <div className="mb-3 flex flex-wrap gap-1.5">
                {[
                  { id: 'scr_weapon', label: '武卷' },
                  { id: 'scr_armor', label: '防卷' },
                  { id: 'pot_red', label: '紅水' },
                  { id: 'pot_orange', label: '橙水' },
                  { id: 'wpn_dk_flameblade', label: '死騎烈炎劍' },
                ].map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setGrantItemId(q.id)}
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                      grantItemId === q.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-semibold text-slate-600">選擇道具</label>
                  <select
                    value={grantItemId}
                    onChange={(e) => setGrantItemId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  >
                    {ITEM_LIST.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.id})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">數量</label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={grantQty}
                    onChange={(e) => setGrantQty(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">強化值 (+N)</label>
                  <input
                    type="number"
                    min={0}
                    max={12}
                    disabled={selectedGrantTpl?.stackable}
                    value={selectedGrantTpl?.stackable ? '0' : grantEnchant}
                    onChange={(e) => setGrantEnchant(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                  >
                    立即派發
                  </button>
                </div>
              </div>
            </form>

            {/* Modify Player Stats Form */}
            <form onSubmit={handleModifyStats} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2">
                <Sliders className="h-5 w-5 text-slate-700" />
                <h4 className="text-sm font-bold text-slate-900">即時修改玩家數值（同步記憶體與 SQLite）</h4>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">等級 (Lv)</label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={editLevel}
                    onChange={(e) => setEditLevel(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">金幣 (Gold)</label>
                  <input
                    type="number"
                    min={0}
                    value={editGold}
                    onChange={(e) => setEditGold(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">正義值</label>
                  <input
                    type="number"
                    min={-32768}
                    max={32767}
                    value={editAlignment}
                    onChange={(e) => setEditAlignment(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">目前 HP</label>
                  <input
                    type="number"
                    min={1}
                    value={editHp}
                    onChange={(e) => setEditHp(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">目前 MP</label>
                  <input
                    type="number"
                    min={0}
                    value={editMp}
                    onChange={(e) => setEditMp(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-sm font-semibold text-white hover:bg-slate-800"
                  >
                    <Save className="h-4 w-4" />
                    套用修改
                  </button>
                </div>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
