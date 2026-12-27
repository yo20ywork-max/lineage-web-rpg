// 100% Real Dark-Fantasy PNG Icons (/assets/ui/*.png) sourced from Flare FantasyCore (CC BY-SA 3.0)

const PNG_ICON_MAP: Record<string, string> = {
  // Consumables & Scrolls
  pot_red: '/assets/ui/icon_pot_red.png',
  pot_orange: '/assets/ui/icon_pot_orange.png',
  pot_green: '/assets/ui/icon_pot_green.png',
  pot_brave: '/assets/ui/icon_pot_brave.png',
  pot_elf_wafer: '/assets/ui/icon_elf_wafer.png',
  pot_wisdom: '/assets/ui/icon_pot_wisdom.png',
  scr_return: '/assets/ui/icon_scr_return.png',
  scr_teleport: '/assets/ui/icon_scr_teleport.png',
  scr_teleport_blessed: '/assets/ui/icon_scr_teleport_blessed.png',
  scr_poly: '/assets/ui/icon_scr_poly.png',
  scr_weapon: '/assets/ui/icon_scr_weapon.png',
  scr_armor: '/assets/ui/icon_scr_armor.png',
  scr_weapon_blessed: '/assets/ui/icon_scr_weapon_blessed.png',
  scr_armor_blessed: '/assets/ui/icon_scr_armor_blessed.png',
  scr_weapon_cursed: '/assets/ui/icon_scr_weapon_cursed.png',
  scr_armor_cursed: '/assets/ui/icon_scr_armor_cursed.png',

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
  cloak_magic: '/assets/ui/icon_cloak_magic.png',
  gloves_power: '/assets/ui/icon_gloves_power.png',
  boots_steel: '/assets/ui/icon_boots_steel.png',
  shirt_t: '/assets/ui/icon_shirt_t.png',
  belt_ogre: '/assets/ui/icon_belt_ogre.png',
  necklace_str: '/assets/ui/icon_necklace_str.png',
  ring_fire: '/assets/ui/icon_ring_fire.png',
  ring_water: '/assets/ui/icon_ring_water.png',
  earring_ruby: '/assets/ui/icon_earring_ruby.png',
  earring_sapphire: '/assets/ui/icon_earring_sapphire.png',
  whetstone: '/assets/ui/icon_whetstone.png',

  // Phase 3 Books, Crystals, Pets & Utility
  book_magic: '/assets/ui/icon_book_magic.png',
  book_tech: '/assets/ui/icon_book_tech.png',
  crystal_fire: '/assets/ui/icon_crystal_fire.png',
  crystal_water: '/assets/ui/icon_crystal_water.png',
  crystal_wind: '/assets/ui/icon_crystal_wind.png',
  crystal_earth: '/assets/ui/icon_crystal_earth.png',
  pet_whistle: '/assets/ui/icon_pet_whistle.png',
  pet_food: '/assets/ui/icon_pet_food.png',
  antidote: '/assets/ui/icon_antidote.png',
  lantern: '/assets/ui/icon_lantern.png',

  // All 16 Class & Learnable Skills (100% sculpted dark-fantasy PNG medallions — ZERO flat SVGs!)
  skill_brave_aura: '/assets/ui/skill_brave_aura.png',
  skill_true_target: '/assets/ui/skill_true_target.png',
  skill_shock_stun: '/assets/ui/skill_shock_stun.png',
  skill_solid_carriage: '/assets/ui/skill_solid_carriage.png',
  skill_triple_arrow: '/assets/ui/skill_triple_arrow.png',
  skill_wind_walk: '/assets/ui/skill_wind_walk.png',
  skill_fireball: '/assets/ui/skill_fireball.png',
  skill_greater_heal: '/assets/ui/skill_greater_heal.png',
  skill_holy_barrier: '/assets/ui/skill_holy_barrier.png',
  skill_sunburst: '/assets/ui/skill_sunburst.png',
  skill_cancel_magic: '/assets/ui/skill_cancel_magic.png',
  skill_summon: '/assets/ui/skill_summon.png',
  skill_daylight: '/assets/ui/skill_daylight.png',
  skill_counter_barrier: '/assets/ui/skill_counter_barrier.png',
  skill_precision_shot: '/assets/ui/skill_precision_shot.png',
  skill_element_heal: '/assets/ui/skill_element_heal.png',
};

export function getSvgIcon(iconKey: string): string {
  const pngSrc = PNG_ICON_MAP[iconKey] ?? '/assets/ui/icon_sword.png';
  return `<img src="${pngSrc}" alt="${iconKey}" class="item-icon-img" draggable="false" />`;
}
