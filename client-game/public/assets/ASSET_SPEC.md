# 《亞丁紀元》靜態美術資源規格書（ASSET_SPEC v3）

本文件定義 `client-game/public/assets/` 目錄下所有 PNG 材質、場景物件、12 幀角色／怪物精靈表與技能道具圖示的標準路徑、建議尺寸、影格排列與腳底錨點。您隨時可用同等檔名之高解析 PNG 直接覆蓋替換並微調 `manifest.json` 的 `renderWidth` / `renderHeight`，**完全不需修改任何前端程式碼**。

---

## 1. 地表無縫貼圖與貼花（`assets/terrain/`）

所有地表貼圖皆採無縫循環拼接（Seamless Tiling）並由 `TerrainBaker.ts` 進行 36-Chunk LRU 按需烘焙（四周各帶 `2px` 溢出重疊，徹底消除 1px 黑線）。

| 檔名 | 用途 | 建議尺寸 | 格式要求 |
| :--- | :--- | :--- | :--- |
| `grass_moss.png` | 古魯丁森林暗苔草地基底 | `256×256` / `512×512` | RGB/RGBA 無縫拼接 |
| `grass_wild.png` | 深色荒野林地與墓園基底 | `256×256` / `512×512` | RGB/RGBA 無縫拼接 |
| `stone_village.png` | 說話之島主城 2.5D 風化中世紀石板與石橋面 | `256×256` / `512×512` | 2.5D 斜角石板透視、無縫拼接 |
| `dirt_road.png` | 泥土古道、妖魔營地與深淵焦土基底 | `256×256` / `512×512` | RGB/RGBA 無縫拼接 |
| `water_dark.png` | 古魯丁深色溪流、沼澤與大陸外海 | `256×256` / `512×512` | RGB/RGBA 無縫拼接 |
| `decal_weeds.png` | 草地雜草叢貼花 | `128×128` | RGBA 透明背景 |
| `decal_cracks.png` | 石板裂縫貼花 | `128×128` | RGBA 透明背景 |
| `decal_pebbles.png` | 泥土路碎石貼花 | `128×128` | RGBA 透明背景 |
| `decal_blood_rune.png` | 死亡騎士深淵祭壇血紅古法陣 | `256×256` | RGBA 透明背景 |

---

## 2. 等角建築與五大分區地景（`assets/props/`）

所有物件皆為透明背景 RGBA PNG，無黑框、無底板陰影（陰影由 `GameRenderer.ts` 統一繪製接觸陰影），支援 `occludesPlayer: true` 建築遮擋半透明。

### 已部署之核心建築與地景
| 檔名 | 用途 | 建議原圖尺寸 | 遊戲內 `renderWidth` | 錨點 `(anchorX, anchorY)` |
| :--- | :--- | :--- | :--- | :--- |
| `house_medieval.png` | 中世紀石木雙層民宅 | `512×512` | `292px` | `(0.50, 0.86)` |
| `blacksmith_shop.png` | 武器鐵匠鋪（含熔爐火光） | `512×512` | `296px` | `(0.50, 0.86)` |
| `fountain_village.png` | 說話之島中央石造噴泉 | `384×384` | `168px` | `(0.50, 0.84)` |
| `wall_gothic.png` | 哥德式城牆區段 | `256×256` | `132px` | `(0.50, 0.84)` |
| `gate_pillar.png` | 主城四向城門守衛石塔 | `320×384` | `128px` | `(0.50, 0.88)` |
| `brazier_fire.png` | 燃燒鑄鐵火盆（附 `lighter` 動態火光） | `192×256` | `64px` | `(0.50, 0.88)` |
| `gravestone.png` | 風化傾斜墓碑 | `192×256` | `66px` | `(0.50, 0.88)` |
| `tree_pine.png` | 古魯丁針葉松樹 | `256×384` | `156px` | `(0.50, 0.88)` |
| `tree_dead.png` | 詛咒荒野枯木 | `256×384` | `144px` | `(0.50, 0.88)` |
| `ruin_pillar.png` | 古魯丁遺跡斷柱 | `256×320` | `116px` | `(0.50, 0.88)` |

### v3 擴充五大分區專用 Props（已全面採用 Flare 3D 預渲染素材並掛載完成）
| 檔名 | 所屬分區 | 建議 `renderWidth` | 錨點 `(anchorX, anchorY)` | 遮擋半透明 |
| :--- | :--- | :--- | :--- | :---: |
| `church_gothic.png` | 說話之島主城（北側主教堂，選配覆蓋） | `340px` | `(0.50, 0.86)` | 是 |
| `market_stall.png` | 說話之島主城（市集攤販棚架） | `164px` | `(0.50, 0.86)` | 是 |
| `teleporter_pad.png` | 說話之島主城（傳送師光陣底座） | `110px` | `(0.50, 0.72)` | 否 |
| `tree_pine_lush.png` | 古魯丁森林（濃密活松樹） | `168px` | `(0.50, 0.88)` | 是 |
| `tree_oak_ancient.png` | 古魯丁森林（粗幹老橡樹） | `196px` | `(0.50, 0.88)` | 是 |
| `bush_wild.png` | 古魯丁森林（灌木草叢） | `84px` | `(0.50, 0.86)` | 否 |
| `stone_bridge.png` | 古魯丁溪流石橋拱欄 | `180px` | `(0.50, 0.82)` | 否 |
| `orc_palisade.png` | 妖魔部落要塞（木製尖刺柵欄） | `124px` | `(0.50, 0.86)` | 否 |
| `orc_tent.png` | 妖魔部落要塞（獸皮部落帳篷） | `210px` | `(0.50, 0.86)` | 是 |
| `campfire.png` | 妖魔營地／荒野營火堆（含火光） | `88px` | `(0.50, 0.84)` | 否 |
| `crates_barrels.png` | 妖魔營地（木箱與貨桶堆） | `86px` | `(0.50, 0.86)` | 否 |
| `iron_fence.png` | 荒廢墓園（風化鍛鐵欄杆） | `116px` | `(0.50, 0.86)` | 否 |
| `broken_arch.png` | 荒廢墓園（斷裂石拱門） | `172px` | `(0.50, 0.86)` | 是 |
| `dungeon_gate.png` | 荒廢墓園（哥德地監入口石門） | `250px` | `(0.50, 0.88)` | 是 |
| `obsidian_pillar.png` | 死亡騎士深淵祭壇（黑曜石法陣石柱） | `126px` | `(0.50, 0.88)` | 是 |
| `mountain_rock.png` | 大陸外緣暗黑山壁岩峰 | `240px` | `(0.50, 0.88)` | 是 |

---

## 3. 角色、怪物與 NPC 精靈表（`assets/sprites/`）

`AssetLoader.ts` 與 `GameRenderer.ts` 完整支援 **v3 8 方向 × 12 幀預渲染精靈表**（現採用開源 3D 預渲染 `flareteam/flare-game` CC BY-SA 3.0 精靈，詳見專案根目錄 `CREDITS.md`），並向下相容 1 列精靈表。

### v3 標準 8 方向 × 12 幀排列規格（`cols: 12, rows: 8`）
- **列順序（Row `0 – 7`）**：`0=西(W)`、`1=西北(NW)`、`2=北(N)`、`3=東北(NE)`、`4=東(E)`、`5=東南(SE)`、`6=南(S)`、`7=西南(SW)`（`GameRenderer.ts` 依移動與攻擊向量即時切換真實 8 向影格，不須水平翻轉）。
- **欄順序（Frame `0 – 11`）**：
  - `0 – 1`：待機呼吸（2 幀）
  - `2 – 5`：連續步行循環（4 幀，雙腿交替與披風擺動）
  - `6 – 9`：攻擊動作循環（4 幀，蓄力引刃／拉弓／施法 → 揮砍／釋放 → 收勢）
  - `10`：受擊微震（1 幀）
  - `11`：死亡倒地（1 幀）
- **NPC 精靈表（`cols: 4, rows: 8`）**：4 幀自然待機循環 × 8 方向。
- **對齊鐵則**：所有影格已將雙腳接觸點精準對齊至每格 `(anchorX: 0.50, anchorY: 0.86~0.88)`，並於腳下繪製柔和徑向接觸陰影（Contact Shadow）。

| 檔名 | 角色／單位 | 單格尺寸 | 規格 (`cols×rows`) | 遊戲內 `renderHeight` | 基準錨點 |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `hero_royal.png` | 王族（紅披風、長劍重甲） | `144×144` | `12×8` | `94px` | `(0.50, 0.86)` |
| `hero_knight.png` | 騎士（暗鋼板甲、大劍與盾） | `144×144` | `12×8` | `94px` | `(0.50, 0.86)` |
| `hero_elf.png` | 妖精（獵裝斗篷、長弓） | `144×144` | `12×8` | `92px` | `(0.50, 0.86)` |
| `hero_wizard.png` | 法師（兜帽法袍、法杖） | `144×144` | `12×8` | `92px` | `(0.50, 0.86)` |
| `mob_slime.png` | 史萊姆（翠綠魔物） | `128×128` | `12×8` | `64px` | `(0.50, 0.85)` |
| `mob_orc.png` | 妖魔戰士 | `144×144` | `12×8` | `92px` | `(0.50, 0.86)` |
| `mob_skeleton.png` | 骷髏兵 | `144×144` | `12×8` | `92px` | `(0.50, 0.86)` |
| `boss_death_knight.png` | 死亡騎士 Boss（巨型暗黑重甲首領） | `192×192` | `12×8` | `148px` | `(0.50, 0.88)` |
| `npc_pandora.png` | 雜貨商潘朵拉 | `144×144` | `4×8` | `88px` | `(0.50, 0.86)` |
| `npc_gunther.png` | 武器防具商甘特 | `144×144` | `4×8` | `90px` | `(0.50, 0.86)` |
| `npc_hilde.png` | 空間傳送師希爾黛 | `144×144` | `4×8` | `90px` | `(0.50, 0.86)` |

---

## 4. UI 材質、道具與寫實技能圖示（`assets/ui/`）

- **介面共用底紋**：`panel_stone_bg.png`（`256×256`，同時供應 `client-game/` 與 `client-admin/` 暗黑中世紀面板）、`bronze_border.png`（`128×128`）。
- **道具圖示（14 張，`64×64` RGBA PNG，Flare 寫實暗黑繪製）**：
  - 藥水：`icon_pot_red.png`、`icon_pot_orange.png`、`icon_pot_green.png`
  - 卷軸：`icon_scr_return.png`、`icon_scr_weapon.png`、`icon_scr_armor.png`
  - 裝備：`icon_sword.png`、`icon_flameblade.png`、`icon_bow.png`、`icon_staff.png`、`icon_armor.png`、`icon_dk_armor.png`、`icon_helmet.png`、`icon_shield.png`
- **v3 職業技能圖示（8 張，`64×64` 寫實暗黑青銅雕框 PNG，全面取代向量圖示）**：
  - 王族：`skill_brave_aura.png`（勇氣光環）、`skill_true_target.png`（精準目標）
  - 騎士：`skill_shock_stun.png`（衝擊之暈）、`skill_solid_carriage.png`（堅固防護）
  - 妖精：`skill_triple_arrow.png`（三重矢）、`skill_wind_walk.png`（風之疾走）
  - 法師：`skill_fireball.png`（火球術）、`skill_greater_heal.png`（高級治癒術）
