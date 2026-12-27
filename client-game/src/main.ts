import './styles.css';
import {
  CLASSES,
  getAlignmentColor,
  getAlignmentLabel,
  getItemTemplate,
  getRegionNameAt,
  isInSafeZone,
  MAPS,
  POLYMORPHS,
  SKILLS,
  type AnnouncementEvent,
  type CastlePublicState,
  type ChatMessage,
  type GroundItemState,
  type InventoryItem,
  type NpcDef,
  type PlayerPrivateState,
  type ServerConfig,
  type UserProfile,
} from '@lineage/shared';
import { assets } from './engine/AssetLoader.js';
import { audio } from './engine/AudioManager.js';
import { GameRenderer } from './engine/GameRenderer.js';
import { getSvgIcon } from './engine/ItemIcons.js';
import { GameClient } from './net/GameClient.js';
import { BookmarkModal } from './ui/BookmarkModal.js';
import { InventoryModal } from './ui/InventoryModal.js';
import { LoginScreen } from './ui/LoginScreen.js';
import { MailModal } from './ui/MailModal.js';
import { MarketModal } from './ui/MarketModal.js';
import { PartyPanel } from './ui/PartyPanel.js';
import { PetPanel } from './ui/PetPanel.js';
import { PledgeModal } from './ui/PledgeModal.js';
import { PolymorphModal } from './ui/PolymorphModal.js';
import { PssModal } from './ui/PssModal.js';
import { ShopModal } from './ui/ShopModal.js';
import { SiegeModal } from './ui/SiegeModal.js';
import { SkillsElementModal } from './ui/SkillsElementModal.js';
import { TradeModal } from './ui/TradeModal.js';
import { WarehouseModal } from './ui/WarehouseModal.js';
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
let castlesState: CastlePublicState[] = [];
let unreadMailCount = 0;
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
  audio.stop();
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
      <div id="social-invite-bar" class="social-invite-bar"></div>
      <div id="player-context-menu" class="player-context-menu"></div>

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

      <!-- Party Sidebar (Left Edge below Nameplate) -->
      <div id="party-panel-root" class="party-panel-root" style="display:none;"></div>
      <!-- Pet & Summon Sidebar -->
      <div id="pet-panel-root" class="pet-panel-root"></div>

      <!-- Top-Center Quick Action Toolbar (between Nameplate & Minimap) -->
      <div class="hud-top-menu-bar">
        <div class="quick-menu-row">
          <button class="medieval-btn primary" id="btn-open-inv">行囊與衝裝 (I)</button>
          <button class="medieval-btn" id="btn-open-skills">技能書 (K)</button>
          <button class="medieval-btn" id="btn-open-pledge">血盟 (C)</button>
          <button class="medieval-btn" id="btn-open-market">擺攤／市集</button>
          <button class="medieval-btn" id="btn-open-siege">攻城戰</button>
          <button class="medieval-btn" id="btn-open-mail">信箱<span id="mail-unread-badge" class="mail-badge-dot" style="display:none;">0</span></button>
          <button class="medieval-btn" id="btn-open-poly">變身 (P)</button>
          <button class="medieval-btn" id="btn-open-bm">記憶 (B)</button>
          <button class="medieval-btn" id="btn-open-pss">PSS 輔助</button>
          <button class="medieval-btn" id="btn-open-map">世界地圖 (M)</button>
          <button class="medieval-btn" id="btn-pickup-near">拾取 (G)</button>
          <button class="medieval-btn" id="btn-toggle-audio">${audio.isMuted() ? '音效：關' : '音效：開'}</button>
          ${userProfile.role === 'gm' ? `<a href="${adminHref}" target="_blank" rel="noopener noreferrer" class="medieval-btn" style="text-decoration:none;color:#e8c468;">GM 中樞</a>` : ''}
          <button class="medieval-btn" id="btn-switch-char">切換角色</button>
        </div>
      </div>

      <!-- Top-Right Streaming Radar Minimap -->
      <div class="hud-top-right">
        <div class="medieval-panel minimap-wrap">
          <canvas id="minimap-canvas" width="152" height="152"></canvas>
        </div>
      </div>

      <!-- Bottom-Left Classic ChatBox -->
      <div class="medieval-panel hud-chat">
        <div id="chat-messages" class="chat-messages"></div>
        <form id="chat-form" class="chat-input-row">
          <input id="chat-input" type="text" placeholder="公頻 / @隊頻 / %盟頻 / /記憶 地名..." maxlength="160" />
          <button type="submit">發言</button>
        </form>
      </div>

      <!-- Active Buff Timer Bar above Bottom-Center HUD -->
      <div id="hud-buff-bar" class="hud-buff-bar"></div>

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
      <div id="poly-modal" class="modal-overlay"></div>
      <div id="bookmark-modal" class="modal-overlay"></div>
      <div id="pss-modal" class="modal-overlay"></div>
      <div id="trade-modal" class="modal-overlay"></div>
      <div id="warehouse-modal" class="modal-overlay"></div>
      <div id="pledge-modal" class="modal-overlay"></div>

      <!-- Death / Respawn Modal -->
      <div id="death-modal" class="modal-overlay">
        <div class="medieval-panel" style="padding:26px 32px;text-align:center;max-width:380px;">
          <h2 style="margin:0 0 8px;color:#d9534f;">你已力竭倒下</h2>
          <p style="font-size:13px;color:#d6c7ae;margin-bottom:18px;">點擊下方按鈕返回說話之島主城安全區重新整備；遺失經驗可至神殿向修女艾琳贖回。</p>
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

  const polyModal = new PolymorphModal(document.getElementById('poly-modal')!, {
    onPolymorph: (polyId, scrollItemId) => socket.emit('player:polymorph', { polyId, scrollItemId }),
  });

  const bookmarkModal = new BookmarkModal(document.getElementById('bookmark-modal')!, {
    onAdd: (name) => socket.emit('player:bookmarkAdd', { name }),
    onDelete: (bookmarkId) => socket.emit('player:bookmarkDelete', { bookmarkId }),
    onTeleport: (bookmarkId, scrollItemId) => socket.emit('player:teleportBookmark', { bookmarkId, scrollItemId }),
  });

  const pssModal = new PssModal(document.getElementById('pss-modal')!, {
    onSave: (patch) => socket.emit('player:setPssConfig', patch),
  });

  const tradeModal = new TradeModal(document.getElementById('trade-modal')!, {
    onAddItem: (inventoryItemId, quantity) => socket.emit('trade:addItem', { inventoryItemId, quantity }),
    onRemoveItem: (inventoryItemId) => socket.emit('trade:removeItem', { inventoryItemId }),
    onSetGold: (gold) => socket.emit('trade:setGold', { gold }),
    onLock: () => socket.emit('trade:lock'),
    onConfirm: () => socket.emit('trade:confirm'),
    onCancel: () => socket.emit('trade:cancel'),
  });

  const warehouseModal = new WarehouseModal(document.getElementById('warehouse-modal')!, {
    onOpenRequest: () => socket.emit('warehouse:open'),
    onDeposit: (p) => socket.emit('warehouse:deposit', p),
    onWithdraw: (p) => socket.emit('warehouse:withdraw', p),
  });

  const pledgeModal = new PledgeModal(document.getElementById('pledge-modal')!, {
    onOpenRequest: () => socket.emit('pledge:open'),
    onCreate: (name, emblem) => socket.emit('pledge:create', { name, emblem }),
    onInvite: (targetName) => socket.emit('pledge:invite', { targetName }),
    onLeave: () => socket.emit('pledge:leave'),
    onKick: (targetCharId) => socket.emit('pledge:kick', { targetCharId }),
    onSetRank: (targetCharId, rank) => socket.emit('pledge:setRank', { targetCharId, rank }),
    onDisband: () => socket.emit('pledge:disband'),
    onDeposit: (p) => socket.emit('pledge:deposit', p),
    onWithdraw: (p) => socket.emit('pledge:withdraw', p),
    onDeclareWar: (targetPledgeId) => socket.emit('pledge:declareWar', { targetPledgeId }),
    onEndWar: (targetPledgeId) => socket.emit('pledge:endWar', { targetPledgeId }),
  });

  const partyPanel = new PartyPanel(document.getElementById('party-panel-root')!, {
    onLeave: () => socket.emit('party:leave'),
    onKick: (targetCharId) => socket.emit('party:kick', { targetCharId }),
    onSetLootMode: (lootMode) => socket.emit('party:setLootMode', { lootMode }),
  });

  const invModal = new InventoryModal(document.getElementById('inventory-modal')!, {
    onEquip: (id) => socket.emit('player:equip', { inventoryItemId: id }),
    onUseItem: (id) => socket.emit('player:useItem', { inventoryItemId: id }),
    onEnchant: (scrollItemId, targetItemId) => socket.emit('player:enchant', { scrollItemId, targetItemId }),
    onAllocateStat: (stat) => socket.emit('player:allocateStat', { stat }),
    onOpenPolymorph: (scrollItemId) => polyModal.open(scrollItemId),
    onOpenBookmarks: (scrollItemId) => bookmarkModal.open(scrollItemId),
  });

  const shopModal = new ShopModal(document.getElementById('shop-modal')!, {
    onBuy: (npcId, itemTemplateId, quantity) => socket.emit('player:shopBuy', { npcId, itemTemplateId, quantity }),
    onSell: (npcId, inventoryItemId, quantity) => socket.emit('player:shopSell', { npcId, inventoryItemId, quantity }),
    onTeleport: (destinationId) => socket.emit('player:teleport', { destinationId }),
    onRedeemExp: (npcId) => socket.emit('player:redeemExp', { npcId }),
  });

  const worldMapModal = new WorldMapModal(document.getElementById('worldmap-modal')!);
  const viewportEl = document.querySelector('.game-viewport') as HTMLElement;

  const petPanel = new PetPanel(document.getElementById('pet-panel-root')!, {
    onCommand: (command, petId) => socket.emit('pet:command', { command, petId }),
    onFeed: (petId) => socket.emit('pet:feed', { petId }),
    onDismiss: (petId) => socket.emit('pet:dismiss', { petId }),
  });

  const marketModal = new MarketModal(viewportEl, {
    onSearch: (filters) => socket.emit('market:list', filters),
    onCreateListing: (inventoryItemId, quantity, price) =>
      socket.emit('market:create', { inventoryItemId, quantity, price }),
    onBuyListing: (listingId) => socket.emit('market:buy', { listingId }),
    onCancelListing: (listingId) => socket.emit('market:cancel', { listingId }),
    onOpenStall: (title, items) => socket.emit('stall:open', { title, items }),
    onCloseStall: () => socket.emit('stall:close'),
    onBuyFromStall: (sellerCharId, inventoryItemId, quantity) =>
      socket.emit('stall:buy', { sellerCharId, inventoryItemId, quantity }),
  });

  const skillsModal = new SkillsElementModal(viewportEl, {
    onCastSkill: (skillId) => socket.emit('player:skill', { skillId }),
    onBindHotbar: (hotbar) => socket.emit('player:setHotbar', { hotbar }),
    onChooseElfElement: (element) => socket.emit('elf:chooseElement', { element }),
  });

  const siegeModal = new SiegeModal(viewportEl, {
    onSetTax: (castleId, taxRate) => socket.emit('siege:setTax', { castleId, taxRate }),
    onWithdrawTreasury: (castleId) => socket.emit('siege:withdrawTreasury', { castleId }),
    onTeleportCastle: (destinationId) => socket.emit('player:teleport', { destinationId }),
  });

  const mailModal = new MailModal(viewportEl, {
    onRefresh: () => socket.emit('mail:list'),
    onClaim: (mailId) => socket.emit('mail:claim', { mailId }),
  });

  const ctxMenu = document.getElementById('player-context-menu')!;
  const hideContextMenu = () => {
    ctxMenu.classList.remove('open');
  };
  window.addEventListener('click', hideContextMenu);

  const inviteBar = document.getElementById('social-invite-bar')!;
  const showSocialInvite = (label: string, onAccept: () => void, onDecline: () => void) => {
    inviteBar.innerHTML = `
      <span class="invite-label">${escapeHtml(label)}</span>
      <button type="button" class="medieval-btn primary" id="inv-acc-btn" style="padding:3px 10px;font-size:11px;">接受</button>
      <button type="button" class="medieval-btn danger" id="inv-dec-btn" style="padding:3px 10px;font-size:11px;">婉拒</button>
    `;
    inviteBar.classList.add('visible');
    inviteBar.querySelector('#inv-acc-btn')?.addEventListener('click', () => {
      inviteBar.classList.remove('visible');
      onAccept();
    });
    inviteBar.querySelector('#inv-dec-btn')?.addEventListener('click', () => {
      inviteBar.classList.remove('visible');
      onDecline();
    });
  };

  // Unlock procedural Web Audio on first user interaction
  const unlockOnce = () => {
    audio.unlock();
    window.removeEventListener('pointerdown', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce);

  // Canvas Mouse Interactions (Priority: NPC / Portal / Siege / Monster / Player / Ground Item > Floor)
  canvas.addEventListener('mousemove', (e) => {
    renderer?.updateHover(e.clientX, e.clientY);
  });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!renderer) return;
    const hit = renderer.hitTest(e.clientX, e.clientY);
    if (hit.type === 'player') {
      const target = hit.player;
      ctxMenu.style.left = `${Math.min(window.innerWidth - 170, e.clientX)}px`;
      ctxMenu.style.top = `${Math.min(window.innerHeight - 150, e.clientY)}px`;
      ctxMenu.innerHTML = `
        <div class="ctx-head">${escapeHtml(target.name)} (Lv.${target.level})</div>
        ${target.stallTitle ? '<button type="button" id="ctx-stall">瀏覽個人攤位</button>' : ''}
        <button type="button" id="ctx-trade">發起面對面交易</button>
        <button type="button" id="ctx-party">邀請加入隊伍</button>
        <button type="button" id="ctx-pledge">邀請加入血盟</button>
      `;
      ctxMenu.classList.add('open');
      ctxMenu.querySelector('#ctx-stall')?.addEventListener('click', () => {
        socket.emit('stall:view', { sellerCharId: target.id });
        hideContextMenu();
      });
      ctxMenu.querySelector('#ctx-trade')?.addEventListener('click', () => {
        socket.emit('trade:request', { targetCharId: target.id });
        hideContextMenu();
      });
      ctxMenu.querySelector('#ctx-party')?.addEventListener('click', () => {
        socket.emit('party:invite', { targetCharId: target.id });
        hideContextMenu();
      });
      ctxMenu.querySelector('#ctx-pledge')?.addEventListener('click', () => {
        socket.emit('pledge:invite', { targetName: target.name });
        hideContextMenu();
      });
    } else if (
      hit.type === 'monster' &&
      (hit.monster.kind === 'wild_wolf' || hit.monster.kind === 'wild_doberman' || hit.monster.kind === 'wild_bear')
    ) {
      const mob = hit.monster;
      ctxMenu.style.left = `${Math.min(window.innerWidth - 170, e.clientX)}px`;
      ctxMenu.style.top = `${Math.min(window.innerHeight - 100, e.clientY)}px`;
      ctxMenu.innerHTML = `
        <div class="ctx-head">${escapeHtml(mob.name)}</div>
        <button type="button" id="ctx-tame">吹響馴獸哨子馴服</button>
      `;
      ctxMenu.classList.add('open');
      ctxMenu.querySelector('#ctx-tame')?.addEventListener('click', () => {
        socket.emit('pet:tame', { monsterId: mob.id });
        hideContextMenu();
      });
    } else {
      hideContextMenu();
    }
  });

  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !renderer) return;
    hideContextMenu();
    audio.unlock();
    const hit = renderer.hitTest(e.clientX, e.clientY);
    if (hit.type === 'npc') {
      audio.play('ui_click');
      if (hit.npc.role === 'warehouse') {
        warehouseModal.open();
      } else if (hit.npc.role === 'pledge_steward') {
        pledgeModal.open();
      } else if (hit.npc.role === 'market_broker' && selfState) {
        marketModal.openExchange(selfState.id, selfState.gold, inventory, selfState.stallTitle ?? null);
      } else if (hit.npc.role === 'elf_mentor' && selfState) {
        skillsModal.open(selfState, true);
      } else {
        shopModal.open(hit.npc);
      }
    } else if (hit.type === 'portal') {
      audio.play('teleport');
      socket.emit('portal:enter', { portalId: hit.portal.id });
    } else if (hit.type === 'siege_structure') {
      if (hit.target === 'crown') {
        socket.emit('siege:captureCrown', { castleId: hit.castleId });
      } else {
        socket.emit('siege:attackStructure', { castleId: hit.castleId, target: hit.target });
      }
    } else if (hit.type === 'monster') {
      renderer.setLockedTarget('monster', hit.monster.id);
      socket.emit('player:attack', { targetType: 'monster', targetId: hit.monster.id });
    } else if (hit.type === 'player') {
      if (hit.player.stallTitle) {
        audio.play('ui_click');
        socket.emit('stall:view', { sellerCharId: hit.player.id });
      } else {
        renderer.setLockedTarget('player', hit.player.id);
        socket.emit('player:attack', { targetType: 'player', targetId: hit.player.id });
      }
    } else if (hit.type === 'ground_item') {
      audio.play('loot');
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
  document.getElementById('btn-open-inv')?.addEventListener('click', () => {
    audio.play('ui_click');
    invModal.toggle();
  });
  document.getElementById('btn-open-skills')?.addEventListener('click', () => {
    audio.play('ui_click');
    if (selfState) skillsModal.open(selfState, false);
  });
  document.getElementById('btn-open-pledge')?.addEventListener('click', () => {
    audio.play('ui_click');
    pledgeModal.toggle();
  });
  document.getElementById('btn-open-market')?.addEventListener('click', () => {
    audio.play('ui_click');
    if (selfState) marketModal.openExchange(selfState.id, selfState.gold, inventory, selfState.stallTitle ?? null);
  });
  document.getElementById('btn-open-siege')?.addEventListener('click', () => {
    audio.play('ui_click');
    if (selfState) siegeModal.open(castlesState, selfState);
  });
  document.getElementById('btn-open-mail')?.addEventListener('click', () => {
    audio.play('ui_click');
    mailModal.open();
  });
  document.getElementById('btn-open-poly')?.addEventListener('click', () => {
    audio.play('ui_click');
    polyModal.toggle();
  });
  document.getElementById('btn-open-bm')?.addEventListener('click', () => {
    audio.play('ui_click');
    bookmarkModal.toggle();
  });
  document.getElementById('btn-open-pss')?.addEventListener('click', () => {
    audio.play('ui_click');
    pssModal.toggle();
  });
  document.getElementById('btn-open-map')?.addEventListener('click', () => {
    audio.play('ui_click');
    worldMapModal.toggle();
  });
  document.getElementById('btn-pickup-near')?.addEventListener('click', () => pickupNearestGroundItem());
  const btnAudio = document.getElementById('btn-toggle-audio');
  btnAudio?.addEventListener('click', () => {
    const muted = audio.toggleMute();
    btnAudio.textContent = muted ? '音效：關' : '音效：開';
    if (!muted) {
      audio.unlock();
      audio.play('level_up');
    }
  });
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
      if (
        tpl?.category === 'scroll_weapon' ||
        tpl?.category === 'scroll_armor' ||
        tpl?.category === 'scroll_weapon_blessed' ||
        tpl?.category === 'scroll_armor_blessed' ||
        tpl?.category === 'scroll_weapon_cursed' ||
        tpl?.category === 'scroll_armor_cursed'
      ) {
        invModal.open(item.id);
      } else if (tpl?.category === 'scroll_poly') {
        polyModal.open(item.id);
      } else if (tpl?.category === 'scroll_teleport_blessed') {
        bookmarkModal.open(item.id);
      } else {
        socket.emit('player:useItem', { inventoryItemId: item.id });
      }
    }
  }

  // Keyboard shortcuts (F1..F8, 1..8, I, P, B, M, G, Escape, Enter)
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
      polyModal.close();
      bookmarkModal.close();
      pssModal.close();
      warehouseModal.close();
      pledgeModal.close();
      marketModal.close();
      skillsModal.close();
      siegeModal.close();
      mailModal.close();
      hideContextMenu();
      return;
    }
    if (e.key === 'i' || e.key === 'I') {
      invModal.toggle();
      return;
    }
    if (e.key === 'k' || e.key === 'K') {
      if (selfState) skillsModal.open(selfState, false);
      return;
    }
    if (e.key === 'c' || e.key === 'C') {
      pledgeModal.toggle();
      return;
    }
    if (e.key === 'p' || e.key === 'P') {
      polyModal.toggle();
      return;
    }
    if (e.key === 'b' || e.key === 'B') {
      bookmarkModal.toggle();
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

  function formatRemaining(until: number | undefined, now: number): string {
    const sec = Math.max(0, Math.ceil(((until ?? 0) - now) / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`;
  }

  function updateMailBadge(count: number): void {
    unreadMailCount = count;
    const badge = document.getElementById('mail-unread-badge');
    if (!badge) return;
    if (count > 0) {
      badge.textContent = String(count);
      badge.style.display = 'inline-block';
    } else {
      badge.style.display = 'none';
    }
  }

  function renderHud(): void {
    if (!selfState) return;
    const s = selfState;
    const now = Date.now();

    const nameEl = document.getElementById('hud-name')!;
    nameEl.textContent = s.pledgeName ? `〔${s.pledgeEmblem ?? '盟'}〕${s.name}` : s.name;
    nameEl.style.color = getAlignmentColor(s.alignment, s.buffs.purpleUntil, now);

    const mapDef = MAPS[s.mapId ?? 'world'];
    const inSafe = s.mapId === 'world' && isInSafeZone(s.x, s.y);
    const zoneEl = document.getElementById('hud-zone')!;
    zoneEl.textContent = s.mapId !== 'world' ? `${mapDef.name}・禁飛戰鬥區` : getRegionNameAt(s.x, s.y);
    zoneEl.className = `zone-badge ${inSafe ? 'safe' : 'combat'}`;

    const weightTag =
      s.weightState === 'overloaded_82'
        ? ' ｜ [超重禁攻]'
        : s.weightState === 'heavy_50'
          ? ' ｜ [負重50%]'
          : '';
    const ptTag = s.statPoints > 0 ? ` ｜ 配點+${s.statPoints}` : '';
    document.getElementById('hud-sub')!.textContent = `Lv.${s.level} ${CLASSES[s.classType].name} ｜ ATK ${s.atk} ｜ AC ${s.ac}${ptTag}${weightTag}`;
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

    // Render live Active Buff Timer Bar
    const buffBar = document.getElementById('hud-buff-bar');
    if (buffBar) {
      const pills: string[] = [];
      if (s.buffs.hasteUntil > now) {
        pills.push(`<div class="buff-pill haste">一段加速 ${formatRemaining(s.buffs.hasteUntil, now)}</div>`);
      }
      if ((s.buffs.braveUntil ?? 0) > now) {
        pills.push(`<div class="buff-pill brave">二段加速 ${formatRemaining(s.buffs.braveUntil, now)}</div>`);
      }
      if ((s.buffs.wisdomUntil ?? 0) > now) {
        pills.push(`<div class="buff-pill wisdom">慎重魔導 ${formatRemaining(s.buffs.wisdomUntil, now)}</div>`);
      }
      if (s.buffs.polyId && (s.buffs.polyUntil ?? 0) > now) {
        const polyName = POLYMORPHS[s.buffs.polyId]?.name ?? s.buffs.polyId;
        pills.push(`<div class="buff-pill poly">變身：${polyName} ${formatRemaining(s.buffs.polyUntil, now)}</div>`);
      }
      if ((s.buffs.holyBarrierUntil ?? 0) > now) {
        pills.push(`<div class="buff-pill">聖結界 ${formatRemaining(s.buffs.holyBarrierUntil, now)}</div>`);
      }
      if ((s.buffs.counterBarrierUntil ?? 0) > now) {
        pills.push(`<div class="buff-pill">反擊屏障 ${formatRemaining(s.buffs.counterBarrierUntil, now)}</div>`);
      }
      if ((s.buffs.daylightUntil ?? 0) > now) {
        pills.push(`<div class="buff-pill">日光術 ${formatRemaining(s.buffs.daylightUntil, now)}</div>`);
      }
      if ((s.buffs.lanternUntil ?? 0) > now) {
        pills.push(`<div class="buff-pill">亞丁油燈 ${formatRemaining(s.buffs.lanternUntil, now)}</div>`);
      }
      if ((s.buffs.poisonUntil ?? 0) > now) {
        pills.push(`<div class="buff-pill debuff">中毒 ${formatRemaining(s.buffs.poisonUntil, now)}</div>`);
      }
      if ((s.buffs.paralyzeUntil ?? 0) > now) {
        pills.push(`<div class="buff-pill debuff">麻痺 ${formatRemaining(s.buffs.paralyzeUntil, now)}</div>`);
      }
      if (s.buffs.atkUpUntil > now) {
        pills.push(`<div class="buff-pill">攻擊增幅 ${formatRemaining(s.buffs.atkUpUntil, now)}</div>`);
      }
      if (s.buffs.defUpUntil > now) {
        pills.push(`<div class="buff-pill">防禦強化 ${formatRemaining(s.buffs.defUpUntil, now)}</div>`);
      }
      buffBar.innerHTML = pills.join('');
    }

    if (!draggingSlider) {
      paintAutoPotUi(s.autoPotionEnabled, s.autoPotionThreshold);
    }

    const pvpBtn = document.getElementById('btn-toggle-pvp')!;
    pvpBtn.textContent = s.pvpEnabled ? 'PVP：開啟' : 'PVP：關閉';
    pvpBtn.className = s.pvpEnabled ? 'medieval-btn danger' : 'medieval-btn';

    const deathModal = document.getElementById('death-modal')!;
    if (s.isDead) deathModal.classList.add('open');
    else deathModal.classList.remove('open');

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
      party: '#6ee7b7',
      pledge: '#c4b5fd',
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
      showLoginScreen('登入憑證已過期，請重新登入帳號。');
    }
  });

  const applyWorldInit = (payload: import('@lineage/shared').WorldInitPayload) => {
    setReconnectState(false);
    selfState = payload.self;
    inventory = payload.inventory;
    groundItems = payload.groundItems;
    npcs = payload.npcs;
    serverConfig = payload.config;
    if (payload.castles) castlesState = payload.castles;
    if (payload.pets) petPanel.setPets(payload.pets);
    updateMailBadge(selfState.unreadMailCount ?? unreadMailCount);
    renderer?.setState({
      mapId: selfState.mapId ?? 'world',
      self: selfState,
      players: payload.players,
      monsters: payload.monsters,
      pets: payload.pets ?? [],
      castles: payload.castles ?? castlesState,
      worldTimePhase: payload.worldTimePhase,
      npcs: payload.npcs,
      groundItems: payload.groundItems,
    });
    invModal.updateData(selfState, inventory, serverConfig);
    shopModal.updateData(selfState, inventory);
    polyModal.updateData(selfState, inventory);
    bookmarkModal.updateData(selfState, inventory);
    pssModal.updateData(selfState);
    tradeModal.updateInventory(inventory, selfState.gold);
    warehouseModal.updatePlayer(selfState, inventory);
    pledgeModal.updatePlayer(selfState, inventory);
    skillsModal.updateSelf(selfState);
    marketModal.updateState(selfState.id, selfState.gold, inventory, selfState.stallTitle ?? null);
    siegeModal.update(castlesState, selfState);
    partyPanel.setSelfId(selfState.id);
    worldMapModal.updateSelf(selfState);
    renderHud();
  };

  socket.on('world:init', applyWorldInit);
  socket.on('map:changed', applyWorldInit);

  socket.on('world:tick', (payload) => {
    groundItems = payload.groundItems;
    if (payload.castles) {
      castlesState = payload.castles;
      siegeModal.update(castlesState, selfState);
    }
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
        selfState.stallTitle = me.stallTitle ?? null;
        const coordsEl = document.getElementById('hud-coords');
        if (coordsEl) coordsEl.textContent = `座標 (${Math.round(me.x)}, ${Math.round(me.y)})`;
        const zoneEl = document.getElementById('hud-zone');
        if (zoneEl) {
          const mapId = payload.mapId ?? selfState.mapId ?? 'world';
          const inSafe = mapId === 'world' && isInSafeZone(me.x, me.y);
          zoneEl.textContent = mapId !== 'world' ? `${MAPS[mapId].name}・禁飛戰鬥區` : getRegionNameAt(me.x, me.y);
          zoneEl.className = `zone-badge ${inSafe ? 'safe' : 'combat'}`;
        }
        worldMapModal.updateSelf(selfState);
      }
    }
    renderer?.setState({
      mapId: payload.mapId ?? selfState?.mapId ?? 'world',
      self: selfState ?? undefined,
      players: payload.players,
      monsters: payload.monsters,
      pets: payload.pets ?? [],
      castles: payload.castles ?? castlesState,
      worldTimePhase: payload.worldTimePhase,
      groundItems: payload.groundItems,
    });
  });

  socket.on('self:stats', (payload) => {
    selfState = payload.self;
    inventory = payload.inventory;
    updateMailBadge(selfState.unreadMailCount ?? unreadMailCount);
    renderer?.setState({ mapId: selfState.mapId ?? 'world', self: selfState });
    invModal.updateData(selfState, inventory, serverConfig);
    shopModal.updateData(selfState, inventory);
    polyModal.updateData(selfState, inventory);
    bookmarkModal.updateData(selfState, inventory);
    pssModal.updateData(selfState);
    tradeModal.updateInventory(inventory, selfState.gold);
    warehouseModal.updatePlayer(selfState, inventory);
    pledgeModal.updatePlayer(selfState, inventory);
    skillsModal.updateSelf(selfState);
    marketModal.updateState(selfState.id, selfState.gold, inventory, selfState.stallTitle ?? null);
    siegeModal.update(castlesState, selfState);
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

  // Phase 2 Social & Economy Listeners
  socket.on('trade:invite', ({ fromCharId, fromName }) => {
    showSocialInvite(
      `[交易邀請] 【${fromName}】想與您進行面對面安全交易`,
      () => socket.emit('trade:respond', { fromCharId, accept: true }),
      () => socket.emit('trade:respond', { fromCharId, accept: false }),
    );
  });
  socket.on('trade:state', (state) => {
    tradeModal.setState(state);
  });
  socket.on('trade:closed', ({ reason, completed }) => {
    tradeModal.close();
    if (completed) audio.play('loot');
    appendChat({ id: String(Date.now()), channel: 'system', message: `[交易] ${reason}`, timestamp: Date.now() });
  });

  socket.on('warehouse:state', (doc) => {
    warehouseModal.setWarehouse(doc);
  });

  socket.on('party:inviteReceived', ({ fromCharId, fromName }) => {
    showSocialInvite(
      `[組隊邀請] 【${fromName}】邀請您加入冒險隊伍`,
      () => socket.emit('party:respond', { fromCharId, accept: true }),
      () => socket.emit('party:respond', { fromCharId, accept: false }),
    );
  });
  socket.on('party:state', (state) => {
    partyPanel.setState(state);
  });

  socket.on('pledge:inviteReceived', ({ pledgeId, pledgeName, inviterName }) => {
    showSocialInvite(
      `[血盟邀請] 【${inviterName}】邀請您加入血盟【${pledgeName}】`,
      () => socket.emit('pledge:respond', { pledgeId, accept: true }),
      () => socket.emit('pledge:respond', { pledgeId, accept: false }),
    );
  });
  socket.on('pledge:state', ({ pledge, allPledges }) => {
    pledgeModal.setState(pledge, allPledges);
  });

  // Phase 3 & 4 Listeners: Pets, Stalls, Global Exchange, Castle Siege, Mailbox
  socket.on('pet:list', ({ pets }) => {
    petPanel.setPets(pets);
  });
  socket.on('stall:detail', (view) => {
    marketModal.openStallViewer(view, selfState?.gold ?? 0);
  });
  socket.on('market:listings', ({ listings }) => {
    marketModal.setListings(listings);
  });
  socket.on('siege:state', ({ castles }) => {
    castlesState = castles;
    siegeModal.update(castlesState, selfState);
  });
  socket.on('mail:state', ({ mails, unreadCount }) => {
    updateMailBadge(unreadCount);
    mailModal.setMails(mails);
  });

  socket.on('system:kicked', (payload) => {
    intentionalDisconnect = true;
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
