// Hybrid Dark-Fantasy PNG Item Icons (/assets/ui/icon_*.png) + Embossed Medieval Skill Medallions

const PNG_ICON_MAP: Record<string, string> = {
  pot_red: '/assets/ui/icon_pot_red.png',
  pot_orange: '/assets/ui/icon_pot_orange.png',
  pot_green: '/assets/ui/icon_pot_green.png',
  scr_return: '/assets/ui/icon_scr_return.png',
  scr_weapon: '/assets/ui/icon_scr_weapon.png',
  scr_armor: '/assets/ui/icon_scr_armor.png',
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
};

const SKILL_SVGS: Record<string, string> = {
  skill_brave_aura: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="g1" cx="50%" cy="40%" r="60%"><stop offset="0%" stop-color="#6b4416"/><stop offset="100%" stop-color="#1b1209"/></radialGradient></defs>
    <rect x="2" y="2" width="32" height="32" rx="4" fill="url(#g1)" stroke="#b8924a" stroke-width="1.6"/>
    <path d="M9 24l3.5-11 5.5 5 5.5-5L27 24H9z" fill="#e6be6a" stroke="#4a2e0b" stroke-width="1"/>
  </svg>`,

  skill_true_target: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="g2" cx="50%" cy="40%" r="60%"><stop offset="0%" stop-color="#4a1622"/><stop offset="100%" stop-color="#14090c"/></radialGradient></defs>
    <rect x="2" y="2" width="32" height="32" rx="4" fill="url(#g2)" stroke="#b8924a" stroke-width="1.6"/>
    <circle cx="18" cy="18" r="8" fill="none" stroke="#d8a852" stroke-width="1.8"/>
    <path d="M18 6v24M6 18h24" stroke="#c84336" stroke-width="1.8"/>
  </svg>`,

  skill_shock_stun: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="g3" cx="50%" cy="40%" r="60%"><stop offset="0%" stop-color="#1b3556"/><stop offset="100%" stop-color="#0b121c"/></radialGradient></defs>
    <rect x="2" y="2" width="32" height="32" rx="4" fill="url(#g3)" stroke="#8fa6c2" stroke-width="1.6"/>
    <polygon points="20,6 11,19 17,19 15,30 25,16 19,16" fill="#e8d898" stroke="#6298d4" stroke-width="1"/>
  </svg>`,

  skill_solid_carriage: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="g4" cx="50%" cy="40%" r="60%"><stop offset="0%" stop-color="#2c3846"/><stop offset="100%" stop-color="#0e1217"/></radialGradient></defs>
    <rect x="2" y="2" width="32" height="32" rx="4" fill="url(#g4)" stroke="#9ca8b8" stroke-width="1.6"/>
    <path d="M18 7l9 3.5v7.5c0 5-3.5 8.5-9 10.5-5.5-2-9-5.5-9-10.5v-7.5L18 7z" fill="#6b84a2" stroke="#d8c38a" stroke-width="1.2"/>
  </svg>`,

  skill_triple_arrow: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="g5" cx="50%" cy="40%" r="60%"><stop offset="0%" stop-color="#1b3c25"/><stop offset="100%" stop-color="#0a140d"/></radialGradient></defs>
    <rect x="2" y="2" width="32" height="32" rx="4" fill="url(#g5)" stroke="#7fa67a" stroke-width="1.6"/>
    <path d="M9 24L25 8M12 27L28 11M7 20L22 6" stroke="#a6d49c" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`,

  skill_wind_walk: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="g6" cx="50%" cy="40%" r="60%"><stop offset="0%" stop-color="#193b32"/><stop offset="100%" stop-color="#091411"/></radialGradient></defs>
    <rect x="2" y="2" width="32" height="32" rx="4" fill="url(#g6)" stroke="#78aa96" stroke-width="1.6"/>
    <path d="M8 14h14c3 0 3-4 0-4M6 19h19c3 0 3 4 0 4M10 24h10" fill="none" stroke="#a8d8c2" stroke-width="2.1" stroke-linecap="round"/>
  </svg>`,

  skill_fireball: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="g7" cx="50%" cy="45%" r="60%"><stop offset="0%" stop-color="#5e1b10"/><stop offset="100%" stop-color="#180806"/></radialGradient></defs>
    <rect x="2" y="2" width="32" height="32" rx="4" fill="url(#g7)" stroke="#c86832" stroke-width="1.6"/>
    <circle cx="18" cy="19" r="8" fill="#c84818"/>
    <circle cx="18" cy="20" r="4.8" fill="#f0c864"/>
    <path d="M18 7l3.2 6h-6.4L18 7z" fill="#e07428"/>
  </svg>`,

  skill_greater_heal: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="g8" cx="50%" cy="40%" r="60%"><stop offset="0%" stop-color="#2c4622"/><stop offset="100%" stop-color="#0e160c"/></radialGradient></defs>
    <rect x="2" y="2" width="32" height="32" rx="4" fill="url(#g8)" stroke="#c8a858" stroke-width="1.6"/>
    <path d="M15 9h6v6h6v6h-6v6h-6v-6H9v-6h6V9z" fill="#ebd284" stroke="#5e4416" stroke-width="1"/>
  </svg>`,
};

export function getSvgIcon(iconKey: string): string {
  const pngSrc = PNG_ICON_MAP[iconKey];
  if (pngSrc) {
    return `<img src="${pngSrc}" alt="${iconKey}" class="item-icon-img" draggable="false" />`;
  }
  return (
    SKILL_SVGS[iconKey] ??
    `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
      <rect x="4" y="4" width="28" height="28" rx="4" fill="#1e1b18" stroke="#8a7248" stroke-width="1.5"/>
    </svg>`
  );
}
