import type { ClassType } from '@lineage/shared';
import { assets } from './AssetLoader.js';

const CLASS_SPRITE_KEY: Record<ClassType, string> = {
  royal: 'hero_royal',
  knight: 'hero_knight',
  elf: 'hero_elf',
  wizard: 'hero_wizard',
};

/**
 * Lightweight preview helper backed by the new PNG sprite sheets in /assets/sprites/.
 * Used by LoginScreen character select / creation cards.
 */
export class SpriteAtlas {
  drawCharacter(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    opts: { classType: ClassType; [key: string]: unknown },
    _time: number,
  ): void {
    const sprite = assets.getSprite(CLASS_SPRITE_KEY[opts.classType]);
    if (!sprite) {
      void assets.loadAll();
      return;
    }
    const dh = 76;
    const dw = Math.round((sprite.cellW / Math.max(1, sprite.cellH)) * dh);
    // Soft shadow
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 14, 20, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(
      sprite.img,
      0,
      0,
      sprite.cellW,
      sprite.cellH,
      sx - dw * sprite.spec.anchorX,
      sy + 14 - dh * sprite.spec.anchorY,
      dw,
      dh,
    );
    ctx.restore();
  }
}
