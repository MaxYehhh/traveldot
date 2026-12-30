// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildExport } from '@/domain/export'
import { buildManifest, listPhotos } from '@/domain/photoBackup'
import { emptyAtlas, type Atlas, type AtlasDoc } from '@/domain/types'
import { createZip } from '@/domain/zip'
import { ApiError } from '@/services/api'
import { createMissingDocs, replacePhotoUrl } from '@/services/atlasRepo'
import { findGonePhotos } from '@/services/checkPhotos'
import { uploadOriginal } from '@/services/photos'
import { rescuePhotos } from '@/services/photoTrash'
import { createRestore } from '../restoreStore'

const server = vi.hoisted(() => ({ atlas: null as unknown as Atlas, gone: new Set<string>() }))
vi.mock('@/services/api', () => ({ ApiError: class extends Error { constructor(readonly status: number) { super() } } }))
vi.mock('@/services/atlasRepo', () => ({ fetchAtlas: async () => structuredClone(server.atlas), createMissingDocs: vi.fn(), replacePhotoUrl: vi.fn() }))
vi.mock('@/services/checkPhotos', () => ({ findGonePhotos: vi.fn() }))
vi.mock('@/services/photos', () => ({ uploadOriginal: vi.fn() }))
vi.mock('@/services/photoTrash', () => ({ holdPhotos: vi.fn(), keepPhotos: vi.fn(), releasePhotos: vi.fn(), rescuePhotos: vi.fn() }))
vi.mock('@/services/shareSync', () => ({ markUnsynced: vi.fn(), resumeShareSync: vi.fn() }))

const url = (id: string) => `https://res.cloudinary.com/demo/image/upload/v1/traveldot/me/${id}.jpg`
const PHOTOS = ['a', 'b', 'c', 'd', 'e']
const backup: Atlas = {
    ...emptyAtlas(),
    locations: { jp: { id: 'jp', kind: 'location', type: 'country', name: '日本', lat: 0, lng: 0, countryCode: 'JP', parentId: null, createdAt: 0 } },
    entries: {
        v: {
            id: 'v', kind: 'entry', locationId: 'jp', tripId: null, tripPinned: false, date: null, text: '', createdAt: 0, updatedAt: 0,
            photos: PHOTOS.map((id) => ({ id, url: url(id) })),
        },
    },
}
const jsonFile = new File([JSON.stringify(buildExport(backup, new Date(0)))], 'data.json')
const zipFile = async () => {
    const photos = listPhotos(backup)
    const manifest = buildManifest(photos, [], { index: 1, total: 1, retry: false }, new Date(0))
    return new File([await createZip([
        { path: 'manifest.json', data: new Blob([JSON.stringify(manifest)]), date: '2024-01-01' },
        ...photos.map((p) => ({ path: p.path, data: new Blob([p.photo.id]), date: '2024-01-01' })),
    ])], 'photos.zip')
}
const urls = () => server.atlas.entries.v?.photos.map((p) => p.url)
const start = async (...files: File[]) => {
    const store = createRestore()
    store.getState().addFiles(files)
    await store.getState().check('me')
    return store
}

beforeEach(() => {
    vi.stubEnv('VITE_CLOUDINARY_CLOUD_NAME', 'demo')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    server.atlas = emptyAtlas()
    server.gone = new Set()
    vi.mocked(rescuePhotos).mockReset().mockResolvedValue([])
    vi.mocked(findGonePhotos).mockReset().mockImplementation(async (list) => new Set(list.filter((u) => server.gone.has(u))))
    vi.mocked(createMissingDocs).mockReset().mockImplementation(async (_uid, docs: AtlasDoc[]) => {
        for (const d of docs) {
            const bucket = (d.kind === 'location' ? server.atlas.locations : server.atlas.entries) as Record<string, AtlasDoc>
            bucket[d.id] ??= structuredClone(d)
        }
    })
    vi.mocked(replacePhotoUrl).mockReset().mockImplementation(async (_uid, id, photo, next) => {
        const found = server.atlas.entries[id]?.photos.find((p) => p.id === photo.id && p.url === photo.url)
        if (found) found.url = next
        return !!found
    })
    vi.mocked(uploadOriginal).mockReset().mockImplementation(async (blob) => url(`new-${await blob.text()}`))
})

describe('匯入還原', () => {
    it('確認之前不寫入，壞檔也不寫入', async () => {
        const store = await start(jsonFile)
        expect(store.getState().status).toBe('preview')
        const broken = await start(jsonFile, new File(['PK壞掉'], 'x.zip'))
        expect(broken.getState()).toMatchObject({ status: 'idle', plan: null })
        expect(broken.getState().error).toContain('「x.zip」')
        expect((await start(jsonFile, new File(['{}'], 'y.json'))).getState().error).toContain('一次只能選一個')
        expect(createMissingDocs).not.toHaveBeenCalled()
    })

    it('上傳中斷後可以繼續；重新選同一批檔案也能接續，不重複上傳', async () => {
        PHOTOS.forEach((id) => server.gone.add(url(id)))
        const zip = await zipFile()
        let online = 2
        vi.mocked(uploadOriginal).mockImplementation(async (blob) => {
            if (online-- <= 0) throw new Error('offline')
            return url(`new-${await blob.text()}`)
        })
        const store = await start(jsonFile, zip)
        await store.getState().restore('me')
        expect(store.getState().status).toBe('paused')
        expect(store.getState().error).toContain('還有 3 張')

        const again = await start(jsonFile, zip)
        expect(again.getState().plan).toMatchObject({ locations: [], entries: [] })
        expect(again.getState().photos.upload).toHaveLength(3)

        online = Infinity
        await store.getState().restore('me')
        expect(store.getState().status).toBe('done')
        expect(urls()).toEqual(PHOTOS.map((id) => url(`new-${id}`)))
        expect((await start(jsonFile, zip)).getState().photos.upload).toEqual([])
    })

    it('個別照片被雲端拒絕時列出，其他照片繼續', async () => {
        PHOTOS.forEach((id) => server.gone.add(url(id)))
        vi.mocked(uploadOriginal).mockImplementation(async (blob) => {
            const id = await blob.text()
            if (id < 'd') throw new ApiError(400, '')
            return url(`new-${id}`)
        })
        const store = await start(jsonFile, await zipFile())
        await store.getState().restore('me')
        expect(store.getState().status).toBe('done')
        expect([...store.getState().rejected].map((p) => p.photo.id).sort()).toEqual(['a', 'b', 'c'])
        expect(store.getState().uploaded.size).toBe(2)
    })

    it('檢查之後才被刪除的照片會改從 ZIP 上傳', async () => {
        const store = await start(jsonFile, await zipFile())
        expect(store.getState().photos.kept).toHaveLength(5)
        vi.mocked(rescuePhotos).mockImplementation(async () => {
            server.gone.add(url('b'))
            return [url('a'), url('b')]
        })
        await store.getState().restore('me')
        expect(store.getState().status).toBe('done')
        expect(urls()).toEqual(PHOTOS.map((id) => url(id === 'b' ? 'new-b' : id)))
    })

    it('寫入失敗時可以再試一次', async () => {
        const store = await start(jsonFile)
        vi.mocked(createMissingDocs).mockRejectedValueOnce(new Error('offline'))
        await store.getState().restore('me')
        expect(store.getState().status).toBe('paused')
        await store.getState().restore('me')
        expect(store.getState().status).toBe('done')
        expect(urls()).toEqual(PHOTOS.map(url))
    })
})
