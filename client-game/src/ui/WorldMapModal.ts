import {
  BIOME_LABELS,
  getBiomeAt,
  getRegionNameAt,
  getWildernessScaling,
  MAP_HEIGHT,
  MAP_WIDTH,
  TELEPORT_DESTINATIONS,
  WORLD_CENTER_X,
  WORLD_CENTER_Y,
  WORLD_LANDMARKS,
  type BiomeType,
  type PlayerPrivateState,
} from '@lineage/shared';

const BIOME_PARCHMENT_COLORS: Record<BiomeType, string> = {
  capital: '#9c8354',
  gludin_forest: '#3d4f34',
  swamp_valley: '#2f453e',
  orc_wasteland: '#664a2d',
  cursed_graveyard: '#41474f',
  abyssal_scorched: '#4d231d',
  deep_sea: '#192a38',
  dark_mountains: '#2c2824',
};

const ZOOM_PRESETS = [
  { label: '全大陸 (20,000)', span: 20000 },
  { label: '遠征疆域 (4,000)', span: 4000 },
  { label: '核心王國 (900)', span: 900 },
  { label: '主城近郊 (360)', span: 360 },
];

export class WorldMapModal {
  private overlay: HTMLElement;
  private isOpen = false;
  private self: PlayerPrivateState | null = null;
  private centerX = WORLD_CENTER_X;
  private centerY = WORLD_CENTER_Y;
  private span = 900; // Default view frames all 5 handcrafted core landmarks cleanly

  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragCenterX = WORLD_CENTER_X;
  private dragCenterY = WORLD_CENTER_Y;

  constructor(overlay: HTMLElement) {
    this.overlay = overlay;
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });
  }

  updateSelf(self: PlayerPrivateState): void {
    this.self = self;
    if (this.isOpen) {
      this.drawMapCanvas();
    }
  }

  open(): void {
    this.isOpen = true;
    if (this.self) {
      this.centerX = Math.round(this.self.x);
      this.centerY = Math.round(this.self.y);
    }
    this.overlay.classList.add('open');
    this.renderShell();
    this.drawMapCanvas();
  }

  close(): void {
    this.isOpen = false;
    this.overlay.classList.remove('open');
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  private renderShell(): void {
    const px = Math.round(this.self?.x ?? WORLD_CENTER_X);
    const py = Math.round(this.self?.y ?? WORLD_CENTER_Y);
    const region = getRegionNameAt(px, py);

    this.overlay.innerHTML = `
      <div class="medieval-panel modal-box worldmap-box">
        <div class="modal-header">
          <div class="modal-title-group">
            <h3>亞丁大陸古羊皮卷地圖（20,000 × 20,000）</h3>
            <span class="modal-subtitle">目前位置：${region}（${px}, ${py}）・拖曳平移・滾輪縮放</span>
          </div>
          <div class="modal-header-right">
            <button class="medieval-btn" id="wm-locate-self">定位自身</button>
            <button class="medieval-btn" id="wm-close-btn">關閉 (M)</button>
          </div>
        </div>

        <div class="modal-body worldmap-body">
          <div class="wm-toolbar">
            <div class="wm-zoom-group">
              ${ZOOM_PRESETS.map(
                (z) =>
                  `<button class="medieval-btn ${this.span === z.span ? 'primary' : ''}" data-wm-span="${z.span}">${z.label}</button>`,
              ).join('')}
            </div>
            <div id="wm-cursor-info" class="wm-cursor-info">游標座標：(${px}, ${py})・${region}</div>
          </div>

          <div class="wm-main">
            <div class="wm-canvas-frame">
              <canvas id="wm-canvas" width="560" height="440"></canvas>
            </div>
            <div class="wm-sidebar">
              <div class="wm-side-title">核心地標與遠征點</div>
              <div class="wm-landmark-list">
                ${WORLD_LANDMARKS.map(
                  (lm) => `
                  <button class="wm-landmark-item" data-wm-jump="${lm.x},${lm.y}">
                    <span class="wm-dot" style="background:${lm.markerColor};"></span>
                    <div>
                      <div class="wm-lm-name">${lm.name}</div>
                      <div class="wm-lm-sub">(${lm.x}, ${lm.y})・${lm.subtitle}</div>
                    </div>
                  </button>
                `,
                ).join('')}
                ${TELEPORT_DESTINATIONS.filter((d) => !d.isLandmark)
                  .map(
                    (d) => `
                  <button class="wm-landmark-item" data-wm-jump="${d.x},${d.y}">
                    <span class="wm-dot" style="background:#7ea8d8;"></span>
                    <div>
                      <div class="wm-lm-name">${d.name}</div>
                      <div class="wm-lm-sub">(${d.x}, ${d.y})・${d.recommendedLevel}</div>
                    </div>
                  </button>
                `,
                  )
                  .join('')}
              </div>

              <div class="wm-side-title" style="margin-top:10px;">生態群系圖例</div>
              <div class="wm-legend">
                ${(Object.keys(BIOME_PARCHMENT_COLORS) as BiomeType[])
                  .map(
                    (b) =>
                      `<div class="wm-legend-item"><span style="background:${BIOME_PARCHMENT_COLORS[b]};"></span>${BIOME_LABELS[b]}</div>`,
                  )
                  .join('')}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    this.overlay.querySelector('#wm-close-btn')?.addEventListener('click', () => this.close());
    this.overlay.querySelector('#wm-locate-self')?.addEventListener('click', () => {
      this.centerX = Math.round(this.self?.x ?? WORLD_CENTER_X);
      this.centerY = Math.round(this.self?.y ?? WORLD_CENTER_Y);
      this.drawMapCanvas();
    });

    this.overlay.querySelectorAll<HTMLElement>('[data-wm-span]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.span = Number(btn.dataset.wmSpan);
        this.renderShell();
        this.drawMapCanvas();
      });
    });

    this.overlay.querySelectorAll<HTMLElement>('[data-wm-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [x, y] = (btn.dataset.wmJump || '10000,10000').split(',').map(Number);
        this.centerX = x;
        this.centerY = y;
        if (this.span > 1600) this.span = 900;
        this.drawMapCanvas();
      });
    });

    const canvas = this.overlay.querySelector('#wm-canvas') as HTMLCanvasElement | null;
    const cursorInfo = this.overlay.querySelector('#wm-cursor-info') as HTMLElement | null;
    if (canvas) {
      const toWorld = (clientX: number, clientY: number) => {
        const r = canvas.getBoundingClientRect();
        const nx = (clientX - r.left) / r.width - 0.5;
        const ny = (clientY - r.top) / r.height - 0.5;
        const wx = Math.max(0, Math.min(MAP_WIDTH - 1, Math.round(this.centerX + nx * this.span)));
        const wy = Math.max(0, Math.min(MAP_HEIGHT - 1, Math.round(this.centerY + ny * this.span * (canvas.height / canvas.width))));
        return { wx, wy };
      };

      canvas.addEventListener('mousedown', (e) => {
        this.isDragging = true;
        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;
        this.dragCenterX = this.centerX;
        this.dragCenterY = this.centerY;
      });

      window.addEventListener('mouseup', () => {
        this.isDragging = false;
      });

      canvas.addEventListener('mousemove', (e) => {
        if (this.isDragging) {
          const r = canvas.getBoundingClientRect();
          const dx = ((e.clientX - this.dragStartX) / r.width) * this.span;
          const dy = ((e.clientY - this.dragStartY) / r.height) * this.span * (canvas.height / canvas.width);
          this.centerX = Math.max(0, Math.min(MAP_WIDTH - 1, Math.round(this.dragCenterX - dx)));
          this.centerY = Math.max(0, Math.min(MAP_HEIGHT - 1, Math.round(this.dragCenterY - dy)));
          this.drawMapCanvas();
        }
        const { wx, wy } = toWorld(e.clientX, e.clientY);
        const scale = getWildernessScaling(wx, wy);
        if (cursorInfo) {
          cursorInfo.textContent = `游標座標：(${wx}, ${wy})・${scale.regionName}・強度倍率 ${scale.hpMult.toFixed(1)}x`;
        }
      });

      canvas.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const factor = e.deltaY > 0 ? 1.35 : 0.74;
          this.span = Math.max(200, Math.min(20000, Math.round(this.span * factor)));
          this.drawMapCanvas();
        },
        { passive: false },
      );
    }
  }

  private drawMapCanvas(): void {
    const canvas = this.overlay.querySelector('#wm-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cw = canvas.width;
    const ch = canvas.height;
    const spanX = this.span;
    const spanY = this.span * (ch / cw);
    const minX = this.centerX - spanX / 2;
    const minY = this.centerY - spanY / 2;

    // Sample biomes onto an antique dark-parchment cartography grid (4px blocks = 140x110 samples, < 4ms!)
    const step = 4;
    ctx.fillStyle = '#12100d';
    ctx.fillRect(0, 0, cw, ch);

    for (let py = 0; py < ch; py += step) {
      const wy = Math.floor(minY + (py / ch) * spanY);
      for (let px = 0; px < cw; px += step) {
        const wx = Math.floor(minX + (px / cw) * spanX);
        if (wx < 0 || wy < 0 || wx >= MAP_WIDTH || wy >= MAP_HEIGHT) {
          ctx.fillStyle = '#0a0908';
        } else {
          const b = getBiomeAt(wx, wy);
          ctx.fillStyle = BIOME_PARCHMENT_COLORS[b];
        }
        ctx.fillRect(px, py, step, step);
      }
    }

    // Parchment aged sepia vignette & subtle latitude/longitude cartography lines
    ctx.save();
    ctx.strokeStyle = 'rgba(214, 184, 124, 0.14)';
    ctx.lineWidth = 1;
    const gridUnit = spanX > 8000 ? 2500 : spanX > 2000 ? 500 : 100;
    const firstGX = Math.ceil(minX / gridUnit) * gridUnit;
    for (let gx = firstGX; gx < minX + spanX; gx += gridUnit) {
      const sx = ((gx - minX) / spanX) * cw;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, ch);
      ctx.stroke();
    }
    const firstGY = Math.ceil(minY / gridUnit) * gridUnit;
    for (let gy = firstGY; gy < minY + spanY; gy += gridUnit) {
      const sy = ((gy - minY) / spanY) * ch;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(cw, sy);
      ctx.stroke();
    }

    const toScreen = (wx: number, wy: number) => ({
      sx: ((wx - minX) / spanX) * cw,
      sy: ((wy - minY) / spanY) * ch,
    });

    // Draw Core Landmarks
    ctx.font = 'bold 11px "Noto Serif TC", Georgia, serif';
    ctx.textAlign = 'center';
    for (const lm of WORLD_LANDMARKS) {
      const p = toScreen(lm.x, lm.y);
      if (p.sx < -40 || p.sx > cw + 40 || p.sy < -30 || p.sy > ch + 30) continue;
      ctx.fillStyle = 'rgba(10, 8, 6, 0.85)';
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = lm.markerColor;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(8, 6, 5, 0.92)';
      ctx.strokeText(lm.name, p.sx, p.sy - 10);
      ctx.fillStyle = '#f2e4c4';
      ctx.fillText(lm.name, p.sx, p.sy - 10);
    }

    // Draw distant expedition waypoints when zoomed out
    if (this.span >= 2000) {
      ctx.font = '10px "Noto Serif TC", Georgia, serif';
      for (const d of TELEPORT_DESTINATIONS) {
        if (d.isLandmark) continue;
        const p = toScreen(d.x, d.y);
        if (p.sx < 0 || p.sx > cw || p.sy < 0 || p.sy > ch) continue;
        ctx.fillStyle = '#7ea8d8';
        ctx.fillRect(p.sx - 3, p.sy - 3, 6, 6);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(8, 6, 5, 0.9)';
        ctx.strokeText(d.name, p.sx, p.sy - 8);
        ctx.fillStyle = '#c8ddf4';
        ctx.fillText(d.name, p.sx, p.sy - 8);
      }
    }

    // Draw Player Live Position
    if (this.self) {
      const me = toScreen(this.self.x, this.self.y);
      if (me.sx >= 0 && me.sx <= cw && me.sy >= 0 && me.sy <= ch) {
        ctx.strokeStyle = 'rgba(92, 232, 134, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(me.sx, me.sy, 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.arc(me.sx, me.sy, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Antique border vignette
    const vig = ctx.createRadialGradient(cw / 2, ch / 2, cw * 0.28, cw / 2, ch / 2, cw * 0.65);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(10, 7, 4, 0.52)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();
  }
}
