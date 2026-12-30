// @vitest-environment node
// jsdom 的 Blob 讀不出內容，這裡用 Node 內建的
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { buildList, buildManifest, listPhotos, safeName, splitParts } from '../photoBackup'
import { emptyAtlas, type Atlas, type AtlasLocation, type Entry, type Photo, type Trip } from '../types'
import { createZip } from '../zip'

const loc = (id: string, type: AtlasLocation['type'], name: string, parentId: string | null): AtlasLocation => ({
    id, kind: 'location', type, name, lat: 0, lng: 0, countryCode: 'TH', parentId, createdAt: 0,
})
const pic = (id: string, extra: Partial<Photo> = {}): Photo => ({ id, url: `https://x.test/v1/${id}.jpg`, ...extra })
const entry = (id: string, locationId: string, date: string | null, tripId: string | null, ...photos: Photo[]): Entry => ({
    id, kind: 'entry', locationId, tripId, tripPinned: false, date, text: '', photos, createdAt: 0, updatedAt: 0,
})
const trip = (id: string, title: string, startDate: string): Trip => ({ id, kind: 'trip', title, startDate, endDate: startDate, createdAt: 0 })
const byId = <T extends { id: string }>(...items: T[]) => Object.fromEntries(items.map((i) => [i.id, i]))

const sample = (): Atlas => ({
    ...emptyAtlas(),
    locations: byId(loc('th', 'country', '泰國', null), loc('cnx', 'city', '清邁', 'th'), loc('noodle', 'place', '麵/店: "A"', 'cnx')),
    trips: byId(trip('t2', '泰國', '2024-01-01'), trip('t1', '泰國', '2019-01-01')),
    entries: byId(
        entry('none', 'gone', null, null, pic('p6', { url: 'https://x.test/v1/p6.heic' })),
        entry('late', 'noodle', '2024-01-02', 't2', pic('p4'), pic('p5')),
        entry('early', 'noodle', '2019-01-01', 't1', pic('p1'), pic('p2')),
        entry('early2', 'noodle', '2019-01-01', 't1', pic('p3')),
        entry('empty', 'cnx', '2019-01-01', 't1'),
    ),
})

describe('照片備份', () => {
    it('每張照片都有不重複的路徑，並依旅程與日期排序', () => {
        expect(listPhotos(sample()).map((p) => [p.photo.id, p.path])).toEqual([
            ['p1', '泰國/2019-01-01_麵_店_ _A__01.jpg'],
            ['p2', '泰國/2019-01-01_麵_店_ _A__02.jpg'],
            ['p3', '泰國/2019-01-01_麵_店_ _A__03.jpg'],
            ['p4', '泰國 (2)/2024-01-02_麵_店_ _A__01.jpg'],
            ['p5', '泰國 (2)/2024-01-02_麵_店_ _A__02.jpg'],
            ['p6', '未歸屬旅程/日期不詳_地點不明_01.heic'],
        ])
    })

    it('檔名在各系統都合法', () => {
        expect(safeName('  ..a\u0000b\u200b\\c?. ', 'x')).toBe('ab_c_')
        expect(safeName('か\u3099', 'x')).toBe('が')
        expect(safeName('CON', 'x')).toBe('_CON')
        expect(safeName(' ... ', '沒有名稱')).toBe('沒有名稱')
        expect([...safeName('😀'.repeat(100), 'x')]).toHaveLength(40)
    })

    it('依預估大小分包，不漏也不重複', () => {
        const photos = listPhotos(sample())
        const parts = splitParts(photos, 2.5 * 1024 * 1024)
        expect(parts.map((p) => p.length)).toEqual([2, 2, 2])
        expect(parts.flat()).toEqual(photos)
        // 單張就超過上限時自成一包
        expect(splitParts(photos, 1).map((p) => p.length)).toEqual([1, 1, 1, 1, 1, 1])
        expect(splitParts([])).toEqual([])
    })

    it('清單能對應回紀錄，失敗的照片另外列出', () => {
        const [a, b, ...rest] = listPhotos(sample())
        const manifest = buildManifest([b], [a], { index: 1, total: 2, retry: false }, new Date(0))
        expect(manifest.counts).toEqual({ photos: 1, missing: 1 })
        expect(manifest.photos[0]).toEqual({
            id: 'p2', entryId: 'early', position: 1, url: b.photo.url, width: undefined, height: undefined, date: '2019-01-01',
            location: { id: 'noodle', name: '麵/店: "A"', path: ['泰國', '清邁', '麵/店: "A"'] },
            trip: { id: 't1', title: '泰國' }, path: b.path,
        })
        expect(manifest.missing[0]).not.toHaveProperty('path')
        expect(buildManifest([rest[3]], [], { index: 1, total: 1, retry: false }, new Date(0)).photos[0]).toMatchObject({ location: null, trip: null, date: null })

        const lines = buildList([b], [a]).split('\r\n')
        expect(lines[0].startsWith('\ufeff檔案,日期')).toBe(true)
        expect(lines[1]).toBe(`${b.path},2019-01-01,"麵/店: ""A""",清邁,泰國,泰國,已下載,${b.photo.url}`)
        expect(lines[2]).toContain('下載失敗')
    })

    it('清單的文字不會被 Excel 當成公式', () => {
        const atlas = sample()
        atlas.trips.t1.title = '=1+1'
        expect(buildList([listPhotos(atlas)[0]], [])).toContain(",'=1+1,")
    })
})

describe('ZIP', () => {
    it('其他程式能解開，中文檔名與內容都正確', async () => {
        const zip = await createZip([
            { path: '泰國/照片😀.jpg', data: new Blob([new Uint8Array([0, 255, 128])]), date: '2024-03-01' },
            { path: 'a.txt', data: new Blob(['內容']), date: '1950-01-01' },
        ])
        const files = unzipSync(new Uint8Array(await zip.arrayBuffer()))
        expect(Object.keys(files)).toEqual(['泰國/照片😀.jpg', 'a.txt'])
        expect([...files['泰國/照片😀.jpg']]).toEqual([0, 255, 128])
        expect(strFromU8(files['a.txt'])).toBe('內容')
    })
})
