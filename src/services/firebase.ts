import { initializeApp } from 'firebase/app'
import { browserLocalPersistence, connectAuthEmulator, indexedDBLocalPersistence, initializeAuth } from 'firebase/auth'
import {
    connectFirestoreEmulator,
    initializeFirestore,
    persistentLocalCache,
    persistentMultipleTabManager,
} from 'firebase/firestore'

const app = initializeApp({
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
})

// 只用帳號密碼登入，所以不用 getAuth()：它在手機上會先等 Google 彈出登入的元件載入，網路不穩時整頁會卡住
export const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })

// Safari 核心（包含 iPhone 上所有瀏覽器）遇到會緩衝串流的網路時，預設連線方式要等約 30 秒才會退回備援
const isWebKit = navigator.vendor.startsWith('Apple')

// 本機快取：離線時仍可瀏覽與編輯，恢復連線後自動同步
export const db = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    ...(isWebKit ? { experimentalForceLongPolling: true } : {}),
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})

if (import.meta.env.VITE_USE_EMULATOR) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
}
