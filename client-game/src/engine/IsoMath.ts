export const TILE_WIDTH = 64;
export const TILE_HEIGHT = 32;

export function worldToScreen(wx: number, wy: number): { sx: number; sy: number } {
  return {
    sx: (wx - wy) * (TILE_WIDTH / 2),
    sy: (wx + wy) * (TILE_HEIGHT / 2),
  };
}

export function screenToWorld(sx: number, sy: number): { wx: number; wy: number } {
  const halfW = TILE_WIDTH / 2;
  const halfH = TILE_HEIGHT / 2;
  const wx = (sx / halfW + sy / halfH) / 2;
  const wy = (sy / halfH - sx / halfW) / 2;
  return { wx, wy };
}
