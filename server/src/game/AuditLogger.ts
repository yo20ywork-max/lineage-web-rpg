import crypto from 'node:crypto';
import type { AuditLogEntry } from '@lineage/shared';
import { saveAuditLogDoc, listRecentAuditLogsDoc } from '../db/phase2Repo.js';

export class AuditLogger {
  private recentByActor = new Map<string, number[]>();
  private listeners: Array<(entry: AuditLogEntry) => void> = [];

  onEntry(cb: (entry: AuditLogEntry) => void): void {
    this.listeners.push(cb);
  }

  async record(input: Omit<AuditLogEntry, 'id' | 'createdAt' | 'flagged' | 'flagReason'> & {
    flagged?: boolean;
    flagReason?: string;
  }): Promise<AuditLogEntry> {
    const now = Date.now();
    const timestamps = (this.recentByActor.get(input.actorCharId) ?? []).filter((t) => now - t <= 60_000);
    timestamps.push(now);
    this.recentByActor.set(input.actorCharId, timestamps);

    let flagged = Boolean(input.flagged);
    let flagReason = input.flagReason;

    if (!flagged && timestamps.length >= 12) {
      flagged = true;
      flagReason = `高頻經濟操作警示（60 秒內執行 ${timestamps.length} 次敏感操作）`;
    } else if (!flagged && Math.abs(input.goldDelta ?? 0) >= 500_000) {
      flagged = true;
      flagReason = `大額金幣流轉警示（單筆 ${Math.abs(input.goldDelta ?? 0).toLocaleString()} 金幣）`;
    }

    const entry: AuditLogEntry = {
      id: `aud_${crypto.randomUUID().slice(0, 10)}`,
      type: input.type,
      actorCharId: input.actorCharId,
      actorName: input.actorName,
      targetCharId: input.targetCharId,
      targetName: input.targetName,
      summary: input.summary,
      goldDelta: input.goldDelta,
      flagged,
      flagReason,
      createdAt: new Date(now).toISOString(),
    };

    void saveAuditLogDoc(entry);
    for (const cb of this.listeners) {
      try {
        cb(entry);
      } catch {
        // Ignore listener error
      }
    }
    return entry;
  }

  async getRecent(limit = 80, flaggedOnly = false): Promise<AuditLogEntry[]> {
    const all = await listRecentAuditLogsDoc(limit * 2);
    return (flaggedOnly ? all.filter((e) => e.flagged) : all).slice(0, limit);
  }
}

export const auditLogger = new AuditLogger();
