import { useEffect, useState } from 'react';
import type { ServerConfig } from '@lineage/shared';
import { Flame, Save } from 'lucide-react';
import { adminApi } from '../services/adminApi';

interface Props {
  config: ServerConfig;
  onConfigUpdated: (cfg: ServerConfig) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ConfigPanel({ config, onConfigUpdated, onNotify }: Props) {
  const [expRate, setExpRate] = useState(String(config.expRate));
  const [dropRate, setDropRate] = useState(String(config.dropRate));
  const [enchantRate, setEnchantRate] = useState(String(config.enchantBaseSuccessRate));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setExpRate(String(config.expRate));
    setDropRate(String(config.dropRate));
    setEnchantRate(String(config.enchantBaseSuccessRate));
  }, [config.expRate, config.dropRate, config.enchantBaseSuccessRate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await adminApi.updateConfig({
        expRate: Number(expRate),
        dropRate: Number(dropRate),
        enchantBaseSuccessRate: Number(enchantRate),
      });
      onConfigUpdated(updated);
      onNotify(
        `世界法則已即時生效：經驗 ${updated.expRate}x、掉寶 ${updated.dropRate}x、過安定衝裝率 ${updated.enchantBaseSuccessRate}%。`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '儲存失敗', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="aden-panel max-w-2xl p-6">
      <div className="mb-5 flex items-center gap-3 border-b border-[#4a3820] pb-4">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-[#cfa85a] bg-[#2e210e] text-[#f0cf72]">
          <Flame className="h-5 w-5" />
        </span>
        <div>
          <h3 className="text-base font-bold tracking-wide text-[#f2dba2]">亞丁世界法則熱調校</h3>
          <p className="text-xs text-[#9e8e74]">修改後立即套用至下一次戰鬥與衝裝判定並持久化保存，無需重啟伺服器</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="aden-inset p-4">
          <div className="mb-2 flex items-center justify-between">
            <label className="text-sm font-bold text-[#ece0c6]">全服經驗倍率 (EXP Rate)</label>
            <div className="flex gap-1.5">
              {[1, 2, 5, 10].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setExpRate(String(v))}
                  className="aden-btn px-2.5 py-0.5 text-xs"
                >
                  {v}x
                </button>
              ))}
            </div>
          </div>
          <input
            type="number"
            step="0.1"
            min="0.1"
            max="50"
            value={expRate}
            onChange={(e) => setExpRate(e.target.value)}
            className="aden-input"
          />
        </div>

        <div className="aden-inset p-4">
          <div className="mb-2 flex items-center justify-between">
            <label className="text-sm font-bold text-[#ece0c6]">全服掉寶倍率 (Drop Rate)</label>
            <div className="flex gap-1.5">
              {[1, 2, 3, 5].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setDropRate(String(v))}
                  className="aden-btn px-2.5 py-0.5 text-xs"
                >
                  {v}x
                </button>
              ))}
            </div>
          </div>
          <input
            type="number"
            step="0.1"
            min="0.1"
            max="20"
            value={dropRate}
            onChange={(e) => setDropRate(e.target.value)}
            className="aden-input"
          />
        </div>

        <div className="aden-inset p-4">
          <div className="mb-2 flex items-center justify-between">
            <label className="text-sm font-bold text-[#ece0c6]">過安定值衝裝基礎成功率 (%)</label>
            <div className="flex gap-1.5">
              {[25, 33, 50, 100].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setEnchantRate(String(v))}
                  className="aden-btn px-2.5 py-0.5 text-xs"
                >
                  {v}%
                </button>
              ))}
            </div>
          </div>
          <input
            type="number"
            step="1"
            min="1"
            max="100"
            value={enchantRate}
            onChange={(e) => setEnchantRate(e.target.value)}
            className="aden-input"
          />
          <p className="mt-2 text-xs text-[#9e8e74]">
            武器安定值 +6、防具安定值 +4 內維持 100% 成功；超過安定值後以此基礎機率逐階遞減，失敗裝備將蒸發碎裂。
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="aden-btn aden-btn-primary px-6 py-2.5 text-sm"
        >
          <Save className="h-4 w-4" />
          {saving ? '刻錄法則中...' : '儲存並立即套用至亞丁世界'}
        </button>
      </form>
    </div>
  );
}
