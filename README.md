# TravelDot

把旅行的回憶放回它發生的地方。

在地圖上點一間店、一座城市或一個國家，寫下當時的感想、放上自己拍的照片。以後點同一個地方，就能看到當時的紀錄。

- 用 Google 地圖搜尋或直接點選店家來新增，自動歸類到城市與國家
- 依旅程與年份篩選
- 批次匯入舊照片，依拍攝時間與位置分組
- 產生唯讀連結分享給朋友

## 設定

這個專案沒有共用的後端。要自己跑一份，需要自己的 Firebase、Google Maps 和 Cloudinary。需要 Node.js 20.19 以上。

```bash
npm install
cp .env.example .env.local   # 依下面的步驟填入
```

`.env.local` 不會進版控。在雲端開發環境（例如 Claude Code on the web），改把同樣的變數設在該環境的環境變數裡。

### 1. Firebase（登入與資料）

1. 在 [Firebase Console](https://console.firebase.google.com/) 建立專案。
2. **Authentication → Sign-in method**：啟用「電子郵件/密碼」。
3. **Firestore Database**：建立資料庫。
4. **Firestore Database → 規則**：貼上 [firestore.rules](./firestore.rules) 的內容並發布。沒有發布的話，分享連結不能用。
5. **專案設定 → 一般 → 您的應用程式**：新增網頁應用程式，把 `firebaseConfig` 的值填到 `VITE_FIREBASE_*`。
6. 部署到自己的網域後，到 **Authentication → 設定 → 授權網域** 加上它。

### 2. Google Maps（地圖與搜尋）

1. 在 [Google Cloud Console](https://console.cloud.google.com/) 建立或選擇專案，並啟用帳單帳戶。
2. 啟用 **Maps JavaScript API**、**Places API (New)**、**Geocoding API**。
3. 建立 API 金鑰，填到 `VITE_GOOGLE_MAPS_API_KEY`。
4. 金鑰會出現在前端，務必設定限制：「網站」限制加入 `http://localhost:5173/*` 與你的網域，API 限制只勾上面三個。
5. 建議設定每日用量上限與預算警示。

### 3. Cloudinary（照片）

1. 註冊 [Cloudinary](https://cloudinary.com/)，Dashboard 上的 Cloud name 填到 `VITE_CLOUDINARY_CLOUD_NAME`。
2. **Settings → API Keys**：把 API Key 與 API Secret 填到 `CLOUDINARY_API_KEY`、`CLOUDINARY_API_SECRET`。

API Secret 只給後端使用：**不可加 `VITE_` 前綴**，也不要提交到版控。不需要建立 upload preset；如果帳號裡有 Unsigned 的 preset，請停用（知道名稱的人都能用它上傳）。

上傳的流程：前端帶著 Firebase 登入憑證向 `api/photos/sign` 取得簽名，再直接把照片傳給 Cloudinary。後端只簽發登入者自己資料夾（`traveldot/<uid>/`、`traveldot/avatars/<uid>/`）的位置。

刪除照片或紀錄時，雲端檔案會在復原提示結束後，由 `api/photos/delete` 刪除；後端只接受刪除登入者自己資料夾裡的檔案。

任何能註冊帳號的人都能上傳到自己的資料夾。只給自己用的話，建立好帳號後，到 Firebase Console → Authentication → 設定 → 使用者動作，關閉「啟用建立（註冊）」。

## 開發

```bash
npm run dev
```

用 http://localhost:5173 開啟。`api/` 的後端在本機由 Vite 代為執行（見 `vite.config.ts`），不需要另外裝 Vercel CLI；改了 `.env.local` 要重新啟動。連本機模擬器（`VITE_USE_EMULATOR=true`）時，模擬器的登入憑證不會被後端接受，所以照片不能上傳。

### 測試

```bash
npm run build
npm run lint
npm run test       # 單元測試
npm run test:rules # 安全規則測試
npm run test:e2e   # 畫面測試：電腦、Android、iPhone 三種尺寸
```

安全規則測試與畫面測試會自己啟動 Firebase 模擬器，畫面測試還會啟動打包後的網站，不需要 `.env.local`，也不會動到線上資料。Google 地圖與 Cloudinary 使用假的回應，不會產生費用。

第一次執行前，要先安裝 Java 21 以上（模擬器需要）與測試用的瀏覽器：

```bash
npx playwright install --with-deps chromium webkit
```

- 只跑一部分：`npm run test:e2e -- share --project=iPhone`
- 看著瀏覽器操作：加上 `--headed`；逐步檢查：加上 `--ui`
- 失敗時的截圖在 `test-results/`
- 測試會使用 4173、8080、9099 這三個連接埠，執行前要先關掉佔用它們的程式（例如自己開的模擬器）

推送到 `dev`、`main` 或開 pull request 時，GitHub 會自動執行以上全部檢查（`.github/workflows/check.yml`）。

產品規格見 [docs/SPEC.md](./docs/SPEC.md)，開發說明見 [CLAUDE.md](./CLAUDE.md)。

## 部署

以 Vercel 為例：匯入 repo，在 **Settings → Environment Variables** 填入 [.env.example](./.env.example) 列出的所有變數（Production 與 Preview 都要），再部署。改了變數要重新部署才會生效。`api/` 底下的檔案會自動部署成 Vercel Functions；換成其他只能放靜態網頁的主機，照片功能會無法使用。
