import type { ClassType } from '@lineage/shared';
import { assets } from './AssetLoader.js';

const CLASS_SPRITE_KEY: Record<ClassType, string> = {
  royal: 'hero_royal',
  knight: 'hero_knight',
  elf: 'hero_elf',
  wizard: 'hero_wizard',
};

/**
 * Character preview renderer backed by 8-direction 3D pre-rendered Flare sprite sheets.
 * Displays row 5 (heroic SE 3/4 front-right combat stance) in LoginScreen cards.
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
    const row = sprite.spec.rows >= 8 ? 5 : 0;
    const dh = 94;
    const dw = Math.round((sprite.cellW / Math.max(1, sprite.cellH)) * dh);
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 16, 20, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(
      sprite.img,
      0,
      row * sprite.cellH,
      sprite.cellW,
      sprite.cellH,
      sx - dw * sprite.spec.anchorX,
      sy + 16 - dh * sprite.spec.anchorY,
      dw,
      dh,
    );
    ctx.restore();
  }
}
