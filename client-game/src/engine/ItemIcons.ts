// 100% Real Dark-Fantasy PNG Icons (/assets/ui/*.png) sourced from Flare FantasyCore (CC BY-SA 3.0)

const PNG_ICON_MAP: Record<string, string> = {
  // Consumables & Scrolls
  pot_red: '/assets/ui/icon_pot_red.png',
  pot_orange: '/assets/ui/icon_pot_orange.png',
  pot_green: '/assets/ui/icon_pot_green.png',
  scr_return: '/assets/ui/icon_scr_return.png',
  scr_weapon: '/assets/ui/icon_scr_weapon.png',
  scr_armor: '/assets/ui/icon_scr_armor.png',

  // Weapons & Armor
  wpn_sword_gold: '/assets/ui/icon_sword.png',
  wpn_sword_iron: '/assets/ui/icon_sword.png',
  wpn_damascus: '/assets/ui/icon_sword.png',
  wpn_katana: '/assets/ui/icon_sword.png',
  wpn_flameblade: '/assets/ui/icon_flameblade.png',
  wpn_bow: '/assets/ui/icon_bow.png',
  wpn_staff: '/assets/ui/icon_staff.png',
  arm_leather: '/assets/ui/icon_armor.png',
  arm_plate: '/assets/ui/icon_armor.png',
  arm_elf: '/assets/ui/icon_armor.png',
  arm_robe: '/assets/ui/icon_armor.png',
  arm_dk: '/assets/ui/icon_dk_armor.png',
  helm_iron: '/assets/ui/icon_helmet.png',
  shd_tower: '/assets/ui/icon_shield.png',

  // All 8 Class Skills (100% sculpted dark-fantasy PNG medallions — ZERO flat SVGs!)
  skill_brave_aura: '/assets/ui/skill_brave_aura.png',
  skill_true_target: '/assets/ui/skill_true_target.png',
  skill_shock_stun: '/assets/ui/skill_shock_stun.png',
  skill_solid_carriage: '/assets/ui/skill_solid_carriage.png',
  skill_triple_arrow: '/assets/ui/skill_triple_arrow.png',
  skill_wind_walk: '/assets/ui/skill_wind_walk.png',
  skill_fireball: '/assets/ui/skill_fireball.png',
  skill_greater_heal: '/assets/ui/skill_greater_heal.png',
};

export function getSvgIcon(iconKey: string): string {
  const pngSrc = PNG_ICON_MAP[iconKey] ?? '/assets/ui/icon_sword.png';
  return `<img src="${pngSrc}" alt="${iconKey}" class="item-icon-img" draggable="false" />`;
}
