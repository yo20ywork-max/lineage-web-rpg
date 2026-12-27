import type { CombatEvent, VfxType } from '@lineage/shared';
import { audio } from './AudioManager.js';
import { worldToScreen } from './IsoMath.js';

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  isCrit: boolean;
  createdAt: number;
  durationMs: number;
}

interface Spark {
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
}

interface ActiveVfx {
  type: VfxType;
  fromX: number;
  fromY: number;
  x: number;
  y: number;
  createdAt: number;
  durationMs: number;
  sparks: Spark[];
}

function makeSparks(count: number, colors: string[], speed = 55): Spark[] {
  const arr: Spark[] = [];
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
    const spd = speed * (0.45 + Math.random() * 0.75);
    arr.push({
      dx: (Math.random() - 0.5) * 8,
      dy: (Math.random() - 0.5) * 8,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 20,
      size: 1.5 + Math.random() * 2.4,
      color: colors[i % colors.length],
    });
  }
  return arr;
}

export class VfxManager {
  private texts: FloatingText[] = [];
  private effects: ActiveVfx[] = [];

  pushCombatEvent(evt: CombatEvent): void {
    const now = Date.now();
    if (evt.text) {
      this.texts.push({
        x: evt.x + (Math.random() - 0.5) * 0.25,
        y: evt.y,
        text: evt.text,
        color: evt.color ?? '#f2e8d5',
        isCrit: Boolean(evt.isCrit),
        createdAt: now,
        durationMs:
          evt.vfxType === 'level_up' ||
          evt.vfxType === 'enchant_success' ||
          evt.vfxType === 'enchant_fail' ||
          evt.vfxType === 'red_drop'
            ? 1650
            : 1100,
      });
    }

    if (evt.vfxType) {
      let duration = 420;
      let sparks: Spark[] = [];
      if (evt.vfxType === 'fireball') {
        duration = 640;
        sparks = makeSparks(18, ['#ff6a1a', '#ffb84d', '#b82414'], 82);
        audio.play('fireball');
      } else if (evt.vfxType === 'slash') {
        duration = 320;
        sparks = makeSparks(7, ['#d8e2ee', '#e8c474'], 46);
        audio.play('slash');
      } else if (evt.vfxType === 'arrow' || evt.vfxType === 'triple_arrow') {
        audio.play('arrow');
      } else if (evt.vfxType === 'stun') {
        duration = 620;
        sparks = makeSparks(12, ['#7ec8ff', '#e8f4ff', '#d4b464'], 62);
        audio.play('slash');
      } else if (evt.vfxType === 'enchant_success' || evt.vfxType === 'level_up') {
        duration = 950;
        sparks = makeSparks(20, ['#f2cb6c', '#fff3c4', '#c88a2e'], 68);
        audio.play(evt.vfxType === 'level_up' ? 'level_up' : 'enchant_ok');
      } else if (evt.vfxType === 'enchant_fail') {
        duration = 900;
        sparks = makeSparks(22, ['#c82820', '#ff6444', '#5c1210'], 85);
        audio.play('enchant_fail');
      } else if (evt.vfxType === 'heal') {
        duration = 680;
        sparks = makeSparks(14, ['#9ee69a', '#f2e088'], 42);
        audio.play(evt.attackerType === 'system' ? 'potion' : 'heal');
      } else if (evt.vfxType === 'return_scroll' || evt.vfxType === 'teleport') {
        duration = 680;
        sparks = makeSparks(16, ['#6ea8ec', '#c2dcff', '#e8c468'], 54);
        audio.play('teleport');
      } else if (evt.vfxType === 'polymorph') {
        duration = 820;
        sparks = makeSparks(20, ['#c084fc', '#e9d5ff', '#7e22ce'], 64);
        audio.play('polymorph');
      } else if (evt.vfxType === 'buff_haste' || evt.vfxType === 'buff_brave' || evt.vfxType === 'buff_wisdom') {
        duration = 620;
        sparks = makeSparks(
          12,
          evt.vfxType === 'buff_brave'
            ? ['#f59e0b', '#fde68a']
            : evt.vfxType === 'buff_wisdom'
              ? ['#60a5fa', '#bfdbfe']
              : ['#34d399', '#a7f3d0'],
          46,
        );
        audio.play('potion');
      } else if (evt.vfxType === 'red_drop') {
        duration = 980;
        sparks = makeSparks(24, ['#ef4444', '#fca5a5', '#991b1b'], 88);
        audio.play('red_drop');
      } else if (evt.vfxType === 'buff_barrier' || evt.vfxType === 'true_target') {
        duration = 820;
        sparks = makeSparks(18, ['#fde68a', '#f59e0b', '#fffbeb'], 58);
        audio.play('heal');
      } else if (evt.vfxType === 'sunburst') {
        duration = 620;
        sparks = makeSparks(20, ['#fb923c', '#fde047', '#dc2626'], 76);
        audio.play('fireball');
      } else if (evt.vfxType === 'dispel' || evt.vfxType === 'summon') {
        duration = 760;
        sparks = makeSparks(18, ['#c084fc', '#818cf8', '#e9d5ff'], 62);
        audio.play('polymorph');
      } else if (evt.vfxType === 'poison') {
        duration = 560;
        sparks = makeSparks(12, ['#4ade80', '#16a34a', '#bbf7d0'], 42);
      } else if (evt.vfxType === 'paralyze') {
        duration = 620;
        sparks = makeSparks(14, ['#94a3b8', '#e2e8f0', '#64748b'], 38);
      }

      this.effects.push({
        type: evt.vfxType,
        fromX: evt.fromX ?? evt.x,
        fromY: evt.fromY ?? evt.y,
        x: evt.x,
        y: evt.y,
        createdAt: now,
        durationMs: duration,
        sparks,
      });
    }
  }

  /** Returns active dynamic lights from spell impacts for the additive lighting pass */
  getDynamicLights(now: number): Array<{ x: number; y: number; color: string; radius: number; alpha: number }> {
    const lights: Array<{ x: number; y: number; color: string; radius: number; alpha: number }> = [];
    for (const fx of this.effects) {
      const p = (now - fx.createdAt) / fx.durationMs;
      if (p < 0 || p >= 1) continue;
      if (fx.type === 'fireball' || fx.type === 'sunburst') {
        lights.push({ x: fx.x, y: fx.y, color: '#ff6418', radius: 135 * (0.6 + p * 0.6), alpha: (1 - p) * 0.65 });
      } else if (
        fx.type === 'heal' ||
        fx.type === 'level_up' ||
        fx.type === 'enchant_success' ||
        fx.type === 'buff_barrier' ||
        fx.type === 'true_target'
      ) {
        lights.push({ x: fx.x, y: fx.y, color: '#f2c864', radius: 120, alpha: (1 - p) * 0.58 });
      } else if (fx.type === 'stun' || fx.type === 'teleport' || fx.type === 'buff_wisdom') {
        lights.push({ x: fx.x, y: fx.y, color: '#58b4ff', radius: 105, alpha: (1 - p) * 0.55 });
      } else if (fx.type === 'polymorph' || fx.type === 'dispel' || fx.type === 'summon') {
        lights.push({ x: fx.x, y: fx.y, color: '#a855f7', radius: 120, alpha: (1 - p) * 0.58 });
      } else if (fx.type === 'poison') {
        lights.push({ x: fx.x, y: fx.y, color: '#22c55e', radius: 85, alpha: (1 - p) * 0.45 });
      } else if (fx.type === 'enchant_fail' || fx.type === 'red_drop') {
        lights.push({ x: fx.x, y: fx.y, color: '#d92820', radius: 120, alpha: (1 - p) * 0.62 });
      }
    }
    return lights;
  }

  render(ctx: CanvasRenderingContext2D, camX: number, camY: number, viewW: number, viewH: number, now: number): void {
    const ox = viewW / 2 - camX;
    const oy = viewH / 2 - camY;

    this.effects = this.effects.filter((fx) => now - fx.createdAt < fx.durationMs);
    for (const fx of this.effects) {
      const p = (now - fx.createdAt) / fx.durationMs;
      const to = worldToScreen(fx.x, fx.y);
      const from = worldToScreen(fx.fromX, fx.fromY);
      const tx = to.sx + ox;
      const ty = to.sy + oy;
      const fxX = from.sx + ox;
      const fxY = from.sy + oy - 24;

      ctx.save();
      if (fx.type === 'slash') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(218, 228, 240, ${(1 - p) * 0.85})`;
        ctx.lineWidth = 4.5 * (1 - p * 0.5);
        ctx.beginPath();
        ctx.arc(tx, ty - 18, 20 + p * 10, -Math.PI * 0.82, Math.PI * 0.2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(220, 178, 92, ${(1 - p) * 0.5})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tx, ty - 18, 15 + p * 8, -Math.PI * 0.72, Math.PI * 0.14);
        ctx.stroke();
      } else if (fx.type === 'arrow' || fx.type === 'triple_arrow') {
        const count = fx.type === 'triple_arrow' ? 3 : 1;
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < count; i++) {
          const offset = (i - (count - 1) / 2) * 9;
          const prog = Math.min(1, p * 1.45 - i * 0.12);
          if (prog < 0) continue;
          const cx = fxX + (tx - fxX) * prog;
          const cy = fxY + (ty - 20 - fxY) * prog + offset;
          const tailX = cx - (tx - fxX) * 0.18;
          const tailY = cy - (ty - 20 - fxY) * 0.18;
          ctx.strokeStyle = fx.type === 'triple_arrow' ? 'rgba(134, 214, 146, 0.92)' : 'rgba(226, 204, 144, 0.9)';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(tailX, tailY);
          ctx.lineTo(cx, cy);
          ctx.stroke();
        }
      } else if (fx.type === 'fireball') {
        ctx.globalCompositeOperation = 'lighter';
        if (p < 0.42) {
          const prog = p / 0.42;
          const cx = fxX + (tx - fxX) * prog;
          const cy = fxY + (ty - 16 - fxY) * prog;
          const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 18);
          g.addColorStop(0, '#fff2b0');
          g.addColorStop(0.45, '#ff7a1c');
          g.addColorStop(1, 'rgba(180, 28, 12, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(cx, cy, 18, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const ep = (p - 0.42) / 0.58;
          const radius = 16 + ep * 82;
          const g = ctx.createRadialGradient(tx, ty + 6, 4, tx, ty + 6, radius);
          g.addColorStop(0, `rgba(255, 224, 128, ${(1 - ep) * 0.85})`);
          g.addColorStop(0.45, `rgba(232, 86, 20, ${(1 - ep) * 0.65})`);
          g.addColorStop(1, 'rgba(110, 18, 10, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(tx, ty + 6, radius, radius * 0.52, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = `rgba(255, 192, 92, ${(1 - ep) * 0.75})`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      } else if (fx.type === 'heal' || fx.type === 'level_up') {
        ctx.globalCompositeOperation = 'lighter';
        const grad = ctx.createLinearGradient(tx, ty - 95, tx, ty + 16);
        grad.addColorStop(0, 'rgba(242, 212, 122, 0)');
        grad.addColorStop(
          0.55,
          fx.type === 'level_up'
            ? `rgba(238, 192, 76, ${(1 - p) * 0.72})`
            : `rgba(128, 212, 134, ${(1 - p) * 0.58})`,
        );
        grad.addColorStop(1, 'rgba(242, 212, 122, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(tx - 20, ty - 95, 40, 112);
      } else if (fx.type === 'stun') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(114, 196, 255, ${(1 - p) * 0.95})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(tx - 8, ty - 86);
        ctx.lineTo(tx + 9, ty - 54);
        ctx.lineTo(tx - 5, ty - 42);
        ctx.lineTo(tx + 5, ty - 10);
        ctx.stroke();
        ctx.strokeStyle = `rgba(114, 196, 255, ${(1 - p) * 0.5})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(tx, ty + 6, 18 + p * 26, 9 + p * 13, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.type === 'true_target') {
        ctx.strokeStyle = `rgba(220, 172, 68, ${(1 - p) * 0.9})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(tx, ty - 24, 24 * (1 - p * 0.35), 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.type === 'enchant_success' || fx.type === 'enchant_fail' || fx.type === 'red_drop') {
        ctx.globalCompositeOperation = 'lighter';
        const isOk = fx.type === 'enchant_success';
        const r = 12 + p * 66;
        ctx.strokeStyle = isOk ? `rgba(238, 196, 86, ${1 - p})` : `rgba(218, 48, 38, ${1 - p})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(tx, ty - 20, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (
        fx.type === 'return_scroll' ||
        fx.type === 'teleport' ||
        fx.type === 'polymorph' ||
        fx.type === 'buff_atk' ||
        fx.type === 'buff_def' ||
        fx.type === 'buff_haste' ||
        fx.type === 'buff_brave' ||
        fx.type === 'buff_wisdom'
      ) {
        ctx.globalCompositeOperation = 'lighter';
        const color =
          fx.type === 'return_scroll' || fx.type === 'teleport'
            ? '92, 168, 244'
            : fx.type === 'polymorph'
              ? '184, 114, 246'
              : fx.type === 'buff_brave'
                ? '242, 166, 52'
                : fx.type === 'buff_wisdom'
                  ? '110, 174, 250'
                  : fx.type === 'buff_haste'
                    ? '72, 188, 134'
                    : fx.type === 'buff_def'
                      ? '96, 162, 224'
                      : '226, 178, 74';
        ctx.strokeStyle = `rgba(${color}, ${(1 - p) * 0.88})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(tx, ty + 8 - p * 46, 22 + p * 14, 11 + p * 7, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Render ember / spark particles
      if (fx.sparks.length > 0) {
        ctx.globalCompositeOperation = 'lighter';
        for (const sp of fx.sparks) {
          const sx = tx + sp.dx + sp.vx * p;
          const sy = ty - 16 + sp.dy + sp.vy * p + 42 * p * p;
          ctx.globalAlpha = Math.max(0, 1 - p);
          ctx.fillStyle = sp.color;
          ctx.beginPath();
          ctx.arc(sx, sy, sp.size * (1 - p * 0.4), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Floating gothic combat numbers
    this.texts = this.texts.filter((t) => now - t.createdAt < t.durationMs);
    for (const t of this.texts) {
      const p = (now - t.createdAt) / t.durationMs;
      const pos = worldToScreen(t.x, t.y);
      const sx = pos.sx + ox;
      const sy = pos.sy + oy - 48 - p * 42;

      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p * 0.88);
      ctx.font = t.isCrit ? 'bold 18px "Noto Serif TC", Georgia, serif' : 'bold 14px "Noto Serif TC", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
      ctx.strokeText(t.text, sx, sy);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, sx, sy);
      ctx.restore();
    }
  }
}
