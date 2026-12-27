import {
  expForNextLevel,
  getItemTemplate,
  POLYMORPHS,
  type InventoryItem,
  type PolymorphId,
} from '@lineage/shared';

export function rollBlessedEnchantJump(
  currentEnchant: number,
  safeLimit: number,
  rng: () => number = Math.random,
): number {
  // Classic Lineage rule: when current enchant <= safeLimit + 1, blessed scroll jumps +1 ~ +3
  if (currentEnchant <= safeLimit + 1) {
    const r = rng();
    if (r < 0.5) return 1;
    if (r < 0.85) return 2;
    return 3;
  }
  return 1;
}

export function computeDeathExpPenalty(level: number, currentExp: number): {
  lostExp: number;
  newExp: number;
} {
  const needed = expForNextLevel(level);
  const rawLoss = Math.max(10, Math.round(needed * 0.05));
  const lostExp = Math.min(currentExp, rawLoss);
  return {
    lostExp,
    newExp: Math.max(0, currentExp - lostExp),
  };
}

export function computeExpRedeemCost(expDebt: number): number {
  if (expDebt <= 0) return 0;
  return Math.max(200, Math.round(expDebt * 1.5));
}

export function shouldMonsterIgnorePolymorphedPlayer(
  mobLevel: number,
  isBoss: boolean,
  polyId: PolymorphId | null | undefined,
  polyUntil: number | undefined,
  now: number,
): boolean {
  if (isBoss || !polyId || !polyUntil || polyUntil <= now) return false;
  const poly = POLYMORPHS[polyId];
  if (!poly) return false;
  return mobLevel <= poly.maxMonsterLevelAvoid;
}

export function rollRedPlayerDropItem(
  inventory: InventoryItem[],
  alignment: number,
  rng: () => number = Math.random,
): InventoryItem | null {
  if (alignment >= 0 || inventory.length === 0) return null;
  const dropChance = Math.min(0.65, 0.18 + Math.abs(alignment) / 30000);
  if (rng() > dropChance) return null;

  // Prefer equipped gear or high-value non-stackable / scroll items
  const equippedGear = inventory.filter((it) => it.isEquipped);
  const rareBag = inventory.filter((it) => {
    const tpl = getItemTemplate(it.itemTemplateId);
    if (!tpl) return false;
    return !tpl.stackable || tpl.rarity === 'rare' || tpl.rarity === 'epic';
  });
  const pool = equippedGear.length > 0 && rng() < 0.65 ? equippedGear : rareBag.length > 0 ? rareBag : inventory;
  if (pool.length === 0) return null;
  return pool[Math.floor(rng() * pool.length)] ?? null;
}
