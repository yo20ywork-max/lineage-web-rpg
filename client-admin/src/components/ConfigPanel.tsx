import { useEffect, useState } from 'react';
import type { ServerConfig } from '@lineage/shared';
import { Save, Zap } from 'lucide-react';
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
        `全服數值已熱更新生效：經驗 ${updated.expRate}x、掉寶 ${updated.dropRate}x、過安定衝裝率 ${updated.enchantBaseSuccessRate}%！`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '儲存失敗', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-5 flex items-center gap-2.5 border-b border-slate-100 pb-4">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
          <Zap className="h-5 w-5" />
        </span>
        <div>
          <h3 className="text-base font-bold text-slate-900">全服數值熱調整（Hot-Reload Config）</h3>
          <p className="text-xs text-slate-500">修改後立即寫入 SQLite 並套用至下一次打怪與衝裝判定，免重啟伺服器</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-sm font-semibold text-slate-800">全服經驗倍率 (EXP Rate)</label>
            <div className="flex gap-1.5">
              {[1, 2, 5, 10].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setExpRate(String(v))}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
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
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-sm font-semibold text-slate-800">全服掉寶倍率 (Drop Rate)</label>
            <div className="flex gap-1.5">
              {[1, 2, 3, 5].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setDropRate(String(v))}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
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
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-sm font-semibold text-slate-800">過安定值衝裝基礎成功率 (%)</label>
            <div className="flex gap-1.5">
              {[25, 33, 50, 100].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setEnchantRate(String(v))}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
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
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
          <p className="mt-1 text-xs text-slate-500">
            武器安定值 +6、防具安定值 +4 內皆為 100% 成功；超過安定值後以此基礎機率遞減判定，失敗則裝備蒸發。
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? '儲存套用中...' : '儲存並立即熱套用'}
        </button>
      </form>
    </div>
  );
}
