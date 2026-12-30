import { defineConfig, devices } from '@playwright/test'

/** 測試專用的假設定。`demo-` 開頭的專案 ID 只存在於 Firebase 模擬器，不可能連到線上資料。 */
const PORT = 4173
const PROJECT = 'demo-traveldot'
const OUT = 'node_modules/.cache/e2e-dist'

const pixel = devices['Pixel 7']
const iphone = devices['iPhone 15']

export default defineConfig({
  testDir: 'e2e',
  // 不用 .test / .spec，避免被 vitest 一起執行
  testMatch: '**/*.e2e.ts',
  outputDir: 'test-results',
  fullyParallel: true,
  workers: '100%',
  forbidOnly: true,
  // 不自動重跑：偶爾才失敗的測試也要看得到
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    // 單一動作做不到就早點失敗，不必等到整個測試逾時
    actionTimeout: 10_000,
    baseURL: `http://localhost:${PORT}`,
    locale: 'zh-TW',
    timezoneId: 'Asia/Taipei',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: '電腦', use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } }, grepInvert: /@手機/ },
    { name: 'Android', use: { ...pixel, browserName: 'chromium' } },
    {
      name: 'iPhone',
      use: {
        ...iphone,
        browserName: 'webkit',
        // iPhone 上的 Chrome：使用 WebKit 核心，只有 userAgent 不同
        userAgent: iphone.userAgent.replace(/Version\/\S+/, 'CriOS/140.0.0.0'),
      },
    },
  ],
  webServer: [
    {
      name: '模擬器',
      command: `npx firebase emulators:start --only auth,firestore --project ${PROJECT}`,
      wait: { stdout: /All emulators ready/ },
      timeout: 180_000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    },
    {
      name: '網站',
      // 測試正式打包後的版本，和部署出去的行為一致
      command: `npx vite build --logLevel error --outDir ${OUT} && npx vite preview --outDir ${OUT} --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}/home`,
      timeout: 120_000,
      reuseExistingServer: false,
      // 這裡的值優先於 .env.local 與環境變數，所以不會用到真正的帳號設定
      env: {
        VITE_USE_EMULATOR: 'true',
        VITE_FIREBASE_API_KEY: 'fake',
        VITE_FIREBASE_AUTH_DOMAIN: 'localhost',
        VITE_FIREBASE_PROJECT_ID: PROJECT,
        VITE_FIREBASE_STORAGE_BUCKET: 'fake',
        VITE_FIREBASE_MESSAGING_SENDER_ID: 'fake',
        VITE_FIREBASE_APP_ID: 'fake',
        VITE_GOOGLE_MAPS_API_KEY: 'fake',
        VITE_CLOUDINARY_CLOUD_NAME: 'fake',
      },
    },
  ],
})
