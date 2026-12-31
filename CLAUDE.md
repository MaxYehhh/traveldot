# CLAUDE.md

所有與使用者的對話使用**繁體中文**。程式碼與變數名稱用英文，註解用繁體中文。

## 專案

TravelDot 是以地圖為核心的個人旅行記憶庫：點地圖上的國家、城市或店家，就能寫下並找回當時的感想與照片。最重要的目標是**讓記錄的門檻低到不會拖延**，而且手機與電腦同樣好用。

產品規格、名詞定義與目前未完成的項目都在 [docs/SPEC.md](./docs/SPEC.md)，開始工作前先讀。行為有改變時同步更新它。

## 工作方式

- 使用者主要用手機下指令，直接在 `dev` 網址上試用，不需要截圖回報。
- 固定網址：https://traveldot-git-dev-maxs-projects-aa115636.vercel.app
- 每次更動推送到目前的 session 分支與 `dev`。**合併到 `main` 前一定要先問**，`main` 就是正式網站。
- **推送到 `dev` 前**：`npm run build`、`npm run lint`、`npm run test`、`npm run test:rules`、`npm run test:e2e` 全部通過才能推送。朋友正在用 `dev` 網址，推送後立刻影響他們。
- 推送後 GitHub 會自動再跑一次同樣的檢查（`.github/workflows/check.yml`），要確認通過。它只檢查，不會擋住部署，所以不能取代推送前自己跑。
- **交付前必須自己測過**：畫面測試用的是假地圖與假照片服務，不能取代實測。部署完成後，用無頭瀏覽器在 `dev` 網址登入，以手機與電腦兩種尺寸操作過這次改動的功能。手機要涵蓋 Android 與 iPhone，瀏覽器以 Chrome 為主（iPhone 的 Chrome 使用 WebKit 核心）。
- 只做使用者要求的事。
- 這個 repo 是公開的，不可提交任何密碼或金鑰。帳號設定不進版控：本機放 `.env.local`，雲端 session 放在環境的環境變數，部署放在 Vercel（Production 與 Preview）。新增變數時要同步更新 `.env.example`，並請使用者在這些地方設定。`VITE_` 開頭的值本來就會出現在前端。

## Session 分工

以任務拆分 session，不以前端、後端、UIUX 等角色拆分：一個功能通常會同時動到畫面、邏輯與服務。

- 一個 session 只做一件事，從規劃、實作到測試負責到底，完成後就結束。
- 命名：單一任務的 session，名稱以 `Task_` 開頭接任務內容，例如 `Task_個人頁面資料匯出`。
- 同時最多 2 個會改程式的 session，而且不能改到同一批檔案；會改到相同檔案的任務要排先後。
- 開始前先取得最新的 `dev`，推送前再同步一次。`dev` 有別人的新 commit 時先合併再推送，不可強制推送。
- 整體改版（配色、版面、卡片樣式）獨立成一個 session，期間暫停其他會改畫面的任務。
- 只討論方向的 session 不改程式。
- session 之間不共享記憶：影響後續工作的決定要寫進 `docs/SPEC.md`。
- 任務說明要有**任務、範圍、完成標準**。缺少而且會影響做法時，先問使用者。

## 指令

```bash
npm run dev      # 用 http://localhost:5173 開啟；127.0.0.1 會被 Google Maps 金鑰的網域限制擋下
npm run build
npm run lint
npm run test
npm run test:rules # 安全規則測試，約 10 秒；改 firestore.rules 或資料路徑時要跑
npm run test:e2e # 畫面測試，約 1 分鐘；見下方「畫面測試」
npx firebase emulators:start --only auth,firestore --project <VITE_FIREBASE_PROJECT_ID 的值>
VITE_USE_EMULATOR=true npm run dev   # 改連本機模擬器，測試安全規則與分享時使用
```

## 畫面測試

`e2e/` 用 Playwright 操作打包後的網站，涵蓋電腦、Android（Chromium）與 iPhone（WebKit）。指令會自己啟動模擬器與網站，不需要先開任何東西，也不會連到線上資料。

- 只跑一部分：`npm run test:e2e -- share --project=iPhone`（檔名關鍵字與尺寸：`電腦`、`Android`、`iPhone`）。
- 改了行為就同步改測試；新功能要加測試。**不可為了通過而跳過、放寬檢查或加自動重試**；測試發現網站的問題時先回報使用者。
- 檔名用 `*.e2e.ts`，不要用 `.test.ts`，否則 vitest 會一起執行。
- 測試直接用畫面上的文字與 `data-pin`、`data-card-body` 找元件，改文字時要一起改。
- 手機上的點擊用 `press()`（觸控），不要用 `click()`。滑鼠會留下 hover，行為和手機不同。
- 真的：登入、Firestore、`firestore.rules`（都在模擬器）、網站的所有程式。假的都在 `e2e/support/`：
  - Google 地圖、搜尋與地址（`fakeGoogleMaps.js`）：投影與縮放是真的計算，但沒有圖磚、店家圖示、國家上色、拖曳與長按。`src/` 用到新的 Google 功能時要補上。
  - Cloudinary 上傳與圖片、`api/photos/*`（`test.ts`）：後端的簽名與刪除由 `api/_lib/__tests__` 測試。
  - iPhone 的系統分享選單（匯出時）。
  - 其他對外連線一律擋下，並讓測試失敗。

## 安全規則測試

`rules/firestore.rules.ts` 在 Firestore 模擬器裡測試 `firestore.rules`：誰能讀寫使用者的資料與分享，以及沒列出的路徑一律拒絕。指令會自己啟動模擬器，用到 8080 連接埠，所以不能和畫面測試同時跑。

- 改規則或新增資料路徑時要一起加測試。檔名用 `*.rules.ts`，不要用 `.test.ts`。
- 新的測試要確認抓得到錯：暫時把規則改鬆，看它失敗，再改回來。

## 架構

React 19、TypeScript、Vite、Tailwind、Zustand、TipTap、Google Maps（`@vis.gl/react-google-maps`）、Firebase（Auth、Firestore）、Cloudinary（照片）、Vercel。

| 位置 | 內容 |
|---|---|
| `src/domain/` | 純函式：階層、篩選、旅程歸屬、城市判斷、分享範圍、照片分組。不依賴 React 或 Firebase，測試放這裡 |
| `src/services/` | 對外呼叫：Firestore、Google Places、Cloudinary |
| `src/stores/` | `atlasStore` 資料與所有寫入、`uiStore` 畫面狀態、`uploadStore` 照片上傳佇列、`authStore` 登入 |
| `src/components/` | `map` 地圖、`card` 卡片與編輯器、`library` 回憶清單、`dialogs` 對話框 |

需要知道的事：

- 目前開啟的卡片記在網址 `?c=<id>`，所以手機返回鍵能關閉卡片。
- 點了但還沒寫東西的地點是草稿（`uiStore.draft`），第一次輸入或加照片時才由 `commitDraft` 存檔。
- 寫入採「畫面先更新、再送 Firestore」。`atlasStore` 會在短時間內保護剛寫入的內容，不被中間快照蓋掉。
- 分享頁 `/s/:token` 與自己的地圖共用同一套元件，以 `readOnly` 關閉編輯。
- 修改 `firestore.rules` 後不會自動生效，要由使用者在 Firebase Console 發布。
- 向 Google 只取必要欄位，評分與照片屬於較貴的計費等級。
- Google 的網頁地圖不開放點選**日本的車站圖示**（其他國家可以），由 `findStationAt` 依點擊位置查詢附近車站補上，查過的範圍會快取。
- 疊在卡片上面的畫面（清單、對話框、照片）由 `useBackLayers` 對應到瀏覽紀錄，新增這類畫面時要加進 `layersOf`，返回鍵才會正確。
- 手機樣式用 `touch:`（觸控裝置）與 `short:`（橫拿手機）。它們定義成 plugin variant，不可放進 `screens`，否則 `max-md:` 會失效。
- iPhone 鍵盤高度在 CSS 變數 `--kb`（`useKeyboardInset`），貼齊底部的面板要用它。
- 打開速度靠平行下載：`vite.config.ts` 的 `preloadMapPage` 會預載地圖頁程式與 Google 地圖，編輯器（`LazyNote`）與國界資料等地圖畫好才下載。不要讓 `components/map` 直接 import TipTap，也不要改用 `React.lazy`（編輯器會在等待時銷毀，打開卡片就當掉）。
