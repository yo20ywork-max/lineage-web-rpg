import { useEffect, useState } from 'react';
import type { AuditLogEntry } from '@lineage/shared';
import { AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';
import { adminApi } from '../services/adminApi';

interface Props {
  onNotify: (msg: string, isError?: boolean) => void;
}

const TYPE_LABELS: Record<AuditLogEntry['type'], string> = {
  trade: '面對面交易',
  warehouse_deposit: '倉庫存入',
  warehouse_withdraw: '倉庫領出',
  pledge_deposit: '盟倉存入',
  pledge_withdraw: '盟倉領出',
  stall_buy: '安全區擺攤',
  market_buy: '全服交易所',
  enchant: '強化衝裝',
  anticheat: '反外掛偵測',
};

export function AuditPanel({ onNotify }: Props) {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = async (onlyFlagged = flaggedOnly) => {
    setLoading(true);
    try {
      const list = await adminApi.getAuditLogs(onlyFlagged);
      setLogs(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '無法載入稽核日誌', true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(flaggedOnly);
  }, [flaggedOnly]);

  const flaggedCount = logs.filter((l) => l.flagged).length;

  return (
    <div className="space-y-5">
      <div className="aden-panel flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-[#cfa85a] bg-[#2e210e] text-[#f0cf72]">
            <ShieldAlert className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold text-[#f2dba2]">經濟流動與反外掛稽核卷軸</h3>
            <p className="text-xs text-[#9e8e74]">
              完整追蹤交易、擺攤、交易所、倉庫、衝裝與伺服器端速度／攻速異常紀錄（目前標記異常 {flaggedCount} 筆）
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFlaggedOnly(false)}
            className={`aden-btn px-3 py-1.5 text-xs ${!flaggedOnly ? 'aden-btn-primary' : ''}`}
          >
            全部紀錄
          </button>
          <button
            type="button"
            onClick={() => setFlaggedOnly(true)}
            className={`aden-btn px-3 py-1.5 text-xs ${flaggedOnly ? 'aden-btn-crimson' : ''}`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            僅看異常警示
          </button>
          <button
            type="button"
            onClick={() => void load(flaggedOnly)}
            disabled={loading}
            className="aden-btn px-3 py-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            重新整理
          </button>
        </div>
      </div>

      <div className="aden-panel overflow-x-auto p-4">
        {logs.length === 0 ? (
          <div className="aden-inset py-12 text-center text-sm text-[#9e8e74]">
            {loading ? '正在調閱亞丁稽核卷軸...' : '目前查無符合條件的經濟或稽核紀錄。'}
          </div>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#594426] text-[#cfa85a]">
                <th className="px-3 py-2.5">時間</th>
                <th className="px-3 py-2.5">類別</th>
                <th className="px-3 py-2.5">操作角色</th>
                <th className="px-3 py-2.5">事件詳情</th>
                <th className="px-3 py-2.5">金幣變動</th>
                <th className="px-3 py-2.5">風控狀態</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#332618]">
              {logs.map((entry) => (
                <tr
                  key={entry.id}
                  className={entry.flagged ? 'bg-[#36110e]/50 hover:bg-[#471612]/60' : 'hover:bg-[#1f1912]'}
                >
                  <td className="whitespace-nowrap px-3 py-2.5 text-[#a8967a]">
                    {new Date(entry.createdAt).toLocaleString('zh-TW', { hour12: false })}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <span className="rounded-sm border border-[#6b532f] bg-[#1a140d] px-2 py-0.5 text-[11px] font-bold text-[#e8c468]">
                      {TYPE_LABELS[entry.type] ?? entry.type}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-bold text-[#f2e4c4]">
                    {entry.actorName}
                    {entry.targetName ? <span className="text-[#9e8e74]"> → {entry.targetName}</span> : null}
                  </td>
                  <td className="px-3 py-2.5 text-[#dfd0b4]">{entry.summary}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#e8c468]">
                    {entry.goldDelta ? entry.goldDelta.toLocaleString() : '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    {entry.flagged ? (
                      <span className="inline-flex items-center gap-1 rounded-sm border border-[#c8362c] bg-[#45110e] px-2 py-0.5 font-bold text-[#fca5a5]">
                        <AlertTriangle className="h-3 w-3" />
                        {entry.flagReason || '高頻異常警示'}
                      </span>
                    ) : (
                      <span className="text-[#68db94]">正常</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
