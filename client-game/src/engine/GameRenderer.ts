import {
  getAlignmentColor,
  getTileCached,
  isInSafeZone,
  MAP_HEIGHT,
  MAP_WIDTH,
  SAFE_ZONE,
  WORLD_BORDER_MARGIN,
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
import { worldPropStreamer } from './WorldProps.js';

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

const HERO_BASE_HEIGHT = 84; // Baseline sprite height in logical world units

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private minimapCanvas: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;

  private terrainBaker = new TerrainBaker();
  private vfx = new VfxManager();

  private viewW = 1280;
  private viewH = 720;
  private zoom = 1.25;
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
  private entityHitUntil = new Map<string, number>();
  private entityDirState = new Map<string, { x: number; y: number; dir: number }>();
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

    // Classic Lineage 1 close-up camera: hero occupies ~1/8.5 (between 1/9 and 1/8) of viewport height
    this.zoom = Math.max(1.08, Math.min(1.85, this.viewH / (8.5 * HERO_BASE_HEIGHT)));
  }

  /**
   * Convert isometric world delta (dx, dy) to Flare 8-direction row index:
   * 0=W, 1=NW, 2=N, 3=NE, 4=E, 5=SE, 6=S, 7=SW
   */
  private worldDeltaToDir8(dx: number, dy: number): number {
    const dsx = dx - dy;
    const dsy = (dx + dy) * 0.5;
    const angle = Math.atan2(dsy, dsx);
    return ((Math.round((angle + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8;
  }

  private resolveEntityDir8(key: string, x: number, y: number, fallbackFacing: number): number {
    const prev = this.entityDirState.get(key);
    if (!prev) {
      const dir = fallbackFacing >= 0 ? 5 : 7; // Default heroic SE (5) or SW (7)
      this.entityDirState.set(key, { x, y, dir });
      return dir;
    }
    const dx = x - prev.x;
    const dy = y - prev.y;
    if (Math.hypot(dx, dy) > 0.015) {
      const dir = this.worldDeltaToDir8(dx, dy);
      prev.x = x;
      prev.y = y;
      prev.dir = dir;
      return dir;
    }
    return prev.dir;
  }

  setState(params: {
    self?: PlayerPrivateState;
    players?: PlayerPublicState[];
    monsters?: MonsterState[];
    npcs?: NpcDef[];
    groundItems?: GroundItemState[];
  }): void {
    if (params.self) this.self = params.self;
    if (params.players) {
      this.players = params.players;
      for (const p of params.players) {
        this.resolveEntityDir8(`plr:${p.id}`, p.x, p.y, p.facing);
      }
    }
    if (params.monsters) {
      this.monsters = params.monsters;
      for (const m of params.monsters) {
        this.resolveEntityDir8(`mob:${m.id}`, m.x, m.y, m.facing);
      }
    }
    if (params.npcs) this.npcs = params.npcs;
    if (params.groundItems) this.groundItems = params.groundItems;
  }

  pushCombatEvent(evt: CombatEvent): void {
    this.vfx.pushCombatEvent(evt);
    if (evt.damage && evt.targetId) {
      const k = evt.targetType === 'monster' ? `mob:${evt.targetId}` : `plr:${evt.targetId}`;
      this.entityHitUntil.set(k, Date.now() + 220);
    }
    // Snap attacker facing toward target in 8 directions on combat swing/cast
    if (evt.attackerId && evt.fromX !== undefined && evt.fromY !== undefined) {
      const ak = evt.attackerType === 'monster' ? `mob:${evt.attackerId}` : `plr:${evt.attackerId}`;
      const dx = evt.x - evt.fromX;
      const dy = evt.y - evt.fromY;
      if (Math.hypot(dx, dy) > 0.05) {
        const dir = this.worldDeltaToDir8(dx, dy);
        this.entityDirState.set(ak, { x: evt.fromX, y: evt.fromY, dir });
      }
    }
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

  /**
   * Convert viewport pixel coordinates to world-screen coordinates accounting for close-up zoom.
   */
  private viewportToWorldScreen(mx: number, my: number): { sx: number; sy: number } {
    return {
      sx: (mx - this.viewW / 2) / this.zoom + this.camX,
      sy: (my - this.viewH / 2) / this.zoom + this.camY,
    };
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

    const ws = this.viewportToWorldScreen(mx, my);
    const { wx, wy } = screenToWorld(ws.sx, ws.sy - TILE_HEIGHT / 2);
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

  /**
   * Strict camera bounds clamp inside the 20,000 x 20,000 playable interior so
   * ZERO black void edges can ever appear at any viewport resolution.
   */
  private clampCameraToWorld(targetSx: number, targetSy: number): { sx: number; sy: number } {
    const halfViewW = this.viewW / (2 * this.zoom);
    const halfViewH = this.viewH / (2 * this.zoom);
    // Keep all 4 viewport corners strictly inside [0..MAP_WIDTH-1, 0..MAP_HEIGHT-1]
    const padTiles = Math.ceil(Math.max(halfViewW / 32, halfViewH / 16)) + 6;
    const minCoord = Math.min(WORLD_BORDER_MARGIN + padTiles, MAP_WIDTH / 2 - 10);
    const maxCoord = Math.max(MAP_WIDTH - WORLD_BORDER_MARGIN - padTiles, MAP_WIDTH / 2 + 10);

    const wPos = screenToWorld(targetSx, targetSy);
    const clampedWx = Math.max(minCoord, Math.min(maxCoord, wPos.wx));
    const clampedWy = Math.max(minCoord, Math.min(maxCoord, wPos.wy));
    return worldToScreen(clampedWx, clampedWy);
  }

  private renderFrame(time: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#0c0d0b';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    const selfPublic = this.self ? this.players.find((p) => p.id === this.self!.id) : null;
    const focusX = selfPublic?.x ?? this.self?.x ?? SAFE_ZONE.spawnX;
    const focusY = selfPublic?.y ?? this.self?.y ?? SAFE_ZONE.spawnY;
    const rawCam = worldToScreen(focusX, focusY);
    const targetCam = this.clampCameraToWorld(rawCam.sx, rawCam.sy);

    if (!this.camInitialized || Math.hypot(targetCam.sx - this.camX, targetCam.sy - this.camY) > 1200) {
      // Snap instantly on first frame or teleport
      this.camX = targetCam.sx;
      this.camY = targetCam.sy;
      this.camInitialized = true;
    } else {
      this.camX += (targetCam.sx - this.camX) * 0.18;
      this.camY += (targetCam.sy - this.camY) * 0.18;
    }

    const z = this.zoom;
    const halfW = this.viewW / (2 * z);
    const halfH = this.viewH / (2 * z);
    // Snap world-space camera offset to integer subpixel grid to eliminate shimmer & seams
    const camXSnap = Math.round(this.camX * z) / z;
    const camYSnap = Math.round(this.camY * z) / z;

    const minSX = camXSnap - halfW - 64;
    const maxSX = camXSnap + halfW + 64;
    const minSY = camYSnap - halfH - 64;
    const maxSY = camYSnap + halfH + 64;

    const now = Date.now();
    this.hitboxes = [];

    // Helper: convert world-screen point to viewport pixel coordinates (for hitboxes & HUD alignment)
    const toViewportX = (wsx: number) => (wsx - camXSnap) * z + this.viewW / 2;
    const toViewportY = (wsy: number) => (wsy - camYSnap) * z + this.viewH / 2;

    // Enter zoomed camera transform for world terrain, props, sprites & VFX
    ctx.save();
    ctx.translate(this.viewW / 2, this.viewH / 2);
    ctx.scale(z, z);
    ctx.translate(-camXSnap, -camYSnap);

    // 1. Draw Seamless On-Demand Baked Terrain Chunks (2px bleed overlap + async fallback backdrop -> ZERO frame freeze!)
    if (this.terrainBaker.isReady()) {
      this.terrainBaker.drawFallbackBackdrop(
        ctx,
        minSX,
        minSY,
        maxSX - minSX,
        maxSY - minSY,
        isInSafeZone(focusX, focusY),
      );
      const visibleChunks = this.terrainBaker.getVisibleChunks(minSX, maxSX, minSY, maxSY);
      for (const chunk of visibleChunks) {
        const dx = Math.floor(chunk.x) - chunk.bleed;
        const dy = Math.floor(chunk.y) - chunk.bleed;
        ctx.drawImage(chunk.canvas, dx, dy);
      }
    } else {
      ctx.restore();
      ctx.fillStyle = '#141712';
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.font = 'bold 14px "Noto Serif TC", Georgia, serif';
      ctx.fillStyle = '#c8a862';
      ctx.textAlign = 'center';
      ctx.fillText('正在載入亞丁大陸暗黑材質資源...', this.viewW / 2, this.viewH / 2);
      return;
    }

    // 2. Floor Click Contracting Pale-Gold Ripple
    if (this.moveMarker && this.moveMarker.until > now) {
      const mpos = worldToScreen(this.moveMarker.wx, this.moveMarker.wy);
      const msx = mpos.sx;
      const msy = mpos.sy + TILE_HEIGHT / 2;
      const p = (now - this.moveMarker.startedAt) / (this.moveMarker.until - this.moveMarker.startedAt);
      const alpha = Math.max(0, 1 - p);
      const rOuter = Math.max(4, 24 * (1 - p * 0.65));
      const rInner = Math.max(2, 13 * (1 - p * 0.55));

      ctx.save();
      ctx.strokeStyle = `rgba(222, 190, 114, ${alpha * 0.9})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(msx, msy, rOuter, rOuter * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(246, 224, 158, ${alpha * 0.65})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(msx, msy, rInner, rInner * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Compute visible tile bounds for streaming WorldProps
    const c1 = screenToWorld(minSX - 220, minSY - 220);
    const c2 = screenToWorld(maxSX + 220, minSY - 220);
    const c3 = screenToWorld(minSX - 220, maxSY + 260);
    const c4 = screenToWorld(maxSX + 220, maxSY + 260);
    const minTx = Math.max(0, Math.floor(Math.min(c1.wx, c2.wx, c3.wx, c4.wx)));
    const maxTx = Math.min(MAP_WIDTH - 1, Math.ceil(Math.max(c1.wx, c2.wx, c3.wx, c4.wx)));
    const minTy = Math.max(0, Math.floor(Math.min(c1.wy, c2.wy, c3.wy, c4.wy)));
    const maxTy = Math.min(MAP_HEIGHT - 1, Math.ceil(Math.max(c1.wy, c2.wy, c3.wy, c4.wy)));

    const selfScreenPos = worldToScreen(focusX, focusY);
    const selfSx = selfScreenPos.sx;
    const selfSy = selfScreenPos.sy + TILE_HEIGHT / 2;
    const selfDepth = focusX + focusY;

    // 3. Collect Depth-Sorted Drawables
    const drawables: Array<{ depth: number; draw: () => void }> = [];
    const lightSources: Array<{ sx: number; sy: number; color: string; radius: number; alpha: number }> = [];

    // 3a. Streaming Architectural & Biome Props (with Occlusion Fade)
    const visibleProps = worldPropStreamer.getPropsInTileBounds(minTx, maxTx, minTy, maxTy);
    for (const wp of visibleProps) {
      const loaded = assets.getProp(wp.propKey);
      if (!loaded) continue;

      const pos = worldToScreen(wp.x, wp.y);
      const sx = pos.sx;
      const sy = pos.sy + TILE_HEIGHT / 2;
      const scale = wp.scaleMult ?? 1;
      const dw = loaded.drawW * scale;
      const dh = loaded.drawH * scale;
      const drawX = sx - dw * loaded.spec.anchorX;
      const drawY = sy - dh * loaded.spec.anchorY;

      if (drawX + dw < minSX - 80 || drawX > maxSX + 80 || drawY + dh < minSY - 80 || drawY > maxSY + 80) {
        continue;
      }

      const depth = wp.x + wp.y;

      // Dynamic firelight for braziers, campfires & blacksmith forge
      if (loaded.spec.light || wp.propKey === 'campfire') {
        const flicker = 0.86 + Math.sin(time * 0.0085 + wp.x * 2.1 + wp.y) * 0.14;
        const baseRadius = loaded.spec.light?.radius ?? 145;
        const baseIntensity = loaded.spec.light?.intensity ?? 0.44;
        lightSources.push({
          sx,
          sy: sy - dh * 0.44,
          color: loaded.spec.light?.color ?? '#ff8828',
          radius: baseRadius * scale * flicker,
          alpha: baseIntensity * flicker,
        });
      } else if (wp.propKey === 'blacksmith_shop') {
        const flicker = 0.88 + Math.sin(time * 0.007 + 1.3) * 0.12;
        lightSources.push({
          sx: sx - dw * 0.06,
          sy: sy - dh * 0.28,
          color: '#ff7b24',
          radius: 140 * flicker,
          alpha: 0.36 * flicker,
        });
      }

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
          this.drawContactShadow(ctx, sx, sy + 2, dw * 0.34, Math.min(28, dw * 0.15), occluded ? 0.2 : 0.46);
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
      const sx = pos.sx;
      const sy = pos.sy + TILE_HEIGHT / 2;
      if (sx < minSX - 60 || sx > maxSX + 60 || sy < minSY - 60 || sy > maxSY + 60) continue;

      const label =
        gi.itemTemplateId === 'gold'
          ? `${gi.quantity.toLocaleString()} 金幣`
          : `${gi.enchantLevel > 0 ? `+${gi.enchantLevel} ` : ''}${gi.name}${gi.quantity > 1 ? ` x${gi.quantity}` : ''}`;
      const hovered = this.hoveredKey === `gi:${gi.id}`;
      const depth = gi.x + gi.y - 0.15;

      const vx = toViewportX(sx);
      const vy = toViewportY(sy);
      this.hitboxes.push({
        priority: 2,
        minX: vx - 28 * z,
        maxX: vx + 28 * z,
        minY: vy - 26 * z,
        maxY: vy + 18 * z,
        depth,
        result: { type: 'ground_item', item: gi },
      });

      drawables.push({
        depth,
        draw: () => this.drawGroundDrop(ctx, sx, sy, gi.itemTemplateId, label, hovered, time),
      });
    }

    // 3c. Village NPCs (Pandora, Gunther, Teleporter Hilde — true 8-direction Flare NPCs!)
    for (const npc of this.npcs) {
      const pos = worldToScreen(npc.x, npc.y);
      const sx = pos.sx;
      const sy = pos.sy + TILE_HEIGHT / 2;
      if (sx < minSX - 90 || sx > maxSX + 90 || sy < minSY - 90 || sy > maxSY + 90) continue;

      const hovered = this.hoveredKey === `npc:${npc.id}`;
      const spriteKey =
        npc.role === 'general_store'
          ? 'npc_pandora'
          : npc.role === 'teleporter'
            ? 'npc_hilde'
            : 'npc_gunther';
      const npcDir = npc.role === 'general_store' ? 5 : npc.role === 'teleporter' ? 6 : 7;
      const sprite = assets.getSprite(spriteKey);
      const depth = npc.x + npc.y;

      const vx = toViewportX(sx);
      const vy = toViewportY(sy);
      this.hitboxes.push({
        priority: 5,
        minX: vx - 30 * z,
        maxX: vx + 30 * z,
        minY: vy - 82 * z,
        maxY: vy + 14 * z,
        depth,
        result: { type: 'npc', npc },
      });

      if (npc.role === 'general_store') {
        lightSources.push({ sx: sx - 10, sy: sy - 26, color: '#ffb84d', radius: 75, alpha: 0.26 });
      } else if (npc.role === 'teleporter') {
        const pulse = 0.85 + Math.sin(time * 0.005) * 0.15;
        lightSources.push({ sx, sy: sy - 24, color: '#6ea8fe', radius: 98 * pulse, alpha: 0.36 * pulse });
      }

      drawables.push({
        depth,
        draw: () => {
          if (npc.role === 'teleporter') {
            this.drawGroundRing(ctx, sx, sy + 2, 24, 'rgba(116, 174, 242, 0.72)', time * 0.7, true);
          } else if (hovered) {
            this.drawGroundRing(ctx, sx, sy + 2, 23, 'rgba(218, 178, 86, 0.85)', time, true);
          }
          this.drawContactShadow(ctx, sx, sy + 2, 21, 9.5, 0.56);
          if (sprite) {
            const idleIdx = this.pickAnimFrame(sprite.frames.idle, time, 420);
            this.drawSpriteFrame(ctx, sprite, idleIdx, npcDir, sx, sy, 1, 1);
          }
          ctx.save();
          ctx.font = 'bold 11px "Noto Serif TC", Georgia, serif';
          ctx.textAlign = 'center';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(0,0,0,0.92)';
          const tag = `[${npc.title}] ${npc.name}`;
          ctx.strokeText(tag, sx, sy - 80);
          ctx.fillStyle = hovered ? '#fff3c4' : npc.role === 'teleporter' ? '#93c5fd' : '#e2be68';
          ctx.fillText(tag, sx, sy - 80);
          ctx.restore();
        },
      });
    }

    // 3d. Monsters & Death Knight Boss (8-direction 12-frame pre-rendered Flare creatures)
    for (const mob of this.monsters) {
      if (mob.isDead) continue;
      const pos = worldToScreen(mob.x, mob.y);
      const sx = pos.sx;
      const sy = pos.sy + TILE_HEIGHT / 2;
      if (sx < minSX - 130 || sx > maxSX + 130 || sy < minSY - 130 || sy > maxSY + 130) continue;

      const key = `mob:${mob.id}`;
      const hovered = this.hoveredKey === key;
      const locked = this.lockedTargetKey === key;
      const isBoss = mob.isBoss;
      const sprite = assets.getSprite(MONSTER_SPRITE_KEY[mob.kind]);
      const depth = mob.x + mob.y;
      const hitUntil = this.entityHitUntil.get(key) ?? 0;
      const isHit = hitUntil > now;
      const dir8 = this.entityDirState.get(key)?.dir ?? (mob.facing >= 0 ? 5 : 7);

      const vx = toViewportX(sx);
      const vy = toViewportY(sy);
      this.hitboxes.push({
        priority: 4,
        minX: vx - (isBoss ? 52 : 32) * z,
        maxX: vx + (isBoss ? 52 : 32) * z,
        minY: vy - (isBoss ? 136 : 82) * z,
        maxY: vy + 16 * z,
        depth,
        result: { type: 'monster', monster: mob },
      });

      if (isBoss) {
        const pulse = 0.85 + Math.sin(time * 0.0065) * 0.15;
        lightSources.push({
          sx,
          sy: sy - 46,
          color: '#e0341c',
          radius: 190 * pulse,
          alpha: 0.48 * pulse,
        });
      }

      drawables.push({
        depth,
        draw: () => {
          if (locked || hovered) {
            this.drawGroundRing(
              ctx,
              sx,
              sy + 3,
              isBoss ? 40 : 24,
              locked ? 'rgba(214, 38, 32, 0.94)' : 'rgba(186, 62, 46, 0.68)',
              time,
              true,
            );
          } else if (isBoss) {
            this.drawGroundRing(ctx, sx, sy + 4, 36, 'rgba(168, 28, 22, 0.66)', time * 0.7, true);
          }

          this.drawContactShadow(ctx, sx, sy + 3, isBoss ? 38 : mob.kind === 'slime' ? 20 : 23, isBoss ? 17 : 10, 0.62);

          if (sprite) {
            const isMoving = Boolean(mob.targetPlayerId) && !mob.isAttacking;
            let frame: number;
            if (isHit) {
              frame = this.pickAnimFrame(sprite.frames.hit, time, 110);
            } else if (mob.isAttacking) {
              frame = this.pickAnimFrame(sprite.frames.attack, time, 92);
            } else if (isMoving) {
              frame = this.pickAnimFrame(sprite.frames.walk, time, 125);
            } else {
              frame = this.pickAnimFrame(sprite.frames.idle, time, 460);
            }
            const shakeX = isHit ? Math.sin(time * 0.09) * 3.0 : 0;
            this.drawSpriteFrame(ctx, sprite, frame, dir8, sx + shakeX, sy, mob.facing, 1);
          }

          if (mob.stunUntil > now) {
            this.drawStunStars(ctx, sx, sy - (isBoss ? 132 : 78), time);
          }

          this.drawEntityPlate(ctx, sx, sy - (isBoss ? 138 : mob.kind === 'slime' ? 56 : 84), {
            name: isBoss ? `[首領] ${mob.name} Lv.${mob.level}` : `${mob.name} Lv.${mob.level}`,
            nameColor: isBoss ? '#f59892' : '#d6b48c',
            hpRatio: mob.hp / Math.max(1, mob.maxHp),
            barWidth: isBoss ? 86 : 44,
            barColor: isBoss ? '#b91c1c' : '#b45309',
          });
        },
      });
    }

    // 3e. Players (8-direction 12-frame Flare heroes — ZERO yellow oval ring, pure Contact Shadow!)
    for (const plr of this.players) {
      const pos = worldToScreen(plr.x, plr.y);
      const sx = pos.sx;
      const sy = pos.sy + TILE_HEIGHT / 2;
      if (sx < minSX - 95 || sx > maxSX + 95 || sy < minSY - 95 || sy > maxSY + 95) continue;

      const isSelf = this.self?.id === plr.id;
      const key = `plr:${plr.id}`;
      const hovered = this.hoveredKey === key;
      const locked = this.lockedTargetKey === key;
      const sprite = assets.getSprite(CLASS_SPRITE_KEY[plr.classType]);
      const depth = plr.x + plr.y + 0.05;
      const hitUntil = this.entityHitUntil.get(key) ?? 0;
      const isHit = hitUntil > now;
      const dir8 = this.entityDirState.get(key)?.dir ?? (plr.facing >= 0 ? 5 : 7);

      if (!isSelf) {
        const vx = toViewportX(sx);
        const vy = toViewportY(sy);
        this.hitboxes.push({
          priority: 3,
          minX: vx - 28 * z,
          maxX: vx + 28 * z,
          minY: vy - 84 * z,
          maxY: vy + 16 * z,
          depth,
          result: { type: 'player', player: plr },
        });
      }

      if (plr.weaponEnchant >= 7) {
        lightSources.push({
          sx: sx + plr.facing * 12,
          sy: sy - 34,
          color: '#e6b24c',
          radius: 76,
          alpha: 0.25,
        });
      }

      drawables.push({
        depth,
        draw: () => {
          ctx.save();

          if (locked || hovered) {
            this.drawGroundRing(ctx, sx, sy + 3, 24, 'rgba(214, 38, 32, 0.9)', time, true);
          }

          if (plr.buffs.hasteUntil > now || plr.buffs.atkUpUntil > now) {
            ctx.save();
            ctx.translate(sx, sy + 3);
            ctx.scale(1, 0.45);
            const auraColor = plr.buffs.atkUpUntil > now ? 'rgba(218, 172, 68, 0.22)' : 'rgba(78, 176, 126, 0.22)';
            const ag = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
            ag.addColorStop(0, auraColor);
            ag.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = ag;
            ctx.beginPath();
            ctx.arc(0, 0, 26, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          if (plr.buffs.defUpUntil > now) {
            ctx.strokeStyle = 'rgba(104, 164, 224, 0.32)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(sx, sy - 34, 28, 0, Math.PI * 2);
            ctx.stroke();
          }

          this.drawContactShadow(ctx, sx, sy + 3, 22, 9.5, plr.isDead ? 0.35 : 0.6);

          if (sprite) {
            let frame: number;
            if (plr.isDead) {
              frame = this.pickAnimFrame(sprite.frames.death, time, 400);
            } else if (isHit) {
              frame = this.pickAnimFrame(sprite.frames.hit, time, 110);
            } else if (plr.isAttacking) {
              frame = this.pickAnimFrame(sprite.frames.attack, time, 88);
            } else if (plr.isMoving) {
              frame = this.pickAnimFrame(sprite.frames.walk, time, 115);
            } else {
              frame = this.pickAnimFrame(sprite.frames.idle, time, 480);
            }

            const shakeX = isHit && !plr.isDead ? Math.sin(time * 0.09) * 3.0 : 0;
            this.drawSpriteFrame(ctx, sprite, frame, dir8, sx + shakeX, sy, plr.facing, 1);
          }

          if (plr.buffs.stunUntil > now) {
            this.drawStunStars(ctx, sx, sy - 80, time);
          }

          const nameColor = getAlignmentColor(plr.alignment, plr.buffs.purpleUntil, now);
          const enchBadge = plr.weaponEnchant >= 7 ? ` [+${plr.weaponEnchant}]` : '';
          this.drawEntityPlate(ctx, sx, sy - 86, {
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

    // 4. Realistic Dark-Fantasy VFX & Floating Numbers (in zoomed world-screen space)
    for (const sl of this.vfx.getDynamicLights(now)) {
      const sp = worldToScreen(sl.x, sl.y);
      lightSources.push({
        sx: sp.sx,
        sy: sp.sy,
        color: sl.color,
        radius: sl.radius,
        alpha: sl.alpha,
      });
    }
    this.vfx.render(ctx, 0, 0, 0, 0, now);

    // 5. Additive Dynamic Lighting Layer ('lighter' composite mode)
    if (lightSources.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const ls of lightSources) {
        if (ls.sx + ls.radius < minSX || ls.sx - ls.radius > maxSX || ls.sy + ls.radius < minSY || ls.sy - ls.radius > maxSY) {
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

    // Exit zoomed camera transform
    ctx.restore();

    // 6. Subtle Grimdark Screen Vignette (in viewport space)
    const vig = ctx.createRadialGradient(
      this.viewW / 2,
      this.viewH / 2,
      Math.min(this.viewW, this.viewH) * 0.36,
      this.viewW / 2,
      this.viewH / 2,
      Math.max(this.viewW, this.viewH) * 0.74,
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(5, 4, 4, 0.54)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // 7. Local Streaming Radar Minimap (100 x 100 tiles centered on player)
    this.renderMinimap(time, focusX, focusY);
  }

  private pickAnimFrame(frames: number[], time: number, frameMs: number): number {
    if (frames.length <= 1) return frames[0] ?? 0;
    return frames[Math.floor(time / frameMs) % frames.length];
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
    const grad = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
    grad.addColorStop(0, `rgba(0, 0, 0, ${intensity})`);
    grad.addColorStop(0.62, `rgba(0, 0, 0, ${intensity * 0.46})`);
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
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(sx, sy, radius, radius * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (rotatingRunes) {
      const a = time * 0.0028;
      ctx.lineWidth = 2.0;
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
    frameCol: number,
    dirRow: number,
    footX: number,
    footY: number,
    fallbackFacing: number,
    scaleMult: number,
  ): void {
    const cols = Math.max(1, sprite.spec.cols);
    const rows = Math.max(1, sprite.spec.rows);
    const col = frameCol % cols;
    const is8Dir = rows >= 8;
    const row = is8Dir ? ((dirRow % 8) + 8) % 8 : Math.floor(frameCol / cols) % rows;
    const dw = sprite.drawW * scaleMult;
    const dh = sprite.drawH * scaleMult;

    ctx.save();
    ctx.translate(footX, footY);
    if (!is8Dir && fallbackFacing < 0) ctx.scale(-1, 1);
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

    const g = ctx.createRadialGradient(sx, sy - 2, 1, sx, sy - 2, 16);
    g.addColorStop(0, itemTemplateId === 'gold' ? `rgba(222, 182, 74, ${0.42 * pulse})` : `rgba(116, 174, 224, ${0.42 * pulse})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(sx, sy - 1, 16, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    if (itemTemplateId === 'gold') {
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

    ctx.font = 'bold 10px "Noto Serif TC", Georgia, serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(label).width + 10;
    ctx.fillStyle = hovered ? 'rgba(34, 26, 16, 0.94)' : 'rgba(12, 10, 9, 0.84)';
    ctx.fillRect(sx - w / 2, sy - 26, w, 15);
    ctx.strokeStyle = hovered ? '#d4af52' : '#59462a';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx - w / 2, sy - 26, w, 15);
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
    ctx.strokeStyle = 'rgba(120, 96, 56, 0.72)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(sx - bw / 2 - 1, topY, bw + 2, 6);
    ctx.fillStyle = opts.barColor;
    ctx.fillRect(sx - bw / 2, topY + 1, Math.max(0, Math.min(1, opts.hpRatio)) * bw, 4);

    ctx.font = 'bold 10.5px "Noto Serif TC", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.94)';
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

  /**
   * Renders a crisp 100×100 tile local radar centered on the player so navigation in the
   * 20,000 × 20,000 world is always sharp and informative.
   */
  private renderMinimap(time: number, focusX: number, focusY: number): void {
    const mctx = this.minimapCtx;
    const mw = this.minimapCanvas.width;
    const mh = this.minimapCanvas.height;
    const radarSpan = 96; // 96x96 tile radar window
    const halfSpan = radarSpan / 2;
    const startX = Math.floor(focusX - halfSpan);
    const startY = Math.floor(focusY - halfSpan);
    const step = 2; // sample every 2 tiles -> 48x48 pixels, ultra fast (<0.3ms)
    const cellW = (mw / radarSpan) * step;
    const cellH = (mh / radarSpan) * step;

    mctx.fillStyle = '#0e110d';
    mctx.fillRect(0, 0, mw, mh);

    for (let dy = 0; dy < radarSpan; dy += step) {
      const ty = startY + dy;
      for (let dx = 0; dx < radarSpan; dx += step) {
        const tx = startX + dx;
        const t = getTileCached(tx, ty);
        let col = '#1d281a';
        if (t === 'stone_safe') col = '#4a4339';
        else if (t === 'bridge') col = '#87765c';
        else if (t === 'dirt') col = '#4a3a28';
        else if (t === 'water') col = '#152b3b';
        else if (t === 'wall') col = '#7a684a';
        else if (t === 'mountain') col = '#2a2a2e';
        else if (t === 'tree') col = '#142112';
        else if (t === 'ruin') col = '#665b52';
        else if (t === 'scorched') col = '#2d1a16';
        else if (t === 'graveyard') col = '#293036';
        else if (t === 'grass_dark') col = '#182216';
        mctx.fillStyle = col;
        mctx.fillRect((dx / radarSpan) * mw, (dy / radarSpan) * mh, Math.ceil(cellW), Math.ceil(cellH));
      }
    }

    const toMini = (wx: number, wy: number) => ({
      mx: ((wx - startX) / radarSpan) * mw,
      my: ((wy - startY) / radarSpan) * mh,
    });

    // Safe Zone border highlight if in radar range
    if (
      SAFE_ZONE.maxX >= startX &&
      SAFE_ZONE.minX <= startX + radarSpan &&
      SAFE_ZONE.maxY >= startY &&
      SAFE_ZONE.minY <= startY + radarSpan
    ) {
      const tl = toMini(SAFE_ZONE.minX, SAFE_ZONE.minY);
      const br = toMini(SAFE_ZONE.maxX + 1, SAFE_ZONE.maxY + 1);
      mctx.strokeStyle = 'rgba(204, 166, 92, 0.8)';
      mctx.lineWidth = 1;
      mctx.strokeRect(tl.mx, tl.my, br.mx - tl.mx, br.my - tl.my);
    }

    // NPCs
    for (const npc of this.npcs) {
      const p = toMini(npc.x, npc.y);
      if (p.mx < 0 || p.mx > mw || p.my < 0 || p.my > mh) continue;
      mctx.fillStyle = npc.role === 'teleporter' ? '#60a5fa' : '#e2be68';
      mctx.fillRect(p.mx - 2, p.my - 2, 4, 4);
    }

    // Monsters & Boss
    for (const mob of this.monsters) {
      if (mob.isDead) continue;
      const p = toMini(mob.x, mob.y);
      if (p.mx < 0 || p.mx > mw || p.my < 0 || p.my > mh) continue;
      if (mob.isBoss) {
        const r = 3.2 + Math.sin(time * 0.008) * 1.1;
        mctx.fillStyle = '#dc2626';
        mctx.beginPath();
        mctx.arc(p.mx, p.my, r, 0, Math.PI * 2);
        mctx.fill();
      } else {
        mctx.fillStyle = '#c26b2a';
        mctx.fillRect(p.mx - 1.5, p.my - 1.5, 3, 3);
      }
    }

    // Players
    for (const plr of this.players) {
      const p = toMini(plr.x, plr.y);
      if (p.mx < 0 || p.mx > mw || p.my < 0 || p.my > mh) continue;
      const isSelf = this.self?.id === plr.id;
      mctx.fillStyle = isSelf ? '#52d67c' : '#6ea8ec';
      mctx.beginPath();
      mctx.arc(p.mx, p.my, isSelf ? 3.2 : 2.2, 0, Math.PI * 2);
      mctx.fill();
    }

    // Subtle compass border text
    mctx.font = 'bold 9px "Noto Serif TC", Georgia, serif';
    mctx.fillStyle = 'rgba(218, 186, 118, 0.85)';
    mctx.textAlign = 'left';
    mctx.fillText(isInSafeZone(focusX, focusY) ? '安全區' : '荒野', 5, 11);
  }
}
