export interface TerrainEntry {
  src: string;
  size: number;
}

export interface DecalEntry {
  src: string;
  renderWidth: number;
}

export interface PropLightSpec {
  color: string;
  radius: number;
  intensity: number;
}

export interface PropEntry {
  src: string;
  renderWidth?: number;
  renderHeight?: number;
  anchorX: number;
  anchorY: number;
  occludesPlayer?: boolean;
  light?: PropLightSpec;
}

export type AnimFrameSpec = number | number[];

export interface SpriteEntry {
  src: string;
  cols: number;
  rows: number;
  renderWidth?: number;
  renderHeight?: number;
  anchorX: number;
  anchorY: number;
  animations: {
    idle: AnimFrameSpec;
    walk: AnimFrameSpec;
    attack: AnimFrameSpec;
    hit?: AnimFrameSpec;
    death?: AnimFrameSpec;
  };
}

export interface AssetManifest {
  version: number;
  terrain: Record<string, TerrainEntry>;
  decals: Record<string, DecalEntry>;
  props: Record<string, PropEntry>;
  sprites: Record<string, SpriteEntry>;
  ui: Record<string, string>;
}

export interface LoadedProp {
  spec: PropEntry;
  img: HTMLImageElement;
  drawW: number;
  drawH: number;
}

export interface LoadedSprite {
  spec: SpriteEntry;
  img: HTMLImageElement;
  cellW: number;
  cellH: number;
  drawW: number;
  drawH: number;
  frames: {
    idle: number[];
    walk: number[];
    attack: number[];
    hit: number[];
    death: number[];
  };
}

function normalizeFrames(spec: AnimFrameSpec | undefined, fallback: number[]): number[] {
  if (spec === undefined) return fallback;
  if (Array.isArray(spec)) return spec.length > 0 ? spec : fallback;
  return [spec];
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load asset: ${src}`));
    img.src = src;
  });
}

// Graceful fallback mapping for upcoming v3 landmark props until AI art atlas drops in
const PROP_FALLBACKS: Record<string, string> = {
  church_gothic: 'house_medieval',
  market_stall: 'house_medieval',
  tree_pine_lush: 'tree_pine',
  tree_oak_ancient: 'tree_pine',
  bush_wild: 'tree_pine',
  stone_bridge: 'wall_gothic',
  orc_palisade: 'wall_gothic',
  orc_tent: 'house_medieval',
  campfire: 'brazier_fire',
  crates_barrels: 'gravestone',
  iron_fence: 'wall_gothic',
  broken_arch: 'ruin_pillar',
  dungeon_gate: 'gate_pillar',
  obsidian_pillar: 'ruin_pillar',
  mountain_rock: 'gate_pillar',
};

class AssetManager {
  private manifest: AssetManifest | null = null;
  private terrains = new Map<string, HTMLImageElement>();
  private decals = new Map<string, { spec: DecalEntry; img: HTMLImageElement }>();
  private props = new Map<string, LoadedProp>();
  private sprites = new Map<string, LoadedSprite>();
  private loadingPromise: Promise<void> | null = null;
  private ready = false;
  private listeners = new Set<() => void>();

  isReady(): boolean {
    return this.ready;
  }

  onReady(cb: () => void): () => void {
    if (this.ready) {
      cb();
      return () => {};
    }
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  loadAll(): Promise<void> {
    if (this.loadingPromise) return this.loadingPromise;
    this.loadingPromise = this.doLoad();
    return this.loadingPromise;
  }

  private async doLoad(): Promise<void> {
    try {
      const res = await fetch('/assets/manifest.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const manifest = (await res.json()) as AssetManifest;
      this.manifest = manifest;

      const jobs: Promise<void>[] = [];

      for (const [key, entry] of Object.entries(manifest.terrain)) {
        jobs.push(
          loadImage(entry.src)
            .then((img) => {
              this.terrains.set(key, img);
            })
            .catch(() => {}),
        );
      }

      for (const [key, entry] of Object.entries(manifest.decals)) {
        jobs.push(
          loadImage(entry.src)
            .then((img) => {
              this.decals.set(key, { spec: entry, img });
            })
            .catch(() => {}),
        );
      }

      for (const [key, entry] of Object.entries(manifest.props)) {
        jobs.push(
          loadImage(entry.src)
            .then((img) => {
              const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
              let drawW: number;
              let drawH: number;
              if (entry.renderWidth) {
                drawW = entry.renderWidth;
                drawH = Math.round(drawW / aspect);
              } else if (entry.renderHeight) {
                drawH = entry.renderHeight;
                drawW = Math.round(drawH * aspect);
              } else {
                drawW = img.naturalWidth;
                drawH = img.naturalHeight;
              }
              this.props.set(key, { spec: entry, img, drawW, drawH });
            })
            .catch(() => {}),
        );
      }

      for (const [key, entry] of Object.entries(manifest.sprites)) {
        jobs.push(
          loadImage(entry.src)
            .then((img) => {
              const cols = Math.max(1, entry.cols || 1);
              const rows = Math.max(1, entry.rows || 1);
              const cellW = img.naturalWidth / cols;
              const cellH = img.naturalHeight / rows;
              const aspect = cellW / Math.max(1, cellH);
              let drawW: number;
              let drawH: number;
              if (entry.renderHeight) {
                drawH = entry.renderHeight;
                drawW = Math.round(drawH * aspect);
              } else if (entry.renderWidth) {
                drawW = entry.renderWidth;
                drawH = Math.round(drawW / aspect);
              } else {
                drawW = cellW;
                drawH = cellH;
              }
              const idle = normalizeFrames(entry.animations.idle, [0]);
              const walk = normalizeFrames(entry.animations.walk, idle);
              const attack = normalizeFrames(entry.animations.attack, idle);
              const hit = normalizeFrames(entry.animations.hit, idle);
              const death = normalizeFrames(entry.animations.death, idle);
              this.sprites.set(key, {
                spec: entry,
                img,
                cellW,
                cellH,
                drawW,
                drawH,
                frames: { idle, walk, attack, hit, death },
              });
            })
            .catch(() => {}),
        );
      }

      if (manifest.ui) {
        for (const src of Object.values(manifest.ui)) {
          jobs.push(loadImage(src).then(() => {}).catch(() => {}));
        }
      }

      await Promise.all(jobs);
      this.ready = true;
      for (const cb of this.listeners) cb();
      this.listeners.clear();
    } catch (err) {
      console.error('[AssetLoader] Failed to load asset manifest:', err);
    }
  }

  getManifest(): AssetManifest | null {
    return this.manifest;
  }

  getTerrain(key: string): HTMLImageElement | undefined {
    return this.terrains.get(key);
  }

  getDecal(key: string): { spec: DecalEntry; img: HTMLImageElement } | undefined {
    return this.decals.get(key);
  }

  getProp(key: string): LoadedProp | undefined {
    const direct = this.props.get(key);
    if (direct) return direct;
    const fb = PROP_FALLBACKS[key];
    return fb ? this.props.get(fb) : undefined;
  }

  getSprite(key: string): LoadedSprite | undefined {
    return this.sprites.get(key);
  }
}

export const assets = new AssetManager();
