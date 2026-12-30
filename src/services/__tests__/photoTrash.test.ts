import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyAtlas, type Atlas, type Entry } from '@/domain/types'

const user = vi.hoisted(() => ({ uid: 'alice', email: 'a@example.com', displayName: 'A', photoURL: 'avatar-now' }))
const server = vi.hoisted(() => ({ atlas: null as unknown as Atlas }))
const api = vi.hoisted(() => ({ post: vi.fn(), publish: vi.fn() }))

vi.mock('firebase/firestore', () => ({ waitForPendingWrites: async () => {} }))
vi.mock('../firebase', () => ({ auth: { currentUser: user }, db: {} }))
vi.mock('../atlasRepo', () => ({ fetchAtlas: async () => server.atlas, newId: () => crypto.randomUUID() }))
vi.mock('../shares', () => ({ updateShare: api.publish }))
vi.mock('../api', () => ({ postToApi: api.post, ApiError: class extends Error { status = 500 } }))

const { flushPhotoTrash, holdPhotos, keepPhotos, releasePhotos, rescuePhotos, trashPhotos } = await import('../photoTrash')

const deleted = () => api.post.mock.calls.flatMap(([, body]) => body.urls)
const queued = () => JSON.parse(localStorage.getItem('traveldot:photo-trash:alice') ?? '[]')
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('photoTrash', () => {
    beforeEach(() => {
        localStorage.clear()
        api.post.mockReset()
        api.publish.mockReset()
        server.atlas = emptyAtlas()
    })

    it('復原時間內不刪，結束後才刪', async () => {
        holdPhotos(['a'])
        await flushPhotoTrash()
        expect(deleted()).toEqual([])
        releasePhotos(['a'])
        await settle()
        expect(deleted()).toEqual(['a'])
        expect(queued()).toEqual([])
    })

    it('按了復原就不刪', async () => {
        holdPhotos(['b'])
        keepPhotos(['b'])
        releasePhotos(['b'])
        await settle()
        expect(deleted()).toEqual([])
    })

    it('伺服器上仍有紀錄使用的照片與目前頭像不刪', async () => {
        server.atlas.entries.e = { id: 'e', kind: 'entry', photos: [{ id: 'p', url: 'used' }] } as Entry
        trashPhotos(['used', 'avatar-now', 'gone'])
        await settle()
        expect(deleted()).toEqual(['gone'])
        expect(queued()).toEqual([])
    })

    it('分享連結更新失敗或刪除失敗時保留在佇列', async () => {
        server.atlas.shares.s = { id: 's', kind: 'share', target: { scope: 'all' }, title: 't', createdAt: 0 }
        api.publish.mockRejectedValueOnce(new Error('offline'))
        vi.spyOn(console, 'error').mockImplementation(() => {})
        trashPhotos(['c'])
        await settle()
        expect(deleted()).toEqual([])
        api.post.mockRejectedValueOnce(new Error('502'))
        await flushPhotoTrash()
        expect(queued()).toHaveLength(1)
        await flushPhotoTrash()
        expect(queued()).toEqual([])
    })

    it('匯入還原要用的照片不刪，即使刪除已經開始', async () => {
        let finish!: () => void
        api.post.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)))
        trashPhotos(['first', 'second'])
        await settle()
        expect(deleted()).toEqual(['first'])
        let done = false
        const rescue = rescuePhotos(['first', 'second', 'other']).then((urls) => {
            done = true
            return urls
        })
        await settle()
        expect(done, '要等進行中的刪除結束').toBe(false)
        finish()
        expect(await rescue, '讓呼叫的人知道哪些可能已經不在').toEqual(['first', 'second'])
        await settle()
        expect(deleted()).toEqual(['first'])
        expect(queued()).toEqual([])
    })
})
