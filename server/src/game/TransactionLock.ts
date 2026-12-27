/**
 * Deterministic Multi-Key Async Mutex (Transaction Lock)
 * Acquires locks in lexicographically sorted key order to prevent deadlocks
 * and serialize concurrent gold/item mutations (Trade, Warehouse, Pledge Vault, Market, Enchant).
 */
export class TransactionLock {
  private queues = new Map<string, Promise<void>>();

  async withLock<T>(keys: string[], fn: () => Promise<T> | T): Promise<T> {
    const uniqueSorted = Array.from(new Set(keys.filter(Boolean))).sort();
    const releases: Array<() => void> = [];

    for (const key of uniqueSorted) {
      const prev = this.queues.get(key) ?? Promise.resolve();
      let release!: () => void;
      const next = new Promise<void>((resolve) => {
        release = resolve;
      });
      const chained = prev.then(() => next);
      this.queues.set(key, chained);
      await prev;
      releases.push(() => {
        release();
        if (this.queues.get(key) === chained) {
          this.queues.delete(key);
        }
      });
    }

    try {
      return await fn();
    } finally {
      for (let i = releases.length - 1; i >= 0; i--) {
        releases[i]();
      }
    }
  }

  getActiveLockCount(): number {
    return this.queues.size;
  }
}

export const txLock = new TransactionLock();
