import { collection, onSnapshot, query, where, type Unsubscribe } from 'firebase/firestore';
import {
  CLASSES,
  FIXED_LANDMARK_SPAWNS,
  MONSTERS,
  SKILLS,
  WORLD_NPCS,
  type CharacterDoc,
  type ClassType,
  type MonsterState,
  type PlayerPublicState,
  type UserProfile,
} from '@lineage/shared';
import { assets } from '../engine/AssetLoader.js';
import { GameRenderer } from '../engine/GameRenderer.js';
import { SpriteAtlas } from '../engine/SpriteAtlas.js';
import {
  auth,
  db,
  getStandaloneUrl,
  handleFirestoreError,
  isEmbeddedPreview,
  onAuthStateChanged,
  OperationType,
  signInWithGoogle,
} from '../firebase.js';
import type { GameClient } from '../net/GameClient.js';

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
  private errorMsg: string | null = null;
  private showBrowserSignInLink = false;
  private loading = true;
  private scenicOnly = false;
  private scenicZone: 'village' | 'wilderness' = 'village';

  private authUnsub: Unsubscribe | null = null;
  private charsUnsub: Unsubscribe | null = null;
  private assetUnsub: (() => void) | null = null;
  private previewRenderer: GameRenderer | null = null;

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
    this.showBrowserSignInLink = isEmbeddedPreview();
    this.loading = true;
    void assets.loadAll();
    this.assetUnsub?.();
    this.assetUnsub = assets.onReady(() => {
      if (this.userProfile) this.render();
    });
    this.render();

    this.authUnsub?.();
    this.authUnsub = onAuthStateChanged(auth, async (fbUser) => {
      this.charsUnsub?.();
      this.charsUnsub = null;

      if (!fbUser) {
        this.userProfile = null;
        this.characters = [];
        this.selectedCharId = null;
        this.loading = false;
        this.render();
        return;
      }

      this.loading = true;
      this.render();
      try {
        const session = await this.client.initSession();
        this.userProfile = session.user;
        this.characters = session.characters;
        this.selectedCharId = this.characters[0]?.id ?? null;
        this.showCreateForm = this.characters.length === 0;
        this.errorMsg = null;

        const q = query(collection(db, 'characters'), where('ownerId', '==', fbUser.uid));
        this.charsUnsub = onSnapshot(
          q,
          (snap) => {
            const liveChars = snap.docs
              .map((d) => d.data() as CharacterDoc)
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
            if (liveChars.length > 0) {
              this.characters = liveChars;
              if (!this.selectedCharId || !liveChars.some((c) => c.id === this.selectedCharId)) {
                this.selectedCharId = liveChars[0].id;
              }
              this.render();
            }
          },
          (err) => {
            try {
              handleFirestoreError(err, OperationType.LIST, 'characters');
            } catch {
              // Logged in structured FirestoreErrorInfo JSON format
            }
          },
        );
      } catch (err) {
        this.errorMsg = err instanceof Error ? err.message : '載入冒險者資料失敗';
      } finally {
        this.loading = false;
        this.render();
      }
    });
  }

  destroy(): void {
    this.authUnsub?.();
    this.authUnsub = null;
    this.charsUnsub?.();
    this.charsUnsub = null;
    this.assetUnsub?.();
    this.assetUnsub = null;
    this.previewRenderer?.stop();
    this.previewRenderer = null;
  }

  private render(): void {
    this.previewRenderer?.stop();
    this.previewRenderer = null;

    if (!this.userProfile) {
      this.renderLandingWithLiveWorld();
    } else {
      this.renderCharacterSelect();
    }
  }

  private renderLandingWithLiveWorld(): void {
    const standaloneUrl = getStandaloneUrl();
    const adminHref = window.location.port === '5173' ? 'http://localhost:5174/admin/' : '/admin/';

    this.container.innerHTML = `
      <div class="game-viewport">
        <canvas id="preview-canvas" style="position:absolute;inset:0;width:100%;height:100%;"></canvas>
        <div class="hud-top-right" style="z-index:45;display:${this.scenicOnly ? 'flex' : 'none'};">
          <div class="medieval-panel minimap-wrap">
            <canvas id="preview-minimap" width="152" height="152"></canvas>
          </div>
          <div class="quick-menu-row">
            <button type="button" id="btn-scenic-village" class="medieval-btn ${this.scenicZone === 'village' ? 'primary' : ''}">說話之島主城</button>
            <button type="button" id="btn-scenic-wild" class="medieval-btn ${this.scenicZone === 'wilderness' ? 'primary' : ''}">深淵祭壇／死亡騎士</button>
            <button type="button" id="btn-scenic-back" class="medieval-btn primary">登入開始冒險</button>
          </div>
        </div>
        ${
          this.scenicOnly
            ? ''
            : `
        <div class="auth-backdrop" style="background:radial-gradient(circle at 50% 45%, rgba(16,13,10,0.42) 0%, rgba(6,5,4,0.82) 82%);">
          <div class="medieval-panel auth-card">
            <div class="game-logo">
              <h1>亞丁紀元</h1>
              <p>2.5D 等角多人線上奇幻冒險</p>
            </div>

            <div style="background:rgba(12,10,9,0.86);border:1px solid #594426;border-radius:3px;padding:12px;margin-bottom:14px;font-size:12px;color:#d6c7ae;line-height:1.65;">
              <div style="color:#e8c468;font-weight:700;margin-bottom:4px;">兩萬里無縫亞丁大陸・四大經典職業・武防卷衝裝</div>
              <div>王族、騎士、妖精、法師自由創角；說話之島主城安全區補給與空間傳送、五大經典地標至深淵祭壇討伐死亡騎士，跨裝置即時同步保存。</div>
            </div>

            ${this.errorMsg ? `<div class="error-banner">${this.errorMsg}</div>` : ''}

            <button type="button" id="btn-google-signin" class="medieval-btn primary" style="width:100%;padding:12px;font-size:15px;display:flex;align-items:center;justify-content:center;gap:10px;" ${this.loading ? 'disabled' : ''}>
              ${this.loading ? '正在驗證冒險者身分...' : '使用 Google 帳號登入並開始冒險'}
            </button>

            <button type="button" id="btn-scenic-preview" class="medieval-btn" style="width:100%;margin-top:8px;padding:8px;font-size:13px;">
              預覽亞丁大陸 2.5D 實景
            </button>

            ${
              this.showBrowserSignInLink
                ? `
              <div style="margin-top:12px;text-align:center;">
                <a href="${standaloneUrl}" target="_blank" rel="noopener noreferrer" class="medieval-btn" style="display:inline-block;text-decoration:none;color:#e8c468;">
                  Open in Browser to Sign In
                </a>
              </div>
            `
                : ''
            }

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

      this.previewRenderer = new GameRenderer(previewCanvas, previewMini);
      this.previewRenderer.setState({
        self: {
          ...showcaseHeroes[0],
          ownerId: '',
          exp: 0,
          expToNext: 100,
          gold: 0,
          atk: 0,
          def: 0,
          attackRange: 1.9,
          attackSpeedMs: 850,
          autoPotionEnabled: true,
          autoPotionThreshold: 60,
          hotbar: [],
          skillCooldowns: {},
          x: camAnchor.x,
          y: camAnchor.y,
        },
        npcs: WORLD_NPCS,
        players: showcaseHeroes,
        monsters: scenicMonsters,
        groundItems: [],
      });
      if (this.scenicZone === 'wilderness') {
        this.previewRenderer.setLockedTarget('monster', 'boss_death_knight_main');
      }
      this.previewRenderer.start();

      if (this.scenicOnly) {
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

    this.container.querySelector('#btn-google-signin')?.addEventListener('click', async () => {
      this.errorMsg = null;
      try {
        await signInWithGoogle();
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code ?? '';
        if (
          code === 'auth/popup-blocked' ||
          code === 'auth/popup-closed-by-user' ||
          code === 'auth/cancelled-popup-request' ||
          code === 'auth/unauthorized-domain'
        ) {
          this.showBrowserSignInLink = true;
        }
        this.errorMsg = err instanceof Error ? err.message : 'Google 登入失敗，請重試。';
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
              <button class="medieval-btn" id="btn-logout">登出 Google 帳號</button>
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
