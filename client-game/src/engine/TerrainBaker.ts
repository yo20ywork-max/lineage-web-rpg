import { getWorldMap, isInSafeZone, SAFE_ZONE, type TileType, type WorldMapData } from '@lineage/shared';
import { assets } from './AssetLoader.js';
import { TILE_HEIGHT, worldToScreen } from './IsoMath.js';

export interface TerrainChunk {
  x: number; // world screen-space left
  y: number; // world screen-space top
  w: number;
  h: number;
  canvas: HTMLCanvasElement;
}

const CHUNK_W = 1024;
const CHUNK_H = 1024;
const WORLD_MIN_X = -2048;
const WORLD_MAX_X = 2048;
const WORLD_MIN_Y = 0;
const WORLD_MAX_Y = 2048;

function hash2d(x: number, y: number, seed = 0): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Seamless Chunked Offscreen Terrain Baker (Zero grid lines, zero solid fills, zero cross-chunk seams).
 *
 * Every terrain layer (`grass_wild`, `dirt_road`, `stone_village`, `water_dark`) is feathered via
 * organic jittered radial-gradient alpha masks stamped in global world-screen coordinates with a
 * generous cross-chunk margin (±140px), guaranteeing mathematically invisible chunk boundaries.
 */
export class TerrainBaker {
  private chunks: TerrainChunk[] = [];
  private baked = false;

  isBaked(): boolean {
    return this.baked;
  }

  getChunks(): TerrainChunk[] {
    return this.chunks;
  }

  bakeIfReady(): boolean {
    if (this.baked) return true;
    const mossImg = assets.getTerrain('grass_moss');
    const wildImg = assets.getTerrain('grass_wild');
    const stoneImg = assets.getTerrain('stone_village');
    const dirtImg = assets.getTerrain('dirt_road');
    const waterImg = assets.getTerrain('water_dark');
    if (!mossImg || !wildImg || !stoneImg || !dirtImg || !waterImg) return false;

    const map = getWorldMap();
    this.chunks = [];

    for (let cy = WORLD_MIN_Y; cy < WORLD_MAX_Y; cy += CHUNK_H) {
      for (let cx = WORLD_MIN_X; cx < WORLD_MAX_X; cx += CHUNK_W) {
        const canvas = document.createElement('canvas');
        canvas.width = CHUNK_W;
        canvas.height = CHUNK_H;
        this.bakeChunk(canvas, cx, cy, map, {
          mossImg,
          wildImg,
          stoneImg,
          dirtImg,
          waterImg,
        });
        this.chunks.push({ x: cx, y: cy, w: CHUNK_W, h: CHUNK_H, canvas });
      }
    }

    this.baked = true;
    return true;
  }

  private bakeChunk(
    canvas: HTMLCanvasElement,
    chunkX: number,
    chunkY: number,
    map: WorldMapData,
    imgs: {
      mossImg: HTMLImageElement;
      wildImg: HTMLImageElement;
      stoneImg: HTMLImageElement;
      dirtImg: HTMLImageElement;
      waterImg: HTMLImageElement;
    },
  ): void {
    const ctx = canvas.getContext('2d')!;
    const margin = 148;

    // 1. Base global seamless mossy grass pattern (world-aligned phase so chunks never show seams!)
    const mossPat = ctx.createPattern(imgs.mossImg, 'repeat');
    if (mossPat) {
      ctx.save();
      ctx.translate(-chunkX, -chunkY);
      ctx.fillStyle = mossPat;
      ctx.fillRect(chunkX, chunkY, CHUNK_W, CHUNK_H);
      ctx.restore();
    }

    // Collect all tiles touching this chunk (including cross-chunk feather overlap margin)
    const relevant: Array<{ tx: number; ty: number; tile: TileType; sx: number; sy: number }> = [];
    for (let ty = 0; ty < map.height; ty++) {
      for (let tx = 0; tx < map.width; tx++) {
        const pos = worldToScreen(tx, ty);
        const sx = pos.sx;
        const sy = pos.sy + TILE_HEIGHT / 2;
        if (
          sx >= chunkX - margin &&
          sx <= chunkX + CHUNK_W + margin &&
          sy >= chunkY - margin &&
          sy <= chunkY + CHUNK_H + margin
        ) {
          relevant.push({ tx, ty, tile: map.tiles[ty][tx], sx, sy });
        }
      }
    }

    // Helper: create soft feathered masked texture layer in global phase
    const paintFeatheredLayer = (
      texImg: HTMLImageElement,
      predicate: (t: TileType, tx: number, ty: number) => boolean,
      radiusX: number,
      radiusY: number,
      coreStop: number,
      alphaBoost = 1.0,
      jitterAmt = 10,
    ) => {
      const layer = document.createElement('canvas');
      layer.width = CHUNK_W;
      layer.height = CHUNK_H;
      const lctx = layer.getContext('2d')!;

      let drawnAny = false;
      for (const cell of relevant) {
        if (!predicate(cell.tile, cell.tx, cell.ty)) continue;
        drawnAny = true;
        const jx = (hash2d(cell.tx, cell.ty, 1) - 0.5) * jitterAmt;
        const jy = (hash2d(cell.tx, cell.ty, 2) - 0.5) * jitterAmt * 0.5;
        const lx = cell.sx - chunkX + jx;
        const ly = cell.sy - chunkY + jy;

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

      // Fill masked area with world-phase-aligned seamless PNG pattern
      const pat = lctx.createPattern(texImg, 'repeat');
      if (pat) {
        lctx.globalCompositeOperation = 'source-in';
        lctx.translate(-chunkX, -chunkY);
        lctx.fillStyle = pat;
        lctx.fillRect(chunkX, chunkY, CHUNK_W, CHUNK_H);
      }

      ctx.drawImage(layer, 0, 0);
    };

    // 2. Dark wilderness forest floor patches (soft organic blending into mossy grass)
    paintFeatheredLayer(
      imgs.wildImg,
      (tile) => tile === 'grass_dark' || tile === 'tree',
      58,
      32,
      0.24,
      0.95,
      16,
    );

    // 3. Gludin dirt roads & Boss ruin plaza (soft worn dirt edge transition)
    paintFeatheredLayer(
      imgs.dirtImg,
      (tile) => tile === 'dirt' || tile === 'ruin',
      56,
      30,
      0.34,
      0.98,
      12,
    );

    // 4. Talking Island medieval flagstone plaza (2.5D isometric stone slabs with worn edges!)
    paintFeatheredLayer(
      imgs.stoneImg,
      (tile, tx, ty) =>
        tile === 'stone_safe' ||
        (tile === 'wall' && isInSafeZone(tx, ty)),
      50,
      27,
      0.46,
      1.0,
      5,
    );

    // 5. Dark ominous murky pond water (soft muddy shore + water)
    paintFeatheredLayer(
      imgs.dirtImg,
      (tile) => tile === 'water',
      64,
      35,
      0.35,
      0.9,
      10,
    );
    paintFeatheredLayer(
      imgs.waterImg,
      (tile) => tile === 'water',
      48,
      26,
      0.48,
      1.0,
      6,
    );

    // 6. Subtle weathered ground decals (weeds, cracks, pebbles, ruin blood-runes) to kill repetition
    const decalWeeds = assets.getDecal('weeds');
    const decalCracks = assets.getDecal('cracks');
    const decalPebbles = assets.getDecal('pebbles');
    const decalRune = assets.getDecal('blood_rune');

    for (const cell of relevant) {
      const r = hash2d(cell.tx, cell.ty, 9);
      const lx = cell.sx - chunkX + (hash2d(cell.tx, cell.ty, 3) - 0.5) * 18;
      const ly = cell.sy - chunkY + (hash2d(cell.tx, cell.ty, 4) - 0.5) * 10;

      if ((cell.tile === 'grass' || cell.tile === 'grass_dark') && r > 0.72 && decalWeeds) {
        const w = decalWeeds.spec.renderWidth * (0.75 + hash2d(cell.tx, cell.ty, 5) * 0.5);
        ctx.save();
        ctx.globalAlpha = 0.78;
        ctx.drawImage(decalWeeds.img, lx - w / 2, ly - w / 2, w, w);
        ctx.restore();
      } else if (cell.tile === 'stone_safe' && r > 0.78 && decalCracks) {
        const w = decalCracks.spec.renderWidth * (0.8 + hash2d(cell.tx, cell.ty, 6) * 0.4);
        ctx.save();
        ctx.globalAlpha = 0.65;
        ctx.drawImage(decalCracks.img, lx - w / 2, ly - w / 2, w, w);
        ctx.restore();
      } else if (cell.tile === 'dirt' && r > 0.76 && decalPebbles) {
        const w = decalPebbles.spec.renderWidth * (0.75 + hash2d(cell.tx, cell.ty, 7) * 0.5);
        ctx.save();
        ctx.globalAlpha = 0.82;
        ctx.drawImage(decalPebbles.img, lx - w / 2, ly - w / 2, w, w);
        ctx.restore();
      }
    }

    // Ancient crimson magic sigil baked into center of Gludin Boss Ruin Plaza (47, 47)
    if (decalRune) {
      const bossCenter = worldToScreen(47, 47);
      const bx = bossCenter.sx - chunkX;
      const by = bossCenter.sy + TILE_HEIGHT / 2 - chunkY;
      if (bx > -160 && bx < CHUNK_W + 160 && by > -160 && by < CHUNK_H + 160) {
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.drawImage(decalRune.img, bx - 95, by - 55, 190, 110);
        ctx.restore();
      }
    }

    // Very subtle worn stone border wear at Safe Zone gate thresholds (NO bright grid lines!)
    const gateCoords = [
      { x: SAFE_ZONE.maxX, y: 16 },
      { x: SAFE_ZONE.minX, y: 16 },
      { x: 16, y: SAFE_ZONE.maxY },
      { x: 16, y: SAFE_ZONE.minY },
    ];
    for (const g of gateCoords) {
      const gp = worldToScreen(g.x, g.y);
      const gx = gp.sx - chunkX;
      const gy = gp.sy + TILE_HEIGHT / 2 - chunkY;
      if (gx > -100 && gx < CHUNK_W + 100 && gy > -100 && gy < CHUNK_H + 100) {
        const grad = ctx.createRadialGradient(gx, gy, 4, gx, gy, 58);
        grad.addColorStop(0, 'rgba(204, 162, 82, 0.14)');
        grad.addColorStop(1, 'rgba(204, 162, 82, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(gx, gy, 58, 30, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
