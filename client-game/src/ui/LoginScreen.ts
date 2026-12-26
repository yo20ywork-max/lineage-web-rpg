import { collection, onSnapshot, query, where, type Unsubscribe } from 'firebase/firestore';
import { CLASSES, SKILLS, WORLD_NPCS, type CharacterDoc, type ClassType, type UserProfile } from '@lineage/shared';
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

  private authUnsub: Unsubscribe | null = null;
  private charsUnsub: Unsubscribe | null = null;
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

        // Attach scoped Firestore realtime listener for the signed-in owner's characters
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
              // Error already logged in structured FirestoreErrorInfo JSON format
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
        <canvas id="preview-minimap" width="120" height="120" style="display:none;"></canvas>
        <div class="auth-backdrop" style="background:radial-gradient(circle at 50% 45%, rgba(16,12,9,0.52) 0%, rgba(7,6,5,0.88) 78%);">
          <div class="medieval-panel auth-card">
            <div class="game-logo">
              <h1>亞丁紀元</h1>
              <p>2.5D 等角多人線上奇幻冒險</p>
            </div>

            <div style="background:#120e0b;border:1px solid #4e3b23;border-radius:4px;padding:12px;margin-bottom:14px;font-size:12px;color:#d6c7ae;line-height:1.65;">
              <div style="color:#fde68a;font-weight:700;margin-bottom:4px;">四大經典職業・古魯丁野外討伐・武防卷衝裝</div>
              <div>王族、騎士、妖精、法師自由創角；新手村安全區補給、野外擊殺史萊姆至死亡騎士 Boss，跨裝置自動保存角色與強化裝備！</div>
            </div>

            ${this.errorMsg ? `<div class="error-banner">${this.errorMsg}</div>` : ''}

            <button type="button" id="btn-google-signin" class="medieval-btn primary" style="width:100%;padding:12px;font-size:15px;display:flex;align-items:center;justify-content:center;gap:10px;" ${this.loading ? 'disabled' : ''}>
              ${this.loading ? '正在驗證冒險者身分...' : '🔐 使用 Google 帳號登入並開始冒險'}
            </button>

            ${
              this.showBrowserSignInLink
                ? `
              <div style="margin-top:12px;text-align:center;">
                <a href="${standaloneUrl}" target="_blank" rel="noopener noreferrer" class="medieval-btn" style="display:inline-block;text-decoration:none;color:#fde68a;">
                  Open in Browser to Sign In
                </a>
              </div>
            `
                : ''
            }

            <div class="quick-accounts" style="text-align:center;">
              <div>支援手機、平板與電腦瀏覽器即時同步遊玩</div>
              <div style="margin-top:6px;">
                <a href="${adminHref}" style="color:#fde047;text-decoration:none;">🛡️ 前往 GM 管理後台</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    // Render live animated Aden Village 2.5D world behind the landing overlay
    const previewCanvas = document.getElementById('preview-canvas') as HTMLCanvasElement;
    const previewMini = document.getElementById('preview-minimap') as HTMLCanvasElement;
    if (previewCanvas && previewMini) {
      this.previewRenderer = new GameRenderer(previewCanvas, previewMini);
      this.previewRenderer.setState({ npcs: WORLD_NPCS, players: [], monsters: [], groundItems: [] });
      this.previewRenderer.start();
    }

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
                  ? `<a href="${adminHref}" target="_blank" rel="noopener noreferrer" class="medieval-btn" style="text-decoration:none;color:#fde047;">🛡️ 開啟 GM 後台</a>`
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
