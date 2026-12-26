import './styles.css';
import {
  CLASSES,
  getAlignmentColor,
  getAlignmentLabel,
  getItemTemplate,
  getRegionNameAt,
  isInSafeZone,
  SKILLS,
  type AnnouncementEvent,
  type ChatMessage,
  type GroundItemState,
  type InventoryItem,
  type NpcDef,
  type PlayerPrivateState,
  type ServerConfig,
  type UserProfile,
} from '@lineage/shared';
import { assets } from './engine/AssetLoader.js';
import { GameRenderer } from './engine/GameRenderer.js';
import { getSvgIcon } from './engine/ItemIcons.js';
import { GameClient } from './net/GameClient.js';
import { InventoryModal } from './ui/InventoryModal.js';
import { LoginScreen } from './ui/LoginScreen.js';
import { ShopModal } from './ui/ShopModal.js';
import { WorldMapModal } from './ui/WorldMapModal.js';

void assets.loadAll();
const appRoot = document.getElementById('app')!;
const client = new GameClient();

let renderer: GameRenderer | null = null;
let activeLoginScreen: LoginScreen | null = null;
let selfState: PlayerPrivateState | null = null;
let inventory: InventoryItem[] = [];
let groundItems: GroundItemState[] = [];
let npcs: NpcDef[] = [];
let serverConfig: ServerConfig = { expRate: 1, dropRate: 1, enchantBaseSuccessRate: 33 };
let announcementTimer: number | null = null;
let gmToastTimer: number | null = null;
let hudTickInterval: number | null = null;

function showLoginScreen(errorMessage?: string): void {
  if (renderer) {
    renderer.stop();
    renderer = null;
  }
  if (hudTickInterval) {
    clearInterval(hudTickInterval);
    hudTickInterval = null;
  }
  activeLoginScreen?.destroy();
  activeLoginScreen = new LoginScreen(appRoot, client, (characterId, userProfile) => {
    enterGameWorld(characterId, userProfile);
  });
  activeLoginScreen.init(errorMessage);
}

function enterGameWorld(characterId: string, userProfile: UserProfile): void {
  const socket = client.connectSocket();
  const adminHref = window.location.port === '5173' ? 'http://localhost:5174/admin/' : '/admin/';

  // Classic Lineage 1 Dark-Iron & Embossed Bronze HUD (ZERO native browser form controls, ZERO emojis)
  appRoot.innerHTML = `
    <div class="game-viewport">
      <canvas id="game-canvas"></canvas>

      <!-- Top Marquee Announcement & Subtle Reconnect Banner -->
      <div id="reconnect-banner" class="reconnect-banner"><span class="reconnect-dot"></span><span id="reconnect-text">重新連線中…</span></div>
      <div id="announcement-bar" class="announcement-bar"></div>
      <div id="gm-toast" class="gm-toast"></div>

      <!-- Top-Left Nameplate & Region -->
      <div id="hud-top-left" class="medieval-panel hud-top-left">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <strong id="hud-name" style="font-size:15px;">連線中...</strong>
          <span id="hud-zone" class="zone-badge safe">說話之島主城・安全區</span>
        </div>
        <div id="hud-sub" style="font-size:12px;color:#c8b698;margin-top:3px;">Lv.1 冒險者</div>
        <div id="hud-align" style="font-size:11px;color:#93c5fd;margin-top:2px;">正義值 0（中立旅人）</div>
        <div style="display:flex;justify-content:space-between;font-size:11px;color:#a8987c;margin-top:4px;">
          <span id="hud-gold" style="color:#e0b85c;font-weight:700;">金幣 0</span>
          <span id="hud-coords">座標 (10000, 10000)</span>
        </div>
      </div>

      <!-- Top-Right Streaming Radar Minimap & Menu Buttons -->
      <div class="hud-top-right">
        <div class="medieval-panel minimap-wrap">
          <canvas id="minimap-canvas" width="152" height="152"></canvas>
        </div>
        <div class="quick-menu-row">
          <button class="medieval-btn primary" id="btn-open-inv">行囊與衝裝 (I)</button>
          <button class="medieval-btn" id="btn-open-map">世界地圖 (M)</button>
          <button class="medieval-btn" id="btn-pickup-near">拾取 (G)</button>
          ${userProfile.role === 'gm' ? `<a href="${adminHref}" target="_blank" rel="noopener noreferrer" class="medieval-btn" style="text-decoration:none;color:#e8c468;">GM 中樞</a>` : ''}
          <button class="medieval-btn" id="btn-switch-char">切換角色</button>
        </div>
      </div>

      <!-- Bottom-Left Classic ChatBox -->
      <div class="medieval-panel hud-chat">
        <div id="chat-messages" class="chat-messages"></div>
        <form id="chat-form" class="chat-input-row">
          <input id="chat-input" type="text" placeholder="按 Enter 輸入公頻訊息..." maxlength="160" />
          <button type="submit">發言</button>
        </form>
      </div>

      <!-- Bottom-Center Classic Embossed Lineage 1 Status & Hotbar -->
      <div class="medieval-panel hud-bottom-center">
        <div class="bars-row">
          <div class="stat-bar">
            <div id="bar-hp-fill" class="stat-bar-fill hp" style="width:100%;"></div>
            <div id="bar-hp-text" class="stat-bar-text">HP 0 / 0</div>
          </div>
          <div class="stat-bar">
            <div id="bar-mp-fill" class="stat-bar-fill mp" style="width:100%;"></div>
            <div id="bar-mp-text" class="stat-bar-text">MP 0 / 0</div>
          </div>
        </div>
        <div class="stat-bar exp-bar">
          <div id="bar-exp-fill" class="stat-bar-fill exp" style="width:0%;"></div>
          <div id="bar-exp-text" class="stat-bar-text">EXP 0%</div>
        </div>
        <div class="hotbar-row">
          <div id="hotbar-slots" class="hotbar-slots"></div>
          <div class="hud-controls-mini">
            <!-- 100% Custom Bronze Auto-Potion Switch & Threshold Slider (ZERO native blue inputs!) -->
            <div class="bronze-autopot-row">
              <button type="button" id="btn-auto-pot-toggle" class="bronze-switch" role="switch" aria-checked="false" title="切換自動飲用紅水">
                <span class="bronze-switch-track"><span class="bronze-switch-thumb"></span></span>
                <span class="bronze-switch-label">自動喝水</span>
              </button>
              <div id="bronze-pot-slider" class="bronze-slider" role="slider" aria-valuemin="20" aria-valuemax="90" aria-valuenow="60" tabindex="0" title="拖曳調整自動喝水血量門檻">
                <div class="bronze-slider-track">
                  <div id="bronze-pot-fill" class="bronze-slider-fill" style="width:57%;"></div>
                </div>
                <div id="bronze-pot-knob" class="bronze-slider-knob" style="left:57%;"></div>
              </div>
              <span id="lbl-auto-pot" class="bronze-pot-pct">60%</span>
            </div>
            <div style="display:flex;gap:5px;">
              <button class="medieval-btn" id="btn-toggle-pvp" style="padding:3px 8px;font-size:11px;flex:1;">PVP：關閉</button>
              <button class="medieval-btn" id="btn-nearest-mob" style="padding:3px 8px;font-size:11px;">出城尋怪</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Modals -->
      <div id="inventory-modal" class="modal-overlay"></div>
      <div id="shop-modal" class="modal-overlay"></div>
      <div id="worldmap-modal" class="modal-overlay"></div>

      <!-- Death / Respawn Modal -->
      <div id="death-modal" class="modal-overlay">
        <div class="medieval-panel" style="padding:26px 32px;text-align:center;max-width:380px;">
          <h2 style="margin:0 0 8px;color:#d9534f;">你已力竭倒下</h2>
          <p style="font-size:13px;color:#d6c7ae;margin-bottom:18px;">點擊下方按鈕返回說話之島主城安全區重新整備。</p>
          <button id="btn-respawn" class="medieval-btn primary" style="padding:10px 26px;font-size:15px;">回城復活</button>
        </div>
      </div>
    </div>
  `;

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
  renderer = new GameRenderer(canvas, minimapCanvas);
  renderer.start();

  const onResize = () => renderer?.resize();
  window.addEventListener('resize', onResize);

  const invModal = new InventoryModal(document.getElementById('inventory-modal')!, {
    onEquip: (id) => socket.emit('player:equip', { inventoryItemId: id }),
    onUseItem: (id) => socket.emit('player:useItem', { inventoryItemId: id }),
    onEnchant: (scrollItemId, targetItemId) => socket.emit('player:enchant', { scrollItemId, targetItemId }),
  });

  const shopModal = new ShopModal(document.getElementById('shop-modal')!, {
    onBuy: (npcId, itemTemplateId, quantity) => socket.emit('player:shopBuy', { npcId, itemTemplateId, quantity }),
    onSell: (npcId, inventoryItemId, quantity) => socket.emit('player:shopSell', { npcId, inventoryItemId, quantity }),
    onTeleport: (destinationId) => socket.emit('player:teleport', { destinationId }),
  });

  const worldMapModal = new WorldMapModal(document.getElementById('worldmap-modal')!);

  // Canvas Mouse Interactions (Priority: NPC / Monster / Player / Ground Item > Floor)
  canvas.addEventListener('mousemove', (e) => {
    renderer?.updateHover(e.clientX, e.clientY);
  });

  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !renderer) return;
    const hit = renderer.hitTest(e.clientX, e.clientY);
    if (hit.type === 'npc') {
      shopModal.open(hit.npc);
    } else if (hit.type === 'monster') {
      renderer.setLockedTarget('monster', hit.monster.id);
      socket.emit('player:attack', { targetType: 'monster', targetId: hit.monster.id });
    } else if (hit.type === 'player') {
      renderer.setLockedTarget('player', hit.player.id);
      socket.emit('player:attack', { targetType: 'player', targetId: hit.player.id });
    } else if (hit.type === 'ground_item') {
      socket.emit('player:pickup', { groundItemId: hit.item.id });
    } else {
      renderer.setMoveMarker(hit.wx, hit.wy);
      socket.emit('player:move', { targetX: hit.wx, targetY: hit.wy });
    }
  });

  // Chat Form
  const chatForm = document.getElementById('chat-form') as HTMLFormElement;
  const chatInput = document.getElementById('chat-input') as HTMLInputElement;
  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const msg = chatInput.value.trim();
    if (!msg) return;
    socket.emit('chat:send', { message: msg });
    chatInput.value = '';
    chatInput.blur();
  });

  // Quick Buttons
  document.getElementById('btn-open-inv')?.addEventListener('click', () => invModal.toggle());
  document.getElementById('btn-open-map')?.addEventListener('click', () => worldMapModal.toggle());
  document.getElementById('btn-pickup-near')?.addEventListener('click', () => pickupNearestGroundItem());
  let intentionalDisconnect = false;
  document.getElementById('btn-switch-char')?.addEventListener('click', () => {
    intentionalDisconnect = true;
    window.removeEventListener('resize', onResize);
    window.removeEventListener('keydown', onKeyDown);
    socket.disconnect();
    showLoginScreen();
  });

  // Custom Engraved Bronze Auto-Potion Switch & Slider
  const btnAutoPot = document.getElementById('btn-auto-pot-toggle') as HTMLButtonElement;
  const sliderEl = document.getElementById('bronze-pot-slider') as HTMLElement;
  const sliderFill = document.getElementById('bronze-pot-fill') as HTMLElement;
  const sliderKnob = document.getElementById('bronze-pot-knob') as HTMLElement;
  const lblAutoPot = document.getElementById('lbl-auto-pot') as HTMLElement;

  let localAutoEnabled = false;
  let localAutoThreshold = 60;
  let draggingSlider = false;

  const paintAutoPotUi = (enabled: boolean, threshold: number) => {
    localAutoEnabled = enabled;
    localAutoThreshold = threshold;
    btnAutoPot.classList.toggle('active', enabled);
    btnAutoPot.setAttribute('aria-checked', enabled ? 'true' : 'false');
    const pct = Math.max(0, Math.min(100, ((threshold - 20) / 70) * 100));
    sliderFill.style.width = `${pct}%`;
    sliderKnob.style.left = `${pct}%`;
    sliderEl.setAttribute('aria-valuenow', String(threshold));
    lblAutoPot.textContent = `${threshold}%`;
  };

  const emitAutoPot = () => {
    socket.emit('player:setAutoPotion', {
      enabled: localAutoEnabled,
      threshold: localAutoThreshold,
    });
  };

  btnAutoPot.addEventListener('click', () => {
    paintAutoPotUi(!localAutoEnabled, localAutoThreshold);
    emitAutoPot();
  });

  const updateSliderFromClientX = (clientX: number) => {
    const rect = sliderEl.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const stepped = Math.round((20 + ratio * 70) / 5) * 5;
    paintAutoPotUi(localAutoEnabled, Math.max(20, Math.min(90, stepped)));
  };

  sliderEl.addEventListener('mousedown', (e) => {
    draggingSlider = true;
    updateSliderFromClientX(e.clientX);
  });
  window.addEventListener('mousemove', (e) => {
    if (draggingSlider) updateSliderFromClientX(e.clientX);
  });
  window.addEventListener('mouseup', () => {
    if (draggingSlider) {
      draggingSlider = false;
      emitAutoPot();
    }
  });
  sliderEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      paintAutoPotUi(localAutoEnabled, Math.max(20, localAutoThreshold - 5));
      emitAutoPot();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      paintAutoPotUi(localAutoEnabled, Math.min(90, localAutoThreshold + 5));
      emitAutoPot();
    }
  });

  // PVP toggle
  document.getElementById('btn-toggle-pvp')?.addEventListener('click', () => {
    if (!selfState) return;
    socket.emit('player:togglePvp', { enabled: !selfState.pvpEnabled });
  });

  // Quick hunt button (walk out Capital East Gate toward Gludin Bridge hunting grounds)
  document.getElementById('btn-nearest-mob')?.addEventListener('click', () => {
    if (!selfState) return;
    if (isInSafeZone(selfState.x, selfState.y)) {
      renderer?.setMoveMarker(10028, 10000);
      socket.emit('player:move', { targetX: 10028, targetY: 10000 });
      appendChat({
        id: String(Date.now()),
        channel: 'system',
        message: '正前往說話之島東門外古魯丁森林狩獵區...',
        timestamp: Date.now(),
      });
    } else {
      const tx = Math.round(selfState.x + 12);
      const ty = Math.round(selfState.y);
      renderer?.setMoveMarker(tx, ty);
      socket.emit('player:move', { targetX: tx, targetY: ty });
    }
  });

  // Respawn button
  document.getElementById('btn-respawn')?.addEventListener('click', () => {
    socket.emit('player:respawn');
  });

  function pickupNearestGroundItem(): void {
    if (!selfState || groundItems.length === 0) return;
    let best: GroundItemState | null = null;
    let bestDist = Infinity;
    for (const gi of groundItems) {
      const d = Math.hypot(gi.x - selfState.x, gi.y - selfState.y);
      if (d < bestDist) {
        bestDist = d;
        best = gi;
      }
    }
    if (best) {
      socket.emit('player:pickup', { groundItemId: best.id });
    }
  }

  function triggerHotbarSlot(slotNum: number): void {
    if (!selfState) return;
    const slot = selfState.hotbar.find((s) => s.slot === slotNum);
    if (!slot) return;
    if (slot.kind === 'skill') {
      socket.emit('player:skill', { skillId: slot.refId });
    } else {
      const item = inventory.find((i) => i.itemTemplateId === slot.refId);
      if (!item) {
        appendChat({
          id: String(Date.now()),
          channel: 'system',
          message: `行囊中已沒有【${getItemTemplate(slot.refId)?.name ?? slot.refId}】。`,
          timestamp: Date.now(),
        });
        return;
      }
      const tpl = getItemTemplate(item.itemTemplateId);
      if (tpl?.category === 'scroll_weapon' || tpl?.category === 'scroll_armor') {
        invModal.open(item.id);
      } else {
        socket.emit('player:useItem', { inventoryItemId: item.id });
      }
    }
  }

  // Keyboard shortcuts (F1..F8, 1..8, I, M, G, Escape, Enter)
  const onKeyDown = (e: KeyboardEvent) => {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
      if (e.key === 'Escape') (document.activeElement as HTMLElement).blur();
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      chatInput.focus();
      return;
    }
    if (e.key === 'Escape') {
      invModal.close();
      shopModal.close();
      worldMapModal.close();
      return;
    }
    if (e.key === 'i' || e.key === 'I') {
      invModal.toggle();
      return;
    }
    if (e.key === 'm' || e.key === 'M') {
      worldMapModal.toggle();
      return;
    }
    if (e.key === 'g' || e.key === 'G') {
      pickupNearestGroundItem();
      return;
    }

    const fMatch = /^F([1-8])$/.exec(e.key);
    if (fMatch) {
      e.preventDefault();
      triggerHotbarSlot(Number(fMatch[1]));
      return;
    }
    if (/^[1-8]$/.test(e.key)) {
      triggerHotbarSlot(Number(e.key));
    }
  };
  window.addEventListener('keydown', onKeyDown);

  function renderHud(): void {
    if (!selfState) return;
    const s = selfState;

    const nameEl = document.getElementById('hud-name')!;
    nameEl.textContent = s.name;
    nameEl.style.color = getAlignmentColor(s.alignment, s.buffs.purpleUntil, Date.now());

    const inSafe = isInSafeZone(s.x, s.y);
    const zoneEl = document.getElementById('hud-zone')!;
    zoneEl.textContent = getRegionNameAt(s.x, s.y);
    zoneEl.className = `zone-badge ${inSafe ? 'safe' : 'combat'}`;

    document.getElementById('hud-sub')!.textContent = `Lv.${s.level} ${CLASSES[s.classType].name} ｜ ATK ${s.atk} ｜ DEF ${s.def}`;
    document.getElementById('hud-align')!.textContent = `正義值 ${s.alignment}（${getAlignmentLabel(s.alignment)}）`;
    document.getElementById('hud-gold')!.textContent = `金幣 ${s.gold.toLocaleString()}`;
    document.getElementById('hud-coords')!.textContent = `座標 (${Math.round(s.x)}, ${Math.round(s.y)})`;

    const hpPct = Math.max(0, Math.min(100, (s.hp / Math.max(1, s.maxHp)) * 100));
    const mpPct = Math.max(0, Math.min(100, (s.mp / Math.max(1, s.maxMp)) * 100));
    const expPct = Math.max(0, Math.min(100, (s.exp / Math.max(1, s.expToNext)) * 100));

    (document.getElementById('bar-hp-fill') as HTMLElement).style.width = `${hpPct}%`;
    document.getElementById('bar-hp-text')!.textContent = `HP ${s.hp} / ${s.maxHp}`;
    (document.getElementById('bar-mp-fill') as HTMLElement).style.width = `${mpPct}%`;
    document.getElementById('bar-mp-text')!.textContent = `MP ${s.mp} / ${s.maxMp}`;
    (document.getElementById('bar-exp-fill') as HTMLElement).style.width = `${expPct}%`;
    document.getElementById('bar-exp-text')!.textContent = `EXP ${s.exp} / ${s.expToNext} (${expPct.toFixed(1)}%)`;

    if (!draggingSlider) {
      paintAutoPotUi(s.autoPotionEnabled, s.autoPotionThreshold);
    }

    const pvpBtn = document.getElementById('btn-toggle-pvp')!;
    pvpBtn.textContent = s.pvpEnabled ? 'PVP：開啟' : 'PVP：關閉';
    pvpBtn.className = s.pvpEnabled ? 'medieval-btn danger' : 'medieval-btn';

    const deathModal = document.getElementById('death-modal')!;
    if (s.isDead) deathModal.classList.add('open');
    else deathModal.classList.remove('open');

    const now = Date.now();
    const hbWrap = document.getElementById('hotbar-slots')!;
    hbWrap.innerHTML = s.hotbar
      .map((slot) => {
        if (slot.kind === 'skill') {
          const sk = SKILLS[slot.refId];
          const readyAt = s.skillCooldowns[slot.refId] ?? 0;
          const rem = Math.max(0, Math.ceil((readyAt - now) / 1000));
          return `
            <div class="hotbar-slot" data-hotbar-slot="${slot.slot}" title="[F${slot.slot}] ${sk?.name ?? slot.refId} (MP ${sk?.mpCost ?? 0}) - ${sk?.description ?? ''}">
              <span class="hotbar-key">F${slot.slot}</span>
              ${sk ? getSvgIcon(sk.iconKey) : ''}
              ${rem > 0 ? `<div class="hotbar-cd">${rem}s</div>` : ''}
            </div>
          `;
        } else {
          const tpl = getItemTemplate(slot.refId);
          const totalQty = inventory
            .filter((i) => i.itemTemplateId === slot.refId)
            .reduce((acc, i) => acc + i.quantity, 0);
          return `
            <div class="hotbar-slot" data-hotbar-slot="${slot.slot}" title="[F${slot.slot}] ${tpl?.name ?? slot.refId} - ${tpl?.description ?? ''}" style="opacity:${totalQty > 0 ? 1 : 0.42};">
              <span class="hotbar-key">F${slot.slot}</span>
              ${tpl ? getSvgIcon(tpl.iconKey) : ''}
              <span class="hotbar-qty">${totalQty}</span>
            </div>
          `;
        }
      })
      .join('');

    hbWrap.querySelectorAll<HTMLElement>('[data-hotbar-slot]').forEach((el) => {
      el.addEventListener('click', () => triggerHotbarSlot(Number(el.dataset.hotbarSlot)));
    });
  }

  function appendChat(msg: ChatMessage): void {
    const box = document.getElementById('chat-messages');
    if (!box) return;
    const div = document.createElement('div');
    div.className = 'chat-line';
    const timeStr = new Date(msg.timestamp).toLocaleTimeString('zh-TW', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    const colorMap: Record<ChatMessage['channel'], string> = {
      public: '#f3e8d2',
      system: '#93c5fd',
      loot: '#68d388',
      enchant: '#f0cf72',
      boss: '#f5887c',
      pvp: '#fb7185',
      gm: '#78beff',
    };
    div.style.color = colorMap[msg.channel] ?? '#f3e8d2';
    if (msg.channel === 'public' && msg.sender) {
      const nameColor = getAlignmentColor(msg.senderAlignment ?? 0);
      div.innerHTML = `<span style="color:#78716c;">[${timeStr}]</span> <strong style="color:${nameColor};">${escapeHtml(msg.sender)}</strong>：${escapeHtml(msg.message)}`;
    } else {
      div.innerHTML = `<span style="color:#78716c;">[${timeStr}]</span> ${escapeHtml(msg.message)}`;
    }
    box.appendChild(div);
    while (box.children.length > 80) {
      box.removeChild(box.firstChild!);
    }
    box.scrollTop = box.scrollHeight;
  }

  function showAnnouncement(ann: AnnouncementEvent): void {
    const bar = document.getElementById('announcement-bar');
    if (!bar) return;
    bar.textContent = ann.message;
    bar.className = `announcement-bar visible ${ann.level}`;
    if (announcementTimer) window.clearTimeout(announcementTimer);
    announcementTimer = window.setTimeout(() => {
      bar.classList.remove('visible');
    }, 10000);
  }

  function showGmToast(text: string): void {
    const toast = document.getElementById('gm-toast');
    if (!toast) return;
    toast.textContent = text;
    toast.classList.add('visible');
    if (gmToastTimer) window.clearTimeout(gmToastTimer);
    gmToastTimer = window.setTimeout(() => {
      toast.classList.remove('visible');
    }, 6500);
  }

  hudTickInterval = window.setInterval(() => {
    if (selfState) renderHud();
  }, 500);

  // Socket Event Listeners (including transparent WebSocket auto-reconnect & token refresh)
  const reconnectBanner = document.getElementById('reconnect-banner');
  const reconnectText = document.getElementById('reconnect-text');

  const setReconnectState = (visible: boolean, label?: string) => {
    if (!reconnectBanner) return;
    if (label && reconnectText) reconnectText.textContent = label;
    reconnectBanner.classList.toggle('visible', visible);
  };

  socket.on('disconnect', (reason) => {
    if (intentionalDisconnect) return;
    setReconnectState(true, reason === 'io server disconnect' ? '伺服器重新啟動，正在重連…' : '連線暫時中斷，正在重新連線中…');
  });

  socket.on('connect_error', () => {
    if (intentionalDisconnect) return;
    setReconnectState(true, '重新連線中，正在恢復角色控制…');
  });

  socket.io.on('reconnect_attempt', (attempt) => {
    if (intentionalDisconnect) return;
    setReconnectState(true, `重新連線中（第 ${attempt} 次）…`);
  });

  socket.on('connect', async () => {
    try {
      const idToken = await client.getIdToken(true);
      socket.emit('auth:join', { idToken, characterId }, (res) => {
        if (!res?.ok) {
          intentionalDisconnect = true;
          window.removeEventListener('resize', onResize);
          window.removeEventListener('keydown', onKeyDown);
          socket.disconnect();
          showLoginScreen(res?.error || '無法進入世界');
        }
      });
    } catch {
      intentionalDisconnect = true;
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      socket.disconnect();
      showLoginScreen('登入憑證已過期，請重新使用 Google 帳號登入。');
    }
  });

  socket.on('world:init', (payload) => {
    setReconnectState(false);
    selfState = payload.self;
    inventory = payload.inventory;
    groundItems = payload.groundItems;
    npcs = payload.npcs;
    serverConfig = payload.config;
    renderer?.setState({
      self: selfState,
      players: payload.players,
      monsters: payload.monsters,
      npcs: payload.npcs,
      groundItems: payload.groundItems,
    });
    invModal.updateData(selfState, inventory, serverConfig);
    shopModal.updateData(selfState, inventory);
    worldMapModal.updateSelf(selfState);
    renderHud();
  });

  socket.on('world:tick', (payload) => {
    groundItems = payload.groundItems;
    if (selfState) {
      const me = payload.players.find((p) => p.id === selfState!.id);
      if (me) {
        selfState.x = me.x;
        selfState.y = me.y;
        selfState.hp = me.hp;
        selfState.mp = me.mp;
        selfState.isDead = me.isDead;
        selfState.buffs = me.buffs;
        selfState.weaponEnchant = me.weaponEnchant;
        const coordsEl = document.getElementById('hud-coords');
        if (coordsEl) coordsEl.textContent = `座標 (${Math.round(me.x)}, ${Math.round(me.y)})`;
        const zoneEl = document.getElementById('hud-zone');
        if (zoneEl) {
          const inSafe = isInSafeZone(me.x, me.y);
          zoneEl.textContent = getRegionNameAt(me.x, me.y);
          zoneEl.className = `zone-badge ${inSafe ? 'safe' : 'combat'}`;
        }
        worldMapModal.updateSelf(selfState);
      }
    }
    renderer?.setState({
      self: selfState ?? undefined,
      players: payload.players,
      monsters: payload.monsters,
      groundItems: payload.groundItems,
    });
  });

  socket.on('self:stats', (payload) => {
    selfState = payload.self;
    inventory = payload.inventory;
    renderer?.setState({ self: selfState });
    invModal.updateData(selfState, inventory, serverConfig);
    shopModal.updateData(selfState, inventory);
    worldMapModal.updateSelf(selfState);
    renderHud();
  });

  socket.on('combat:event', (evt) => {
    renderer?.pushCombatEvent(evt);
  });

  socket.on('chat:message', (msg) => {
    appendChat(msg);
  });

  socket.on('system:announcement', (ann) => {
    showAnnouncement(ann);
  });

  socket.on('gm:itemReceived', (payload) => {
    const ench = payload.enchantLevel > 0 ? `+${payload.enchantLevel} ` : '';
    showGmToast(`[GM 獎勵] 收到即時派發道具：【${ench}${payload.itemName}】x${payload.quantity}（已存入行囊）`);
  });

  socket.on('config:updated', (cfg) => {
    serverConfig = cfg;
    if (selfState) {
      invModal.updateData(selfState, inventory, serverConfig);
    }
  });

  socket.on('system:kicked', (payload) => {
    window.removeEventListener('resize', onResize);
    window.removeEventListener('keydown', onKeyDown);
    socket.disconnect();
    showLoginScreen(`已斷線：${payload.reason}`);
  });
}

function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

showLoginScreen();
