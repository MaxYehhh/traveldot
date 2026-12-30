// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyAtlas, type Atlas } from '@/domain/types'
import { downloadPhotos } from '@/services/downloadPhotos'
import { saveFile } from '@/services/saveFile'
import { createPhotoBackup } from '../photoBackupStore'

const atlas: Atlas = {
    ...emptyAtlas(),
    entries: {
        e: {
            id: 'e', kind: 'entry', locationId: 'x', tripId: null, tripPinned: false, date: null, text: '', createdAt: 0, updatedAt: 0,
            // 每張預估約 67 MB，所以一張一包
            photos: ['a', 'b'].map((id) => ({ id, url: `https://x.test/${id}.jpg`, width: 20_000, height: 10_000 })),
        },
    },
}
vi.mock('@/services/atlasRepo', () => ({ fetchAtlas: async () => atlas }))
vi.mock('@/services/saveFile', () => ({ saveFile: vi.fn() }))
vi.mock('@/services/downloadPhotos', () => ({ downloadPhotos: vi.fn() }))

const setup = async () => {
    const store = createPhotoBackup()
    await store.getState().load('uid')
    return { store, statuses: () => store.getState().packs!.map((p) => p.status) }
}

beforeEach(() => {
    vi.mocked(saveFile).mockReset().mockResolvedValue('saved')
    vi.mocked(downloadPhotos).mockReset().mockImplementation(async (photos, done) => {
        photos.forEach((p) => done.set(p, new Blob(['x'])))
    })
})

describe('照片分包下載', () => {
    it('分享選單還開著時不能再存一次，關掉選單後才能重試', async () => {
        const { store, statuses } = await setup()
        let answer!: (result: 'cancelled') => void
        vi.mocked(saveFile).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
        const running = store.getState().startAll()
        await vi.waitFor(() => expect(saveFile).toHaveBeenCalled())
        expect(statuses()).toEqual(['running', 'idle'])

        answer('cancelled')
        await running
        expect(statuses()).toEqual(['ready', 'idle'])
        expect(store.getState().saved.size).toBe(0)

        await store.getState().saveReady()
        expect(statuses(), '存好後接著下一包').toEqual(['saved', 'saved'])
        expect(downloadPhotos, '不重新下載').toHaveBeenCalledTimes(2)
    })

    it('存檔失敗時保留檔案，可以再存', async () => {
        const { store, statuses } = await setup()
        vi.mocked(saveFile).mockRejectedValueOnce(new Error('x'))
        await expect(store.getState().startAll()).rejects.toThrow()
        expect(statuses()).toEqual(['ready', 'idle'])
    })

    it('中斷後可以先存已下載的，缺的列為失敗', async () => {
        const { store, statuses } = await setup()
        vi.mocked(downloadPhotos).mockResolvedValueOnce()
        await store.getState().startAll()
        expect(statuses()).toEqual(['paused', 'idle'])
        await store.getState().saveIncomplete()
        expect(statuses(), '一張都沒有的不產生檔案').toEqual(['empty', 'saved'])
        expect([...store.getState().failed].map((p) => p.photo.id)).toEqual(['a'])

        await store.getState().retryFailed()
        expect(store.getState().failed.size).toBe(0)
        expect(store.getState().saved.size).toBe(2)
    })

    it('離開頁面後不會再存檔', async () => {
        const { store } = await setup()
        vi.mocked(downloadPhotos).mockImplementationOnce(async (photos, done) => {
            photos.forEach((p) => done.set(p, new Blob(['x'])))
            store.getState().close()
        })
        await store.getState().startAll()
        expect(saveFile).not.toHaveBeenCalled()
    })
})
