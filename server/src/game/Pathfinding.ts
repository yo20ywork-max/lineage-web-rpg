import { getWorldMap, isWalkable } from '@lineage/shared';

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

export function findNearestWalkable(x: number, y: number, maxRadius = 6): GridPoint | null {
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

export function findPath(
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  maxSteps = 450,
): GridPoint[] {
  const map = getWorldMap();
  const sx = Math.max(1, Math.min(map.width - 2, Math.round(startX)));
  const sy = Math.max(1, Math.min(map.height - 2, Math.round(startY)));

  const resolvedGoal = findNearestWalkable(
    Math.max(1, Math.min(map.width - 2, Math.round(goalX))),
    Math.max(1, Math.min(map.height - 2, Math.round(goalY))),
  );
  if (!resolvedGoal) return [];

  const gx = resolvedGoal.x;
  const gy = resolvedGoal.y;
  if (sx === gx && sy === gy) return [];

  const key = (x: number, y: number) => y * map.width + x;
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
    // Pick lowest f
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
      if (!isWalkable(nx, ny)) continue;
      // Prevent corner cutting on diagonals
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
