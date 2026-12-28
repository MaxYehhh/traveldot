import { createHash, randomUUID } from 'node:crypto'
import { HttpError, requireEnv } from './http.js'

const FORMATS = 'jpg,jpeg,png,webp,gif,heic,heif,avif'

export type PhotoKind = 'photo' | 'avatar'

export const folderOf = (uid: string, kind: PhotoKind) =>
    kind === 'avatar' ? `traveldot/avatars/${uid}` : `traveldot/${uid}`

/** Cloudinary 的簽名：參數依名稱排序後串接，加上 API secret 取 SHA-1 */
export function signature(params: Record<string, string>, secret: string): string {
    const text = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&')
    return createHash('sha1').update(text + secret).digest('hex')
}

function account() {
    return {
        cloudName: requireEnv('VITE_CLOUDINARY_CLOUD_NAME'),
        apiKey: requireEnv('CLOUDINARY_API_KEY'),
        secret: requireEnv('CLOUDINARY_API_SECRET'),
    }
}

const now = () => String(Math.floor(Date.now() / 1000))

/** 產生一次上傳用的簽名。檔案位置與允許的格式都由伺服器決定，前端改了簽名就不符。 */
export function signUpload(uid: string, kind: PhotoKind): { url: string; fields: Record<string, string> } {
    const { cloudName, apiKey, secret } = account()
    const folder = folderOf(uid, kind)
    const params: Record<string, string> = {
        allowed_formats: FORMATS,
        asset_folder: folder,
        overwrite: 'false',
        public_id: `${folder}/${randomUUID().replace(/-/g, '')}`,
        timestamp: now(),
    }
    return {
        url: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
        fields: { ...params, api_key: apiKey, signature: signature(params, secret) },
    }
}

/** 從照片網址取回 public_id；不是這個帳號的 Cloudinary 原圖網址時回傳 null */
export function publicIdOf(url: string, cloudName: string): string | null {
    const prefix = `https://res.cloudinary.com/${cloudName}/image/upload/`
    if (!url.startsWith(prefix) || /[?#]/.test(url)) return null
    try {
        const path = decodeURIComponent(url.slice(prefix.length)).replace(/^v\d+\//, '')
        return path.replace(/\.[a-z0-9]+$/i, '') || null
    } catch {
        return null
    }
}

export function isOwnedBy(publicId: string, uid: string): boolean {
    if (publicId.split('/').some((part) => part === '' || part === '.' || part === '..')) return false
    return (['photo', 'avatar'] as const).some((kind) => publicId.startsWith(`${folderOf(uid, kind)}/`))
}

/** 刪除雲端檔案（含 CDN 快取）。只要有一張不屬於這個使用者就整批拒絕。 */
export async function destroyPhotos(uid: string, urls: string[]) {
    const { cloudName, apiKey, secret } = account()
    const ids = urls.map((url) => {
        const id = publicIdOf(url, cloudName)
        if (!id || !isOwnedBy(id, uid)) throw new HttpError(403, '只能刪除自己的照片')
        return id
    })
    await Promise.all(
        ids.map(async (id) => {
            const params = { invalidate: 'true', public_id: id, timestamp: now() }
            const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`, {
                method: 'POST',
                body: new URLSearchParams({ ...params, api_key: apiKey, signature: signature(params, secret) }),
            })
            const result = response.ok ? ((await response.json()) as { result?: string }).result : undefined
            // 已經不存在也算成功，重試才不會卡住
            if (result !== 'ok' && result !== 'not found') throw new HttpError(502, '雲端照片刪除失敗')
        }),
    )
    return { deleted: ids.length }
}
