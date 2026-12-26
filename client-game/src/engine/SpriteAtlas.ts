import type { ClassType, MonsterKind, TileType } from '@lineage/shared';
import { TILE_HEIGHT, TILE_WIDTH } from './IsoMath.js';

// Pure HTML5 Canvas Procedural Isometric Art & Offscreen Sprite Cache (Zero External Images)

export class SpriteAtlas {
  private tileCache = new Map<string, HTMLCanvasElement>();

  getTile(type: TileType, variant = 0): HTMLCanvasElement {
    const key = `${type}_${variant}`;
    const existing = this.tileCache.get(key);
    if (existing) return existing;

    const c = document.createElement('canvas');
    c.width = TILE_WIDTH;
    c.height = TILE_HEIGHT + 4;
    const ctx = c.getContext('2d')!;
    const hw = TILE_WIDTH / 2;
    const hh = TILE_HEIGHT / 2;

    ctx.beginPath();
    ctx.moveTo(hw, 0);
    ctx.lineTo(TILE_WIDTH, hh);
    ctx.lineTo(hw, TILE_HEIGHT);
    ctx.lineTo(0, hh);
    ctx.closePath();

    if (type === 'stone_safe') {
      const grad = ctx.createLinearGradient(0, 0, TILE_WIDTH, TILE_HEIGHT);
      grad.addColorStop(0, variant === 0 ? '#57534e' : '#524e49');
      grad.addColorStop(1, '#3f3b37');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.24)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Cobblestone tile cross lines
      ctx.strokeStyle = 'rgba(28, 25, 23, 0.55)';
      ctx.beginPath();
      ctx.moveTo(hw * 0.5, hh * 0.5);
      ctx.lineTo(hw * 1.5, hh * 1.5);
      ctx.moveTo(hw * 1.5, hh * 0.5);
      ctx.lineTo(hw * 0.5, hh * 1.5);
      ctx.stroke();
    } else if (type === 'dirt') {
      ctx.fillStyle = variant === 0 ? '#5c4631' : '#523d2a';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.stroke();
      ctx.fillStyle = 'rgba(130, 102, 70, 0.38)';
      ctx.fillRect(hw - 6 + variant * 4, hh - 2, 4, 2);
      ctx.fillRect(hw + 5, hh + 3, 3, 2);
    } else if (type === 'water') {
      const grad = ctx.createLinearGradient(0, 0, TILE_WIDTH, TILE_HEIGHT);
      grad.addColorStop(0, '#1d4ed8');
      grad.addColorStop(1, '#1e3a8a');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.35)';
      ctx.beginPath();
      ctx.moveTo(hw - 10, hh);
      ctx.quadraticCurveTo(hw, hh - 3, hw + 10, hh);
      ctx.stroke();
    } else {
      // Grass / Grass Dark / Tree / Ruin / Wall base ground
      const isDark = type === 'grass_dark' || type === 'tree';
      ctx.fillStyle = isDark ? (variant === 0 ? '#23381e' : '#1f331a') : variant === 0 ? '#2c4724' : '#284220';
      ctx.fill();
      ctx.strokeStyle = 'rgba(12, 20, 10, 0.25)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Subtle pixel grass tufts
      ctx.fillStyle = isDark ? '#34522b' : '#3d6332';
      ctx.fillRect(hw - 8 + variant * 6, hh - 3, 2, 3);
      ctx.fillRect(hw + 4 - variant * 5, hh + 2, 2, 3);
    }

    this.tileCache.set(key, c);
    return c;
  }

  drawWallBlock(ctx: CanvasRenderingContext2D, sx: number, sy: number): void {
    const hw = TILE_WIDTH / 2;
    const hh = TILE_HEIGHT / 2;
    const h = 24;

    // Top face
    ctx.beginPath();
    ctx.moveTo(sx, sy - h);
    ctx.lineTo(sx + hw, sy + hh - h);
    ctx.lineTo(sx, sy + TILE_HEIGHT - h);
    ctx.lineTo(sx - hw, sy + hh - h);
    ctx.closePath();
    ctx.fillStyle = '#78716c';
    ctx.fill();
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Left face
    ctx.beginPath();
    ctx.moveTo(sx - hw, sy + hh - h);
    ctx.lineTo(sx, sy + TILE_HEIGHT - h);
    ctx.lineTo(sx, sy + TILE_HEIGHT);
    ctx.lineTo(sx - hw, sy + hh);
    ctx.closePath();
    ctx.fillStyle = '#44403c';
    ctx.fill();
    ctx.stroke();

    // Right face
    ctx.beginPath();
    ctx.moveTo(sx + hw, sy + hh - h);
    ctx.lineTo(sx, sy + TILE_HEIGHT - h);
    ctx.lineTo(sx, sy + TILE_HEIGHT);
    ctx.lineTo(sx + hw, sy + hh);
    ctx.closePath();
    ctx.fillStyle = '#57534e';
    ctx.fill();
    ctx.stroke();
  }

  drawTree(ctx: CanvasRenderingContext2D, sx: number, sy: number): void {
    const cy = sy + TILE_HEIGHT / 2;
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(sx, cy + 4, 18, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Trunk
    ctx.fillStyle = '#4a3219';
    ctx.fillRect(sx - 4, cy - 18, 8, 20);

    // Layered dark medieval pine/oak foliage
    const layers = [
      { y: cy - 20, r: 19, color: '#143318' },
      { y: cy - 30, r: 15, color: '#1d4721' },
      { y: cy - 39, r: 11, color: '#275c2b' },
    ];
    for (const l of layers) {
      ctx.beginPath();
      ctx.arc(sx, l.y, l.r, 0, Math.PI * 2);
      ctx.fillStyle = l.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  drawRuinPillar(ctx: CanvasRenderingContext2D, sx: number, sy: number): void {
    const cy = sy + TILE_HEIGHT / 2;
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(sx, cy + 5, 16, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#57534e';
    ctx.fillRect(sx - 9, cy - 36, 18, 40);
    ctx.strokeStyle = '#1c1917';
    ctx.strokeRect(sx - 9, cy - 36, 18, 40);

    // Glowing red rune on Gludin Boss ruins
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(sx - 2, cy - 26, 4, 12);
    ctx.fillStyle = '#fca5a5';
    ctx.fillRect(sx - 1, cy - 23, 2, 6);
  }

  drawVillageFountain(ctx: CanvasRenderingContext2D, sx: number, sy: number, time: number): void {
    const cy = sy + TILE_HEIGHT / 2;
    ctx.fillStyle = '#57534e';
    ctx.beginPath();
    ctx.ellipse(sx, cy + 2, 26, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#2563eb';
    ctx.beginPath();
    ctx.ellipse(sx, cy + 1, 20, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Water shimmer
    const pulse = Math.sin(time * 0.005) * 3;
    ctx.strokeStyle = '#93c5fd';
    ctx.beginPath();
    ctx.ellipse(sx, cy + 1, 10 + pulse, 4.5 + pulse * 0.4, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Central pedestal
    ctx.fillStyle = '#a8a29e';
    ctx.fillRect(sx - 4, cy - 18, 8, 18);
    ctx.fillStyle = '#60a5fa';
    ctx.beginPath();
    ctx.arc(sx, cy - 20, 4 + Math.sin(time * 0.008), 0, Math.PI * 2);
    ctx.fill();
  }

  drawNpc(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    role: 'general_store' | 'weapon_store',
    name: string,
    title: string,
    time: number,
    hovered: boolean,
  ): void {
    const cy = sy + TILE_HEIGHT / 2;
    const bob = Math.sin(time * 0.004) * 1.5;

    if (hovered) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(sx, cy + 3, 20, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(sx, cy + 3, 14, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Body cloak
    ctx.fillStyle = role === 'general_store' ? '#991b1b' : '#334155';
    ctx.beginPath();
    ctx.roundRect(sx - 10, cy - 26 + bob, 20, 26, 4);
    ctx.fill();
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Head
    ctx.fillStyle = '#f5d0a9';
    ctx.beginPath();
    ctx.arc(sx, cy - 33 + bob, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#292524';
    ctx.stroke();

    // Hat / Prop
    if (role === 'general_store') {
      ctx.fillStyle = '#b45309';
      ctx.fillRect(sx - 9, cy - 41 + bob, 18, 4);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(sx + 13, cy - 16 + bob, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Blacksmith hammer
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(sx + 10, cy - 25 + bob, 8, 5);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(sx + 13, cy - 20 + bob, 3, 14);
    }

    // Overhead NPC label
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000';
    ctx.fillText(`[${title}] ${name}`, sx + 1, cy - 49);
    ctx.fillStyle = '#fde047';
    ctx.fillText(`[${title}] ${name}`, sx, cy - 50);
  }

  drawCharacter(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    opts: {
      classType: ClassType;
      facing: number;
      isMoving: boolean;
      isAttacking: boolean;
      isDead: boolean;
      weaponEnchant: number;
      haste: boolean;
      atkUp: boolean;
      defUp: boolean;
      stunned: boolean;
      isSelf: boolean;
      hovered?: boolean;
    },
    time: number,
  ): void {
    const cy = sy + TILE_HEIGHT / 2;
    ctx.save();

    if (opts.isDead) {
      ctx.globalAlpha = 0.45;
    }

    // Selection/self subtle ring
    if (opts.isSelf || opts.hovered) {
      ctx.strokeStyle = opts.hovered ? '#f87171' : 'rgba(250, 204, 21, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(sx, cy + 4, 17, 8.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Active Buff Auras
    if (opts.haste) {
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(sx, cy + 4, 21 + Math.sin(time * 0.01) * 2, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (opts.atkUp) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(sx, cy + 4, 23, 11, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (opts.defUp) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, cy - 18, 22, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(sx, cy + 4, 13, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const walkBob = opts.isMoving ? Math.abs(Math.sin(time * 0.016)) * 4 : Math.sin(time * 0.004) * 1;
    const f = opts.facing >= 0 ? 1 : -1;
    const attackSwing = opts.isAttacking ? Math.sin(time * 0.035) * 10 : 0;

    // Legs
    const legShift = opts.isMoving ? Math.sin(time * 0.016) * 4 : 0;
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(sx - 5 + legShift, cy - 9, 4, 11);
    ctx.fillRect(sx + 1 - legShift, cy - 9, 4, 11);

    // Class-specific armor, cloak, headgear & weapon
    if (opts.classType === 'royal') {
      // Crimson royal cape
      ctx.fillStyle = '#991b1b';
      ctx.beginPath();
      ctx.moveTo(sx - 9 * f, cy - 28 - walkBob);
      ctx.lineTo(sx - 14 * f, cy - 6 - walkBob);
      ctx.lineTo(sx + 4 * f, cy - 8 - walkBob);
      ctx.closePath();
      ctx.fill();
      // Gold-trimmed breastplate
      ctx.fillStyle = '#b45309';
      ctx.fillRect(sx - 8, cy - 28 - walkBob, 16, 19);
      ctx.strokeStyle = '#fde047';
      ctx.strokeRect(sx - 8, cy - 28 - walkBob, 16, 19);
    } else if (opts.classType === 'knight') {
      // Heavy steel plate
      ctx.fillStyle = '#64748b';
      ctx.fillRect(sx - 9, cy - 29 - walkBob, 18, 20);
      ctx.strokeStyle = '#e2e8f0';
      ctx.strokeRect(sx - 9, cy - 29 - walkBob, 18, 20);
      // Cross heater shield
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(sx - 13 * f - 2, cy - 25 - walkBob, 7, 14);
      ctx.strokeStyle = '#facc15';
      ctx.strokeRect(sx - 13 * f - 2, cy - 25 - walkBob, 7, 14);
    } else if (opts.classType === 'elf') {
      // Emerald hunter tunic
      ctx.fillStyle = '#15803d';
      ctx.fillRect(sx - 7, cy - 28 - walkBob, 14, 19);
      ctx.strokeStyle = '#86efac';
      ctx.strokeRect(sx - 7, cy - 28 - walkBob, 14, 19);
    } else {
      // Deep violet mage robe
      ctx.fillStyle = '#581c87';
      ctx.beginPath();
      ctx.moveTo(sx - 8, cy - 28 - walkBob);
      ctx.lineTo(sx + 8, cy - 28 - walkBob);
      ctx.lineTo(sx + 11, cy - 4 - walkBob);
      ctx.lineTo(sx - 11, cy - 4 - walkBob);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#d8b4fe';
      ctx.stroke();
    }

    // Head
    ctx.fillStyle = '#f5d0a9';
    ctx.beginPath();
    ctx.arc(sx, cy - 35 - walkBob, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Headgear
    if (opts.classType === 'royal') {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(sx - 6, cy - 40 - walkBob);
      ctx.lineTo(sx - 4, cy - 46 - walkBob);
      ctx.lineTo(sx, cy - 42 - walkBob);
      ctx.lineTo(sx + 4, cy - 46 - walkBob);
      ctx.lineTo(sx + 6, cy - 40 - walkBob);
      ctx.closePath();
      ctx.fill();
    } else if (opts.classType === 'knight') {
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(sx, cy - 37 - walkBob, 7.2, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(sx - 2, cy - 47 - walkBob, 4, 6);
    } else if (opts.classType === 'elf') {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(sx, cy - 37 - walkBob, 7, Math.PI, 0);
      ctx.fill();
    } else {
      // Pointed wizard hat
      ctx.fillStyle = '#4c1d95';
      ctx.beginPath();
      ctx.moveTo(sx - 11, cy - 39 - walkBob);
      ctx.lineTo(sx, cy - 54 - walkBob);
      ctx.lineTo(sx + 11, cy - 39 - walkBob);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.stroke();
    }

    // Weapon with Enchant Glow (+7 golden flame aura!)
    const wx = sx + 10 * f;
    const wy = cy - 20 - walkBob;
    if (opts.weaponEnchant >= 7) {
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 12;
    } else if (opts.weaponEnchant >= 4) {
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 7;
    }

    if (opts.classType === 'elf') {
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(wx + 2 * f, wy, 10, -Math.PI * 0.45, Math.PI * 0.45, f < 0);
      ctx.stroke();
    } else if (opts.classType === 'wizard') {
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(wx, wy + 12);
      ctx.lineTo(wx + 5 * f, wy - 16 - attackSwing * 0.3);
      ctx.stroke();
      ctx.fillStyle = '#c084fc';
      ctx.beginPath();
      ctx.arc(wx + 5 * f, wy - 18 - attackSwing * 0.3, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = opts.weaponEnchant >= 7 ? '#fef08a' : '#e2e8f0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(wx, wy + 4);
      ctx.lineTo(wx + (12 + attackSwing) * f, wy - 14 + attackSwing * 0.4);
      ctx.stroke();
    }

    ctx.shadowBlur = 0;

    // Stunned indicator
    if (opts.stunned) {
      const a = time * 0.008;
      ctx.fillStyle = '#fde047';
      for (let i = 0; i < 3; i++) {
        const ang = a + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(sx + Math.cos(ang) * 11, cy - 48 + Math.sin(ang) * 4, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  drawMonster(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    kind: MonsterKind,
    facing: number,
    stunned: boolean,
    hovered: boolean,
    time: number,
  ): void {
    const cy = sy + TILE_HEIGHT / 2;
    const f = facing >= 0 ? 1 : -1;
    ctx.save();

    if (hovered) {
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(sx, cy + 4, kind === 'death_knight' ? 30 : 19, kind === 'death_knight' ? 15 : 9.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (kind === 'slime') {
      const bounce = Math.abs(Math.sin(time * 0.006)) * 5;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(sx, cy + 4, 13, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(34, 211, 238, 0.82)';
      ctx.beginPath();
      ctx.ellipse(sx, cy - 5 - bounce, 14, 11 - bounce * 0.25, 0, Math.PI, 0);
      ctx.lineTo(sx + 14, cy + 2 - bounce);
      ctx.quadraticCurveTo(sx, cy + 6 - bounce, sx - 14, cy + 2 - bounce);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0891b2';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Eyes & gel highlight
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(sx - 5, cy - 8 - bounce, 3, 3);
      ctx.fillRect(sx + 2, cy - 8 - bounce, 3, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.ellipse(sx - 6, cy - 11 - bounce, 3, 2, -0.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'orc') {
      const bob = Math.sin(time * 0.007) * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.ellipse(sx, cy + 4, 15, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Muscular green body & loincloth
      ctx.fillStyle = '#4d7c0f';
      ctx.fillRect(sx - 10, cy - 28 + bob, 20, 21);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(sx - 10, cy - 13 + bob, 20, 8);
      // Head & tusks
      ctx.fillStyle = '#65a30d';
      ctx.beginPath();
      ctx.arc(sx, cy - 35 + bob, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(sx - 4, cy - 32 + bob, 2, 4);
      ctx.fillRect(sx + 2, cy - 32 + bob, 2, 4);
      // Red eyes
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(sx - 4, cy - 37 + bob, 2.5, 2);
      ctx.fillRect(sx + 1.5, cy - 37 + bob, 2.5, 2);
      // War club
      ctx.strokeStyle = '#713f12';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sx + 11 * f, cy - 16 + bob);
      ctx.lineTo(sx + 19 * f, cy - 32 + bob);
      ctx.stroke();
    } else if (kind === 'skeleton') {
      const bob = Math.sin(time * 0.008) * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.ellipse(sx, cy + 4, 13, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Bone legs & ribcage
      ctx.strokeStyle = '#e7e5e4';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(sx - 4, cy);
      ctx.lineTo(sx - 4, cy - 12);
      ctx.moveTo(sx + 4, cy);
      ctx.lineTo(sx + 4, cy - 12);
      ctx.moveTo(sx, cy - 12);
      ctx.lineTo(sx, cy - 28 + bob);
      ctx.stroke();
      for (let r = 0; r < 3; r++) {
        ctx.beginPath();
        ctx.moveTo(sx - 7, cy - 25 + r * 4 + bob);
        ctx.lineTo(sx + 7, cy - 25 + r * 4 + bob);
        ctx.stroke();
      }
      // Skull
      ctx.fillStyle = '#f5f5f4';
      ctx.beginPath();
      ctx.arc(sx, cy - 34 + bob, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0c0a09';
      ctx.fillRect(sx - 4, cy - 36 + bob, 3, 3);
      ctx.fillRect(sx + 1, cy - 36 + bob, 3, 3);
      // Scimitar
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(sx + 9 * f, cy - 18 + bob);
      ctx.quadraticCurveTo(sx + 18 * f, cy - 28 + bob, sx + 13 * f, cy - 36 + bob);
      ctx.stroke();
    } else {
      // === DEATH KNIGHT BOSS ===
      const pulse = Math.sin(time * 0.006);
      const bob = pulse * 2.5;

      // Fiery Boss Magic Circle Aura
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(sx, cy + 6, 30 + pulse * 3, 14 + pulse * 1.4, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(153, 27, 27, 0.28)';
      ctx.beginPath();
      ctx.ellipse(sx, cy + 6, 28, 13, 0, 0, Math.PI * 2);
      ctx.fill();

      // Imposing dark obsidian-crimson armor (1.55x scale)
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(sx - 15, cy - 48 + bob, 30, 34);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(sx - 15, cy - 48 + bob, 30, 34);

      // Spiked pauldrons
      ctx.fillStyle = '#450a0a';
      ctx.beginPath();
      ctx.moveTo(sx - 15, cy - 48 + bob);
      ctx.lineTo(sx - 24, cy - 54 + bob);
      ctx.lineTo(sx - 15, cy - 38 + bob);
      ctx.moveTo(sx + 15, cy - 48 + bob);
      ctx.lineTo(sx + 24, cy - 54 + bob);
      ctx.lineTo(sx + 15, cy - 38 + bob);
      ctx.fill();

      // Legs
      ctx.fillStyle = '#0c0a09';
      ctx.fillRect(sx - 10, cy - 14 + bob, 7, 16);
      ctx.fillRect(sx + 3, cy - 14 + bob, 7, 16);

      // Horned Skull Helm
      ctx.fillStyle = '#292524';
      ctx.beginPath();
      ctx.arc(sx, cy - 57 + bob, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#dc2626';
      ctx.stroke();
      // Horns
      ctx.strokeStyle = '#e7e5e4';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx - 9, cy - 61 + bob);
      ctx.lineTo(sx - 18, cy - 72 + bob);
      ctx.moveTo(sx + 9, cy - 61 + bob);
      ctx.lineTo(sx + 18, cy - 72 + bob);
      ctx.stroke();
      // Glowing crimson eyes
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#ff2a2a';
      ctx.fillRect(sx - 6, cy - 59 + bob, 4, 3);
      ctx.fillRect(sx + 2, cy - 59 + bob, 4, 3);

      // Blazing Flame Greatsword
      ctx.shadowColor = '#f97316';
      ctx.shadowBlur = 14;
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(sx + 16 * f, cy - 24 + bob);
      ctx.lineTo(sx + 30 * f, cy - 66 + bob);
      ctx.stroke();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx + 16 * f, cy - 24 + bob);
      ctx.lineTo(sx + 30 * f, cy - 66 + bob);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    if (stunned) {
      const a = time * 0.008;
      ctx.fillStyle = '#fde047';
      const topY = kind === 'death_knight' ? cy - 76 : cy - 48;
      for (let i = 0; i < 3; i++) {
        const ang = a + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(sx + Math.cos(ang) * 12, topY + Math.sin(ang) * 4, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  drawGroundItem(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    itemTemplateId: string | 'gold',
    label: string,
    hovered: boolean,
    time: number,
  ): void {
    const cy = sy + TILE_HEIGHT / 2;
    const pulse = 0.65 + Math.sin(time * 0.008) * 0.35;

    ctx.save();
    // Glow base
    ctx.fillStyle = itemTemplateId === 'gold' ? `rgba(250, 204, 21, ${0.28 * pulse})` : `rgba(56, 189, 248, ${0.32 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(sx, cy + 2, hovered ? 16 : 12, hovered ? 8 : 6, 0, 0, Math.PI * 2);
    ctx.fill();

    if (itemTemplateId === 'gold') {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(sx - 3, cy, 4, 0, Math.PI * 2);
      ctx.arc(sx + 3, cy + 1, 4, 0, Math.PI * 2);
      ctx.arc(sx, cy - 3, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#854d0e';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (itemTemplateId.startsWith('scr_')) {
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(sx - 6, cy - 6, 12, 10);
      ctx.strokeStyle = '#d97706';
      ctx.strokeRect(sx - 6, cy - 6, 12, 10);
    } else if (itemTemplateId.startsWith('pot_')) {
      ctx.fillStyle = itemTemplateId === 'pot_green' ? '#10b981' : itemTemplateId === 'pot_orange' ? '#f97316' : '#ef4444';
      ctx.beginPath();
      ctx.arc(sx, cy - 1, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(sx - 7, cy - 6, 14, 11);
      ctx.strokeStyle = '#fde047';
      ctx.strokeRect(sx - 7, cy - 6, 14, 11);
    }

    // Floating label
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    const w = ctx.measureText(label).width + 8;
    ctx.fillRect(sx - w / 2, cy - 23, w, 15);
    ctx.fillStyle = hovered ? '#ffffff' : itemTemplateId === 'gold' ? '#fde047' : '#7dd3fc';
    ctx.fillText(label, sx, cy - 12);
    ctx.restore();
  }
}
