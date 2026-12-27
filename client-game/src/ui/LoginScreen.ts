import {
  CLASSES,
  FIXED_LANDMARK_SPAWNS,
  getDefaultHotbar,
  getItemTemplate,
  MONSTERS,
  SKILLS,
  WORLD_NPCS,
  type CharacterDoc,
  type ClassType,
  type InventoryItem,
  type MonsterState,
  type PlayerPrivateState,
  type PlayerPublicState,
  type UserProfile,
} from '@lineage/shared';
import {
  onAuthSessionChanged,
  registerWithEmail,
  signInWithEmail,
  signInWithGoogleOAuth,
} from '../auth.js';
import { assets } from '../engine/AssetLoader.js';
import { GameRenderer } from '../engine/GameRenderer.js';
import { getSvgIcon } from '../engine/ItemIcons.js';
import { SpriteAtlas } from '../engine/SpriteAtlas.js';
import type { GameClient } from '../net/GameClient.js';
import { InventoryModal } from './InventoryModal.js';
import { WorldMapModal } from './WorldMapModal.js';

export class LoginScreen {
  private container: HTMLElement;
  private client: GameClient;
  private onEnterWorld: (characterId: string, user: UserProfile) => void;
  private atlas = new SpriteAtlas();

  private userProfile: UserProfile | null = null;
  private characters: CharacterDoc[] = [];
  private selectedCharId: string | null = null;
  private showCreateForm = false;
  private selectedClass: ClassType = 'knight';
  private authMode: 'login' | 'register' = 'login';
  private emailDraft = '';
  private errorMsg: string | null = null;
  private loading = true;
  private scenicOnly = false;
  private scenicZone: 'village' | 'wilderness' = 'village';

  private authUnsub: (() => void) | null = null;
  private assetUnsub: (() => void) | null = null;
  private previewRenderer: GameRenderer | null = null;
  private scenicVfxTimer: number | null = null;

  constructor(
    container: HTMLElement,
    client: GameClient,
    onEnterWorld: (characterId: string, user: UserProfile) => void,
  ) {
    this.container = container;
    this.client = client;
    this.onEnterWorld = onEnterWorld;
  }

  init(initialError?: string): void {
    this.errorMsg = initialError ?? null;
    this.loading = true;
    void assets.loadAll();
    this.assetUnsub?.();
    this.assetUnsub = assets.onReady(() => {
      if (this.userProfile) this.render();
    });
    this.render();

    this.authUnsub?.();
    this.authUnsub = onAuthSessionChanged(async (session) => {
      if (!session?.user) {
        this.userProfile = null;
        this.characters = [];
        this.selectedCharId = null;
        this.loading = false;
        this.render();
        return;
      }
      await this.hydrateSessionForUser(session.user.id);
    });
  }

  private hydratingUid: string | null = null;

  private async hydrateSessionForUser(uid: string): Promise<void> {
    if (this.hydratingUid === uid) return;
    this.hydratingUid = uid;

    this.loading = true;
    this.render();
    try {
      const session = await this.client.initSession();
      this.userProfile = session.user;
      this.characters = session.characters;
      this.selectedCharId = this.characters[0]?.id ?? null;
      this.showCreateForm = this.characters.length === 0;
      this.errorMsg = null;
    } catch (err) {
      this.userProfile = null;
      this.errorMsg = err instanceof Error ? err.message : '載入冒險者資料失敗';
    } finally {
      this.hydratingUid = null;
      this.loading = false;
      this.render();
    }
  }

  destroy(): void {
    this.authUnsub?.();
    this.authUnsub = null;
    this.assetUnsub?.();
    this.assetUnsub = null;
    if (this.scenicVfxTimer) {
      window.clearInterval(this.scenicVfxTimer);
      this.scenicVfxTimer = null;
    }
    this.previewRenderer?.stop();
    this.previewRenderer = null;
  }

  private render(): void {
    if (this.scenicVfxTimer) {
      window.clearInterval(this.scenicVfxTimer);
      this.scenicVfxTimer = null;
    }
    this.previewRenderer?.stop();
    this.previewRenderer = null;

    if (!this.userProfile) {
      this.renderLandingWithLiveWorld();
    } else {
      this.renderCharacterSelect();
    }
  }

  private renderLandingWithLiveWorld(): void {
    const adminHref = window.location.port === '5173' ? 'http://localhost:5174/admin/' : '/admin/';

    const knightHotbar = getDefaultHotbar('knight');
    const hotbarHtml = knightHotbar
      .map((slot) => {
        if (slot.kind === 'skill') {
          const sk = SKILLS[slot.refId];
          return `<div class="hotbar-slot" title="[F${slot.slot}] ${sk?.name ?? slot.refId}"><span class="hotbar-key">F${slot.slot}</span>${sk ? getSvgIcon(sk.iconKey) : ''}</div>`;
        }
        const tpl = getItemTemplate(slot.refId);
        return `<div class="hotbar-slot" title="[F${slot.slot}] ${tpl?.name ?? slot.refId}"><span class="hotbar-key">F${slot.slot}</span>${tpl ? getSvgIcon(tpl.iconKey) : ''}<span class="hotbar-qty">15</span></div>`;
      })
      .join('');

    this.container.innerHTML = `
      <div class="game-viewport">
        <canvas id="preview-canvas" style="position:absolute;inset:0;width:100%;height:100%;"></canvas>
        <div style="position:absolute;top:14px;left:16px;z-index:45;display:${this.scenicOnly ? 'flex' : 'none'};gap:6px;flex-wrap:wrap;">
          <button type="button" id="btn-scenic-village" class="medieval-btn ${this.scenicZone === 'village' ? 'primary' : ''}">說話之島主城</button>
          <button type="button" id="btn-scenic-wild" class="medieval-btn ${this.scenicZone === 'wilderness' ? 'primary' : ''}">深淵祭壇戰鬥</button>
          <button type="button" id="btn-scenic-inv" class="medieval-btn">行囊與衝裝 (I)</button>
          <button type="button" id="btn-scenic-map" class="medieval-btn">世界地圖 (M)</button>
          <button type="button" id="btn-scenic-back" class="medieval-btn primary">登入開始冒險</button>
        </div>
        <div class="hud-top-right" style="z-index:45;display:${this.scenicOnly ? 'flex' : 'none'};">
          <div class="medieval-panel minimap-wrap">
            <canvas id="preview-minimap" width="152" height="152"></canvas>
          </div>
        </div>
        ${
          this.scenicOnly
            ? `
          <div class="medieval-panel hud-bottom-center" style="z-index:30;">
            <div class="bars-row">
              <div class="stat-bar">
                <div class="stat-bar-fill hp" style="width:84%;"></div>
                <div class="stat-bar-text">HP 352 / 420</div>
              </div>
              <div class="stat-bar">
                <div class="stat-bar-fill mp" style="width:72%;"></div>
                <div class="stat-bar-text">MP 68 / 95</div>
              </div>
            </div>
            <div class="stat-bar exp-bar">
              <div class="stat-bar-fill exp" style="width:64%;"></div>
              <div class="stat-bar-text">EXP 640 / 1000 (64.0%)</div>
            </div>
            <div class="hotbar-row">
              <div class="hotbar-slots">${hotbarHtml}</div>
              <div class="hud-controls-mini">
                <div class="bronze-autopot-row">
                  <button type="button" id="scenic-autopot-btn" class="bronze-switch active" role="switch" aria-checked="true">
                    <span class="bronze-switch-track"><span class="bronze-switch-thumb"></span></span>
                    <span class="bronze-switch-label">自動喝水</span>
                  </button>
                  <div class="bronze-slider" role="slider" aria-valuemin="20" aria-valuemax="90" aria-valuenow="60">
                    <div class="bronze-slider-track"><div class="bronze-slider-fill" style="width:57%;"></div></div>
                    <div class="bronze-slider-knob" style="left:57%;"></div>
                  </div>
                  <span class="bronze-pot-pct">60%</span>
                </div>
                <div style="display:flex;gap:5px;">
                  <button class="medieval-btn" style="padding:3px 8px;font-size:11px;flex:1;">PVP：關閉</button>
                  <button class="medieval-btn" style="padding:3px 8px;font-size:11px;">出城尋怪</button>
                </div>
              </div>
            </div>
          </div>
          <div id="scenic-inv-modal" class="modal-overlay"></div>
          <div id="scenic-map-modal" class="modal-overlay"></div>
        `
            : `
        <div class="auth-backdrop" style="background:radial-gradient(circle at 50% 45%, rgba(16,13,10,0.42) 0%, rgba(6,5,4,0.82) 82%);">
          <div class="medieval-panel auth-card">
            <div class="game-logo">
              <h1>亞丁紀元</h1>
              <p>2.5D 等角多人線上奇幻冒險</p>
            </div>

            <div style="display:flex;gap:6px;margin-bottom:12px;">
              <button type="button" id="btn-mode-login" class="medieval-btn ${this.authMode === 'login' ? 'primary' : ''}" style="flex:1;padding:7px;font-size:13px;">
                帳號登入
              </button>
              <button type="button" id="btn-mode-register" class="medieval-btn ${this.authMode === 'register' ? 'primary' : ''}" style="flex:1;padding:7px;font-size:13px;">
                一鍵註冊
              </button>
            </div>

            ${this.errorMsg ? `<div class="error-banner">${this.errorMsg}</div>` : ''}

            <form id="auth-email-form" style="display:flex;flex-direction:column;gap:9px;">
              <input id="inp-auth-email" class="medieval-input" type="email" placeholder="輸入電子信箱 (Email)" value="${this.emailDraft.replace(/"/g, '&quot;')}" required autocomplete="email" />
              <input id="inp-auth-password" class="medieval-input" type="password" placeholder="輸入密碼 (至少 6 字元)" minlength="6" required autocomplete="${this.authMode === 'login' ? 'current-password' : 'new-password'}" />
              ${
                this.authMode === 'register'
                  ? `<input id="inp-auth-displayname" class="medieval-input" type="text" placeholder="冒險者稱呼 (選填)" maxlength="24" />`
                  : ''
              }
              <button type="submit" id="btn-auth-submit" class="medieval-btn primary" style="width:100%;padding:11px;font-size:15px;margin-top:2px;" ${this.loading ? 'disabled' : ''}>
                ${
                  this.loading
                    ? '正在驗證冒險者身分...'
                    : this.authMode === 'login'
                      ? '登入並開始冒險'
                      : '立即註冊並進入亞丁'
                }
              </button>
            </form>

            <div style="display:flex;gap:8px;margin-top:8px;">
              <button type="button" id="btn-google-oauth" class="medieval-btn" style="flex:1;padding:8px;font-size:12px;" ${this.loading ? 'disabled' : ''}>
                Google OAuth 登入
              </button>
              <button type="button" id="btn-scenic-preview" class="medieval-btn" style="flex:1;padding:8px;font-size:12px;">
                預覽 2.5D 實景
              </button>
            </div>

            <div class="quick-accounts" style="text-align:center;">
              <div>支援手機、平板與電腦瀏覽器即時同步遊玩</div>
              <div style="margin-top:6px;">
                <a href="${adminHref}" style="color:#e8c468;text-decoration:none;">前往 GM 王國中樞控制台</a>
              </div>
            </div>
          </div>
        </div>
        `
        }
      </div>
    `;

    // Render live animated 2.5D Talking Island Capital / Abyssal Altar behind the landing card
    const previewCanvas = document.getElementById('preview-canvas') as HTMLCanvasElement;
    let previewMini = document.getElementById('preview-minimap') as HTMLCanvasElement | null;
    if (!previewMini) {
      previewMini = document.createElement('canvas');
      previewMini.width = 152;
      previewMini.height = 152;
    }
    if (previewCanvas) {
      const scenicMonsters: MonsterState[] = [
        ...FIXED_LANDMARK_SPAWNS.map((sp) => {
          const tpl = MONSTERS[sp.kind];
          return {
            id: sp.id,
            kind: sp.kind,
            name: tpl.name,
            level: tpl.level,
            hp: tpl.maxHp,
            maxHp: tpl.maxHp,
            x: sp.x,
            y: sp.y,
            facing: -1,
            isBoss: tpl.isBoss,
            isDead: false,
            isAttacking: false,
            stunUntil: 0,
            targetPlayerId: null,
          };
        }),
        {
          id: 'scenic_skel_1',
          kind: 'skeleton',
          name: MONSTERS.skeleton.name,
          level: MONSTERS.skeleton.level,
          hp: MONSTERS.skeleton.maxHp,
          maxHp: MONSTERS.skeleton.maxHp,
          x: 10224,
          y: 10217,
          facing: -1,
          isBoss: false,
          isDead: false,
          isAttacking: false,
          stunUntil: 0,
          targetPlayerId: null,
        },
      ];

      const camAnchor =
        this.scenicZone === 'village'
          ? { x: 10000, y: 10000 }
          : { x: 10219, y: 10220 };
      const showcaseHeroes: PlayerPublicState[] =
        this.scenicZone === 'village'
          ? [
              {
                id: 'scenic_knight',
                name: '亞丁騎士',
                classType: 'knight',
                level: 12,
                hp: 420,
                maxHp: 420,
                mp: 95,
                maxMp: 95,
                alignment: 3200,
                x: 10000,
                y: 10000,
                facing: 1,
                isMoving: false,
                isAttacking: false,
                isDead: false,
                pvpEnabled: false,
                buffs: { hasteUntil: 0, atkUpUntil: 0, defUpUntil: 0, stunUntil: 0, purpleUntil: 0 },
                weaponEnchant: 7,
              },
              {
                id: 'scenic_elf',
                name: '妖森神射手',
                classType: 'elf',
                level: 10,
                hp: 280,
                maxHp: 280,
                mp: 150,
                maxMp: 150,
                alignment: 800,
                x: 10003,
                y: 10001.2,
                facing: -1,
                isMoving: false,
                isAttacking: false,
                isDead: false,
                pvpEnabled: false,
                buffs: { hasteUntil: 0, atkUpUntil: 0, defUpUntil: 0, stunUntil: 0, purpleUntil: 0 },
                weaponEnchant: 6,
              },
              {
                id: 'scenic_wizard',
                name: '象牙塔賢者',
                classType: 'wizard',
                level: 11,
                hp: 210,
                maxHp: 210,
                mp: 310,
                maxMp: 310,
                alignment: 1500,
                x: 9997,
                y: 10001,
                facing: 1,
                isMoving: false,
                isAttacking: false,
                isDead: false,
                pvpEnabled: false,
                buffs: { hasteUntil: 0, atkUpUntil: 0, defUpUntil: 0, stunUntil: 0, purpleUntil: 0 },
                weaponEnchant: 7,
              },
            ]
          : [
              {
                id: 'scenic_royal',
                name: '亞丁盟主',
                classType: 'royal',
                level: 18,
                hp: 560,
                maxHp: 560,
                mp: 220,
                maxMp: 220,
                alignment: 4500,
                x: 10218.2,
                y: 10220.4,
                facing: 1,
                isMoving: false,
                isAttacking: true,
                isDead: false,
                pvpEnabled: false,
                buffs: { hasteUntil: 0, atkUpUntil: Date.now() + 60000, defUpUntil: 0, stunUntil: 0, purpleUntil: 0 },
                weaponEnchant: 8,
              },
            ];

      const scenicSelf: PlayerPrivateState = {
        ...showcaseHeroes[0],
        ownerId: '',
        mapId: 'world',
        exp: 640,
        expToNext: 1000,
        expDebt: 0,
        gold: 18500,
        atk: 54,
        def: 38,
        ac: -22,
        mr: 35,
        baseStats: { str: 18, dex: 12, con: 14, int: 8, wis: 10, cha: 10 },
        statPoints: 0,
        resists: { fire: 25, water: 10, wind: 0, earth: 10 },
        weight: 210,
        maxWeight: 1250,
        weightState: 'normal',
        pledgeRank: null,
        partyId: null,
        attackRange: 1.9,
        attackSpeedMs: 850,
        autoPotionEnabled: true,
        autoPotionThreshold: 60,
        pssConfig: {
          autoReturnEnabled: false,
          autoReturnPct: 25,
          autoTeleEnabled: false,
          autoTelePct: 35,
          autoGreenPot: false,
          autoBravePot: false,
        },
        bookmarks: [],
        hotbar: getDefaultHotbar(showcaseHeroes[0].classType),
        skillCooldowns: {},
        x: camAnchor.x,
        y: camAnchor.y,
      };

      this.previewRenderer = new GameRenderer(previewCanvas, previewMini);
      this.previewRenderer.setState({
        self: scenicSelf,
        npcs: WORLD_NPCS,
        players: showcaseHeroes,
        monsters: scenicMonsters,
        groundItems: [],
      });
      if (this.scenicZone === 'wilderness') {
        this.previewRenderer.setLockedTarget('monster', 'boss_death_knight_main');
        // Showcase live metallic sword slash & impact VFX against Death Knight Boss
        const fireCombatFx = () => {
          this.previewRenderer?.pushCombatEvent({
            id: `scenic_${Date.now()}`,
            attackerType: 'player',
            attackerId: showcaseHeroes[0].id,
            targetType: 'monster',
            targetId: 'boss_death_knight_main',
            fromX: 10218.2,
            fromY: 10220.4,
            x: 10220,
            y: 10220,
            damage: 148,
            isCrit: true,
            vfxType: 'slash',
            text: '-148',
            color: '#facc15',
          });
        };
        fireCombatFx();
        this.scenicVfxTimer = window.setInterval(fireCombatFx, 1100);
      }
      this.previewRenderer.start();

      if (this.scenicOnly) {
        const scenicInvOverlay = document.getElementById('scenic-inv-modal');
        const scenicMapOverlay = document.getElementById('scenic-map-modal');
        const scenicInventory: InventoryItem[] = [
          { id: 'sc_wpn', characterId: 'sc', itemTemplateId: 'wpn_damascus', quantity: 1, enchantLevel: 7, isEquipped: true, equipSlot: 'weapon' },
          { id: 'sc_arm', characterId: 'sc', itemTemplateId: 'arm_iron_plate', quantity: 1, enchantLevel: 5, isEquipped: true, equipSlot: 'armor' },
          { id: 'sc_hlm', characterId: 'sc', itemTemplateId: 'helm_iron', quantity: 1, enchantLevel: 4, isEquipped: true, equipSlot: 'helmet' },
          { id: 'sc_shd', characterId: 'sc', itemTemplateId: 'shd_tower', quantity: 1, enchantLevel: 4, isEquipped: true, equipSlot: 'shield' },
          { id: 'sc_pot1', characterId: 'sc', itemTemplateId: 'pot_red', quantity: 25, enchantLevel: 0, isEquipped: false, equipSlot: null },
          { id: 'sc_pot2', characterId: 'sc', itemTemplateId: 'pot_orange', quantity: 12, enchantLevel: 0, isEquipped: false, equipSlot: null },
          { id: 'sc_pot3', characterId: 'sc', itemTemplateId: 'pot_green', quantity: 10, enchantLevel: 0, isEquipped: false, equipSlot: null },
          { id: 'sc_ret', characterId: 'sc', itemTemplateId: 'scr_return', quantity: 5, enchantLevel: 0, isEquipped: false, equipSlot: null },
          { id: 'sc_sw', characterId: 'sc', itemTemplateId: 'scr_weapon', quantity: 6, enchantLevel: 0, isEquipped: false, equipSlot: null },
          { id: 'sc_sa', characterId: 'sc', itemTemplateId: 'scr_armor', quantity: 4, enchantLevel: 0, isEquipped: false, equipSlot: null },
          { id: 'sc_dk', characterId: 'sc', itemTemplateId: 'wpn_dk_flameblade', quantity: 1, enchantLevel: 8, isEquipped: false, equipSlot: null },
        ];

        const scenicInvModal = scenicInvOverlay
          ? new InventoryModal(scenicInvOverlay, {
              onEquip: () => {},
              onUseItem: () => {},
              onEnchant: () => {},
            })
          : null;
        scenicInvModal?.updateData(scenicSelf, scenicInventory, { expRate: 1, dropRate: 1, enchantBaseSuccessRate: 33 });

        const scenicMapModal = scenicMapOverlay ? new WorldMapModal(scenicMapOverlay) : null;
        scenicMapModal?.updateSelf(scenicSelf);

        this.container.querySelector('#btn-scenic-inv')?.addEventListener('click', () => scenicInvModal?.toggle());
        this.container.querySelector('#btn-scenic-map')?.addEventListener('click', () => scenicMapModal?.toggle());
        this.container.querySelector('#scenic-autopot-btn')?.addEventListener('click', (e) => {
          const btn = e.currentTarget as HTMLButtonElement;
          const active = btn.classList.toggle('active');
          btn.setAttribute('aria-checked', active ? 'true' : 'false');
        });

        previewCanvas.addEventListener('mousedown', (e) => {
          const hit = this.previewRenderer?.hitTest(e.clientX, e.clientY);
          if (hit?.type === 'floor') {
            this.previewRenderer?.setMoveMarker(hit.wx, hit.wy);
          } else if (hit?.type === 'monster') {
            this.previewRenderer?.setLockedTarget('monster', hit.monster.id);
          }
        });
      }
    }

    this.container.querySelector('#btn-scenic-preview')?.addEventListener('click', () => {
      this.scenicOnly = true;
      this.scenicZone = 'village';
      this.render();
    });
    this.container.querySelector('#btn-scenic-village')?.addEventListener('click', () => {
      this.scenicZone = 'village';
      this.render();
    });
    this.container.querySelector('#btn-scenic-wild')?.addEventListener('click', () => {
      this.scenicZone = 'wilderness';
      this.render();
    });
    this.container.querySelector('#btn-scenic-back')?.addEventListener('click', () => {
      this.scenicOnly = false;
      this.render();
    });

    this.container.querySelector('#btn-mode-login')?.addEventListener('click', () => {
      this.emailDraft = (this.container.querySelector('#inp-auth-email') as HTMLInputElement | null)?.value ?? this.emailDraft;
      this.authMode = 'login';
      this.errorMsg = null;
      this.render();
    });
    this.container.querySelector('#btn-mode-register')?.addEventListener('click', () => {
      this.emailDraft = (this.container.querySelector('#inp-auth-email') as HTMLInputElement | null)?.value ?? this.emailDraft;
      this.authMode = 'register';
      this.errorMsg = null;
      this.render();
    });

    this.container.querySelector('#auth-email-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      this.errorMsg = null;
      const email = (this.container.querySelector('#inp-auth-email') as HTMLInputElement).value.trim();
      const password = (this.container.querySelector('#inp-auth-password') as HTMLInputElement).value;
      const displayName = (this.container.querySelector('#inp-auth-displayname') as HTMLInputElement | null)?.value?.trim();
      this.emailDraft = email;
      this.loading = true;
      this.render();
      try {
        const session =
          this.authMode === 'register'
            ? await registerWithEmail(email, password, displayName)
            : await signInWithEmail(email, password);
        if (session?.user) {
          await this.hydrateSessionForUser(session.user.id);
        }
      } catch (err: unknown) {
        this.loading = false;
        this.errorMsg = err instanceof Error ? err.message : '帳號驗證失敗，請重試。';
        this.render();
      }
    });

    this.container.querySelector('#btn-google-oauth')?.addEventListener('click', async () => {
      this.errorMsg = null;
      try {
        await signInWithGoogleOAuth();
      } catch (err: unknown) {
        this.errorMsg = err instanceof Error ? err.message : 'Google OAuth 登入失敗，請確認 Supabase 後台已啟用 Google Provider。';
        this.render();
      }
    });
  }

  private renderCharacterSelect(): void {
    const cls = CLASSES[this.selectedClass];
    const sk1 = SKILLS[cls.skills[0]];
    const sk2 = SKILLS[cls.skills[1]];
    const adminHref = window.location.port === '5173' ? 'http://localhost:5174/admin/' : '/admin/';

    this.container.innerHTML = `
      <div class="auth-backdrop">
        <div class="medieval-panel auth-card wide">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px;">
            <div>
              <h2 style="margin:0;color:#fde68a;font-size:22px;letter-spacing:2px;">選擇冒險角色</h2>
              <div style="font-size:12px;color:#a8987c;">
                已登入：${this.userProfile?.displayName} (${this.userProfile?.email})
                ${this.userProfile?.role === 'gm' ? ' ｜ <span style="color:#fde047;font-weight:700;">GM 管理員</span>' : ''}
              </div>
            </div>
            <div style="display:flex;gap:8px;">
              ${
                this.userProfile?.role === 'gm'
                  ? `<a href="${adminHref}" target="_blank" rel="noopener noreferrer" class="medieval-btn" style="text-decoration:none;color:#e8c468;">開啟 GM 中樞</a>`
                  : ''
              }
              <button class="medieval-btn" id="btn-logout">登出帳號</button>
            </div>
          </div>

          ${this.errorMsg ? `<div class="error-banner">${this.errorMsg}</div>` : ''}

          <div class="char-grid">
            ${this.characters
              .map(
                (c) => `
              <div class="char-card ${this.selectedCharId === c.id ? 'selected' : ''}" data-char-id="${c.id}">
                <canvas class="char-preview" data-class="${c.classType}" width="96" height="86"></canvas>
                <div style="font-weight:700;font-size:15px;color:#fef3c7;">${c.name}</div>
                <div style="font-size:12px;color:#d4af37;">Lv.${c.level} ${CLASSES[c.classType].name}</div>
                <div style="font-size:11px;color:#a8987c;margin-top:3px;">金幣 ${c.gold.toLocaleString()}</div>
              </div>
            `,
              )
              .join('')}
          </div>

          <div style="display:flex;gap:10px;margin-bottom:${this.showCreateForm ? '16px' : '0'};">
            ${
              this.selectedCharId
                ? `<button class="medieval-btn primary" id="btn-enter-world" style="flex:1;padding:10px;font-size:15px;">進入亞丁世界</button>`
                : ''
            }
            ${
              this.characters.length < 4
                ? `<button class="medieval-btn" id="btn-toggle-create" style="padding:10px 18px;">${this.showCreateForm ? '收起創角面板' : '+ 建立新角色'}</button>`
                : ''
            }
          </div>

          ${
            this.showCreateForm
              ? `
            <div style="border-top:1px solid #4a3821;padding-top:14px;">
              <h3 style="margin:0 0 10px;color:#fde68a;font-size:16px;">建立新冒險者（四大經典職業）</h3>
              <div class="class-grid">
                ${(['royal', 'knight', 'elf', 'wizard'] as ClassType[])
                  .map(
                    (cid) => `
                  <div class="class-card ${this.selectedClass === cid ? 'selected' : ''}" data-pick-class="${cid}">
                    <canvas class="char-preview" data-class="${cid}" width="84" height="76"></canvas>
                    <div style="font-weight:700;color:#fef3c7;">${CLASSES[cid].name}</div>
                    <div style="font-size:11px;color:#a8987c;">${CLASSES[cid].title}</div>
                  </div>
                `,
                  )
                  .join('')}
              </div>

              <div style="background:#120e0b;border:1px solid #4e3b23;padding:10px 12px;border-radius:4px;margin-bottom:12px;font-size:12px;line-height:1.6;">
                <div style="color:#fde68a;font-weight:700;">${cls.name} — ${cls.description}</div>
                <div style="color:#d6c7ae;margin-top:4px;">
                  初始 HP ${cls.baseHp} / MP ${cls.baseMp} ｜ 攻擊 ${cls.baseAtk} ｜ 防禦 ${cls.baseDef} ｜ 射程 ${cls.attackRange} 格
                </div>
                <div style="color:#93c5fd;margin-top:2px;">
                  專屬技能：【${sk1.name}】${sk1.description} ／ 【${sk2.name}】${sk2.description}
                </div>
              </div>

              <form id="create-char-form" style="display:flex;gap:10px;">
                <input id="inp-char-name" class="medieval-input" type="text" placeholder="輸入角色名稱 (2~14 字元，例如 炎魔騎士)" maxlength="14" required style="flex:1;" />
                <button type="submit" class="medieval-btn primary" style="padding:8px 20px;">確認創角</button>
              </form>
            </div>
          `
              : ''
          }
        </div>
      </div>
    `;

    this.container.querySelectorAll<HTMLCanvasElement>('canvas.char-preview').forEach((cv) => {
      const cType = cv.dataset.class as ClassType;
      const cctx = cv.getContext('2d')!;
      cctx.clearRect(0, 0, cv.width, cv.height);
      this.atlas.drawCharacter(
        cctx,
        cv.width / 2,
        cv.height - 22,
        {
          classType: cType,
          facing: 1,
          isMoving: false,
          isAttacking: false,
          isDead: false,
          weaponEnchant: 7,
          haste: false,
          atkUp: false,
          defUp: false,
          stunned: false,
          isSelf: false,
        },
        Date.now(),
      );
    });

    this.container.querySelector('#btn-logout')?.addEventListener('click', async () => {
      await this.client.logout();
    });

    this.container.querySelectorAll<HTMLElement>('[data-char-id]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedCharId = el.dataset.charId ?? null;
        this.render();
      });
      el.addEventListener('dblclick', () => {
        const id = el.dataset.charId;
        if (id && this.userProfile) {
          this.destroy();
          this.onEnterWorld(id, this.userProfile);
        }
      });
    });

    this.container.querySelector('#btn-enter-world')?.addEventListener('click', () => {
      if (!this.selectedCharId || !this.userProfile) return;
      this.destroy();
      this.onEnterWorld(this.selectedCharId, this.userProfile);
    });

    this.container.querySelector('#btn-toggle-create')?.addEventListener('click', () => {
      this.showCreateForm = !this.showCreateForm;
      this.render();
    });

    this.container.querySelectorAll<HTMLElement>('[data-pick-class]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedClass = el.dataset.pickClass as ClassType;
        this.render();
      });
    });

    this.container.querySelector('#create-char-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      this.errorMsg = null;
      const nameInput = this.container.querySelector('#inp-char-name') as HTMLInputElement;
      try {
        const created = await this.client.createCharacter(nameInput.value.trim(), this.selectedClass);
        if (!this.characters.some((c) => c.id === created.id)) {
          this.characters.push(created);
        }
        // Re-sync the full roster from the server so every character (name/class/level) is listed.
        try {
          const fresh = await this.client.fetchCharacters();
          if (Array.isArray(fresh.characters) && fresh.characters.length > 0) {
            this.characters = fresh.characters;
          }
        } catch {
          // keep optimistic local list
        }
        this.selectedCharId = created.id;
        this.showCreateForm = false;
        this.render();
      } catch (err) {
        this.errorMsg = err instanceof Error ? err.message : '創角失敗';
        this.render();
      }
    });
  }
}
