// @vitest-environment node
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { buildExport } from '../export'
import { buildManifest, listPhotos } from '../photoBackup'
import { parseBackup, photoKey, planRestore, readPhotoZip, sortPhotos, urlsToCheck } from '../restore'
import { emptyAtlas, type Atlas, type AtlasLocation, type Entry, type Photo, type Trip } from '../types'
import { createZip, openZip } from '../zip'

const CLOUD = 'demo'
const loc = (id: string, type: AtlasLocation['type'], parentId: string | null, extra: Partial<AtlasLocation> = {}): AtlasLocation => ({
    id, kind: 'location', type, name: id, lat: 1, lng: 2, countryCode: 'TH', parentId, createdAt: 5, ...extra,
})
const pic = (id: string, owner = 'me'): Photo => ({ id, url: `https://res.cloudinary.com/${CLOUD}/image/upload/v1/traveldot/${owner}/${id}.jpg`, width: 4, height: 3 })
const entry = (id: string, locationId: string, extra: Partial<Entry> = {}): Entry => ({
    id, kind: 'entry', locationId, tripId: null, tripPinned: false, date: '2024-01-02', text: '<p>好吃</p>', photos: [], createdAt: 1, updatedAt: 2, ...extra,
})
const trip = (id: string, startDate = '2024-01-01', endDate = '2024-01-09'): Trip => ({ id, kind: 'trip', title: id, startDate, endDate, createdAt: 3 })
const byId = <T extends { id: string }>(...items: T[]) => Object.fromEntries(items.map((i) => [i.id, i]))
const ids = (items: { id: string }[]) => items.map((i) => i.id)

const full = (): Atlas => ({
    ...emptyAtlas(),
    // 故意把下層放在前面
    locations: byId(
        loc('noodle', 'place', 'cnx', { googlePlaceId: 'g', address: 'a', category: 'c' }),
        loc('cnx', 'city', 'country_TH', { bounds: { north: 1, south: 0, east: 1, west: 0 } }),
        loc('country_TH', 'country', null),
    ),
    trips: byId(trip('t')),
    entries: byId(entry('e', 'noodle', { tripId: 't', photos: [pic('a'), pic('b')] }), entry('e2', 'cnx', { date: null })),
})
const json = (atlas: Atlas, change: (data: Record<string, unknown>) => void = () => {}) => {
    const data = JSON.parse(JSON.stringify(buildExport(atlas, new Date(0))))
    change(data)
    return JSON.stringify(data)
}
const plan = (current: Atlas, backup: Atlas, keys: string[] = []) => planRestore(current, parseBackup(json(backup), CLOUD), new Set(keys), 'me')

describe('讀取資料檔', () => {
    it('匯出的內容原封不動讀回來', () => {
        const { locations, entries, trips } = full()
        expect(parseBackup(json(full()), CLOUD)).toEqual({
            locations: Object.values(locations), entries: Object.values(entries), trips: Object.values(trips),
        })
    })

    it('壞檔、別的檔案、較新版本都說明原因', () => {
        expect(() => parseBackup(json(full()).slice(0, -20), CLOUD)).toThrow('不是 TravelDot 匯出的資料檔')
        expect(() => parseBackup('{"name":"x"}', CLOUD)).toThrow('不是 TravelDot 匯出的資料檔')
        expect(() => parseBackup('[]', CLOUD)).toThrow('不是 TravelDot 匯出的資料檔')
        expect(() => parseBackup(json(full(), (d) => (d.version = 2)), CLOUD)).toThrow('較新版本')
        expect(() => parseBackup(json(full(), (d) => (d.type = 'photos')), CLOUD)).toThrow('整個 ZIP')
    })

    it.each<[string, (d: Record<string, never[]>) => void]>([
        ['缺少清單', (d) => delete (d as Record<string, unknown>).trips],
        ['座標不是數字', (d) => Object.assign(d.locations[0], { lat: '1' })],
        ['不認得的類型', (d) => Object.assign(d.locations[0], { type: 'constructor' })],
        ['id 含有斜線', (d) => Object.assign(d.entries[0], { id: 'a/b' })],
        ['id 重複', (d) => Object.assign(d.entries[0], { id: 'noodle' })],
        ['日期不對', (d) => Object.assign(d.entries[0], { date: '2024-13-01' })],
        ['文字不是字串', (d) => Object.assign(d.entries[0], { text: { a: 1 } })],
        ['單筆太大', (d) => Object.assign(d.entries[0], { text: '字'.repeat(400_000) })],
    ])('%s 時整份拒絕', (_, change) => {
        expect(() => parseBackup(json(full(), change as never), CLOUD)).toThrow('檔案內容不正確')
    })

    it('照片只接受本站的 Cloudinary 帳號', () => {
        const good = pic('a').url
        for (const url of [good.replace('/demo/', '/other/'), good.replace('https', 'http'), `${good}?x=1`, 'javascript:alert(1)', good.replace('me/', '../me/')]) {
            const atlas = full()
            atlas.entries.e.photos = [{ id: 'a', url }]
            expect(() => parseBackup(json(atlas), CLOUD), url).toThrow('不是存放在這個網站')
        }
    })

    it('不認得的欄位不會寫進資料庫', () => {
        const data = parseBackup(json(full(), (d) => Object.assign((d.entries as object[])[0], { extra: 1 })), CLOUD)
        expect(data.entries[0]).not.toHaveProperty('extra')
    })
})

describe('比對缺少的內容', () => {
    it('全部刪除後完整補回，上層排在前面', () => {
        const result = plan(emptyAtlas(), full())
        expect(ids(result.locations)).toEqual(['country_TH', 'cnx', 'noodle'])
        expect(byId(...result.locations)).toEqual(full().locations)
        expect(byId(...result.entries)).toEqual(full().entries)
        expect(byId(...result.trips)).toEqual(full().trips)
    })

    it('現有的內容不動，重複匯入不會多出東西', () => {
        const current = full()
        current.entries.e.text = '改過了'
        current.entries.e.photos = []
        const result = plan(current, full())
        expect([result.locations, result.entries, result.trips, result.photos]).toEqual([[], [], [], []])
    })

    it('只缺紀錄時沿用現有的地點與旅程', () => {
        const current = full()
        delete current.entries.e
        const result = plan(current, full())
        expect([ids(result.locations), ids(result.entries), ids(result.trips)]).toEqual([[], ['e'], []])
    })

    it('旅程不存在時，依日期歸到符合的旅程', () => {
        const backup = full()
        backup.trips = {}
        backup.entries.e.tripPinned = true
        expect(plan(emptyAtlas(), backup).entries.find((e) => e.id === 'e')).toMatchObject({ tripId: null, tripPinned: false })
        const current = { ...emptyAtlas(), trips: byId(trip('mine')) }
        expect(plan(current, backup).entries.find((e) => e.id === 'e')).toMatchObject({ tripId: 'mine' })
    })

    it('上層不存在時改放在國家底下，沒有國家就放最上層', () => {
        const backup = full()
        delete backup.locations.cnx
        const result = plan(emptyAtlas(), backup)
        expect(result.locations.find((l) => l.id === 'noodle')?.parentId).toBe('country_TH')
        expect(result.homeless, '所屬城市不見的紀錄').toBe(1)
        expect(ids(result.entries)).toEqual(['e'])
        delete backup.locations.country_TH
        expect(plan(emptyAtlas(), backup).locations.map((l) => l.parentId)).toEqual([null])
    })

    it('上下層互相指向時不會形成迴圈', () => {
        const backup = full()
        backup.locations.country_TH.parentId = 'noodle'
        expect(plan(emptyAtlas(), backup).locations[0].parentId).toBeNull()
    })

    it('地點改到別的城市後，不補回已經空掉的舊城市', () => {
        const backup = full()
        delete backup.entries.e2
        const current = full()
        delete current.entries.e2
        delete current.locations.cnx
        current.locations.bkk = loc('bkk', 'city', 'country_TH')
        current.locations.noodle.parentId = 'bkk'
        expect(plan(current, backup).locations).toEqual([])
    })
})

describe('照片的處理方式', () => {
    const sorted = (current: Atlas, backup: Atlas, keys: string[], gone: string[]) => {
        const result = plan(current, backup, keys)
        const { kept, upload, lost } = sortPhotos(result.photos, new Set(gone.map((id) => pic(id).url)))
        const names = (list: typeof kept) => list.map((p) => p.photo.id)
        return { kept: names(kept), upload: names(upload), lost: names(lost), check: urlsToCheck(result.photos).length, unmatched: result.unmatched }
    }

    it('雲端還在就沿用，不在才從 ZIP 上傳，都沒有就列出', () => {
        const backup = full()
        backup.entries.e.photos.push(pic('c'))
        expect(sorted(emptyAtlas(), backup, [photoKey('e', 'a'), photoKey('e', 'b')], ['b', 'c'])).toEqual({
            kept: ['a'], upload: ['b'], lost: ['c'], check: 3, unmatched: 0,
        })
    })

    it('修復現有紀錄的破圖，但不加回使用者移除的照片', () => {
        const current = full()
        current.entries.e.photos = [pic('a')]
        const keys = [photoKey('e', 'a'), photoKey('e', 'b'), photoKey('x', 'a')]
        expect(sorted(current, emptyAtlas(), keys, ['a', 'b'])).toEqual({ kept: [], upload: ['a'], lost: [], check: 1, unmatched: 1 })
        expect(sorted(current, emptyAtlas(), keys, [])).toMatchObject({ upload: [], kept: [] })
    })

    it('別的帳號的照片優先從 ZIP 上傳，沒有 ZIP 時沿用', () => {
        const backup = full()
        backup.entries.e.photos = [pic('a', 'someone'), pic('b', 'someone')]
        expect(sorted(emptyAtlas(), backup, [photoKey('e', 'a')], [])).toMatchObject({ upload: ['a'], kept: ['b'], check: 1 })
        expect(plan(emptyAtlas(), backup).photos.map((p) => p.borrowed)).toEqual([true, true])
    })
})

describe('讀取照片 ZIP', () => {
    const photos = listPhotos({ ...full(), trips: byId({ ...trip('t'), title: 'が旅' }) })
    const manifest = JSON.stringify(buildManifest(photos, [], { index: 1, total: 1, retry: false }, new Date(0)))
    const content = (id: string) => new Uint8Array(3000).fill(id.charCodeAt(0))
    const read = async (zip: Blob) => {
        const found = await readPhotoZip(await openZip(zip))
        return Promise.all([...found].map(async ([key, e]) => [key, [...new Uint8Array(await (await e.read(5000)).arrayBuffer())]]))
    }
    const expected = photos.map((p) => [photoKey(p.entryId, p.photo.id), [...content(p.photo.id)]])

    it('網站下載的 ZIP', async () => {
        const zip = await createZip([
            { path: 'manifest.json', data: new Blob([manifest]), date: '2024-01-01' },
            ...photos.map((p) => ({ path: p.path, data: new Blob([content(p.photo.id)]), date: '2024-01-01' })),
        ])
        expect(await read(zip)).toEqual(expected)
        await expect(openZip(zip.slice(0, zip.size - 100))).rejects.toThrow('不完整')
    })

    it('解壓縮後重新壓縮：多一層資料夾、檔名編碼形式不同、deflate', async () => {
        const zip = zipSync({
            '備份/manifest.json': strToU8(manifest),
            '__MACOSX/備份/._manifest.json': strToU8('x'),
            ...Object.fromEntries(photos.map((p) => [`備份/${p.path}`.normalize('NFD'), content(p.photo.id)])),
        }, { level: 6 })
        expect(await read(new Blob([zip as Uint8Array<ArrayBuffer>]))).toEqual(expected)
    })

    it('內容損壞、太大或不是照片 ZIP 都會拒絕', async () => {
        const bytes = zipSync({ a: content('a') }, { level: 0 }) as Uint8Array<ArrayBuffer>
        const [good] = await openZip(new Blob([bytes]))
        await expect(good.read(2999)).rejects.toThrow('損壞')
        bytes[100] ^= 1
        const [bad] = await openZip(new Blob([bytes]))
        await expect(bad.read(5000)).rejects.toThrow('損壞')
        await expect(readPhotoZip([good])).rejects.toThrow('不是 TravelDot 的照片 ZIP')
        await expect(openZip(new Blob(['PK']))).rejects.toThrow('不完整')
        const newer = zipSync({ 'manifest.json': strToU8(manifest.replace('"version":1', '"version":2')) }) as Uint8Array<ArrayBuffer>
        await expect(openZip(new Blob([newer])).then(readPhotoZip)).rejects.toThrow('較新版本')
    })
})
