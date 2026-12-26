import { isWalkable, MAP_HEIGHT, MAP_WIDTH, WORLD_BORDER_MARGIN } from '@lineage/shared';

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

export function findNearestWalkable(x: number, y: number, maxRadius = 8): GridPoint | null {
  const sx = Math.round(x);
  const sy = Math.round(y);
  if (isWalkable(sx, sy)) return { x: sx, y: sy };

  for (let r = 1; r <= maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        if (isWalkable(sx + dx, sy + dy)) {
          return { x: sx + dx, y: sy + dy };
        }
      }
    }
  }
  return null;
}

/**
 * Local bounded A* pathfinder for the 20,000 x 20,000 streaming world.
 * Caps single-query distance to 48 tiles and limits node expansions so 20 TPS never blocks.
 */
export function findPath(
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  maxSteps = 420,
): GridPoint[] {
  const minB = WORLD_BORDER_MARGIN;
  const maxBX = MAP_WIDTH - WORLD_BORDER_MARGIN - 1;
  const maxBY = MAP_HEIGHT - WORLD_BORDER_MARGIN - 1;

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

  const resolvedGoal = findNearestWalkable(clampedGx, clampedGy, 6);
  if (!resolvedGoal) return [];

  const gx = resolvedGoal.x;
  const gy = resolvedGoal.y;
  if (sx === gx && sy === gy) return [];

  // Use string/offset key relative to start to stay safely within 32-bit int range even at (19999, 19999)
  const key = (x: number, y: number) => (y - sy + 128) * 256 + (x - sx + 128);
  const open: Node[] = [];
  const openMap = new Map<number, Node>();
  const closed = new Set<number>();

  const startNode: Node = {
    x: sx,
    y: sy,
    g: 0,
    f: Math.hypot(gx - sx, gy - sy),
    parent: null,
  };
  open.push(startNode);
  openMap.set(key(sx, sy), startNode);

  let iterations = 0;
  let bestNode = startNode;
  let bestDist = Math.hypot(gx - sx, gy - sy);

  while (open.length > 0 && iterations < maxSteps) {
    iterations++;
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const current = open.splice(bestIdx, 1)[0];
    const cKey = key(current.x, current.y);
    openMap.delete(cKey);
    closed.add(cKey);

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
      if (!isWalkable(nx, ny)) continue;
      if (d.dx !== 0 && d.dy !== 0) {
        if (!isWalkable(current.x + d.dx, current.y) || !isWalkable(current.x, current.y + d.dy)) {
          continue;
        }
      }
      const nKey = key(nx, ny);
      if (closed.has(nKey)) continue;

      const tentativeG = current.g + d.cost;
      const existing = openMap.get(nKey);
      if (!existing) {
        const node: Node = {
          x: nx,
          y: ny,
          g: tentativeG,
          f: tentativeG + Math.hypot(gx - nx, gy - ny),
          parent: current,
        };
        open.push(node);
        openMap.set(nKey, node);
      } else if (tentativeG < existing.g) {
        existing.g = tentativeG;
        existing.f = tentativeG + Math.hypot(gx - nx, gy - ny);
        existing.parent = current;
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
