import {
  CLASS_BASE_STATS,
  CLASSES,
  getItemTemplate,
  getItemWeight,
  isArmorEnchantableCategory,
  POLYMORPHS,
  type ActiveBuffs,
  type BaseStats,
  type ClassType,
  type ElementalResists,
  type InventoryItem,
  type ItemTemplate,
  type MonsterKind,
  type WeightState,
} from '@lineage/shared';

export interface DerivedCombatStats {
  maxHp: number;
  maxMp: number;
  atk: number;
  def: number;
  ac: number; // Classic negative Lineage AC (lower is better, starts at 10)
  mr: number; // Magic Resistance %
  resists: ElementalResists;
  effectiveStats: BaseStats;
  weight: number;
  maxWeight: number;
  weightState: WeightState;
  weaponEnchant: number;
  attackSpeedMs: number;
  moveSpeed: number;
}

export function getDefaultBaseStats(classType: ClassType): BaseStats {
  return { ...CLASS_BASE_STATS[classType] };
}

/**
 * Total allocatable stat points earned by level:
 * Lv.2..50 => 1 pt/level; Lv.51+ => 2 pts/level (classic Lineage post-51 bonus!)
 */
export function totalStatPointsForLevel(level: number): number {
  if (level <= 1) return 0;
  if (level <= 50) return level - 1;
  return 49 + (level - 50) * 2;
}

export function statPointsGainedOnLevelUp(newLevel: number): number {
  return newLevel >= 51 ? 2 : 1;
}

export function computeDerivedCharacterStats(
  classType: ClassType,
  level: number,
  baseStats: BaseStats,
  inventory: InventoryItem[],
  buffs: ActiveBuffs,
  now = Date.now(),
): DerivedCombatStats {
  const cls = CLASSES[classType];
  const eff: BaseStats = { ...baseStats };
  const resists: ElementalResists = { fire: 0, water: 0, wind: 0, earth: 0 };

  let bonusAtk = 0;
  let bonusDef = 0;
  let bonusHp = 0;
  let bonusMp = 0;
  let ac = 10; // Classic Lineage starts at AC 10 and drops into negative values
  let mr = 10 + Math.max(0, eff.wis - 10) * 3;
  let maxWeightBonus = 0;
  let weaponEnchant = 0;
  let totalWeight = 0;

  for (const item of inventory) {
    const tpl = getItemTemplate(item.itemTemplateId);
    if (!tpl) continue;
    totalWeight += getItemWeight(tpl) * Math.max(1, item.quantity);

    if (!item.isEquipped) continue;

    if (tpl.strBonus) eff.str += tpl.strBonus;
    if (tpl.dexBonus) eff.dex += tpl.dexBonus;
    if (tpl.conBonus) eff.con += tpl.conBonus;
    if (tpl.intBonus) eff.int += tpl.intBonus;
    if (tpl.wisBonus) eff.wis += tpl.wisBonus;
    if (tpl.chaBonus) eff.cha += tpl.chaBonus;
    if (tpl.maxWeightBonus) maxWeightBonus += tpl.maxWeightBonus;
    if (tpl.fireRes) resists.fire += tpl.fireRes;
    if (tpl.waterRes) resists.water += tpl.waterRes;
    if (tpl.windRes) resists.wind += tpl.windRes;
    if (tpl.earthRes) resists.earth += tpl.earthRes;
    if (tpl.mrBonus) mr += tpl.mrBonus;
    if (tpl.maxHpBonus) bonusHp += tpl.maxHpBonus;
    if (tpl.maxMpBonus) bonusMp += tpl.maxMpBonus;

    if (tpl.atk) bonusAtk += tpl.atk;
    if (tpl.def) bonusDef += tpl.def;

    if (tpl.category === 'weapon') {
      const dullPenalty = Math.min(10, Math.max(0, item.damageCount ?? 0));
      bonusAtk += item.enchantLevel * 3 - dullPenalty;
      weaponEnchant = item.enchantLevel;
    } else if (isArmorEnchantableCategory(tpl.category)) {
      bonusDef += item.enchantLevel * 2;
      const baseAcImprove = tpl.acBonus !== undefined ? tpl.acBonus : -Math.max(1, Math.round((tpl.def ?? 2) / 2));
      ac += baseAcImprove - item.enchantLevel;
    } else if (tpl.acBonus) {
      ac += tpl.acBonus;
    }
  }

  // DEX improves negative AC (-1 AC per 2 DEX above 10)
  ac -= Math.floor(Math.max(0, eff.dex - 10) / 2);
  if (buffs.defUpUntil > now) {
    ac -= 6;
    bonusDef += 12;
  }

  // Stat scaling: STR -> melee ATK, DEX -> elf ATK, INT -> wizard ATK, CON -> HP, WIS -> MP & MR
  const primaryStatBonus =
    classType === 'elf'
      ? Math.max(0, eff.dex - 10) * 1.6
      : classType === 'wizard'
        ? Math.max(0, eff.int - 10) * 1.8
        : Math.max(0, eff.str - 10) * 1.6;
  const conHpBonus = Math.max(0, eff.con - 10) * (10 + Math.floor(level * 1.5));
  const wisMpBonus = Math.max(0, eff.wis - 10) * (8 + Math.floor(level * 1.2));

  const maxHp = Math.round(cls.baseHp + (level - 1) * cls.hpPerLevel + bonusHp + conHpBonus);
  const maxMp = Math.round(cls.baseMp + (level - 1) * cls.mpPerLevel + bonusMp + wisMpBonus);

  const rawAtk = Math.round(cls.baseAtk + (level - 1) * cls.atkPerLevel + bonusAtk + primaryStatBonus);
  // Better (more negative) AC also contributes to physical defense mitigation
  const acDefBonus = Math.max(0, Math.round((10 - ac) * 0.65));
  const rawDef = cls.baseDef + (level - 1) * cls.defPerLevel + bonusDef + Math.floor(acDefBonus * 0.35);

  let finalAtk = buffs.atkUpUntil > now ? Math.round(rawAtk * 1.35) : rawAtk;
  if (classType === 'wizard' && (buffs.wisdomUntil ?? 0) > now) {
    finalAtk = Math.round(finalAtk * 1.12);
  }

  let atkSpeedMult = buffs.hasteUntil > now ? 0.72 : 1;
  let moveSpeedMult = buffs.hasteUntil > now ? 1.32 : 1;

  if ((buffs.braveUntil ?? 0) > now) {
    atkSpeedMult *= 0.78;
    moveSpeedMult *= 1.2;
  }
  if (buffs.polyId && (buffs.polyUntil ?? 0) > now) {
    const poly = POLYMORPHS[buffs.polyId];
    if (poly) {
      atkSpeedMult *= poly.atkSpeedMult;
      moveSpeedMult *= poly.moveSpeedMult;
    }
  }

  // Weight system: Max weight scales with STR + CON + Belt bonus
  const maxWeight = Math.round(600 + eff.str * 32 + eff.con * 18 + maxWeightBonus);
  const weightRatio = totalWeight / Math.max(1, maxWeight);
  const weightState: WeightState =
    weightRatio >= 0.82 ? 'overloaded_82' : weightRatio >= 0.5 ? 'heavy_50' : 'normal';

  // Slightly slow walking when overloaded >= 82%
  if (weightState === 'overloaded_82') {
    moveSpeedMult *= 0.72;
  }

  return {
    maxHp,
    maxMp,
    atk: Math.max(4, finalAtk),
    def: Math.max(1, rawDef),
    ac,
    mr: Math.min(120, Math.max(0, mr)),
    resists: {
      fire: Math.min(100, resists.fire),
      water: Math.min(100, resists.water),
      wind: Math.min(100, resists.wind),
      earth: Math.min(100, resists.earth),
    },
    effectiveStats: eff,
    weight: Math.round(totalWeight),
    maxWeight,
    weightState,
    weaponEnchant,
    attackSpeedMs: Math.max(260, Math.round(cls.attackSpeedMs * atkSpeedMult)),
    moveSpeed: Math.min(9.5, cls.moveSpeed * moveSpeedMult),
  };
}

/**
 * Classic Lineage weapon damage rule:
 * Hitting hard-shelled / bony monsters (skeleton, death_knight) has a chance to dull normal blades.
 * Damascus Sword, DK Flameblade, bows, and staffs never dull!
 */
export function shouldWeaponDullOnHit(
  weaponTpl: ItemTemplate | undefined,
  mobKind: MonsterKind,
  rng: () => number = Math.random,
): boolean {
  if (!weaponTpl || weaponTpl.category !== 'weapon') return false;
  if (weaponTpl.damageable === false) return false;
  if (
    weaponTpl.id === 'wpn_damascus' ||
    weaponTpl.id === 'wpn_dk_flameblade' ||
    weaponTpl.id === 'wpn_elf_longbow' ||
    weaponTpl.id === 'wpn_wizard_staff'
  ) {
    return false;
  }
  if (mobKind === 'skeleton' || mobKind === 'death_knight') {
    return rng() < 0.08;
  }
  return false;
}

/**
 * Server-side anti-cheat cadence check with 18% network jitter tolerance
 */
export function isActionWithinRateLimit(lastActionAt: number, minIntervalMs: number, now = Date.now()): boolean {
  if (lastActionAt <= 0) return true;
  return now - lastActionAt >= Math.floor(minIntervalMs * 0.82);
}
