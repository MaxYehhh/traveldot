import { defineConfig } from 'vitest/config'

/** 安全規則測試，要在 Firestore 模擬器裡執行：npm run test:rules */
export default defineConfig({
  test: {
    environment: 'node',
    // 不用 .test / .spec，避免 npm run test 在沒有模擬器時一起執行
    include: ['rules/**/*.rules.ts'],
  },
})
