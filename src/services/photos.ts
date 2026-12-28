import type { Photo } from '@/domain/types'

const CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME
const UPLOAD_PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET
const MAX_SIDE = 2048

/** 縮到長邊 2048px 的 JPEG。瀏覽器無法解碼的格式（例如電腦上的 HEIC）改傳原檔，由雲端轉檔。 */
async function shrink(file: File, maxSide = MAX_SIDE): Promise<Blob> {
    try {
        const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
        const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(bitmap.width * scale)
        canvas.height = Math.round(bitmap.height * scale)
        const ctx = canvas.getContext('2d')
        if (!ctx) return file
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        bitmap.close()
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82))
        return blob ?? file
    } catch {
        return file
    }
}

function send(blob: Blob, folder: string, onProgress?: (ratio: number) => void): Promise<Omit<Photo, 'id'>> {
    if (!CLOUD_NAME || !UPLOAD_PRESET) return Promise.reject(new Error('尚未設定 Cloudinary，請見 README'))

    const form = new FormData()
    form.append('file', blob)
    form.append('upload_preset', UPLOAD_PRESET)
    form.append('folder', folder)

    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
        xhr.onload = () => {
            if (xhr.status !== 200) return reject(new Error(`上傳失敗（${xhr.status}）`))
            const { secure_url, width, height } = JSON.parse(xhr.responseText)
            resolve({ url: secure_url, width, height })
        }
        xhr.onerror = () => reject(new Error('上傳失敗，請檢查網路'))
        xhr.open('POST', `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`)
        xhr.send(form)
    })
}

/** 壓縮照片的同時先連上 Cloudinary，壓縮完就能立刻開始傳 */
function connectEarly() {
    const link = document.createElement('link')
    link.rel = 'preconnect'
    link.href = 'https://api.cloudinary.com'
    link.crossOrigin = ''
    document.head.append(link)
    setTimeout(() => link.remove(), 10_000)
}

export async function uploadPhoto(uid: string, file: File, onProgress?: (ratio: number) => void) {
    connectEarly()
    return send(await shrink(file), `traveldot/${uid}`, onProgress)
}

export async function uploadAvatar(uid: string, file: File) {
    const { url } = await send(await shrink(file, 400), `traveldot/avatars/${uid}`)
    return url
}

/** 由 Cloudinary 即時產生指定尺寸的縮圖，避免地圖與清單載入原圖 */
export function sized(url: string, width: number, height?: number): string {
    if (!url.includes('/image/upload/')) return url
    const crop = height ? `c_fill,w_${width},h_${height}` : `c_limit,w_${width}`
    return url.replace('/image/upload/', `/image/upload/${crop},q_auto,f_auto/`)
}
