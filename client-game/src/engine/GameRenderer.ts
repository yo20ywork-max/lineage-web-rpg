import {
  getAlignmentColor,
  getWorldMap,
  SAFE_ZONE,
  type ClassType,
  type CombatEvent,
  type GroundItemState,
  type MonsterKind,
  type MonsterState,
  type NpcDef,
  type PlayerPrivateState,
  type PlayerPublicState,
} from '@lineage/shared';
import { assets, type LoadedSprite } from './AssetLoader.js';
import { screenToWorld, TILE_HEIGHT, worldToScreen } from './IsoMath.js';
import { TerrainBaker } from './TerrainBaker.js';
import { VfxManager } from './VfxManager.js';
import { getWorldProps, type WorldPropPlacement } from './WorldProps.js';

export type ClickResult =
  | { type: 'npc'; npc: NpcDef }
  | { type: 'monster'; monster: MonsterState }
  | { type: 'player'; player: PlayerPublicState }
  | { type: 'ground_item'; item: GroundItemState }
  | { type: 'floor'; wx: number; wy: number };

interface EntityHitbox {
  priority: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  depth: number;
  result: ClickResult;
}

const CLASS_SPRITE_KEY: Record<ClassType, string> = {
  royal: 'hero_royal',
  knight: 'hero_knight',
  elf: 'hero_elf',
  wizard: 'hero_wizard',
};

const MONSTER_SPRITE_KEY: Record<MonsterKind, string> = {
  slime: 'mob_slime',
  orc: 'mob_orc',
  skeleton: 'mob_skeleton',
  death_knight: 'boss_death_knight',
};

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private minimapCanvas: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;

  private terrainBaker = new TerrainBaker();
  private vfx = new VfxManager();
  private map = getWorldMap();
  private worldProps: WorldPropPlacement[] = getWorldProps();

  private viewW = 1280;
  private viewH = 720;
  private camX = 0;
  private camY = 0;
  private camInitialized = false;

  private self: PlayerPrivateState | null = null;
  private players: PlayerPublicState[] = [];
  private monsters: MonsterState[] = [];
  private npcs: NpcDef[] = [];
  private groundItems: GroundItemState[] = [];

  private hitboxes: EntityHitbox[] = [];
  private hoveredKey: string | null = null;
  private lockedTargetKey: string | null = null;
  private moveMarker: { wx: number; wy: number; startedAt: number; until: number } | null = null;
  private rafId = 0;

  constructor(canvas: HTMLCanvasElement, minimapCanvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas.getContext('2d')!;
    this.resize();
    void assets.loadAll();
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = Math.max(320, rect.width || window.innerWidth);
    this.viewH = Math.max(240, rect.height || window.innerHeight);
    this.canvas.width = Math.round(this.viewW * dpr);
    this.canvas.height = Math.round(this.viewH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setState(params: {
    self?: PlayerPrivateState;
    players?: PlayerPublicState[];
    monsters?: MonsterState[];
    npcs?: NpcDef[];
    groundItems?: GroundItemState[];
  }): void {
    if (params.self) this.self = params.self;
    if (params.players) this.players = params.players;
    if (params.monsters) this.monsters = params.monsters;
    if (params.npcs) this.npcs = params.npcs;
    if (params.groundItems) this.groundItems = params.groundItems;
  }

  pushCombatEvent(evt: CombatEvent): void {
    this.vfx.pushCombatEvent(evt);
  }

  setMoveMarker(wx: number, wy: number): void {
    const now = Date.now();
    this.moveMarker = { wx, wy, startedAt: now, until: now + 850 };
    this.lockedTargetKey = null;
  }

  setLockedTarget(type: 'monster' | 'player' | null, id: string | null): void {
    this.lockedTargetKey = type && id ? `${type === 'monster' ? 'mob' : 'plr'}:${id}` : null;
  }

  start(): void {
    const loop = (now: number) => {
      this.renderFrame(now);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop(): void {
    if (this.rafId) cancelAnimationFrame(this.rafId);
  }

  hitTest(clientX: number, clientY: number): ClickResult {
    const rect = this.canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;

    let best: EntityHitbox | null = null;
    for (const hb of this.hitboxes) {
      if (mx >= hb.minX && mx <= hb.maxX && my >= hb.minY && my <= hb.maxY) {
        if (!best || hb.priority > best.priority || (hb.priority === best.priority && hb.depth > best.depth)) {
          best = hb;
        }
      }
    }
    if (best) return best.result;

    const screenX = mx - this.viewW / 2 + this.camX;
    const screenY = my - this.viewH / 2 + this.camY - TILE_HEIGHT / 2;
    const { wx, wy } = screenToWorld(screenX, screenY);
    return { type: 'floor', wx, wy };
  }

  updateHover(clientX: number, clientY: number): ClickResult {
    const res = this.hitTest(clientX, clientY);
    if (res.type === 'npc') {
      this.hoveredKey = `npc:${res.npc.id}`;
      this.canvas.style.cursor = 'pointer';
    } else if (res.type === 'monster') {
      this.hoveredKey = `mob:${res.monster.id}`;
      this.canvas.style.cursor = 'crosshair';
    } else if (res.type === 'player') {
      this.hoveredKey = `plr:${res.player.id}`;
      this.canvas.style.cursor = this.self?.pvpEnabled ? 'crosshair' : 'pointer';
    } else if (res.type === 'ground_item') {
      this.hoveredKey = `gi:${res.item.id}`;
      this.canvas.style.cursor = 'grab';
    } else {
      this.hoveredKey = null;
      this.canvas.style.cursor = 'default';
    }
    return res;
  }

  private renderFrame(time: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#0c0d0b';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Ensure offscreen seamless terrain chunks are baked once PNGs finish loading
    if (assets.isReady() && !this.terrainBaker.isBaked()) {
      this.terrainBaker.bakeIfReady();
    }

    const selfPublic = this.self ? this.players.find((p) => p.id === this.self!.id) : null;
    const focusX = selfPublic?.x ?? this.self?.x ?? SAFE_ZONE.spawnX;
    const focusY = selfPublic?.y ?? this.self?.y ?? SAFE_ZONE.spawnY;
    const targetCam = worldToScreen(focusX, focusY);
    if (!this.camInitialized) {
      this.camX = targetCam.sx;
      this.camY = targetCam.sy;
      this.camInitialized = true;
    } else {
      this.camX += (targetCam.sx - this.camX) * 0.16;
      this.camY += (targetCam.sy - this.camY) * 0.16;
    }

    const ox = this.viewW / 2 - this.camX;
    const oy = this.viewH / 2 - this.camY;
    const now = Date.now();

    // 1. Draw Seamless Baked Terrain Chunks (ZERO grid lines, ZERO solid tile blocks!)
    if (this.terrainBaker.isBaked()) {
      for (const chunk of this.terrainBaker.getChunks()) {
        const dx = Math.round(chunk.x + ox);
        const dy = Math.round(chunk.y + oy);
        if (dx + chunk.w < 0 || dx > this.viewW || dy + chunk.h < 0 || dy > this.viewH) {
          continue;
        }
        ctx.drawImage(chunk.canvas, dx, dy);
      }
    } else {
      // Brief loading veil before textures finish streaming
      ctx.fillStyle = '#151914';
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.font = 'bold 14px "Noto Serif TC", Georgia, serif';
      ctx.fillStyle = '#c8a862';
      ctx.textAlign = 'center';
      ctx.fillText('正在載入亞丁大陸暗黑材質資源...', this.viewW / 2, this.viewH / 2);
    }

    // 2. Floor Click Contracting Pale-Gold Ripple (no grid lines, crisp dark-fantasy feedback!)
    if (this.moveMarker && this.moveMarker.until > now) {
      const mpos = worldToScreen(this.moveMarker.wx, this.moveMarker.wy);
      const msx = mpos.sx + ox;
      const msy = mpos.sy + oy + TILE_HEIGHT / 2;
      const p = (now - this.moveMarker.startedAt) / (this.moveMarker.until - this.moveMarker.startedAt);
      const alpha = Math.max(0, 1 - p);
      const rOuter = Math.max(4, 24 * (1 - p * 0.65));
      const rInner = Math.max(2, 13 * (1 - p * 0.55));

      ctx.save();
      ctx.strokeStyle = `rgba(222, 190, 114, ${alpha * 0.9})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(msx, msy, rOuter, rOuter * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(246, 224, 158, ${alpha * 0.65})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(msx, msy, rInner, rInner * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Track local player screen position for building/tree occlusion fade
    const selfScreenPos = worldToScreen(focusX, focusY);
    const selfSx = selfScreenPos.sx + ox;
    const selfSy = selfScreenPos.sy + oy + TILE_HEIGHT / 2;
    const selfDepth = focusX + focusY;

    // 3. Collect Depth-Sorted Drawables (Props, Ground Items, NPCs, Monsters, Players)
    const drawables: Array<{ depth: number; draw: () => void }> = [];
    const lightSources: Array<{ sx: number; sy: number; color: string; radius: number; alpha: number }> = [];
    this.hitboxes = [];

    // 3a. Architectural Buildings & Wilderness Props (with Occlusion Fade when player is behind!)
    for (const wp of this.worldProps) {
      const loaded = assets.getProp(wp.propKey);
      if (!loaded) continue;

      const pos = worldToScreen(wp.x, wp.y);
      const sx = pos.sx + ox;
      const sy = pos.sy + oy + TILE_HEIGHT / 2;
      const scale = wp.scaleMult ?? 1;
      const dw = loaded.drawW * scale;
      const dh = loaded.drawH * scale;
      const drawX = sx - dw * loaded.spec.anchorX;
      const drawY = sy - dh * loaded.spec.anchorY;

      if (drawX + dw < -40 || drawX > this.viewW + 40 || drawY + dh < -40 || drawY > this.viewH + 40) {
        continue;
      }

      const depth = wp.x + wp.y;

      // Register dynamic firelight for braziers & blacksmith forge
      if (loaded.spec.light) {
        const flicker = 0.86 + Math.sin(time * 0.0085 + wp.x * 2.1 + wp.y) * 0.14;
        lightSources.push({
          sx,
          sy: sy - dh * 0.45,
          color: loaded.spec.light.color,
          radius: loaded.spec.light.radius * flicker,
          alpha: loaded.spec.light.intensity * flicker,
        });
      } else if (wp.propKey === 'blacksmith_shop') {
        const flicker = 0.88 + Math.sin(time * 0.007 + 1.3) * 0.12;
        lightSources.push({
          sx: sx - dw * 0.06,
          sy: sy - dh * 0.28,
          color: '#ff7b24',
          radius: 135 * flicker,
          alpha: 0.34 * flicker,
        });
      }

      // Check player occlusion behind tall buildings / tree canopies
      let occluded = false;
      if (loaded.spec.occludesPlayer && selfPublic && depth > selfDepth + 0.15) {
        const padX = dw * 0.36;
        if (
          selfSx >= drawX + dw * 0.12 &&
          selfSx <= drawX + dw * 0.88 &&
          selfSy >= drawY + dh * 0.1 &&
          selfSy <= sy + 18 &&
          Math.abs(selfSx - sx) < padX
        ) {
          occluded = true;
        }
      }

      drawables.push({
        depth,
        draw: () => {
          ctx.save();
          // Ground contact shadow beneath prop
          this.drawContactShadow(ctx, sx, sy + 2, dw * 0.36, Math.min(28, dw * 0.16), occluded ? 0.2 : 0.46);
          if (occluded) ctx.globalAlpha = 0.42;
          if (wp.flipX) {
            ctx.translate(sx, 0);
            ctx.scale(-1, 1);
            ctx.drawImage(loaded.img, -dw * loaded.spec.anchorX, drawY, dw, dh);
          } else {
            ctx.drawImage(loaded.img, drawX, drawY, dw, dh);
          }
          ctx.restore();
        },
      });
    }

    // 3b. Ground Loot Drops
    for (const gi of this.groundItems) {
      const pos = worldToScreen(gi.x, gi.y);
      const sx = pos.sx + ox;
      const sy = pos.sy + oy + TILE_HEIGHT / 2;
      if (sx < -60 || sx > this.viewW + 60 || sy < -60 || sy > this.viewH + 60) continue;

      const label =
        gi.itemTemplateId === 'gold'
          ? `${gi.quantity.toLocaleString()} 金幣`
          : `${gi.enchantLevel > 0 ? `+${gi.enchantLevel} ` : ''}${gi.name}${gi.quantity > 1 ? ` x${gi.quantity}` : ''}`;
      const hovered = this.hoveredKey === `gi:${gi.id}`;
      const depth = gi.x + gi.y - 0.15;

      this.hitboxes.push({
        priority: 2,
        minX: sx - 28,
        maxX: sx + 28,
        minY: sy - 26,
        maxY: sy + 18,
        depth,
        result: { type: 'ground_item', item: gi },
      });

      drawables.push({
        depth,
        draw: () => this.drawGroundDrop(ctx, sx, sy, gi.itemTemplateId, label, hovered, time),
      });
    }

    // 3c. Village NPCs (Pandora & Gunther)
    for (const npc of this.npcs) {
      const pos = worldToScreen(npc.x, npc.y);
      const sx = pos.sx + ox;
      const sy = pos.sy + oy + TILE_HEIGHT / 2;
      if (sx < -90 || sx > this.viewW + 90 || sy < -90 || sy > this.viewH + 90) continue;

      const hovered = this.hoveredKey === `npc:${npc.id}`;
      const spriteKey = npc.role === 'general_store' ? 'npc_pandora' : 'npc_gunther';
      const sprite = assets.getSprite(spriteKey);
      const depth = npc.x + npc.y;

      this.hitboxes.push({
        priority: 5,
        minX: sx - 30,
        maxX: sx + 30,
        minY: sy - 78,
        maxY: sy + 14,
        depth,
        result: { type: 'npc', npc },
      });

      if (npc.role === 'general_store') {
        // Warm glow from Pandora's merchant lantern
        lightSources.push({
          sx: sx - 10,
          sy: sy - 26,
          color: '#ffb84d',
          radius: 75,
          alpha: 0.25,
        });
      }

      drawables.push({
        depth,
        draw: () => {
          if (hovered) {
            this.drawGroundRing(ctx, sx, sy + 2, 24, 'rgba(218, 178, 86, 0.85)', time, false);
          }
          this.drawContactShadow(ctx, sx, sy + 2, 20, 9.5, 0.55);
          if (sprite) {
            const breathe = Math.sin(time * 0.0032 + npc.x) * 1.2;
            this.drawSpriteFrame(ctx, sprite, 0, sx, sy + breathe, 1, 1);
          }
          ctx.save();
          ctx.font = 'bold 11px "Noto Serif TC", Georgia, serif';
          ctx.textAlign = 'center';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(0,0,0,0.92)';
          const tag = `[${npc.title}] ${npc.name}`;
          ctx.strokeText(tag, sx, sy - 76);
          ctx.fillStyle = hovered ? '#fff3c4' : '#e2be68';
          ctx.fillText(tag, sx, sy - 76);
          ctx.restore();
        },
      });
    }

    // 3d. Monsters & Death Knight Boss
    for (const mob of this.monsters) {
      if (mob.isDead) continue;
      const pos = worldToScreen(mob.x, mob.y);
      const sx = pos.sx + ox;
      const sy = pos.sy + oy + TILE_HEIGHT / 2;
      if (sx < -120 || sx > this.viewW + 120 || sy < -120 || sy > this.viewH + 120) continue;

      const key = `mob:${mob.id}`;
      const hovered = this.hoveredKey === key;
      const locked = this.lockedTargetKey === key;
      const isBoss = mob.isBoss;
      const sprite = assets.getSprite(MONSTER_SPRITE_KEY[mob.kind]);
      const depth = mob.x + mob.y;

      this.hitboxes.push({
        priority: 4,
        minX: sx - (isBoss ? 48 : 30),
        maxX: sx + (isBoss ? 48 : 30),
        minY: sy - (isBoss ? 128 : 78),
        maxY: sy + 16,
        depth,
        result: { type: 'monster', monster: mob },
      });

      if (isBoss) {
        const pulse = 0.85 + Math.sin(time * 0.0065) * 0.15;
        lightSources.push({
          sx,
          sy: sy - 42,
          color: '#e0341c',
          radius: 175 * pulse,
          alpha: 0.45 * pulse,
        });
      }

      drawables.push({
        depth,
        draw: () => {
          // Dark-crimson magic lock-on ring beneath targeted or hovered monster
          if (locked || hovered) {
            this.drawGroundRing(
              ctx,
              sx,
              sy + 3,
              isBoss ? 38 : 23,
              locked ? 'rgba(208, 38, 32, 0.92)' : 'rgba(186, 62, 46, 0.65)',
              time,
              true,
            );
          }

          // Boss dark crimson magic circle
          if (isBoss) {
            this.drawGroundRing(ctx, sx, sy + 4, 34, 'rgba(168, 28, 22, 0.72)', time * 0.7, true);
          }

          this.drawContactShadow(ctx, sx, sy + 3, isBoss ? 34 : mob.kind === 'slime' ? 18 : 22, isBoss ? 16 : 10, 0.6);

          if (sprite) {
            const isMoving = Boolean(mob.targetPlayerId);
            const frame = isMoving ? (Math.floor(time / 240) % 2 === 0 ? 1 : 0) : 0;
            const bob = isMoving ? Math.abs(Math.sin(time * 0.014)) * 3.5 : Math.sin(time * 0.004 + mob.x) * 1.4;
            this.drawSpriteFrame(ctx, sprite, frame, sx, sy - bob, mob.facing, 1);
          }

          if (mob.stunUntil > now) {
            this.drawStunStars(ctx, sx, sy - (isBoss ? 126 : 74), time);
          }

          this.drawEntityPlate(ctx, sx, sy - (isBoss ? 132 : mob.kind === 'slime' ? 54 : 80), {
            name: isBoss ? `👑 [BOSS] ${mob.name} Lv.${mob.level}` : `${mob.name} Lv.${mob.level}`,
            nameColor: isBoss ? '#f59892' : '#d6b48c',
            hpRatio: mob.hp / Math.max(1, mob.maxHp),
            barWidth: isBoss ? 82 : 44,
            barColor: isBoss ? '#b91c1c' : '#b45309',
          });
        },
      });
    }

    // 3e. Players
    for (const plr of this.players) {
      const pos = worldToScreen(plr.x, plr.y);
      const sx = pos.sx + ox;
      const sy = pos.sy + oy + TILE_HEIGHT / 2;
      if (sx < -90 || sx > this.viewW + 90 || sy < -90 || sy > this.viewH + 90) continue;

      const isSelf = this.self?.id === plr.id;
      const key = `plr:${plr.id}`;
      const hovered = this.hoveredKey === key;
      const locked = this.lockedTargetKey === key;
      const sprite = assets.getSprite(CLASS_SPRITE_KEY[plr.classType]);
      const depth = plr.x + plr.y + 0.05;

      if (!isSelf) {
        this.hitboxes.push({
          priority: 3,
          minX: sx - 28,
          maxX: sx + 28,
          minY: sy - 80,
          maxY: sy + 16,
          depth,
          result: { type: 'player', player: plr },
        });
      }

      if (plr.weaponEnchant >= 7) {
        lightSources.push({
          sx: sx + plr.facing * 12,
          sy: sy - 34,
          color: '#e6b24c',
          radius: 72,
          alpha: 0.24,
        });
      }

      drawables.push({
        depth,
        draw: () => {
          ctx.save();
          if (plr.isDead) ctx.globalAlpha = 0.42;

          if (locked || hovered) {
            this.drawGroundRing(ctx, sx, sy + 3, 24, 'rgba(208, 38, 32, 0.88)', time, true);
          } else if (isSelf) {
            // Subtle aged-gold grounding ring under own hero
            ctx.strokeStyle = 'rgba(204, 168, 86, 0.34)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.ellipse(sx, sy + 3, 19, 9.5, 0, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Subtle Buff Auras
          if (plr.buffs.hasteUntil > now) {
            this.drawGroundRing(ctx, sx, sy + 3, 24, 'rgba(78, 176, 126, 0.55)', time * 1.4, false);
          }
          if (plr.buffs.atkUpUntil > now) {
            this.drawGroundRing(ctx, sx, sy + 3, 26, 'rgba(218, 172, 68, 0.58)', -time, false);
          }
          if (plr.buffs.defUpUntil > now) {
            ctx.strokeStyle = 'rgba(104, 164, 224, 0.45)';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(sx, sy - 32, 28, 0, Math.PI * 2);
            ctx.stroke();
          }

          this.drawContactShadow(ctx, sx, sy + 3, 20, 9.5, 0.58);

          if (sprite) {
            let frame = sprite.spec.animations.idle;
            if (plr.isAttacking) {
              frame = sprite.spec.animations.attack;
            } else if (plr.isMoving) {
              frame = Math.floor(time / 180) % 2 === 0 ? sprite.spec.animations.walk : sprite.spec.animations.idle;
            }
            const bob = plr.isMoving ? Math.abs(Math.sin(time * 0.017)) * 3.5 : Math.sin(time * 0.0038) * 1.0;
            this.drawSpriteFrame(ctx, sprite, frame, sx, sy - bob, plr.facing, 1);
          }

          if (plr.buffs.stunUntil > now) {
            this.drawStunStars(ctx, sx, sy - 76, time);
          }

          const nameColor = getAlignmentColor(plr.alignment, plr.buffs.purpleUntil, now);
          const enchBadge = plr.weaponEnchant >= 7 ? ` [+${plr.weaponEnchant}]` : '';
          this.drawEntityPlate(ctx, sx, sy - 82, {
            name: `${plr.name}${enchBadge}`,
            nameColor,
            hpRatio: plr.hp / Math.max(1, plr.maxHp),
            barWidth: 46,
            barColor: isSelf ? '#2f9e52' : '#b91c1c',
          });
          ctx.restore();
        },
      });
    }

    // Painter's Algorithm sort by isometric depth (x + y)
    drawables.sort((a, b) => a.depth - b.depth);
    for (const d of drawables) {
      d.draw();
    }

    // 4. Realistic Dark-Fantasy VFX & Floating Numbers
    this.vfx.render(ctx, this.camX, this.camY, this.viewW, this.viewH, now);

    // 5. Additive Dynamic Lighting Layer ('lighter' composite mode for braziers, Boss hellfire, spells!)
    for (const sl of this.vfx.getDynamicLights(now)) {
      const sp = worldToScreen(sl.x, sl.y);
      lightSources.push({
        sx: sp.sx + ox,
        sy: sp.sy + oy,
        color: sl.color,
        radius: sl.radius,
        alpha: sl.alpha,
      });
    }

    if (lightSources.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const ls of lightSources) {
        if (ls.sx + ls.radius < 0 || ls.sx - ls.radius > this.viewW || ls.sy + ls.radius < 0 || ls.sy - ls.radius > this.viewH) {
          continue;
        }
        const grad = ctx.createRadialGradient(ls.sx, ls.sy, 2, ls.sx, ls.sy, ls.radius);
        grad.addColorStop(0, this.hexToRgba(ls.color, ls.alpha));
        grad.addColorStop(0.45, this.hexToRgba(ls.color, ls.alpha * 0.42));
        grad.addColorStop(1, this.hexToRgba(ls.color, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(ls.sx, ls.sy, ls.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. Subtle Grimdark Screen Vignette
    const vig = ctx.createRadialGradient(
      this.viewW / 2,
      this.viewH / 2,
      Math.min(this.viewW, this.viewH) * 0.34,
      this.viewW / 2,
      this.viewH / 2,
      Math.max(this.viewW, this.viewH) * 0.72,
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(5, 4, 4, 0.56)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // 7. Minimap
    this.renderMinimap(time);
  }

  private drawContactShadow(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    rx: number,
    ry: number,
    intensity: number,
  ): void {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(1, ry / Math.max(1, rx));
    const grad = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
    grad.addColorStop(0, `rgba(0, 0, 0, ${intensity})`);
    grad.addColorStop(0.65, `rgba(0, 0, 0, ${intensity * 0.48})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawGroundRing(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    radius: number,
    color: string,
    time: number,
    rotatingRunes: boolean,
  ): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(sx, sy, radius, radius * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (rotatingRunes) {
      const a = time * 0.0028;
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 4; i++) {
        const start = a + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.ellipse(sx, sy, radius + 4, (radius + 4) * 0.5, 0, start, start + 0.45);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawSpriteFrame(
    ctx: CanvasRenderingContext2D,
    sprite: LoadedSprite,
    frameIndex: number,
    footX: number,
    footY: number,
    facing: number,
    scaleMult: number,
  ): void {
    const cols = Math.max(1, sprite.spec.cols);
    const col = frameIndex % cols;
    const row = Math.floor(frameIndex / cols);
    const dw = sprite.drawW * scaleMult;
    const dh = sprite.drawH * scaleMult;

    ctx.save();
    ctx.translate(footX, footY);
    if (facing < 0) ctx.scale(-1, 1);
    ctx.drawImage(
      sprite.img,
      col * sprite.cellW,
      row * sprite.cellH,
      sprite.cellW,
      sprite.cellH,
      -dw * sprite.spec.anchorX,
      -dh * sprite.spec.anchorY,
      dw,
      dh,
    );
    ctx.restore();
  }

  private drawGroundDrop(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    itemTemplateId: string | 'gold',
    label: string,
    hovered: boolean,
    time: number,
  ): void {
    const pulse = 0.72 + Math.sin(time * 0.007) * 0.28;
    ctx.save();
    this.drawContactShadow(ctx, sx, sy + 2, 13, 6, 0.48);

    // Subtle medieval treasure shimmer
    const g = ctx.createRadialGradient(sx, sy - 2, 1, sx, sy - 2, 16);
    g.addColorStop(0, itemTemplateId === 'gold' ? `rgba(222, 182, 74, ${0.42 * pulse})` : `rgba(116, 174, 224, ${0.42 * pulse})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(sx, sy - 1, 16, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    if (itemTemplateId === 'gold') {
      // Leather gold pouch & glinting coins
      ctx.fillStyle = '#6b4722';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 2, 7, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c8a24a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#e6c25e';
      ctx.beginPath();
      ctx.arc(sx + 5, sy + 1, 2.5, 0, Math.PI * 2);
      ctx.arc(sx - 5, sy + 1, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (itemTemplateId.startsWith('scr_')) {
      ctx.fillStyle = '#d6c08a';
      ctx.fillRect(sx - 7, sy - 6, 14, 9);
      ctx.strokeStyle = '#8a5e24';
      ctx.strokeRect(sx - 7, sy - 6, 14, 9);
    } else if (itemTemplateId.startsWith('pot_')) {
      ctx.fillStyle = itemTemplateId === 'pot_green' ? '#2c9658' : itemTemplateId === 'pot_orange' ? '#c8641c' : '#a82222';
      ctx.beginPath();
      ctx.arc(sx, sy - 3, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c8a256';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      ctx.fillStyle = '#383034';
      ctx.fillRect(sx - 8, sy - 7, 16, 11);
      ctx.strokeStyle = '#d4af52';
      ctx.strokeRect(sx - 8, sy - 7, 16, 11);
    }

    // Dark iron pill label
    ctx.font = 'bold 11px "Noto Serif TC", Georgia, serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(label).width + 10;
    ctx.fillStyle = hovered ? 'rgba(34, 26, 16, 0.92)' : 'rgba(12, 10, 9, 0.82)';
    ctx.fillRect(sx - w / 2, sy - 27, w, 16);
    ctx.strokeStyle = hovered ? '#d4af52' : '#59462a';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx - w / 2, sy - 27, w, 16);
    ctx.fillStyle = hovered ? '#fff4cc' : itemTemplateId === 'gold' ? '#e8c468' : '#a8cce8';
    ctx.fillText(label, sx, sy - 15);
    ctx.restore();
  }

  private drawStunStars(ctx: CanvasRenderingContext2D, sx: number, topY: number, time: number): void {
    const a = time * 0.008;
    ctx.fillStyle = '#e6c86e';
    for (let i = 0; i < 3; i++) {
      const ang = a + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(sx + Math.cos(ang) * 13, topY + Math.sin(ang) * 4.5, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawEntityPlate(
    ctx: CanvasRenderingContext2D,
    sx: number,
    topY: number,
    opts: { name: string; nameColor: string; hpRatio: number; barWidth: number; barColor: string },
  ): void {
    const bw = opts.barWidth;
    ctx.save();
    ctx.fillStyle = 'rgba(10, 8, 7, 0.88)';
    ctx.fillRect(sx - bw / 2 - 1, topY, bw + 2, 6);
    ctx.strokeStyle = 'rgba(120, 96, 56, 0.7)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(sx - bw / 2 - 1, topY, bw + 2, 6);
    ctx.fillStyle = opts.barColor;
    ctx.fillRect(sx - bw / 2, topY + 1, Math.max(0, Math.min(1, opts.hpRatio)) * bw, 4);

    ctx.font = 'bold 11px "Noto Serif TC", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
    ctx.strokeText(opts.name, sx, topY - 4);
    ctx.fillStyle = opts.nameColor;
    ctx.fillText(opts.name, sx, topY - 4);
    ctx.restore();
  }

  private hexToRgba(hex: string, alpha: number): string {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16) || 255;
    const g = parseInt(h.slice(2, 4), 16) || 140;
    const b = parseInt(h.slice(4, 6), 16) || 40;
    return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
  }

  private renderMinimap(time: number): void {
    const mctx = this.minimapCtx;
    const mw = this.minimapCanvas.width;
    const mh = this.minimapCanvas.height;
    const scaleX = mw / this.map.width;
    const scaleY = mh / this.map.height;

    mctx.fillStyle = '#141913';
    mctx.fillRect(0, 0, mw, mh);

    // Safe Zone village
    mctx.fillStyle = '#3d3934';
    mctx.fillRect(
      SAFE_ZONE.minX * scaleX,
      SAFE_ZONE.minY * scaleY,
      (SAFE_ZONE.maxX - SAFE_ZONE.minX + 1) * scaleX,
      (SAFE_ZONE.maxY - SAFE_ZONE.minY + 1) * scaleY,
    );
    mctx.strokeStyle = '#9c7c42';
    mctx.lineWidth = 1;
    mctx.strokeRect(
      SAFE_ZONE.minX * scaleX,
      SAFE_ZONE.minY * scaleY,
      (SAFE_ZONE.maxX - SAFE_ZONE.minX + 1) * scaleX,
      (SAFE_ZONE.maxY - SAFE_ZONE.minY + 1) * scaleY,
    );

    // Boss Ruin Plaza
    mctx.fillStyle = 'rgba(138, 28, 22, 0.36)';
    mctx.fillRect(40 * scaleX, 40 * scaleY, 15 * scaleX, 15 * scaleY);

    // NPCs
    mctx.fillStyle = '#e2be68';
    for (const npc of this.npcs) {
      mctx.fillRect(npc.x * scaleX - 1.5, npc.y * scaleY - 1.5, 3, 3);
    }

    // Monsters & Boss
    for (const mob of this.monsters) {
      if (mob.isDead) continue;
      if (mob.isBoss) {
        const r = 3 + Math.sin(time * 0.008) * 1.1;
        mctx.fillStyle = '#dc2626';
        mctx.beginPath();
        mctx.arc(mob.x * scaleX, mob.y * scaleY, r, 0, Math.PI * 2);
        mctx.fill();
      } else {
        mctx.fillStyle = '#c26b2a';
        mctx.fillRect(mob.x * scaleX - 1, mob.y * scaleY - 1, 2, 2);
      }
    }

    // Players
    for (const plr of this.players) {
      const isSelf = this.self?.id === plr.id;
      mctx.fillStyle = isSelf ? '#68d388' : '#6ea8ec';
      mctx.beginPath();
      mctx.arc(plr.x * scaleX, plr.y * scaleY, isSelf ? 3 : 2, 0, Math.PI * 2);
      mctx.fill();
    }
  }
}
