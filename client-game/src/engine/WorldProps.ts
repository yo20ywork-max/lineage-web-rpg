import { getWorldMap, isInSafeZone, SAFE_ZONE } from '@lineage/shared';

export interface WorldPropPlacement {
  id: string;
  propKey: string;
  x: number;
  y: number;
  flipX?: boolean;
  scaleMult?: number;
}

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

let cachedProps: WorldPropPlacement[] | null = null;

/**
 * Deterministic architectural & wilderness set-dressing synchronized with shared/src/map.ts.
 * Does NOT alter server walkability — strictly enhances 2.5D medieval visual density.
 */
export function getWorldProps(): WorldPropPlacement[] {
  if (cachedProps) return cachedProps;
  const map = getWorldMap();
  const props: WorldPropPlacement[] = [];

  // 1. Talking Island Safe Zone Village Architecture (Monumental Lineage 1 proportions!)
  props.push(
    // Village center gothic gargoyle fountain
    { id: 'v_fountain', propKey: 'fountain_village', x: 16.0, y: 12.2 },

    // Medieval stone-and-timber village houses & Gunther's Blacksmith Workshop
    { id: 'v_house_nw', propKey: 'house_medieval', x: 10.6, y: 10.4 },
    { id: 'v_blacksmith_ne', propKey: 'blacksmith_shop', x: 21.4, y: 10.6 },
    { id: 'v_house_sw', propKey: 'house_medieval', x: 10.6, y: 21.3, flipX: true },
    { id: 'v_house_se', propKey: 'house_medieval', x: 21.5, y: 21.4 },

    // Gatehouse Stone Towers flanking all 4 village gates
    { id: 'gate_e1', propKey: 'gate_pillar', x: SAFE_ZONE.maxX, y: 13.6 },
    { id: 'gate_e2', propKey: 'gate_pillar', x: SAFE_ZONE.maxX, y: 18.4 },
    { id: 'gate_s1', propKey: 'gate_pillar', x: 13.6, y: SAFE_ZONE.maxY },
    { id: 'gate_s2', propKey: 'gate_pillar', x: 18.4, y: SAFE_ZONE.maxY },
    { id: 'gate_w1', propKey: 'gate_pillar', x: SAFE_ZONE.minX, y: 13.6 },
    { id: 'gate_w2', propKey: 'gate_pillar', x: SAFE_ZONE.minX, y: 18.4 },
    { id: 'gate_n1', propKey: 'gate_pillar', x: 13.6, y: SAFE_ZONE.minY },
    { id: 'gate_n2', propKey: 'gate_pillar', x: 18.4, y: SAFE_ZONE.minY },

    // Flickering Iron Fire Braziers lighting up the village plaza & gate entrances
    { id: 'brz_p1', propKey: 'brazier_fire', x: 14.3, y: 12.2 },
    { id: 'brz_p2', propKey: 'brazier_fire', x: 17.7, y: 12.2 },
    { id: 'brz_e1', propKey: 'brazier_fire', x: 23.3, y: 14.4 },
    { id: 'brz_e2', propKey: 'brazier_fire', x: 23.3, y: 17.6 },
    { id: 'brz_s1', propKey: 'brazier_fire', x: 14.4, y: 23.3 },
    { id: 'brz_s2', propKey: 'brazier_fire', x: 17.6, y: 23.3 },
    { id: 'brz_boss1', propKey: 'brazier_fire', x: 43.2, y: 44.0 },
    { id: 'brz_boss2', propKey: 'brazier_fire', x: 50.8, y: 44.0 },
  );

  // 2. Map tile-driven Gothic Walls, Ancient Pines, Gnarled Dead Trees & Gludin Ruins
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const tile = map.tiles[y][x];
      const h = hash2d(x, y);

      if (tile === 'wall') {
        // Place gothic stone fortress walls cleanly along village perimeter (every 2 tiles to prevent z-clutter)
        if (isInSafeZone(x, y)) {
          const isGateCorner =
            ((x === SAFE_ZONE.minX || x === SAFE_ZONE.maxX) && (y === 13 || y === 19)) ||
            ((y === SAFE_ZONE.minY || y === SAFE_ZONE.maxY) && (x === 13 || x === 19));
          if (!isGateCorner && (x + y) % 2 === 0) {
            props.push({
              id: `wall_${x}_${y}`,
              propKey: 'wall_gothic',
              x,
              y,
              flipX: y === SAFE_ZONE.minY || y === SAFE_ZONE.maxY,
            });
          }
        }
      } else if (tile === 'tree') {
        const isDead = x + y > 56 ? h > 0.35 : h > 0.65;
        props.push({
          id: `tree_${x}_${y}`,
          propKey: isDead ? 'tree_dead' : 'tree_pine',
          x,
          y,
          flipX: h > 0.5,
          scaleMult: 0.86 + h * 0.28,
        });
      } else if (tile === 'ruin') {
        props.push({
          id: `ruin_${x}_${y}`,
          propKey: 'ruin_pillar',
          x,
          y,
          flipX: h > 0.5,
        });
      }
    }
  }

  // 3. Atmospheric Gludin Wilderness Gravestones (Skeleton & Boss grounds)
  const tombs: Array<[number, number]> = [
    [34, 20], [38, 25], [32, 31], [41, 31], [45, 35],
    [36, 42], [38, 48], [44, 52], [51, 39], [28, 35],
  ];
  for (let i = 0; i < tombs.length; i++) {
    const [tx, ty] = tombs[i];
    props.push({
      id: `tomb_${i}`,
      propKey: 'gravestone',
      x: tx,
      y: ty,
      flipX: i % 2 === 1,
    });
  }

  cachedProps = props;
  return props;
}
