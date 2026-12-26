import {
  getAlignmentColor,
  getWorldMap,
  SAFE_ZONE,
  type CombatEvent,
  type GroundItemState,
  type MonsterState,
  type NpcDef,
  type PlayerPrivateState,
  type PlayerPublicState,
} from '@lineage/shared';
import { screenToWorld, TILE_HEIGHT, TILE_WIDTH, worldToScreen } from './IsoMath.js';
import { SpriteAtlas } from './SpriteAtlas.js';
import { VfxManager } from './VfxManager.js';

export type ClickResult =
  | { type: 'npc'; npc: NpcDef }
  | { type: 'monster'; monster: MonsterState }
  | { type: 'player'; player: PlayerPublicState }
  | { type: 'ground_item'; item: GroundItemState }
  | { type: 'floor'; wx: number; wy: number };

interface EntityHitbox {
  priority: number; // higher wins
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  depth: number;
  result: ClickResult;
}

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private minimapCanvas: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;

  private atlas = new SpriteAtlas();
  private vfx = new VfxManager();
  private map = getWorldMap();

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
  private moveMarker: { wx: number; wy: number; until: number } | null = null;
  private rafId = 0;

  constructor(canvas: HTMLCanvasElement, minimapCanvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas.getContext('2d')!;
    this.resize();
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
    this.moveMarker = { wx, wy, until: Date.now() + 900 };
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

  // Hit test using exact CSS pixel coords relative to canvas rect (DPR safe!)
  hitTest(clientX: number, clientY: number): ClickResult {
    const rect = this.canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;

    // Priority: NPC (4) / Monster (3) / Player (2) / GroundItem (1) > Floor
    let best: EntityHitbox | null = null;
    for (const hb of this.hitboxes) {
      if (mx >= hb.minX && mx <= hb.maxX && my >= hb.minY && my <= hb.maxY) {
        if (!best || hb.priority > best.priority || (hb.priority === best.priority && hb.depth > best.depth)) {
          best = hb;
        }
      }
    }
    if (best) return best.result;

    // Fallback: Floor tile projection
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
    ctx.fillStyle = '#090a08';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Track local player smoothly
    const selfPublic = this.self ? this.players.find((p) => p.id === this.self!.id) : null;
    const focusX = selfPublic?.x ?? this.self?.x ?? SAFE_ZONE.spawnX;
    const focusY = selfPublic?.y ?? this.self?.y ?? SAFE_ZONE.spawnY;
    const targetCam = worldToScreen(focusX, focusY);
    if (!this.camInitialized) {
      this.camX = targetCam.sx;
      this.camY = targetCam.sy;
      this.camInitialized = true;
    } else {
      this.camX += (targetCam.sx - this.camX) * 0.18;
      this.camY += (targetCam.sy - this.camY) * 0.18;
    }

    const ox = this.viewW / 2 - this.camX;
    const oy = this.viewH / 2 - this.camY;
    const now = Date.now();

    // 1. Draw visible terrain tiles + collect static 2.5D props (walls, trees, ruins, fountain)
    const drawables: Array<{ depth: number; draw: () => void }> = [];
    this.hitboxes = [];

    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        const pos = worldToScreen(x, y);
        const sx = pos.sx + ox;
        const sy = pos.sy + oy;

        // Viewport culling
        if (sx < -TILE_WIDTH || sx > this.viewW + TILE_WIDTH || sy < -TILE_HEIGHT * 2 || sy > this.viewH + TILE_HEIGHT * 2) {
          continue;
        }

        const tile = this.map.tiles[y][x];
        const variant = (x + y) & 1;
        const tileImg = this.atlas.getTile(tile, variant);
        ctx.drawImage(tileImg, sx - TILE_WIDTH / 2, sy);

        // Safe zone golden border line highlight
        if (
          tile === 'stone_safe' &&
          (x === SAFE_ZONE.minX || x === SAFE_ZONE.maxX || y === SAFE_ZONE.minY || y === SAFE_ZONE.maxY)
        ) {
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + TILE_WIDTH / 2, sy + TILE_HEIGHT / 2);
          ctx.lineTo(sx, sy + TILE_HEIGHT);
          ctx.lineTo(sx - TILE_WIDTH / 2, sy + TILE_HEIGHT / 2);
          ctx.closePath();
          ctx.stroke();
        }

        const depth = x + y;
        if (tile === 'wall') {
          drawables.push({ depth, draw: () => this.atlas.drawWallBlock(ctx, sx, sy) });
        } else if (tile === 'tree') {
          drawables.push({ depth, draw: () => this.atlas.drawTree(ctx, sx, sy) });
        } else if (tile === 'ruin') {
          drawables.push({ depth, draw: () => this.atlas.drawRuinPillar(ctx, sx, sy) });
        }
      }
    }

    // Center village fountain at (16, 12)
    {
      const fpos = worldToScreen(16, 12);
      const fsx = fpos.sx + ox;
      const fsy = fpos.sy + oy;
      if (fsx > -80 && fsx < this.viewW + 80 && fsy > -80 && fsy < this.viewH + 80) {
        drawables.push({ depth: 28, draw: () => this.atlas.drawVillageFountain(ctx, fsx, fsy, time) });
      }
    }

    // Click move marker on ground
    if (this.moveMarker && this.moveMarker.until > now) {
      const mpos = worldToScreen(this.moveMarker.wx, this.moveMarker.wy);
      const msx = mpos.sx + ox;
      const msy = mpos.sy + oy + TILE_HEIGHT / 2;
      const p = (this.moveMarker.until - now) / 900;
      ctx.strokeStyle = `rgba(250, 204, 21, ${p})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(msx, msy, 14 * (1.2 - p * 0.5), 7 * (1.2 - p * 0.5), 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 2. Ground Items
    for (const gi of this.groundItems) {
      const pos = worldToScreen(gi.x, gi.y);
      const sx = pos.sx + ox;
      const sy = pos.sy + oy;
      if (sx < -60 || sx > this.viewW + 60 || sy < -60 || sy > this.viewH + 60) continue;

      const label =
        gi.itemTemplateId === 'gold'
          ? `${gi.quantity.toLocaleString()} 金幣`
          : `${gi.enchantLevel > 0 ? `+${gi.enchantLevel} ` : ''}${gi.name}${gi.quantity > 1 ? ` x${gi.quantity}` : ''}`;
      const hovered = this.hoveredKey === `gi:${gi.id}`;
      const depth = gi.x + gi.y - 0.1;

      this.hitboxes.push({
        priority: 2,
        minX: sx - 26,
        maxX: sx + 26,
        minY: sy - 14,
        maxY: sy + 28,
        depth,
        result: { type: 'ground_item', item: gi },
      });

      drawables.push({
        depth,
        draw: () => this.atlas.drawGroundItem(ctx, sx, sy, gi.itemTemplateId, label, hovered, time),
      });
    }

    // 3. NPCs
    for (const npc of this.npcs) {
      const pos = worldToScreen(npc.x, npc.y);
      const sx = pos.sx + ox;
      const sy = pos.sy + oy;
      if (sx < -80 || sx > this.viewW + 80 || sy < -80 || sy > this.viewH + 80) continue;
      const hovered = this.hoveredKey === `npc:${npc.id}`;
      const depth = npc.x + npc.y;

      this.hitboxes.push({
        priority: 5,
        minX: sx - 28,
        maxX: sx + 28,
        minY: sy - 44,
        maxY: sy + 26,
        depth,
        result: { type: 'npc', npc },
      });

      drawables.push({
        depth,
        draw: () => this.atlas.drawNpc(ctx, sx, sy, npc.role, npc.name, npc.title, time, hovered),
      });
    }

    // 4. Monsters
    for (const mob of this.monsters) {
      if (mob.isDead) continue;
      const pos = worldToScreen(mob.x, mob.y);
      const sx = pos.sx + ox;
      const sy = pos.sy + oy;
      if (sx < -100 || sx > this.viewW + 100 || sy < -100 || sy > this.viewH + 100) continue;

      const hovered = this.hoveredKey === `mob:${mob.id}`;
      const depth = mob.x + mob.y;
      const isBoss = mob.isBoss;

      this.hitboxes.push({
        priority: 4,
        minX: sx - (isBoss ? 44 : 26),
        maxX: sx + (isBoss ? 44 : 26),
        minY: sy - (isBoss ? 78 : 42),
        maxY: sy + 26,
        depth,
        result: { type: 'monster', monster: mob },
      });

      drawables.push({
        depth,
        draw: () => {
          this.atlas.drawMonster(ctx, sx, sy, mob.kind, mob.facing, mob.stunUntil > now, hovered, time);
          this.drawEntityPlate(ctx, sx, sy + TILE_HEIGHT / 2 - (isBoss ? 80 : 48), {
            name: isBoss ? `👑 [BOSS] ${mob.name} Lv.${mob.level}` : `${mob.name} Lv.${mob.level}`,
            nameColor: isBoss ? '#fca5a5' : '#fdba74',
            hpRatio: mob.hp / Math.max(1, mob.maxHp),
            barWidth: isBoss ? 72 : 42,
            barColor: isBoss ? '#dc2626' : '#f97316',
          });
        },
      });
    }

    // 5. Players
    for (const plr of this.players) {
      const pos = worldToScreen(plr.x, plr.y);
      const sx = pos.sx + ox;
      const sy = pos.sy + oy;
      if (sx < -80 || sx > this.viewW + 80 || sy < -80 || sy > this.viewH + 80) continue;

      const isSelf = this.self?.id === plr.id;
      const hovered = this.hoveredKey === `plr:${plr.id}`;
      const depth = plr.x + plr.y + 0.05;

      if (!isSelf) {
        this.hitboxes.push({
          priority: 3,
          minX: sx - 24,
          maxX: sx + 24,
          minY: sy - 46,
          maxY: sy + 24,
          depth,
          result: { type: 'player', player: plr },
        });
      }

      drawables.push({
        depth,
        draw: () => {
          this.atlas.drawCharacter(
            ctx,
            sx,
            sy,
            {
              classType: plr.classType,
              facing: plr.facing,
              isMoving: plr.isMoving,
              isAttacking: plr.isAttacking,
              isDead: plr.isDead,
              weaponEnchant: plr.weaponEnchant,
              haste: plr.buffs.hasteUntil > now,
              atkUp: plr.buffs.atkUpUntil > now,
              defUp: plr.buffs.defUpUntil > now,
              stunned: plr.buffs.stunUntil > now,
              isSelf,
              hovered,
            },
            time,
          );
          const nameColor = getAlignmentColor(plr.alignment, plr.buffs.purpleUntil, now);
          const enchBadge = plr.weaponEnchant >= 7 ? ` [+${plr.weaponEnchant}]` : '';
          this.drawEntityPlate(ctx, sx, sy + TILE_HEIGHT / 2 - 54, {
            name: `${plr.name}${enchBadge}`,
            nameColor,
            hpRatio: plr.hp / Math.max(1, plr.maxHp),
            barWidth: 44,
            barColor: isSelf ? '#22c55e' : '#ef4444',
          });
        },
      });
    }

    // Painter's Algorithm sort
    drawables.sort((a, b) => a.depth - b.depth);
    for (const d of drawables) {
      d.draw();
    }

    // 6. VFX & Floating Combat Text
    this.vfx.render(ctx, this.camX, this.camY, this.viewW, this.viewH, now);

    // 7. Minimap
    this.renderMinimap(time);
  }

  private drawEntityPlate(
    ctx: CanvasRenderingContext2D,
    sx: number,
    topY: number,
    opts: { name: string; nameColor: string; hpRatio: number; barWidth: number; barColor: string },
  ): void {
    const bw = opts.barWidth;
    // HP bar
    ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
    ctx.fillRect(sx - bw / 2 - 1, topY, bw + 2, 6);
    ctx.fillStyle = opts.barColor;
    ctx.fillRect(sx - bw / 2, topY + 1, Math.max(0, Math.min(1, opts.hpRatio)) * bw, 4);

    // Nameplate
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000';
    ctx.fillText(opts.name, sx + 1, topY - 4);
    ctx.fillStyle = opts.nameColor;
    ctx.fillText(opts.name, sx, topY - 5);
  }

  private renderMinimap(time: number): void {
    const mctx = this.minimapCtx;
    const mw = this.minimapCanvas.width;
    const mh = this.minimapCanvas.height;
    const scaleX = mw / this.map.width;
    const scaleY = mh / this.map.height;

    mctx.fillStyle = '#142012';
    mctx.fillRect(0, 0, mw, mh);

    // Safe Zone square
    mctx.fillStyle = '#524c44';
    mctx.fillRect(
      SAFE_ZONE.minX * scaleX,
      SAFE_ZONE.minY * scaleY,
      (SAFE_ZONE.maxX - SAFE_ZONE.minX + 1) * scaleX,
      (SAFE_ZONE.maxY - SAFE_ZONE.minY + 1) * scaleY,
    );
    mctx.strokeStyle = '#d4af37';
    mctx.lineWidth = 1;
    mctx.strokeRect(
      SAFE_ZONE.minX * scaleX,
      SAFE_ZONE.minY * scaleY,
      (SAFE_ZONE.maxX - SAFE_ZONE.minX + 1) * scaleX,
      (SAFE_ZONE.maxY - SAFE_ZONE.minY + 1) * scaleY,
    );

    // Boss Ruin Plaza indicator
    mctx.fillStyle = 'rgba(127, 29, 29, 0.4)';
    mctx.fillRect(40 * scaleX, 40 * scaleY, 15 * scaleX, 15 * scaleY);

    // NPCs (yellow dots)
    mctx.fillStyle = '#fde047';
    for (const npc of this.npcs) {
      mctx.fillRect(npc.x * scaleX - 1.5, npc.y * scaleY - 1.5, 3, 3);
    }

    // Monsters (orange dots, Boss pulsing red)
    for (const mob of this.monsters) {
      if (mob.isDead) continue;
      if (mob.isBoss) {
        const r = 3 + Math.sin(time * 0.01) * 1.2;
        mctx.fillStyle = '#ef4444';
        mctx.beginPath();
        mctx.arc(mob.x * scaleX, mob.y * scaleY, r, 0, Math.PI * 2);
        mctx.fill();
      } else {
        mctx.fillStyle = '#f97316';
        mctx.fillRect(mob.x * scaleX - 1, mob.y * scaleY - 1, 2, 2);
      }
    }

    // Players
    for (const plr of this.players) {
      const isSelf = this.self?.id === plr.id;
      mctx.fillStyle = isSelf ? '#4ade80' : '#60a5fa';
      mctx.beginPath();
      mctx.arc(plr.x * scaleX, plr.y * scaleY, isSelf ? 3 : 2, 0, Math.PI * 2);
      mctx.fill();
    }
  }
}
