import {
  CHUNK_SIZE,
  createChunkCache,
  isWalkableOnMap,
  MAP_HEIGHT,
  MAP_WIDTH,
  MAPS,
  TILE_TYPE_LIST,
  WORLD_BORDER_MARGIN,
  type MapId,
} from '@lineage/shared';

export interface GridPoint {
  x: number;
  y: number;
}

interface Node {
  x: number;
  y: number;
  g: number;
  f: number;
  parent: Node | null;
}

const DIRS = [
  { dx: 1, dy: 0, cost: 1 },
  { dx: -1, dy: 0, cost: 1 },
  { dx: 0, dy: 1, cost: 1 },
  { dx: 0, dy: -1, cost: 1 },
  { dx: 1, dy: 1, cost: 1.414 },
  { dx: 1, dy: -1, cost: 1.414 },
  { dx: -1, dy: 1, cost: 1.414 },
  { dx: -1, dy: -1, cost: 1.414 },
];

const MAX_LOCAL_RANGE = 48;

// Server-side 64-chunk LRU walkability cache (O(1) Uint8Array lookup instead of recomputing noise on every A* expansion!)
const serverChunkCache = createChunkCache(64);
const WALKABLE_TILE_IDS = new Uint8Array(TILE_TYPE_LIST.length);
for (let i = 0; i < TILE_TYPE_LIST.length; i++) {
  const t = TILE_TYPE_LIST[i];
  WALKABLE_TILE_IDS[i] = t === 'water' || t === 'wall' || t === 'mountain' || t === 'tree' || t === 'ruin' ? 0 : 1;
}

export type DynamicTileBlocker = (mapId: MapId, tx: number, ty: number) => boolean;
let dynamicBlocker: DynamicTileBlocker | null = null;

export function setDynamicTileBlocker(fn: DynamicTileBlocker | null): void {
  dynamicBlocker = fn;
}

export function isWalkableFast(x: number, y: number, mapId: MapId = 'world'): boolean {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (dynamicBlocker && dynamicBlocker(mapId, tx, ty)) return false;
  if (mapId !== 'world') {
    return isWalkableOnMap(mapId, tx, ty);
  }
  if (tx < 0 || ty < 0 || tx >= MAP_WIDTH || ty >= MAP_HEIGHT) return false;
  const cx = tx >> 5; // CHUNK_SIZE === 32
  const cy = ty >> 5;
  const chunk = serverChunkCache.get(cx, cy);
  const lx = tx & (CHUNK_SIZE - 1);
  const ly = ty & (CHUNK_SIZE - 1);
  return WALKABLE_TILE_IDS[chunk.tiles[(ly << 5) + lx]] === 1;
}

class MinHeap {
  private items: Node[] = [];
  get length(): number {
    return this.items.length;
  }
  push(n: Node): void {
    this.items.push(n);
    this.bubbleUp(this.items.length - 1);
  }
  pop(): Node | undefined {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0 && last) {
      this.items[0] = last;
      this.sinkDown(0);
    }
    return top;
  }
  private bubbleUp(idx: number): void {
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.items[idx].f >= this.items[parent].f) break;
      const tmp = this.items[idx];
      this.items[idx] = this.items[parent];
      this.items[parent] = tmp;
      idx = parent;
    }
  }
  private sinkDown(idx: number): void {
    const len = this.items.length;
    while (true) {
      const l = idx * 2 + 1;
      const r = l + 1;
      let smallest = idx;
      if (l < len && this.items[l].f < this.items[smallest].f) smallest = l;
      if (r < len && this.items[r].f < this.items[smallest].f) smallest = r;
      if (smallest === idx) break;
      const tmp = this.items[idx];
      this.items[idx] = this.items[smallest];
      this.items[smallest] = tmp;
      idx = smallest;
    }
  }
}

export function findNearestWalkable(x: number, y: number, maxRadius = 8, mapId: MapId = 'world'): GridPoint | null {
  const sx = Math.round(x);
  const sy = Math.round(y);
  if (isWalkableFast(sx, sy, mapId)) return { x: sx, y: sy };

  for (let r = 1; r <= maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        if (isWalkableFast(sx + dx, sy + dy, mapId)) {
          return { x: sx + dx, y: sy + dy };
        }
      }
    }
  }
  return null;
}

/**
 * Local bounded A* pathfinder supporting both the 20,000 x 20,000 world and 64x64 dungeon/tower instances.
 */
export function findPath(
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  maxSteps = 320,
  mapId: MapId = 'world',
): GridPoint[] {
  const mapDef = MAPS[mapId];
  const minB = mapId === 'world' ? WORLD_BORDER_MARGIN : 2;
  const maxBX = mapId === 'world' ? MAP_WIDTH - WORLD_BORDER_MARGIN - 1 : mapDef.width - 3;
  const maxBY = mapId === 'world' ? MAP_HEIGHT - WORLD_BORDER_MARGIN - 1 : mapDef.height - 3;

  const sx = Math.max(minB, Math.min(maxBX, Math.round(startX)));
  const sy = Math.max(minB, Math.min(maxBY, Math.round(startY)));

  // Clamp long clicks to local 48-tile horizon for instant non-blocking response
  let clampedGx = Math.max(minB, Math.min(maxBX, Math.round(goalX)));
  let clampedGy = Math.max(minB, Math.min(maxBY, Math.round(goalY)));
  const rawDist = Math.hypot(clampedGx - sx, clampedGy - sy);
  if (rawDist > MAX_LOCAL_RANGE) {
    const ratio = MAX_LOCAL_RANGE / rawDist;
    clampedGx = Math.round(sx + (clampedGx - sx) * ratio);
    clampedGy = Math.round(sy + (clampedGy - sy) * ratio);
  }

  const resolvedGoal = findNearestWalkable(clampedGx, clampedGy, 6, mapId);
  if (!resolvedGoal) return [];

  const gx = resolvedGoal.x;
  const gy = resolvedGoal.y;
  if (sx === gx && sy === gy) return [];

  const key = (x: number, y: number) => (y - sy + 128) * 256 + (x - sx + 128);
  const open = new MinHeap();
  const bestG = new Map<number, number>();
  const closed = new Set<number>();

  const startNode: Node = {
    x: sx,
    y: sy,
    g: 0,
    f: Math.hypot(gx - sx, gy - sy),
    parent: null,
  };
  open.push(startNode);
  bestG.set(key(sx, sy), 0);

  let iterations = 0;
  let bestNode = startNode;
  let bestDist = Math.hypot(gx - sx, gy - sy);

  while (open.length > 0 && iterations < maxSteps) {
    const current = open.pop()!;
    const cKey = key(current.x, current.y);
    if (closed.has(cKey)) continue;
    closed.add(cKey);
    iterations++;

    const distToGoal = Math.hypot(gx - current.x, gy - current.y);
    if (distToGoal < bestDist) {
      bestDist = distToGoal;
      bestNode = current;
    }

    if (current.x === gx && current.y === gy) {
      return reconstructPath(current);
    }

    for (const d of DIRS) {
      const nx = current.x + d.dx;
      const ny = current.y + d.dy;
      if (Math.abs(nx - sx) > MAX_LOCAL_RANGE + 8 || Math.abs(ny - sy) > MAX_LOCAL_RANGE + 8) continue;
      if (!isWalkableFast(nx, ny, mapId)) continue;
      if (d.dx !== 0 && d.dy !== 0) {
        if (!isWalkableFast(current.x + d.dx, current.y, mapId) || !isWalkableFast(current.x, current.y + d.dy, mapId)) {
          continue;
        }
      }
      const nKey = key(nx, ny);
      if (closed.has(nKey)) continue;

      const tentativeG = current.g + d.cost;
      const prevG = bestG.get(nKey);
      if (prevG === undefined || tentativeG < prevG) {
        bestG.set(nKey, tentativeG);
        open.push({
          x: nx,
          y: ny,
          g: tentativeG,
          f: tentativeG + Math.hypot(gx - nx, gy - ny),
          parent: current,
        });
      }
    }
  }

  return reconstructPath(bestNode);
}

function reconstructPath(endNode: Node): GridPoint[] {
  const path: GridPoint[] = [];
  let cur: Node | null = endNode;
  while (cur && cur.parent) {
    path.push({ x: cur.x, y: cur.y });
    cur = cur.parent;
  }
  path.reverse();
  return path;
}
