import { describe, expect, it } from 'vitest'
import { buildIndex, collectRemoval, groupByTrip, hasText, matchTrip, NO_FILTER, pathOf, plainText } from '../atlas'
import { alpha2FromNumeric } from '../countries'
import { formatRange, toDateString } from '../dates'
import { cityId, googleMapsUrl, locationTypeOf, inJapan, normalizeCityName, resolveRegion, stationAt, type AddressPart } from '../geo'
import { buildExport } from '../export'
import { groupPhotos } from '../photoGroups'
import { mergeStations, stationKeyword } from '../stationSearch'
import { selectShared, splitChunks } from '../share'
import { emptyAtlas, type Atlas, type AtlasLocation, type Entry, type Trip } from '../types'

const part = (longText: string, type: string, shortText = longText): AddressPart => ({ longText, shortText, types: [type] })
const loc = (id: string, type: AtlasLocation['type'], parentId: string | null): AtlasLocation => ({
    id, kind: 'location', type, name: id, lat: 0, lng: 0, countryCode: 'TH', parentId, createdAt: 0,
})
const entry = (id: string, locationId: string, date: string | null, tripId: string | null = null, photo?: string): Entry => ({
    id, kind: 'entry', locationId, tripId, tripPinned: false, date, text: '', createdAt: 0, updatedAt: 0,
    photos: photo ? [{ id: photo, url: photo }] : [],
})
const trip = (id: string, startDate: string, endDate: string): Trip => ({ id, kind: 'trip', title: id, startDate, endDate, createdAt: 0 })

const sample = (): Atlas => ({
    ...emptyAtlas(),
    locations: {
        th: loc('th', 'country', null),
        cnx: loc('cnx', 'city', 'th'),
        noodle: loc('noodle', 'place', 'cnx'),
        temple: loc('temple', 'place', 'cnx'),
        jp: loc('jp', 'country', null),
        kyoto: loc('kyoto', 'city', 'jp'),
    },
    entries: {
        e1: entry('e1', 'noodle', '2019-03-02', 't19'),
        e2: entry('e2', 'noodle', '2024-03-05', 't24', 'noodle.jpg'),
        e3: entry('e3', 'cnx', '2024-03-04', 't24'),
        e4: entry('e4', 'kyoto', '2024-11-01'),
    },
    trips: { t19: trip('t19', '2019-03-01', '2019-03-10'), t24: trip('t24', '2024-03-01', '2024-03-10') },
})

describe('國家與城市歸類', () => {
    it.each([
        ['泰國以府為城市', [part('清邁府', 'administrative_area_level_1'), part('泰國', 'country', 'TH')], '清邁'],
        ['台灣臺／台一致', [part('臺北市', 'administrative_area_level_1'), part('台灣', 'country', 'TW')], '台北市'],
        ['日本去掉市', [part('京都市', 'locality'), part('京都府', 'administrative_area_level_1'), part('日本', 'country', 'JP')], '京都'],
        ['東京各區歸到東京', [part('澀谷區', 'locality'), part('東京都', 'administrative_area_level_1'), part('日本', 'country', 'JP')], '東京'],
        ['首爾', [part('首爾特別市', 'administrative_area_level_1'), part('南韓', 'country', 'KR')], '首爾'],
        ['曼谷', [part('Krung Thep Maha Nakhon', 'administrative_area_level_1'), part('泰國', 'country', 'TH')], '曼谷'],
        ['芭達雅獨立於春武里府', [part('芭達雅', 'locality'), part('春武里府', 'administrative_area_level_1'), part('泰國', 'country', 'TH')], '芭達雅'],
        ['韓國的道往下一級', [part('慶州市', 'locality'), part('慶尚北道', 'administrative_area_level_1'), part('南韓', 'country', 'KR')], '慶州'],
        ['中國直轄市', [part('黃浦區', 'administrative_area_level_2'), part('上海市', 'administrative_area_level_1'), part('中國', 'country', 'CN')], '上海'],
        ['新加坡是城市也是國家', [part('新加坡', 'country', 'SG')], '新加坡'],
        ['英國用 postal_town', [part('倫敦', 'postal_town'), part('英格蘭', 'administrative_area_level_1'), part('英國', 'country', 'GB')], '倫敦'],
    ])('%s', (_name, parts, city) => {
        expect(resolveRegion(parts as AddressPart[])?.cityName).toBe(city)
    })

    it('沒有國家時回傳 null', () => expect(resolveRegion([part('x', 'locality')])).toBeNull())
    it('搜尋「清邁」與「清邁府」得到同一座城市', () =>
        expect(cityId('TH', normalizeCityName('TH', '清邁府'))).toBe(cityId('TH', normalizeCityName('TH', '清邁'))))
    it('地點類型判斷', () => {
        expect(locationTypeOf(['country', 'political'])).toBe('country')
        expect(locationTypeOf(['locality', 'political'])).toBe('city')
        expect(locationTypeOf(['restaurant', 'food'])).toBe('place')
    })
    it('國家代碼對照', () => {
        expect(alpha2FromNumeric('764')).toBe('TH')
        expect(alpha2FromNumeric(8)).toBe('AL')
    })
})

describe('點選日本車站', () => {
    const asahikawa = { id: 'station', position: { lat: 43.7627619, lng: 142.3585105 } }
    // 縮放 17 時，1px 約 0.0000107 度經度
    const px = (n: number) => (n * 360) / (256 * 2 ** 17)
    const at = (x: number) => ({ lat: 43.7627619, lng: 142.3585105 + px(x) })
    it('點在圖示或站名上會命中', () => {
        expect(stationAt([asahikawa], at(0), 17)?.id).toBe('station')
        expect(stationAt([asahikawa], at(-60), 17)?.id).toBe('station')
    })
    it('點在旁邊的空白處不會命中', () => {
        expect(stationAt([asahikawa], at(90), 17)).toBeUndefined()
        expect(stationAt([asahikawa], { lat: 43.7631, lng: 142.3585105 }, 17)).toBeUndefined()
    })
    it('多個車站時取最接近的', () =>
        expect(stationAt([{ id: 'far', position: at(50) }, asahikawa], at(5), 17)?.id).toBe('station'))
    it('只在日本啟用', () => {
        expect(inJapan({ lat: 43.76, lng: 142.36 })).toBe(true)
        expect(inJapan({ lat: 18.79, lng: 98.98 })).toBe(false)
        expect(inJapan({ lat: 25.03, lng: 121.56 })).toBe(false)
    })
})

describe('Google Maps 連結', () => {
    const query = (url: string) => Object.fromEntries(new URL(url).searchParams)
    it('店家用名稱加地點 ID', () =>
        expect(query(googleMapsUrl({ name: 'A&B 麵店', lat: 1, lng: 2, googlePlaceId: 'ChIJ_x' }))).toEqual({ api: '1', query: 'A&B 麵店', query_place_id: 'ChIJ_x' }))
    it('沒有地點 ID 時用座標', () =>
        expect(query(googleMapsUrl({ name: '清邁', lat: 18.79, lng: 98.98 }))).toEqual({ api: '1', query: '18.79,98.98' }))
})

describe('搜尋車站', () => {
    const item = (id: string, title: string, ...types: string[]) => ({ id, title, types })
    it.each([
        ['旭川站', '旭川'], ['旭川車站', '旭川'], ['旭川駅', '旭川'], ['JR 旭川站', '旭川'], ['花蓮火車站', '花蓮'],
        ['旭川', null], ['中油加油站', null], ['車站', null], ['旭川站前廣場', null],
    ])('%s → %s', (input, keyword) => expect(stationKeyword(input)).toBe(keyword))

    it('完全同名的車站排最前面，排除公車站牌', () => {
        const merged = mergeStations(
            '旭川',
            [item('hotel', '旭川站前飯店')],
            [item('bus', '旭川站', 'bus_stop'), item('other', '旭川四條', 'train_station'), item('jr', '旭川駅', 'train_station')],
        )
        expect(merged.map((m) => m.id)).toEqual(['jr', 'hotel'])
    })
    it('兩邊都有時不重複，並保留原本的名稱', () => {
        const merged = mergeStations('京都', [item('hotel', '京都站前飯店'), item('k', '京都站')], [item('k', '京都駅', 'train_station')])
        expect(merged.map((m) => m.title)).toEqual(['京都站', '京都站前飯店'])
    })
    it('找不到同名車站時不影響原本的結果', () =>
        expect(mergeStations('某某', [item('a', 'A')], [item('x', '別的站', 'train_station')]).map((m) => m.id)).toEqual(['a']))
})

describe('旅程歸屬', () => {
    const trips = [trip('long', '2024-01-01', '2024-12-31'), trip('short', '2024-03-01', '2024-03-10')]
    it('日期落在期間內（含首尾）', () => {
        expect(matchTrip(trips, '2024-03-10')?.id).toBe('short')
        expect(matchTrip(trips, '2024-03-11')?.id).toBe('long')
        expect(matchTrip(trips, '2025-01-01')).toBeNull()
        expect(matchTrip(trips, null)).toBeNull()
    })
    it('同一地點依旅程分段，新的在前', () => {
        const a = sample()
        const groups = groupByTrip(buildIndex(a, NO_FILTER).entriesOf.get('noodle')!, a.trips)
        expect(groups.map((g) => g.trip?.id)).toEqual(['t24', 't19'])
    })
})

describe('索引與篩選', () => {
    it('照片往上層帶出，地點數累計', () => {
        const i = buildIndex(sample(), NO_FILTER)
        expect(i.coverOf.get('th')).toBe('noodle.jpg')
        expect(i.placeCount.get('th')).toBe(2)
        expect(i.visible.size).toBe(6)
    })
    it('篩選旅程只留下相關位置與上層', () => {
        const i = buildIndex(sample(), { tripId: 't19', year: null })
        expect([...i.visible].sort()).toEqual(['cnx', 'noodle', 'th'])
    })
    it('篩選年份', () => {
        const i = buildIndex(sample(), { tripId: null, year: '2024' })
        expect(i.visible.has('kyoto')).toBe(true)
        expect(i.visible.has('temple')).toBe(false)
    })
    it('路徑由國家到地點', () => expect(pathOf(sample().locations, 'noodle').map((l) => l.id)).toEqual(['th', 'cnx', 'noodle']))
})

describe('刪除範圍', () => {
    it('刪最後一個地點時，連同變空的城市與國家', () => {
        const a = sample()
        delete a.entries.e4
        a.locations.gion = loc('gion', 'place', 'kyoto')
        expect(collectRemoval(a, 'gion').sort()).toEqual(['gion', 'jp', 'kyoto'])
    })
    it('城市有自己的紀錄時保留', () => expect(collectRemoval(sample(), 'noodle').sort()).toEqual(['e1', 'e2', 'noodle']))
    it('刪城市會帶走底下地點與紀錄', () =>
        expect(collectRemoval(sample(), 'cnx').sort()).toEqual(['cnx', 'e1', 'e2', 'e3', 'noodle', 'temple', 'th']))
})

describe('分享範圍', () => {
    it('分享單一地點不會洩漏城市的紀錄', () => {
        const s = selectShared(sample(), { scope: 'location', id: 'noodle' })
        expect(Object.keys(s.entries).sort()).toEqual(['e1', 'e2'])
        expect(Object.keys(s.locations).sort()).toEqual(['cnx', 'noodle', 'th'])
    })
    it('分享旅程只包含該旅程', () => {
        const s = selectShared(sample(), { scope: 'trip', id: 't24' })
        expect(Object.keys(s.entries).sort()).toEqual(['e2', 'e3'])
        expect(Object.keys(s.trips)).toEqual(['t24'])
    })
    it('分段後可還原', () => {
        const text = '清邁'.repeat(1000)
        expect(splitChunks(text, 300).join('')).toBe(text)
        expect(splitChunks('')).toEqual([''])
    })
})

describe('照片分組', () => {
    const at = (h: number, m = 0) => new Date(2024, 2, 5, h, m)
    const A = { lat: 18.788, lng: 98.985 }
    const B = { lat: 18.8, lng: 98.95 }
    it('同地點同時段為一組，換地點分開', () => {
        const g = groupPhotos([
            { ref: 1, takenAt: at(12), position: A },
            { ref: 2, takenAt: at(12, 20), position: A },
            { ref: 3, takenAt: at(15), position: B },
        ])
        expect(g.map((x) => x.items.map((i) => i.ref))).toEqual([[1, 2], [3]])
        expect(g[0].date).toBe('2024-03-05')
    })
    it('沒有 GPS 但時間接近的併入，其餘依日期分組', () => {
        const g = groupPhotos([
            { ref: 1, takenAt: at(12), position: A },
            { ref: 2, takenAt: at(12, 10), position: null },
            { ref: 3, takenAt: at(20), position: null },
            { ref: 4, takenAt: null, position: null },
        ])
        expect(g.map((x) => x.items.map((i) => i.ref))).toEqual([[1, 2], [3], [4]])
    })
})

describe('文字與日期', () => {
    it('空白段落不算內容', () => {
        expect(hasText('<p></p>')).toBe(false)
        expect(hasText('<p>好吃</p>')).toBe(true)
        expect(plainText('<p>好吃</p><p>A &amp; B</p>')).toBe('好吃 A & B')
    })
    it('日期用當地時區', () => expect(toDateString(new Date(2024, 0, 1, 0, 30))).toBe('2024-01-01'))
    it('期間顯示', () => {
        expect(formatRange('2024-03-01', '2024-03-10')).toBe('2024/3/1–10')
        expect(formatRange('2023-12-28', '2024-01-02')).toBe('2023/12/28–2024/1/2')
    })
})

describe('匯出資料', () => {
    it('每一筆地點、紀錄、旅程都在檔案裡，筆數一致，且不含分享連結', () => {
        const atlas = sample()
        // 找不到地點的紀錄在畫面上看不到，但仍是帳號裡的資料，不能漏掉
        atlas.entries.orphan = entry('orphan', 'missing', null)
        atlas.shares.s1 = { id: 's1', kind: 'share', target: { scope: 'all' }, title: '全部', createdAt: 0 }
        const data = JSON.parse(JSON.stringify(buildExport(atlas, new Date(0))))
        expect(data.counts).toEqual({ locations: 6, entries: 5, trips: 2 })
        expect(data.locations).toEqual(Object.values(atlas.locations))
        expect(data.entries).toEqual(Object.values(atlas.entries))
        expect(data.trips).toEqual(Object.values(atlas.trips))
        expect(data.entries.find((e: Entry) => e.id === 'e2').photos[0].url).toBe('noodle.jpg')
        expect(JSON.stringify(data)).not.toContain('"share"')
    })
})
