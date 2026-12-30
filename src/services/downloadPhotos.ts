import type { BackupPhoto } from '@/domain/photoBackup'

const PARALLEL = 4
const ATTEMPTS = 3
const TIMEOUT_MS = 120_000

/** 雲端明確回答「拿不到這張照片」，重試也沒有用 */
class PhotoUnavailable extends Error {}

/** 稍後重試可能會成功的狀態碼 */
export const isTemporary = (status: number) => status >= 500 || [408, 420, 429].includes(status)

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function fetchOnce(url: string, signal: AbortSignal): Promise<Blob> {
    const request = new AbortController()
    const abort = () => request.abort()
    const timer = setTimeout(abort, TIMEOUT_MS)
    signal.addEventListener('abort', abort)
    try {
        signal.throwIfAborted()
        const response = await fetch(url, { signal: request.signal })
        if (!response.ok) {
            throw new (isTemporary(response.status) ? Error : PhotoUnavailable)(`照片下載失敗（${response.status}）`)
        }
        const blob = await response.blob()
        // 飯店、機場的 Wi-Fi 可能用登入網頁代替照片
        if (!blob.size || !blob.type.startsWith('image/')) throw new Error('收到的不是照片')
        return blob
    } finally {
        clearTimeout(timer)
        signal.removeEventListener('abort', abort)
    }
}

async function fetchPhoto(url: string, signal: AbortSignal): Promise<Blob> {
    for (let attempt = 1; ; attempt++) {
        try {
            return await fetchOnce(url, signal)
        } catch (e) {
            if (e instanceof PhotoUnavailable || signal.aborted || attempt === ATTEMPTS) throw e
            await wait(attempt * 1000)
        }
    }
}

/**
 * 下載還沒拿到的照片，存進 done；雲端已經沒有的存進 unavailable。
 * 網路不通時提早停止，兩邊都沒有的就是還沒下載的，再呼叫一次會從那裡繼續。
 */
export async function downloadPhotos(
    photos: BackupPhoto[],
    done: Map<BackupPhoto, Blob>,
    unavailable: Set<BackupPhoto>,
    onProgress: () => void,
    signal: AbortSignal,
): Promise<void> {
    const queue = photos.filter((p) => !done.has(p) && !unavailable.has(p))
    // 連續失敗這麼多張，代表是網路的問題，不是單一照片
    let failuresInRow = 0
    const work = async () => {
        while (failuresInRow < PARALLEL && !signal.aborted) {
            const item = queue.shift()
            if (!item) return
            try {
                done.set(item, await fetchPhoto(item.photo.url, signal))
                failuresInRow = 0
            } catch (e) {
                if (e instanceof PhotoUnavailable) unavailable.add(item)
                else failuresInRow++
            }
            if (!signal.aborted) onProgress()
        }
    }
    await Promise.all(Array.from({ length: PARALLEL }, work))
    signal.throwIfAborted()
}
