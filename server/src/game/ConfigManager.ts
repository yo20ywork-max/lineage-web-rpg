import type { ServerConfig } from '@lineage/shared';
import { getServerConfigDoc, setServerConfigDoc } from '../db/firestoreRepo.js';

export class ConfigManager {
  private current: ServerConfig = {
    expRate: 1.0,
    dropRate: 1.0,
    enchantBaseSuccessRate: 33,
  };

  async init(): Promise<void> {
    this.current = await getServerConfigDoc();
  }

  get(): ServerConfig {
    return { ...this.current };
  }

  async update(next: Partial<ServerConfig>): Promise<ServerConfig> {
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
    await setServerConfigDoc(merged);
    return { ...this.current };
  }

  private clampNumber(val: number, min: number, max: number): number {
    if (!Number.isFinite(val)) return min;
    return Math.round(Math.max(min, Math.min(max, val)) * 100) / 100;
  }
}
