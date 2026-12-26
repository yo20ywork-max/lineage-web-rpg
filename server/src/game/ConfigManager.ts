import type { ServerConfig } from '@lineage/shared';
import { getServerConfigDb, setServerConfigDb } from '../db/repositories.js';

export class ConfigManager {
  private current: ServerConfig;

  constructor() {
    this.current = getServerConfigDb();
  }

  get(): ServerConfig {
    return { ...this.current };
  }

  update(next: Partial<ServerConfig>): ServerConfig {
    const merged: ServerConfig = {
      expRate: this.clampNumber(next.expRate ?? this.current.expRate, 0.1, 50),
      dropRate: this.clampNumber(next.dropRate ?? this.current.dropRate, 0.1, 20),
      enchantBaseSuccessRate: this.clampNumber(
        next.enchantBaseSuccessRate ?? this.current.enchantBaseSuccessRate,
        1,
        100,
      ),
    };
    this.current = merged;
    setServerConfigDb(merged);
    return { ...this.current };
  }

  private clampNumber(val: number, min: number, max: number): number {
    if (!Number.isFinite(val)) return min;
    return Math.round(Math.max(min, Math.min(max, val)) * 100) / 100;
  }
}
