/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_GOOGLE_MAPS_API_KEY: string
    readonly VITE_FIREBASE_API_KEY: string
    readonly VITE_FIREBASE_AUTH_DOMAIN: string
    readonly VITE_FIREBASE_PROJECT_ID: string
    readonly VITE_FIREBASE_STORAGE_BUCKET: string
    readonly VITE_FIREBASE_MESSAGING_SENDER_ID: string
    readonly VITE_FIREBASE_APP_ID: string
    readonly VITE_CLOUDINARY_CLOUD_NAME: string
    readonly VITE_CLOUDINARY_UPLOAD_PRESET: string
    /** 測試用：連到本機 Firebase emulator */
    readonly VITE_USE_EMULATOR?: string
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}

interface Window {
    /** 定義在 index.html：重新載入以取得新版程式，回傳是否會重試 */
    recoverLoad?: () => boolean
}
