import { isTemporary } from './downloadPhotos'

const PARALLEL = 8
const ATTEMPTS = 3
const TIMEOUT_MS = 30_000

/** 換掉網址裡的版本號，直接問 Cloudinary：剛刪除的檔案在 CDN 可能還會留一陣子 */
const freshUrl = (url: string) => url.replace(/\/image\/upload\/(v\d+\/)?/, `/image/upload/v${Date.now()}/`)

async function isGone(url: string, signal: AbortSignal): Promise<boolean> {
    for (let attempt = 1; ; attempt++) {
        signal.throwIfAborted()
        const request = new AbortController()
        const timer = setTimeout(() => request.abort(), TIMEOUT_MS)
        try {
            const { ok, status } = await fetch(freshUrl(url), { method: 'HEAD', signal: request.signal })
            if (ok) return false
            if (!isTemporary(status)) return true
            throw new Error(`無法確認照片（${status}）`)
        } catch (e) {
            if (attempt === ATTEMPTS) throw e
        } finally {
            clearTimeout(timer)
        }
        await new Promise((resolve) => setTimeout(resolve, attempt * 1000))
    }
}

/** 找出雲端已經沒有的照片。網路不通時會失敗，不會把還在的照片誤判成不在。 */
export async function findGonePhotos(urls: string[], signal: AbortSignal, onProgress?: (done: number) => void): Promise<Set<string>> {
    const gone = new Set<string>()
    const queue = [...urls]
    let failed = false
    let done = 0
    const work = async () => {
        while (!failed && !signal.aborted) {
            const url = queue.shift()
            if (!url) return
            if (await isGone(url, signal)) gone.add(url)
            onProgress?.(++done)
        }
    }
    try {
        await Promise.all(Array.from({ length: PARALLEL }, work))
    } finally {
        failed = true
    }
    signal.throwIfAborted()
    return gone
}
