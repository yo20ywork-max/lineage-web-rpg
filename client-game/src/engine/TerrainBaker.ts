import {
  createChunkCache,
  getTileAtMap,
  hash2i,
  isInSafeZone,
  MAP_HEIGHT,
  MAP_WIDTH,
  MAPS,
  SAFE_ZONE,
  TILE_TYPE_LIST,
  CHUNK_SIZE,
  type MapId,
  type TileType,
} from '@lineage/shared';
import { assets } from './AssetLoader.js';
import { screenToWorld, TILE_HEIGHT, worldToScreen } from './IsoMath.js';

export interface TerrainChunk {
  key: string;
  x: number; // world screen-space left (logical)
  y: number; // world screen-space top (logical)
  w: number; // logical width (CHUNK_W)
  h: number; // logical height (CHUNK_H)
  bleed: number; // 2px bleed on all 4 sides to completely eliminate 1px seams
  canvas: HTMLCanvasElement;
}

const CHUNK_W = 512;
const CHUNK_H = 512;
const BLEED = 2; // 2px overlap bleed on every edge -> mathematically zero 1px black lines!
const MAX_BAKED_CHUNKS = 36; // Strict client-side LRU cap for 20,000 x 20,000 streaming world
const MAX_CHUNKS_PER_FRAME = 1;
const FRAME_BAKE_BUDGET_MS = 6;

export class TerrainBaker {
  private mapId: MapId = 'world';
  private bakedChunks = new Map<string, TerrainChunk>();
  private tileChunkCache = createChunkCache(36);
  private texturesReady = false;
  private bakeQueue = new Map<string, { cx: number; cy: number; distSq: number }>();
  private scratchLayer: HTMLCanvasElement | null = null;
  private scratchCtx: CanvasRenderingContext2D | null = null;

  setMap(nextMapId: MapId): void {
    if (this.mapId === nextMapId) return;
    this.mapId = nextMapId;
    this.clear();
  }

  getMapId(): MapId {
    return this.mapId;
  }

  isReady(): boolean {
    if (this.texturesReady) return true;
    const ok = Boolean(
      assets.getTerrain('grass_moss') &&
        assets.getTerrain('grass_wild') &&
        assets.getTerrain('stone_village') &&
        assets.getTerrain('dirt_road') &&
        assets.getTerrain('water_dark'),
    );
    if (ok) this.texturesReady = true;
    return ok;
  }

  private releaseChunkMemory(chunk: TerrainChunk): void {
    chunk.canvas.width = 0;
    chunk.canvas.height = 0;
  }

  clear(): void {
    for (const chunk of this.bakedChunks.values()) {
      this.releaseChunkMemory(chunk);
    }
    this.bakedChunks.clear();
    this.bakeQueue.clear();
    this.tileChunkCache.clear();
  }

  private getTileFast(tx: number, ty: number): TileType {
    if (this.mapId !== 'world') {
      return getTileAtMap(this.mapId, tx, ty);
    }
    if (tx < 0 || ty < 0 || tx >= MAP_WIDTH || ty >= MAP_HEIGHT) return 'mountain';
    const cx = Math.floor(tx / CHUNK_SIZE);
    const cy = Math.floor(ty / CHUNK_SIZE);
    const chunk = this.tileChunkCache.get(cx, cy);
    const lx = tx - cx * CHUNK_SIZE;
    const ly = ty - cy * CHUNK_SIZE;
    return TILE_TYPE_LIST[chunk.tiles[ly * CHUNK_SIZE + lx]] ?? 'grass';
  }

  /**
   * Returns all currently baked terrain chunks intersecting the visible viewport,
   * enqueueing missing chunks and baking at most 1 chunk per frame within the 6ms budget.
   */
  getVisibleChunks(minSX: number, maxSX: number, minSY: number, maxSY: number): TerrainChunk[] {
    if (!this.isReady()) return [];

    const startCX = Math.floor(minSX / CHUNK_W);
    const endCX = Math.floor(maxSX / CHUNK_W);
    const startCY = Math.floor(minSY / CHUNK_H);
    const endCY = Math.floor(maxSY / CHUNK_H);
    const centerSX = (minSX + maxSX) * 0.5;
    const centerSY = (minSY + maxSY) * 0.5;

    const visible: TerrainChunk[] = [];
    const neededKeys = new Set<string>();

    for (let cy = startCY; cy <= endCY; cy++) {
      for (let cx = startCX; cx <= endCX; cx++) {
        const key = `${cx},${cy}`;
        neededKeys.add(key);
        const chunk = this.bakedChunks.get(key);
        if (chunk) {
          // Refresh LRU position
          this.bakedChunks.delete(key);
          this.bakedChunks.set(key, chunk);
          visible.push(chunk);
        } else {
          const midX = (cx + 0.5) * CHUNK_W;
          const midY = (cy + 0.5) * CHUNK_H;
          const distSq = (midX - centerSX) ** 2 + (midY - centerSY) ** 2;
          this.bakeQueue.set(key, { cx, cy, distSq });
        }
      }
    }

    // Drop stale off-screen queue items so rapid camera teleports never bake old regions
    for (const qKey of Array.from(this.bakeQueue.keys())) {
      if (!neededKeys.has(qKey)) {
        this.bakeQueue.delete(qKey);
      }
    }

    // Time-budgeted bake pass: bake closest missing chunk first (<= 1 chunk or < 6ms per frame)
    if (this.bakeQueue.size > 0) {
      const startMs = performance.now();
      let bakedCount = 0;
      const prioritized = Array.from(this.bakeQueue.entries()).sort((a, b) => a[1].distSq - b[1].distSq);

      for (const [key, item] of prioritized) {
        if (bakedCount >= MAX_CHUNKS_PER_FRAME) break;
        if (bakedCount > 0 && performance.now() - startMs >= FRAME_BAKE_BUDGET_MS) break;

        this.bakeQueue.delete(key);
        const chunk = this.bakeChunk(item.cx, item.cy);
        this.bakedChunks.set(key, chunk);
        visible.push(chunk);
        bakedCount++;

        if (this.bakedChunks.size > MAX_BAKED_CHUNKS) {
          const oldestKey = this.bakedChunks.keys().next().value;
          if (oldestKey !== undefined && oldestKey !== key) {
            const evicted = this.bakedChunks.get(oldestKey);
            if (evicted) this.releaseChunkMemory(evicted);
            this.bakedChunks.delete(oldestKey);
          }
        }
      }
    }

    return visible;
  }

  /**
   * Draws seamless modulo-aligned base terrain underneath the visible viewport
   * so queued unbaked chunks never flash black during rapid cross-region running.
   */
  drawFallbackBackdrop(
    ctx: CanvasRenderingContext2D,
    minSX: number,
    minSY: number,
    w: number,
    h: number,
    inSafeZone: boolean,
  ): void {
    const mapDef = MAPS[this.mapId];
    const baseImg =
      this.mapId !== 'world'
        ? assets.getTerrain(mapDef.floorTheme === 'tower' ? 'tower_floor' : 'dungeon_floor') ?? assets.getTerrain('stone_village')
        : inSafeZone
          ? assets.getTerrain('stone_village')
          : assets.getTerrain('grass_moss');
    if (!baseImg) return;
    const pat = ctx.createPattern(baseImg, 'repeat');
    if (!pat) return;
    const tw = Math.max(1, baseImg.naturalWidth || 256);
    const th = Math.max(1, baseImg.naturalHeight || 256);
    const offX = ((minSX % tw) + tw) % tw;
    const offY = ((minSY % th) + th) % th;
    ctx.save();
    ctx.translate(minSX - offX, minSY - offY);
    ctx.fillStyle = pat;
    ctx.fillRect(offX, offY, w, h);
    ctx.restore();
  }

  private fillWorldPattern(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    originX: number,
    originY: number,
    w: number,
    h: number,
  ): void {
    const pat = ctx.createPattern(img, 'repeat');
    if (!pat) return;
    const tw = Math.max(1, img.naturalWidth || 256);
    const th = Math.max(1, img.naturalHeight || 256);
    const offX = ((originX % tw) + tw) % tw;
    const offY = ((originY % th) + th) % th;
    ctx.save();
    ctx.translate(-offX, -offY);
    ctx.fillStyle = pat;
    ctx.fillRect(offX, offY, w, h);
    ctx.restore();
  }

  private getScratchLayer(fullW: number, fullH: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
    if (!this.scratchLayer || this.scratchLayer.width !== fullW || this.scratchLayer.height !== fullH) {
      this.scratchLayer = document.createElement('canvas');
      this.scratchLayer.width = fullW;
      this.scratchLayer.height = fullH;
      this.scratchCtx = this.scratchLayer.getContext('2d')!;
    }
    const lctx = this.scratchCtx!;
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, fullW, fullH);
    return { canvas: this.scratchLayer, ctx: lctx };
  }

  private bakeChunk(chunkIdxX: number, chunkIdxY: number): TerrainChunk {
    const chunkX = chunkIdxX * CHUNK_W;
    const chunkY = chunkIdxY * CHUNK_H;
    const originX = chunkX - BLEED;
    const originY = chunkY - BLEED;
    const fullW = CHUNK_W + BLEED * 2;
    const fullH = CHUNK_H + BLEED * 2;

    const canvas = document.createElement('canvas');
    canvas.width = fullW;
    canvas.height = fullH;
    const ctx = canvas.getContext('2d')!;

    const mossImg = assets.getTerrain('grass_moss')!;
    const wildImg = assets.getTerrain('grass_wild')!;
    const stoneImg = assets.getTerrain('stone_village')!;
    const dirtImg = assets.getTerrain('dirt_road')!;
    const waterImg = assets.getTerrain('water_dark')!;
    const dungeonImg = assets.getTerrain('dungeon_floor') ?? stoneImg;
    const towerImg = assets.getTerrain('tower_floor') ?? stoneImg;
    const castleImg = assets.getTerrain('castle_floor') ?? stoneImg;

    const mapDef = MAPS[this.mapId];
    const mapW = mapDef?.width ?? MAP_WIDTH;
    const mapH = mapDef?.height ?? MAP_HEIGHT;

    if (this.mapId !== 'world') {
      // Dark stone wall void backdrop for Dungeon / Tower interiors
      ctx.fillStyle = mapDef.floorTheme === 'tower' ? '#130e18' : '#0c1016';
      ctx.fillRect(0, 0, fullW, fullH);
    } else {
      // 1. Base global seamless mossy grass pattern (modulo phase-aligned)
      this.fillWorldPattern(ctx, mossImg, originX, originY, fullW, fullH);
    }

    const margin = 128;
    const c1 = screenToWorld(originX - margin, originY - margin);
    const c2 = screenToWorld(originX + fullW + margin, originY - margin);
    const c3 = screenToWorld(originX - margin, originY + fullH + margin);
    const c4 = screenToWorld(originX + fullW + margin, originY + fullH + margin);

    const minTx = Math.max(0, Math.floor(Math.min(c1.wx, c2.wx, c3.wx, c4.wx)) - 1);
    const maxTx = Math.min(mapW - 1, Math.ceil(Math.max(c1.wx, c2.wx, c3.wx, c4.wx)) + 1);
    const minTy = Math.max(0, Math.floor(Math.min(c1.wy, c2.wy, c3.wy, c4.wy)) - 1);
    const maxTy = Math.min(mapH - 1, Math.ceil(Math.max(c1.wy, c2.wy, c3.wy, c4.wy)) + 1);

    const relevant: Array<{ tx: number; ty: number; tile: TileType; sx: number; sy: number }> = [];
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const pos = worldToScreen(tx, ty);
        const sx = pos.sx;
        const sy = pos.sy + TILE_HEIGHT / 2;
        if (
          sx >= originX - margin &&
          sx <= originX + fullW + margin &&
          sy >= originY - margin &&
          sy <= originY + fullH + margin
        ) {
          relevant.push({ tx, ty, tile: this.getTileFast(tx, ty), sx, sy });
        }
      }
    }

    const paintFeatheredLayer = (
      texImg: HTMLImageElement,
      predicate: (t: TileType, tx: number, ty: number) => boolean,
      radiusX: number,
      radiusY: number,
      coreStop: number,
      alphaBoost = 1.0,
      jitterAmt = 10,
      tintOverlay?: string,
    ) => {
      const { canvas: layer, ctx: lctx } = this.getScratchLayer(fullW, fullH);

      let drawnAny = false;
      for (const cell of relevant) {
        if (!predicate(cell.tile, cell.tx, cell.ty)) continue;
        drawnAny = true;
        const jx = (hash2i(cell.tx, cell.ty, 11) - 0.5) * jitterAmt;
        const jy = (hash2i(cell.tx, cell.ty, 17) - 0.5) * jitterAmt * 0.5;
        const lx = cell.sx - originX + jx;
        const ly = cell.sy - originY + jy;

        lctx.save();
        lctx.translate(lx, ly);
        lctx.scale(1, radiusY / radiusX);
        const grad = lctx.createRadialGradient(0, 0, radiusX * coreStop, 0, 0, radiusX);
        grad.addColorStop(0, `rgba(255,255,255,${alphaBoost})`);
        grad.addColorStop(0.62, `rgba(255,255,255,${alphaBoost * 0.72})`);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        lctx.fillStyle = grad;
        lctx.beginPath();
        lctx.arc(0, 0, radiusX, 0, Math.PI * 2);
        lctx.fill();
        lctx.restore();
      }

      if (!drawnAny) return;

      lctx.globalCompositeOperation = 'source-in';
      this.fillWorldPattern(lctx, texImg, originX, originY, fullW, fullH);

      if (tintOverlay) {
        lctx.globalCompositeOperation = 'source-atop';
        lctx.fillStyle = tintOverlay;
        lctx.fillRect(0, 0, fullW, fullH);
      }

      ctx.drawImage(layer, 0, 0);
    };

    if (this.mapId !== 'world') {
      paintFeatheredLayer(
        mapDef.floorTheme === 'tower' ? towerImg : dungeonImg,
        (tile) => tile === 'dungeon_floor' || tile === 'tower_floor' || tile === 'ruin',
        52,
        28,
        0.54,
        1.0,
        3,
      );
      const decalCracks = assets.getDecal('cracks');
      if (decalCracks) {
        for (const cell of relevant) {
          if (cell.tile !== 'dungeon_floor' && cell.tile !== 'tower_floor') continue;
          if (hash2i(cell.tx, cell.ty, 91) > 0.78) {
            const lx = cell.sx - originX;
            const ly = cell.sy - originY;
            const w = decalCracks.spec.renderWidth;
            ctx.save();
            ctx.globalAlpha = 0.52;
            ctx.drawImage(decalCracks.img, lx - w / 2, ly - w / 2, w, w);
            ctx.restore();
          }
        }
      }
      return {
        key: `${chunkIdxX},${chunkIdxY}`,
        x: chunkX,
        y: chunkY,
        w: CHUNK_W,
        h: CHUNK_H,
        bleed: BLEED,
        canvas,
      };
    }

    // 2. Dark forest floor & graveyard somber turf
    paintFeatheredLayer(
      wildImg,
      (tile) => tile === 'grass_dark' || tile === 'tree',
      58,
      32,
      0.26,
      0.96,
      14,
    );

    paintFeatheredLayer(
      wildImg,
      (tile) => tile === 'graveyard',
      56,
      30,
      0.34,
      0.95,
      10,
      'rgba(32, 38, 46, 0.44)',
    );

    // 3. Dirt roads, Orc camp, & Abyssal Scorched earth
    paintFeatheredLayer(
      dirtImg,
      (tile) => tile === 'dirt' || tile === 'ruin',
      54,
      29,
      0.35,
      0.98,
      11,
    );

    paintFeatheredLayer(
      dirtImg,
      (tile) => tile === 'scorched',
      58,
      31,
      0.38,
      0.98,
      10,
      'rgba(24, 10, 8, 0.56)',
    );

    // 4. Outer dark mountains rocky base
    paintFeatheredLayer(
      stoneImg,
      (tile) => tile === 'mountain',
      60,
      33,
      0.44,
      1.0,
      8,
      'rgba(12, 13, 16, 0.62)',
    );

    // 5. Talking Island Capital flagstones, Kent/Giran Castle courtyards, and Tower of Insolence Gate
    paintFeatheredLayer(
      stoneImg,
      (tile, tx, ty) => tile === 'stone_safe' || (tile === 'wall' && isInSafeZone(tx, ty)),
      50,
      27,
      0.48,
      1.0,
      4,
    );
    paintFeatheredLayer(
      castleImg,
      (tile) => tile === 'castle_floor',
      50,
      27,
      0.52,
      1.0,
      3,
    );
    paintFeatheredLayer(
      towerImg,
      (tile) => tile === 'tower_floor',
      50,
      27,
      0.50,
      1.0,
      4,
    );

    // 6. Dark streams, swamp waters & deep sea
    paintFeatheredLayer(dirtImg, (tile) => tile === 'water', 62, 34, 0.32, 0.88, 9);
    paintFeatheredLayer(waterImg, (tile) => tile === 'water', 48, 26, 0.5, 1.0, 5);

    // 7. Sturdy Stone Bridges crossing streams/rivers
    paintFeatheredLayer(
      stoneImg,
      (tile) => tile === 'bridge',
      46,
      25,
      0.56,
      1.0,
      2,
      'rgba(186, 158, 108, 0.14)',
    );

    // 8. Ground Decals (weeds, cracks, pebbles) to break up repetition
    const decalWeeds = assets.getDecal('weeds');
    const decalCracks = assets.getDecal('cracks');
    const decalPebbles = assets.getDecal('pebbles');
    const decalRune = assets.getDecal('blood_rune');

    for (const cell of relevant) {
      const r = hash2i(cell.tx, cell.ty, 91);
      const lx = cell.sx - originX + (hash2i(cell.tx, cell.ty, 31) - 0.5) * 18;
      const ly = cell.sy - originY + (hash2i(cell.tx, cell.ty, 47) - 0.5) * 10;

      if ((cell.tile === 'grass' || cell.tile === 'grass_dark') && r > 0.74 && decalWeeds) {
        const w = decalWeeds.spec.renderWidth * (0.75 + hash2i(cell.tx, cell.ty, 53) * 0.5);
        ctx.save();
        ctx.globalAlpha = 0.74;
        ctx.drawImage(decalWeeds.img, lx - w / 2, ly - w / 2, w, w);
        ctx.restore();
      } else if ((cell.tile === 'stone_safe' || cell.tile === 'bridge' || cell.tile === 'castle_floor') && r > 0.8 && decalCracks) {
        const w = decalCracks.spec.renderWidth * (0.8 + hash2i(cell.tx, cell.ty, 61) * 0.4);
        ctx.save();
        ctx.globalAlpha = 0.62;
        ctx.drawImage(decalCracks.img, lx - w / 2, ly - w / 2, w, w);
        ctx.restore();
      } else if ((cell.tile === 'dirt' || cell.tile === 'scorched') && r > 0.77 && decalPebbles) {
        const w = decalPebbles.spec.renderWidth * (0.75 + hash2i(cell.tx, cell.ty, 71) * 0.5);
        ctx.save();
        ctx.globalAlpha = 0.8;
        ctx.drawImage(decalPebbles.img, lx - w / 2, ly - w / 2, w, w);
        ctx.restore();
      }
    }

    // Ancient crimson magic sigil baked into Death Knight Abyssal Altar (10220, 10220)
    if (decalRune) {
      const bossCenter = worldToScreen(10220, 10220);
      const bx = bossCenter.sx - originX;
      const by = bossCenter.sy + TILE_HEIGHT / 2 - originY;
      if (bx > -180 && bx < fullW + 180 && by > -180 && by < fullH + 180) {
        ctx.save();
        ctx.globalAlpha = 0.78;
        ctx.drawImage(decalRune.img, bx - 120, by - 70, 240, 140);
        ctx.restore();
      }
    }

    // Subtle warm stonework wear at Capital City 4 gate thresholds
    const gateCoords = [
      { x: SAFE_ZONE.maxX, y: 10000 },
      { x: SAFE_ZONE.minX, y: 10000 },
      { x: 10000, y: SAFE_ZONE.maxY },
      { x: 10000, y: SAFE_ZONE.minY },
    ];
    for (const g of gateCoords) {
      const gp = worldToScreen(g.x, g.y);
      const gx = gp.sx - originX;
      const gy = gp.sy + TILE_HEIGHT / 2 - originY;
      if (gx > -100 && gx < fullW + 100 && gy > -100 && gy < fullH + 100) {
        const grad = ctx.createRadialGradient(gx, gy, 4, gx, gy, 62);
        grad.addColorStop(0, 'rgba(204, 162, 82, 0.16)');
        grad.addColorStop(1, 'rgba(204, 162, 82, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(gx, gy, 62, 32, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    return {
      key: `${chunkIdxX},${chunkIdxY}`,
      x: chunkX,
      y: chunkY,
      w: CHUNK_W,
      h: CHUNK_H,
      bleed: BLEED,
      canvas,
    };
  }
}
