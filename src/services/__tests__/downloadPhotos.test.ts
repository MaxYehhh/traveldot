import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BackupPhoto } from '@/domain/photoBackup'
import { downloadPhotos } from '../downloadPhotos'

const photos = Array.from({ length: 20 }, (_, i) => ({ photo: { id: `p${i}`, url: `https://x.test/${i}.jpg` } }) as BackupPhoto)
const image = () => new Response(new Blob(['x'], { type: 'image/jpeg' }), { headers: { 'content-type': 'image/jpeg' } })
const run = async (done = new Map<BackupPhoto, Blob>(), gone = new Set<BackupPhoto>(), signal = new AbortController().signal) => {
    const result = downloadPhotos(photos, done, gone, () => {}, signal)
    result.catch(() => {})
    await vi.runAllTimersAsync()
    await result
    return { done, gone }
}
const respond = (fn: (index: number) => Response | Error) => {
    const mock = vi.fn(async (url: string) => {
        const result = fn(Number(/(\d+)\.jpg/.exec(url)![1]))
        if (result instanceof Error) throw result
        return result
    })
    vi.stubGlobal('fetch', mock)
    return mock
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

describe('downloadPhotos', () => {
    it('雲端沒有的照片列為拿不到，不重試也不影響其他照片', async () => {
        const mock = respond((i) => (i === 3 ? new Response(null, { status: 404 }) : image()))
        const { done, gone } = await run()
        expect(done.size).toBe(19)
        expect([...gone]).toEqual([photos[3]])
        expect(mock).toHaveBeenCalledTimes(20)
    })

    it('暫時的錯誤會自動重試', async () => {
        let first = true
        respond((i) => {
            if (i !== 3 || !first) return image()
            first = false
            return new Response(null, { status: 503 })
        })
        expect((await run()).done.size).toBe(20)
    })

    it('網路不通時提早停止，再呼叫一次只下載缺的', async () => {
        const offline = respond((i) => (i < 5 ? image() : new TypeError('offline')))
        const { done, gone } = await run()
        expect(done.size).toBe(5)
        expect(gone.size).toBe(0)
        expect(offline.mock.calls.length).toBeLessThan(5 + 8 * 3)

        const online = respond(image)
        await run(done, gone)
        expect(done.size).toBe(20)
        expect(online).toHaveBeenCalledTimes(15)
    })

    it('收到的不是圖片（例如 Wi-Fi 登入頁）時不當成照片', async () => {
        respond(() => new Response('<html>', { headers: { 'content-type': 'text/html' } }))
        const { done, gone } = await run()
        expect(done.size + gone.size).toBe(0)
    })

    it('離開頁面時停止', async () => {
        respond(image)
        const leaving = new AbortController()
        leaving.abort()
        await expect(run(new Map(), new Set(), leaving.signal)).rejects.toThrow()
    })
})
