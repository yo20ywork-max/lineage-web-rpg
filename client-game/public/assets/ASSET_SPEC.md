# 《亞丁紀元》2.5D 美術資源規格書 (`ASSET_SPEC.md`)

本文件定義 `client-game/public/assets/` 目錄下所有靜態 PNG 美術資源的標準路徑、建議解析度、影格排列、腳底錨點（Anchor）與遊戲內縮放尺寸（`renderWidth` / `renderHeight`）。

> **免改程式碼直接替換**：您可隨時以相同檔名覆蓋任何 PNG（建議為透明背景 RGBA PNG）；若需微調尺寸、影格數或錨點，只需修改同目錄的 [`manifest.json`](./manifest.json)，完全不需更動 TypeScript 程式碼。

---

## 1. 地表無縫貼圖與貼花 (`assets/terrain/`)

| 檔案路徑 | 類型 | 建議解析度 | 規格說明 |
| :--- | :--- | :--- | :--- |
| `terrain/grass_moss.png` | 無縫貼圖 | `256 × 256` | 暗苔草地全域鋪底材質（需支援四邊無縫平鋪） |
| `terrain/grass_wild.png` | 無縫貼圖 | `256 × 256` | 深林腐葉暗土材質（與暗苔草地羽化混貼） |
| `terrain/stone_village.png` | 無縫貼圖 | `256 × 256` | 2.5D 斜角風化石板（說話之島新手村安全區） |
| `terrain/dirt_road.png` | 無縫貼圖 | `256 × 256` | 古魯丁泥土古道與遺跡廣場地表 |
| `terrain/water_dark.png` | 無縫貼圖 | `256 × 256` | 深色陰鬱水域材質 |
| `terrain/decal_weeds.png` | 透明貼花 | `128 × 128` | 雜草叢（遊戲內繪製寬度 `56px`） |
| `terrain/decal_cracks.png` | 透明貼花 | `128 × 128` | 石板裂縫與青苔（繪製寬度 `62px`） |
| `terrain/decal_pebbles.png` | 透明貼花 | `128 × 128` | 碎石與落葉（繪製寬度 `52px`） |
| `terrain/decal_blood_rune.png` | 透明貼花 | `128 × 128` | 古魯丁遺跡符文裂紋（繪製寬度 `84px`） |

---

## 2. 2.5D 等角建築與野外地景 (`assets/props/`)

所有建築與地景皆為透明背景 RGBA PNG，引擎依 `anchorX / anchorY` 對齊地表落點並以 `renderWidth` 或 `renderHeight` 保持經典《天堂 1》比例；標註「支援半透明遮擋」者，當玩家走至其後方時將自動淡化至 `42%` 不透明度。

| 檔案路徑 | 原圖尺寸 | 遊戲內繪製尺寸 | 錨點 `(X, Y)` | 遮擋半透明 / 光源 |
| :--- | :--- | :--- | :--- | :--- |
| `props/house_medieval.png` | `384 × 384` | 寬 `296px` | `(0.50, 0.84)` | 支援半透明遮擋 |
| `props/blacksmith_shop.png` | `384 × 384` | 寬 `292px` | `(0.50, 0.84)` | 支援半透明遮擋 |
| `props/wall_gothic.png` | `224 × 224` | 寬 `106px` | `(0.50, 0.82)` | 支援半透明遮擋 |
| `props/gate_pillar.png` | `192 × 256` | 高 `152px` | `(0.50, 0.88)` | 支援半透明遮擋 |
| `props/fountain_village.png` | `288 × 256` | 寬 `196px` | `(0.50, 0.78)` | 支援半透明遮擋 |
| `props/brazier_fire.png` | `160 × 192` | 高 `76px` | `(0.50, 0.88)` | 動態暖橘火光 (`lighter`) |
| `props/tree_pine.png` | `220 × 280` | 高 `196px` | `(0.50, 0.90)` | 支援半透明遮擋 |
| `props/tree_dead.png` | `220 × 260` | 高 `182px` | `(0.50, 0.90)` | 支援半透明遮擋 |
| `props/ruin_pillar.png` | `160 × 240` | 高 `154px` | `(0.50, 0.88)` | 支援半透明遮擋 |
| `props/gravestone.png` | `160 × 176` | 高 `68px` | `(0.50, 0.86)` | 否 |

---

## 3. 角色、怪物、Boss 與 NPC 精靈圖 (`assets/sprites/`)

- **影格排列**：多幀精靈採水平橫條（`cols × rows`），預設 `3 × 1` 依序為：`[0] Idle 待機`、`[1] Walk 步行`、`[2] Attack 攻擊`。
- **腳底基準線**：所有影格必須將雙腳底部中心對齊至每格 `(anchorX = 0.50, anchorY = 0.90)`（史萊姆為 `0.88`），確保動作切換零抖動、與 Contact Shadow 完美貼合。
- **方向處理**：角色面朝右方為基準繪製，向左移動或攻擊時由引擎自動水平鏡像翻轉。

| 檔案路徑 | 原圖尺寸 (`cols × rows`) | 遊戲內繪製高度 | 錨點 `(X, Y)` | 說明 |
| :--- | :--- | :--- | :--- | :--- |
| `sprites/hero_royal.png` | `480 × 192` (`3 × 1`) | `82px` | `(0.50, 0.90)` | 王族（紅金披風／皇冠／指揮劍） |
| `sprites/hero_knight.png` | `480 × 192` (`3 × 1`) | `84px` | `(0.50, 0.90)` | 騎士（全鋼板甲／紋章盾／重劍） |
| `sprites/hero_elf.png` | `480 × 192` (`3 × 1`) | `80px` | `(0.50, 0.90)` | 妖精（暗綠獵裝／長弓） |
| `sprites/hero_wizard.png` | `480 × 192` (`3 × 1`) | `82px` | `(0.50, 0.90)` | 法師（暗紫法袍／巫師帽／水晶法杖） |
| `sprites/mob_slime.png` | `384 × 128` (`3 × 1`) | `50px` | `(0.50, 0.88)` | 暗綠黏液史萊姆 |
| `sprites/mob_orc.png` | `480 × 192` (`3 × 1`) | `86px` | `(0.50, 0.90)` | 妖魔戰士 |
| `sprites/mob_skeleton.png` | `480 × 192` (`3 × 1`) | `82px` | `(0.50, 0.90)` | 不死骷髏劍士 |
| `sprites/boss_death_knight.png` | `720 × 288` (`3 × 1`) | `138px` | `(0.50, 0.90)` | 死亡騎士 Boss（自帶猩紅烈焰動態光環） |
| `sprites/npc_pandora.png` | `160 × 192` (`1 × 1`) | `80px` | `(0.50, 0.90)` | 雜貨商潘朵拉 |
| `sprites/npc_gunther.png` | `160 × 192` (`1 × 1`) | `82px` | `(0.50, 0.90)` | 武器防具商甘特 |

---

## 4. 暗黑金屬 UI 與奇幻道具圖示 (`assets/ui/`)

| 檔案路徑 | 建議解析度 | 用途 |
| :--- | :--- | :--- |
| `ui/panel_stone_bg.png` | `256 × 256` | HUD、聊天室與彈窗之深鐵灰石質無縫底紋 |
| `ui/bronze_border.png` | `128 × 16` | 做舊古銅浮雕裝飾邊條 |
| `ui/icon_pot_red.png` / `icon_pot_orange.png` / `icon_pot_green.png` | `64 × 64` | 紅水、橙水、加速綠水圖示 |
| `ui/icon_scr_return.png` / `icon_scr_weapon.png` / `icon_scr_armor.png` | `64 × 64` | 回家卷軸、武卷、防卷圖示 |
| `ui/icon_sword.png` / `icon_flameblade.png` / `icon_bow.png` / `icon_staff.png` | `64 × 64` | 劍刃、死亡騎士烈炎劍、弓、法杖圖示 |
| `ui/icon_armor.png` / `icon_dk_armor.png` / `icon_helmet.png` / `icon_shield.png` | `64 × 64` | 板甲、死騎盔甲、抗魔頭盔、反射之盾圖示 |
