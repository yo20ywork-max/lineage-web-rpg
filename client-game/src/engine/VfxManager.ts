import type { CombatEvent, VfxType } from '@lineage/shared';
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

interface ActiveVfx {
  type: VfxType;
  fromX: number;
  fromY: number;
  x: number;
  y: number;
  createdAt: number;
  durationMs: number;
}

export class VfxManager {
  private texts: FloatingText[] = [];
  private effects: ActiveVfx[] = [];

  pushCombatEvent(evt: CombatEvent): void {
    const now = Date.now();
    if (evt.text) {
      this.texts.push({
        x: evt.x + (Math.random() - 0.5) * 0.3,
        y: evt.y,
        text: evt.text,
        color: evt.color ?? '#f8fafc',
        isCrit: Boolean(evt.isCrit),
        createdAt: now,
        durationMs: evt.vfxType === 'level_up' || evt.vfxType === 'enchant_success' || evt.vfxType === 'enchant_fail' ? 1600 : 1050,
      });
    }

    if (evt.vfxType) {
      let duration = 420;
      if (evt.vfxType === 'fireball') duration = 560;
      else if (evt.vfxType === 'level_up' || evt.vfxType === 'enchant_success' || evt.vfxType === 'enchant_fail') duration = 900;
      else if (evt.vfxType === 'heal' || evt.vfxType === 'stun' || evt.vfxType === 'return_scroll') duration = 620;

      this.effects.push({
        type: evt.vfxType,
        fromX: evt.fromX ?? evt.x,
        fromY: evt.fromY ?? evt.y,
        x: evt.x,
        y: evt.y,
        createdAt: now,
        durationMs: duration,
      });
    }
  }

  render(ctx: CanvasRenderingContext2D, camX: number, camY: number, viewW: number, viewH: number, now: number): void {
    const ox = viewW / 2 - camX;
    const oy = viewH / 2 - camY;

    // Render animated VFX
    this.effects = this.effects.filter((fx) => now - fx.createdAt < fx.durationMs);
    for (const fx of this.effects) {
      const p = (now - fx.createdAt) / fx.durationMs;
      const to = worldToScreen(fx.x, fx.y);
      const from = worldToScreen(fx.fromX, fx.fromY);
      const tx = to.sx + ox;
      const ty = to.sy + oy;
      const fxX = from.sx + ox;
      const fxY = from.sy + oy - 18;

      ctx.save();
      if (fx.type === 'slash') {
        ctx.strokeStyle = `rgba(255, 255, 255, ${1 - p})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(tx, ty - 14, 16 + p * 8, -Math.PI * 0.7, Math.PI * 0.25);
        ctx.stroke();
      } else if (fx.type === 'arrow' || fx.type === 'triple_arrow') {
        const count = fx.type === 'triple_arrow' ? 3 : 1;
        for (let i = 0; i < count; i++) {
          const offset = (i - (count - 1) / 2) * 8;
          const prog = Math.min(1, p * 1.4 - i * 0.12);
          if (prog < 0) continue;
          const cx = fxX + (tx - fxX) * prog;
          const cy = fxY + (ty - 16 - fxY) * prog + offset;
          ctx.strokeStyle = fx.type === 'triple_arrow' ? '#4ade80' : '#fef08a';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(cx - (tx - fxX) * 0.14, cy - (ty - 16 - fxY) * 0.14);
          ctx.lineTo(cx, cy);
          ctx.stroke();
        }
      } else if (fx.type === 'fireball') {
        if (p < 0.45) {
          const prog = p / 0.45;
          const cx = fxX + (tx - fxX) * prog;
          const cy = fxY + (ty - 14 - fxY) * prog;
          ctx.fillStyle = '#f97316';
          ctx.shadowColor = '#ef4444';
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.arc(cx, cy, 9, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const ep = (p - 0.45) / 0.55;
          const radius = 14 + ep * 75;
          ctx.fillStyle = `rgba(234, 88, 12, ${(1 - ep) * 0.5})`;
          ctx.strokeStyle = `rgba(254, 240, 138, ${1 - ep})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(tx, ty + 8, radius, radius * 0.52, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else if (fx.type === 'heal' || fx.type === 'level_up') {
        const grad = ctx.createLinearGradient(tx, ty - 70, tx, ty + 16);
        grad.addColorStop(0, `rgba(254, 240, 138, 0)`);
        grad.addColorStop(0.5, fx.type === 'level_up' ? `rgba(250, 204, 21, ${(1 - p) * 0.75})` : `rgba(74, 222, 128, ${(1 - p) * 0.65})`);
        grad.addColorStop(1, `rgba(254, 240, 138, 0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(tx - 18, ty - 75, 36, 92);
      } else if (fx.type === 'stun') {
        ctx.strokeStyle = `rgba(56, 189, 248, ${1 - p})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(tx - 6, ty - 65);
        ctx.lineTo(tx + 8, ty - 40);
        ctx.lineTo(tx - 4, ty - 34);
        ctx.lineTo(tx + 4, ty - 8);
        ctx.stroke();
      } else if (fx.type === 'true_target') {
        ctx.strokeStyle = `rgba(250, 204, 21, ${1 - p})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(tx, ty - 18, 22 * (1 - p * 0.4), 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.type === 'enchant_success' || fx.type === 'enchant_fail') {
        const isOk = fx.type === 'enchant_success';
        const r = 10 + p * 60;
        ctx.strokeStyle = isOk ? `rgba(250, 204, 21, ${1 - p})` : `rgba(239, 68, 68, ${1 - p})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(tx, ty - 16, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.type === 'return_scroll' || fx.type === 'buff_atk' || fx.type === 'buff_def' || fx.type === 'buff_haste') {
        const color =
          fx.type === 'return_scroll'
            ? '96, 165, 250'
            : fx.type === 'buff_haste'
              ? '52, 211, 153'
              : fx.type === 'buff_def'
                ? '56, 189, 248'
                : '250, 204, 21';
        ctx.strokeStyle = `rgba(${color}, ${1 - p})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(tx, ty + 6 - p * 36, 20 + p * 12, 10 + p * 6, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Render floating combat/EXP text
    this.texts = this.texts.filter((t) => now - t.createdAt < t.durationMs);
    for (const t of this.texts) {
      const p = (now - t.createdAt) / t.durationMs;
      const pos = worldToScreen(t.x, t.y);
      const sx = pos.sx + ox;
      const sy = pos.sy + oy - 38 - p * 38;

      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p * 0.9);
      ctx.font = t.isCrit ? 'bold 17px sans-serif' : 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000';
      ctx.fillText(t.text, sx + 1, sy + 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, sx, sy);
      ctx.restore();
    }
  }
}
