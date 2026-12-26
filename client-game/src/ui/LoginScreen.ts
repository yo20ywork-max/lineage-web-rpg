import { CLASSES, SKILLS, type ClassType } from '@lineage/shared';
import { SpriteAtlas } from '../engine/SpriteAtlas.js';
import type { AuthCharacterSummary, GameClient } from '../net/GameClient.js';

export class LoginScreen {
  private container: HTMLElement;
  private client: GameClient;
  private onEnterWorld: (characterId: number) => void;
  private atlas = new SpriteAtlas();

  private mode: 'login' | 'register' = 'login';
  private step: 'auth' | 'characters' = 'auth';
  private characters: AuthCharacterSummary[] = [];
  private selectedCharId: number | null = null;
  private showCreateForm = false;
  private selectedClass: ClassType = 'knight';
  private errorMsg: string | null = null;

  constructor(container: HTMLElement, client: GameClient, onEnterWorld: (characterId: number) => void) {
    this.container = container;
    this.client = client;
    this.onEnterWorld = onEnterWorld;
  }

  async init(initialError?: string): Promise<void> {
    this.errorMsg = initialError ?? null;
    if (this.client.token && !initialError) {
      try {
        this.characters = await this.client.fetchCharacters();
        this.step = 'characters';
        this.selectedCharId = this.characters[0]?.id ?? null;
        this.showCreateForm = this.characters.length === 0;
        this.render();
        return;
      } catch {
        this.client.logout();
      }
    }
    this.step = 'auth';
    this.render();
  }

  private render(): void {
    if (this.step === 'auth') {
      this.renderAuth();
    } else {
      this.renderCharacterSelect();
    }
  }

  private renderAuth(): void {
    this.container.innerHTML = `
      <div class="auth-backdrop">
        <div class="medieval-panel auth-card">
          <div class="game-logo">
            <h1>亞丁紀元</h1>
            <p>LINEAGE CLASSIC 2.5D WEB MMORPG</p>
          </div>
          <div class="tab-row">
            <button class="tab-btn ${this.mode === 'login' ? 'active' : ''}" id="tab-login">帳號登入</button>
            <button class="tab-btn ${this.mode === 'register' ? 'active' : ''}" id="tab-register">註冊新帳號</button>
          </div>
          ${this.errorMsg ? `<div class="error-banner">${this.errorMsg}</div>` : ''}
          <form id="auth-form">
            <div class="form-group">
              <label for="inp-username">冒險者帳號</label>
              <input id="inp-username" class="medieval-input" type="text" placeholder="請輸入帳號 (例如 player1)" autocomplete="username" required />
            </div>
            <div class="form-group">
              <label for="inp-password">密碼</label>
              <input id="inp-password" class="medieval-input" type="password" placeholder="請輸入密碼" autocomplete="current-password" required />
            </div>
            <button type="submit" class="medieval-btn primary" style="width:100%;padding:10px;font-size:15px;">
              ${this.mode === 'login' ? '踏入亞丁大陸' : '建立帳號並開始冒險'}
            </button>
          </form>
          <div class="quick-accounts">
            <div>快速填入預設測試帳號（真實 SQLite 持久化）：</div>
            <div class="quick-accounts-btns">
              <button type="button" class="medieval-btn" id="fill-p1" style="flex:1;">玩家 1 (player1)</button>
              <button type="button" class="medieval-btn" id="fill-p2" style="flex:1;">玩家 2 (player2)</button>
            </div>
            <div style="margin-top:8px;font-size:11px;color:#8a7b63;">
              GM 後台入口：<a href="http://localhost:5174" target="_blank" style="color:#fde047;">http://localhost:5174</a> (帳號 gm / 密碼 gm1234)
            </div>
          </div>
        </div>
      </div>
    `;

    this.container.querySelector('#tab-login')?.addEventListener('click', () => {
      this.mode = 'login';
      this.errorMsg = null;
      this.render();
    });
    this.container.querySelector('#tab-register')?.addEventListener('click', () => {
      this.mode = 'register';
      this.errorMsg = null;
      this.render();
    });

    const uInput = this.container.querySelector('#inp-username') as HTMLInputElement;
    const pInput = this.container.querySelector('#inp-password') as HTMLInputElement;

    this.container.querySelector('#fill-p1')?.addEventListener('click', () => {
      this.mode = 'login';
      uInput.value = 'player1';
      pInput.value = '123456';
    });
    this.container.querySelector('#fill-p2')?.addEventListener('click', () => {
      this.mode = 'login';
      uInput.value = 'player2';
      pInput.value = '123456';
    });

    this.container.querySelector('#auth-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      this.errorMsg = null;
      try {
        const res =
          this.mode === 'login'
            ? await this.client.login(uInput.value.trim(), pInput.value)
            : await this.client.register(uInput.value.trim(), pInput.value);
        this.characters = res.characters;
        this.step = 'characters';
        this.selectedCharId = this.characters[0]?.id ?? null;
        this.showCreateForm = this.characters.length === 0;
        this.render();
      } catch (err) {
        this.errorMsg = err instanceof Error ? err.message : '操作失敗';
        this.render();
      }
    });
  }

  private renderCharacterSelect(): void {
    const cls = CLASSES[this.selectedClass];
    const sk1 = SKILLS[cls.skills[0]];
    const sk2 = SKILLS[cls.skills[1]];

    this.container.innerHTML = `
      <div class="auth-backdrop">
        <div class="medieval-panel auth-card wide">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <div>
              <h2 style="margin:0;color:#fde68a;font-size:22px;letter-spacing:2px;">選擇冒險角色</h2>
              <div style="font-size:12px;color:#a8987c;">最多可建立 4 隻不同職業角色，所有裝備與強化值即時存檔</div>
            </div>
            <button class="medieval-btn" id="btn-logout">登出帳號</button>
          </div>

          ${this.errorMsg ? `<div class="error-banner">${this.errorMsg}</div>` : ''}

          <div class="char-grid">
            ${this.characters
              .map(
                (c) => `
              <div class="char-card ${this.selectedCharId === c.id ? 'selected' : ''}" data-char-id="${c.id}">
                <canvas class="char-preview" data-class="${c.class_type}" width="96" height="86"></canvas>
                <div style="font-weight:700;font-size:15px;color:#fef3c7;">${c.name}</div>
                <div style="font-size:12px;color:#d4af37;">Lv.${c.level} ${CLASSES[c.class_type].name}</div>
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

    // Render live procedural character previews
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

    this.container.querySelector('#btn-logout')?.addEventListener('click', () => {
      this.client.logout();
      this.step = 'auth';
      this.errorMsg = null;
      this.render();
    });

    this.container.querySelectorAll<HTMLElement>('[data-char-id]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedCharId = Number(el.dataset.charId);
        this.render();
      });
      el.addEventListener('dblclick', () => {
        const id = Number(el.dataset.charId);
        localStorage.setItem('lineage_last_char_id', String(id));
        this.onEnterWorld(id);
      });
    });

    this.container.querySelector('#btn-enter-world')?.addEventListener('click', () => {
      if (!this.selectedCharId) return;
      localStorage.setItem('lineage_last_char_id', String(this.selectedCharId));
      this.onEnterWorld(this.selectedCharId);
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
        this.characters.push(created);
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
