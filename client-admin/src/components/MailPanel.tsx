import { useEffect, useState } from 'react';
import { ITEM_LIST, type AdminPlayerSummary, type EventBonusConfig, type MailAttachmentItem } from '@lineage/shared';
import { Gift, Mail, Plus, Sparkles, Trash2 } from 'lucide-react';
import { adminApi } from '../services/adminApi';

interface Props {
  players: AdminPlayerSummary[];
  onNotify: (msg: string, isError?: boolean) => void;
}

export function MailPanel({ players, onNotify }: Props) {
  // Mail form state
  const [targetCharId, setTargetCharId] = useState('all');
  const [subject, setSubject] = useState('亞丁王國開服慶典犒賞');
  const [body, setBody] = useState('感謝各位冒險者守護亞丁大陸！王國中樞特賜祝福卷軸與軍資，請立即點擊領取。');
  const [gold, setGold] = useState('5000');
  const [items, setItems] = useState<MailAttachmentItem[]>([
    { itemTemplateId: 'scr_weapon_blessed', quantity: 2, enchantLevel: 0 },
  ]);
  const [pickItem, setPickItem] = useState('scr_weapon_blessed');
  const [pickQty, setPickQty] = useState('1');
  const [pickEnch, setPickEnch] = useState('0');
  const [sending, setSending] = useState(false);

  // Event bonus state
  const [bonus, setBonus] = useState<EventBonusConfig>({
    active: false,
    name: '週末亞丁經驗掉寶加倍祭典',
    expBonusMult: 2,
    dropBonusMult: 2,
    endsAt: 0,
  });
  const [durationMin, setDurationMin] = useState('120');
  const [savingBonus, setSavingBonus] = useState(false);

  useEffect(() => {
    adminApi
      .getEventBonus()
      .then((b) => setBonus(b))
      .catch(() => {});
  }, []);

  const addAttachment = () => {
    setItems((prev) => [
      ...prev,
      {
        itemTemplateId: pickItem,
        quantity: Math.max(1, Number(pickQty) || 1),
        enchantLevel: Math.max(0, Math.min(12, Number(pickEnch) || 0)),
      },
    ]);
  };

  const handleSendMail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !body.trim()) return;
    setSending(true);
    try {
      const res = await adminApi.sendMail({
        targetCharId,
        subject: subject.trim(),
        body: body.trim(),
        gold: Math.max(0, Number(gold) || 0),
        items,
      });
      onNotify(
        targetCharId === 'all'
          ? `已向全服 ${res.sentCount} 位角色寄出王國信箱獎勵！`
          : '已將王國信件即時送達指定冒險者信箱！',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '寄送信件失敗', true);
    } finally {
      setSending(false);
    }
  };

  const handleSaveBonus = async (nextActive: boolean) => {
    setSavingBonus(true);
    try {
      const saved = await adminApi.updateEventBonus({
        active: nextActive,
        name: bonus.name,
        expBonusMult: Number(bonus.expBonusMult) || 1,
        dropBonusMult: Number(bonus.dropBonusMult) || 1,
        durationMinutes: Number(durationMin) || 120,
      });
      setBonus(saved);
      onNotify(
        saved.active
          ? `已啟動【${saved.name}】（經驗 ${saved.expBonusMult}x／掉寶 ${saved.dropBonusMult}x）並全服公告！`
          : `已關閉加倍活動【${saved.name}】。`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新活動失敗', true);
    } finally {
      setSavingBonus(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Global / Single Character Mailbox Dispatcher */}
      <div className="aden-panel p-6">
        <div className="mb-4 flex items-center gap-3 border-b border-[#4a3820] pb-4">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-[#cfa85a] bg-[#2e210e] text-[#f0cf72]">
            <Mail className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold text-[#f2dba2]">全服信箱與獎勵派發</h3>
            <p className="text-xs text-[#9e8e74]">
              派發金幣、祝福武防卷、魔法書或變身卷軸至全服或單一角色信箱（在線玩家即時跳出紅點通知）
            </p>
          </div>
        </div>

        <form onSubmit={handleSendMail} className="space-y-3.5">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSubject('亞丁慶典：祝福衝裝補給');
                setBody('王國贈與祝福武卷、防卷與變身卷軸，祝各位衝裝大吉！');
                setGold('10000');
                setItems([
                  { itemTemplateId: 'scr_weapon_blessed', quantity: 2, enchantLevel: 0 },
                  { itemTemplateId: 'scr_armor_blessed', quantity: 2, enchantLevel: 0 },
                  { itemTemplateId: 'scr_polymorph', quantity: 3, enchantLevel: 0 },
                ]);
              }}
              className="aden-btn px-2.5 py-1 text-xs"
            >
              套用：祝武祝防禮包
            </button>
            <button
              type="button"
              onClick={() => {
                setSubject('秘典覺醒：高階技能書犒賞');
                setBody('為獎勵討伐古魯丁地監與傲慢之塔的勇士，特頒發稀有技能秘典！');
                setGold('5000');
                setItems([
                  { itemTemplateId: 'book_holy_barrier', quantity: 1, enchantLevel: 0 },
                  { itemTemplateId: 'book_counter_barrier', quantity: 1, enchantLevel: 0 },
                ]);
              }}
              className="aden-btn px-2.5 py-1 text-xs"
            >
              套用：高階技能書禮包
            </button>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#c4b08c]">收件對象</label>
            <select
              value={targetCharId}
              onChange={(e) => setTargetCharId(e.target.value)}
              className="aden-input"
            >
              <option value="all">全服所有已創角色 ({players.length} 位)</option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Lv.{p.level}・{p.online ? '在線' : '離線'})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-[#c4b08c]">信件主旨</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="aden-input"
                maxLength={80}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#c4b08c]">附帶金幣</label>
              <input
                type="number"
                min={0}
                value={gold}
                onChange={(e) => setGold(e.target.value)}
                className="aden-input"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#c4b08c]">信件內文</label>
            <textarea
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="aden-input"
              maxLength={400}
            />
          </div>

          <div className="aden-inset space-y-2.5 p-3">
            <div className="text-xs font-bold text-[#e8c468]">附件道具清單 ({items.length})</div>
            <div className="flex flex-wrap gap-2">
              <select
                value={pickItem}
                onChange={(e) => setPickItem(e.target.value)}
                className="aden-input flex-1 text-xs"
              >
                {ITEM_LIST.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name} ({it.id})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={999}
                value={pickQty}
                onChange={(e) => setPickQty(e.target.value)}
                placeholder="數量"
                className="aden-input w-16 text-center text-xs"
              />
              <input
                type="number"
                min={0}
                max={12}
                value={pickEnch}
                onChange={(e) => setPickEnch(e.target.value)}
                placeholder="+值"
                className="aden-input w-16 text-center text-xs"
              />
              <button type="button" onClick={addAttachment} className="aden-btn px-2.5 py-1 text-xs">
                <Plus className="h-3.5 w-3.5" />
                加入
              </button>
            </div>

            {items.length > 0 && (
              <div className="space-y-1.5">
                {items.map((att, idx) => {
                  const tpl = ITEM_LIST.find((i) => i.id === att.itemTemplateId);
                  return (
                    <div
                      key={`${att.itemTemplateId}-${idx}`}
                      className="flex items-center justify-between border border-[#4e3b23] bg-[#14100c] px-2.5 py-1.5 text-xs"
                    >
                      <span className="text-[#f2e4c4]">
                        {att.enchantLevel > 0 ? `+${att.enchantLevel} ` : ''}
                        {tpl?.name ?? att.itemTemplateId} x{att.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[#f87171] hover:text-[#fecaca]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <button type="submit" disabled={sending} className="aden-btn aden-btn-primary w-full py-2.5 text-sm">
            <Gift className="h-4 w-4" />
            {sending ? '王國信使派送中...' : '立即寄出王國信箱獎勵'}
          </button>
        </form>
      </div>

      {/* Scheduled Event Bonus Control */}
      <div className="aden-panel p-6">
        <div className="mb-4 flex items-center gap-3 border-b border-[#4a3820] pb-4">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-[#cfa85a] bg-[#2e210e] text-[#f0cf72]">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold text-[#f2dba2]">排程加倍活動開關</h3>
            <p className="text-xs text-[#9e8e74]">
              疊加於基礎世界倍率之上的限時慶典加倍（即時生效於全服擊殺經驗與掉寶）
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="aden-inset flex items-center justify-between p-3.5">
            <div>
              <div className="text-xs text-[#9e8e74]">目前活動狀態</div>
              <div className={`mt-0.5 text-sm font-bold ${bonus.active ? 'text-[#68db94]' : 'text-[#a8967a]'}`}>
                {bonus.active
                  ? `進行中：${bonus.name}（EXP ${bonus.expBonusMult}x / DROP ${bonus.dropBonusMult}x）`
                  : '目前無進行中之加倍活動'}
              </div>
            </div>
            <span
              className={`rounded-sm border px-2.5 py-1 text-xs font-bold ${
                bonus.active
                  ? 'border-[#5ea878] bg-[#132e1e] text-[#86efac]'
                  : 'border-[#594426] bg-[#1a140d] text-[#a8967a]'
              }`}
            >
              {bonus.active ? 'ACTIVE' : 'INACTIVE'}
            </span>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#c4b08c]">活動名稱</label>
            <input
              type="text"
              value={bonus.name}
              onChange={(e) => setBonus((prev) => ({ ...prev, name: e.target.value }))}
              className="aden-input"
              maxLength={60}
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#c4b08c]">經驗加倍 (1~10x)</label>
              <input
                type="number"
                step="0.5"
                min={1}
                max={10}
                value={bonus.expBonusMult}
                onChange={(e) => setBonus((prev) => ({ ...prev, expBonusMult: Number(e.target.value) }))}
                className="aden-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#c4b08c]">掉寶加倍 (1~10x)</label>
              <input
                type="number"
                step="0.5"
                min={1}
                max={10}
                value={bonus.dropBonusMult}
                onChange={(e) => setBonus((prev) => ({ ...prev, dropBonusMult: Number(e.target.value) }))}
                className="aden-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#c4b08c]">持續時間 (分)</label>
              <input
                type="number"
                min={5}
                max={10080}
                value={durationMin}
                onChange={(e) => setDurationMin(e.target.value)}
                className="aden-input"
              />
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              disabled={savingBonus}
              onClick={() => void handleSaveBonus(true)}
              className="aden-btn aden-btn-primary flex-1 py-2.5 text-sm"
            >
              <Sparkles className="h-4 w-4" />
              立即啟動加倍活動
            </button>
            <button
              type="button"
              disabled={savingBonus || !bonus.active}
              onClick={() => void handleSaveBonus(false)}
              className="aden-btn aden-btn-crimson px-4 py-2.5 text-sm"
            >
              關閉活動
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
