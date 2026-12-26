// 100% Procedural Inline SVG Icons for Weapons, Armor, Potions, Scrolls, and Class Skills

const ICONS: Record<string, string> = {
  pot_red: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <rect x="14" y="4" width="8" height="4" rx="1" fill="#a8794b" stroke="#2c190c" stroke-width="1.2"/>
    <path d="M15 8h6v4l6 8c2 3 1 11-5 12H14c-6-1-7-9-5-12l6-8V8z" fill="#3b0d0d" stroke="#d4af37" stroke-width="1.5"/>
    <path d="M10.5 21c0 6 2 9 7.5 9s7.5-3 7.5-9c-3 1-12 1-15 0z" fill="#ef4444"/>
    <ellipse cx="14" cy="21" rx="2" ry="4" fill="#fca5a5" opacity="0.6"/>
  </svg>`,

  pot_orange: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <rect x="14" y="4" width="8" height="4" rx="1" fill="#a8794b" stroke="#2c190c" stroke-width="1.2"/>
    <path d="M15 8h6v4l6 8c2 3 1 11-5 12H14c-6-1-7-9-5-12l6-8V8z" fill="#431407" stroke="#f59e0b" stroke-width="1.5"/>
    <path d="M10.5 20c0 6.5 2 10 7.5 10s7.5-3.5 7.5-10c-3 1-12 1-15 0z" fill="#f97316"/>
    <ellipse cx="14" cy="21" rx="2" ry="4" fill="#fed7aa" opacity="0.65"/>
  </svg>`,

  pot_green: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <rect x="14" y="4" width="8" height="4" rx="1" fill="#a8794b" stroke="#2c190c" stroke-width="1.2"/>
    <path d="M15 8h6v4l6 8c2 3 1 11-5 12H14c-6-1-7-9-5-12l6-8V8z" fill="#052e16" stroke="#34d399" stroke-width="1.5"/>
    <path d="M10.5 20c0 6.5 2 10 7.5 10s7.5-3.5 7.5-10c-3 1-12 1-15 0z" fill="#10b981"/>
    <path d="M18 15l3 5h-2v6h-2v-6h-2l3-5z" fill="#d1fae5"/>
  </svg>`,

  scr_return: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <rect x="8" y="6" width="20" height="24" rx="3" fill="#e7d3a7" stroke="#78562b" stroke-width="1.6"/>
    <rect x="6" y="5" width="24" height="4" rx="2" fill="#9a6e38"/>
    <rect x="6" y="27" width="24" height="4" rx="2" fill="#9a6e38"/>
    <circle cx="18" cy="18" r="6" fill="none" stroke="#2563eb" stroke-width="2"/>
    <path d="M18 13v10M13 18h10" stroke="#3b82f6" stroke-width="1.8"/>
  </svg>`,

  scr_weapon: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <rect x="8" y="6" width="20" height="24" rx="3" fill="#fef3c7" stroke="#d97706" stroke-width="1.8"/>
    <rect x="6" y="5" width="24" height="4" rx="2" fill="#b45309"/>
    <rect x="6" y="27" width="24" height="4" rx="2" fill="#b45309"/>
    <path d="M12 24L24 12M20 12h4v4M13 19l4 4" stroke="#dc2626" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`,

  scr_armor: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <rect x="8" y="6" width="20" height="24" rx="3" fill="#e0f2fe" stroke="#0284c7" stroke-width="1.8"/>
    <rect x="6" y="5" width="24" height="4" rx="2" fill="#0369a1"/>
    <rect x="6" y="27" width="24" height="4" rx="2" fill="#0369a1"/>
    <path d="M18 11l6 2.5v5c0 3.5-2.5 5.5-6 6.8-3.5-1.3-6-3.3-6-6.8v-5L18 11z" fill="#38bdf8" stroke="#0c4a6e" stroke-width="1.4"/>
  </svg>`,

  wpn_sword_gold: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <path d="M28 6l2 2-14 14-2-2L28 6z" fill="#fde047" stroke="#854d0e" stroke-width="1.3"/>
    <path d="M11 19l6 6-2 2-6-6 2-2z" fill="#d97706"/>
    <path d="M12 24l-5 5 2 2 5-5-2-2z" fill="#7c2d12"/>
  </svg>`,

  wpn_sword_iron: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <path d="M27 5l4 4-15 15-4-4L27 5z" fill="#cbd5e1" stroke="#334155" stroke-width="1.3"/>
    <path d="M10 18l8 8-2 2-8-8 2-2z" fill="#eab308"/>
    <path d="M11 25l-5 5 2 2 5-5-2-2z" fill="#78350f"/>
  </svg>`,

  wpn_bow: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 6c11 4 14 18 4 24" fill="none" stroke="#92400e" stroke-width="3" stroke-linecap="round"/>
    <line x1="12" y1="6" x2="16" y2="30" stroke="#e2e8f0" stroke-width="1.2"/>
    <line x1="7" y1="22" x2="29" y2="11" stroke="#34d399" stroke-width="2"/>
    <polygon points="30,10 24,10 27,15" fill="#a7f3d0"/>
  </svg>`,

  wpn_staff: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <line x1="9" y1="30" x2="24" y2="12" stroke="#78350f" stroke-width="3.2" stroke-linecap="round"/>
    <polygon points="25,5 31,10 27,16 21,12" fill="#a855f7" stroke="#f3e8ff" stroke-width="1.3"/>
    <circle cx="26" cy="10" r="2" fill="#ffffff"/>
  </svg>`,

  wpn_damascus: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <path d="M29 5c-4 1-11 7-17 15l4 4c8-6 13-13 13-19z" fill="#94a3b8" stroke="#1e293b" stroke-width="1.3"/>
    <path d="M11 19l6 6-2 2-6-6 2-2z" fill="#f59e0b"/>
    <path d="M11 25l-5 5 2 2 5-5-2-2z" fill="#451a03"/>
  </svg>`,

  wpn_katana: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <path d="M30 4C23 7 16 14 11 22l3 3c7-5 14-12 16-21z" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.2"/>
    <ellipse cx="12" cy="24" rx="4" ry="2" transform="rotate(-45 12 24)" fill="#dc2626"/>
    <path d="M10 26l-5 5 2 2 5-5-2-2z" fill="#1e293b"/>
  </svg>`,

  wpn_flameblade: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <path d="M29 4l3 3-15 17-4-4L29 4z" fill="#f97316" stroke="#fef08a" stroke-width="1.4"/>
    <path d="M27 7l-11 13" stroke="#fef08a" stroke-width="2"/>
    <path d="M9 18l9 9-2 2-9-9 2-2z" fill="#991b1b" stroke="#facc15" stroke-width="1"/>
    <path d="M11 25l-6 6 2 2 6-6-2-2z" fill="#1c1917"/>
  </svg>`,

  arm_leather: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <path d="M11 7l7 3 7-3 5 5-3 5-2-2v14H11V15l-2 2-3-5 5-5z" fill="#92400e" stroke="#f59e0b" stroke-width="1.4"/>
    <line x1="18" y1="10" x2="18" y2="29" stroke="#451a03" stroke-width="2"/>
  </svg>`,

  arm_plate: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <path d="M10 6l8 3 8-3 6 6-4 5-2-2v15H10V15l-2 2-4-5 6-6z" fill="#94a3b8" stroke="#f8fafc" stroke-width="1.4"/>
    <path d="M18 11v17M12 16h12" stroke="#334155" stroke-width="2"/>
  </svg>`,

  arm_elf: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <path d="M11 7l7 3 7-3 5 5-3 5-2-2v14H11V15l-2 2-3-5 5-5z" fill="#15803d" stroke="#86efac" stroke-width="1.4"/>
    <path d="M18 12l3 6-3 6-3-6 3-6z" fill="#fde047"/>
  </svg>`,

  arm_robe: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 6l6 3 6-3 6 7-4 4-2-2 2 15H10l2-15-2 2-4-4 6-7z" fill="#6b21a8" stroke="#e9d5ff" stroke-width="1.4"/>
    <line x1="18" y1="10" x2="18" y2="30" stroke="#facc15" stroke-width="1.8"/>
  </svg>`,

  arm_dk: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <path d="M9 6l9 3 9-3 6 6-4 6-2-2v14H9V16l-2 2-4-6 6-6z" fill="#1c1917" stroke="#ef4444" stroke-width="1.6"/>
    <path d="M14 14l4 5 4-5M18 19v9" stroke="#f97316" stroke-width="2"/>
  </svg>`,

  helm_iron: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <path d="M8 22c0-9 4-15 10-15s10 6 10 15v6h-6v-6h-8v6H8v-6z" fill="#64748b" stroke="#e2e8f0" stroke-width="1.5"/>
    <rect x="16" y="12" width="4" height="10" fill="#0f172a"/>
  </svg>`,

  shd_tower: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <path d="M18 4l11 4v10c0 7-4.5 11.5-11 14-6.5-2.5-11-7-11-14V8l11-4z" fill="#475569" stroke="#facc15" stroke-width="1.8"/>
    <path d="M18 9v18M11 16h14" stroke="#facc15" stroke-width="2.2"/>
  </svg>`,

  // === Skills ===
  skill_brave_aura: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <circle cx="18" cy="18" r="14" fill="#451a03" stroke="#facc15" stroke-width="1.8"/>
    <path d="M10 23l3-11 5 5 5-5 3 11H10z" fill="#fde047"/>
  </svg>`,

  skill_true_target: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <circle cx="18" cy="18" r="14" fill="#3b0764" stroke="#facc15" stroke-width="1.8"/>
    <circle cx="18" cy="18" r="7" fill="none" stroke="#fde047" stroke-width="2"/>
    <path d="M18 6v24M6 18h24" stroke="#f87171" stroke-width="2"/>
  </svg>`,

  skill_shock_stun: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <circle cx="18" cy="18" r="14" fill="#172554" stroke="#38bdf8" stroke-width="1.8"/>
    <polygon points="20,6 11,19 17,19 15,30 25,16 19,16" fill="#fef08a" stroke="#38bdf8" stroke-width="1"/>
  </svg>`,

  skill_solid_carriage: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <circle cx="18" cy="18" r="14" fill="#1e293b" stroke="#94a3b8" stroke-width="1.8"/>
    <path d="M18 8l8 3v7c0 5-3 8-8 10-5-2-8-5-8-10v-7l8-3z" fill="#38bdf8"/>
  </svg>`,

  skill_triple_arrow: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <circle cx="18" cy="18" r="14" fill="#052e16" stroke="#4ade80" stroke-width="1.8"/>
    <path d="M9 24L25 8M12 27L28 11M7 20L22 6" stroke="#86efac" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`,

  skill_wind_walk: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <circle cx="18" cy="18" r="14" fill="#064e3b" stroke="#34d399" stroke-width="1.8"/>
    <path d="M8 14h14c3 0 3-4 0-4M6 19h19c3 0 3 4 0 4M10 24h10" fill="none" stroke="#a7f3d0" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`,

  skill_fireball: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <circle cx="18" cy="18" r="14" fill="#450a0a" stroke="#f97316" stroke-width="1.8"/>
    <circle cx="18" cy="19" r="8" fill="#ea580c"/>
    <circle cx="18" cy="20" r="5" fill="#fde047"/>
    <path d="M18 7l3 6h-6l3-6z" fill="#fb923c"/>
  </svg>`,

  skill_greater_heal: `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
    <circle cx="18" cy="18" r="14" fill="#14532d" stroke="#fde047" stroke-width="1.8"/>
    <path d="M15 9h6v6h6v6h-6v6h-6v-6H9v-6h6V9z" fill="#fef08a"/>
  </svg>`,
};

export function getSvgIcon(iconKey: string): string {
  return (
    ICONS[iconKey] ??
    `<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
      <rect x="6" y="6" width="24" height="24" rx="4" fill="#334155" stroke="#cbd5e1" stroke-width="1.5"/>
    </svg>`
  );
}
