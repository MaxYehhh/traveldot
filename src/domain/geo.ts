import type { LatLng } from './types'

export interface AddressPart {
    longText: string
    shortText: string
    types: string[]
}

export interface Region {
    countryCode: string
    countryName: string
    cityName: string
}

// Google 的「城市」在各國定義不同。這些國家以第一級行政區作為城市，
// 因為 locality 常常缺漏，或是小到只有一個區。
const ADMIN1_AS_CITY = new Set(['TW', 'TH', 'ID', 'KR'])
// 例外：本身就是旅遊目的地，不該併入所屬的府
const OWN_CITY = /Pattaya|芭達雅|芭堤雅|Hua Hin|華欣/
// 城市型國家／地區：城市就是它自己
const CITY_STATES = new Set(['SG', 'HK', 'MO', 'MC', 'VA'])

// Google 只給原文或簡體的常見城市
const ALIASES: Record<string, string> = {
    'Krung Thep Maha Nakhon': '曼谷',
    'Bangkok': '曼谷',
    '会安': '會安',
    'Hội An': '會安',
    '岘港': '峴港',
}

export const hasHan = (s: string) => /\p{Script=Han}/u.test(s)

/** 去掉「府」「市」這類行政區字尾，避免同一座城市因寫法不同而被建立兩次。 */
export function normalizeCityName(countryCode: string, raw: string): string {
    const trimmed = raw.trim().replace(/^臺/, '台')
    const name = ALIASES[trimmed] ?? trimmed
    const strip = (pattern: RegExp) => {
        const next = name.replace(pattern, '')
        return next.length >= 2 ? next : name
    }
    switch (countryCode) {
        case 'JP':
            return strip(/(都|府|市)$/)
        case 'TH':
            return strip(/(府|市)$/)
        case 'KR':
            return strip(/(特別自治市|特別自治道|特別市|廣域市|市)$/)
        case 'CN':
            return strip(/市$/)
        case 'ID':
            return strip(/省$/)
        default:
            return name
    }
}

export function resolveRegion(parts: AddressPart[]): Region | null {
    const find = (type: string) => parts.find((p) => p.types.includes(type))
    const country = find('country')
    if (!country) return null

    const countryCode = country.shortText.toUpperCase()
    const countryName = country.longText
    const admin1 = find('administrative_area_level_1')
    const locality = find('locality') ?? find('postal_town')

    let city: AddressPart | undefined
    if (CITY_STATES.has(countryCode)) {
        city = country
    } else if (locality && OWN_CITY.test(locality.longText)) {
        city = locality
    } else if (countryCode === 'KR' && admin1 && /(-do|道)$/.test(admin1.longText) && !/^(Jeju|濟州)/.test(admin1.longText)) {
        // 韓國的「道」相當於省，城市在下一級；濟州例外
        city = locality ?? find('administrative_area_level_2') ?? admin1
    } else if (countryCode === 'CN' && admin1 && /^(北京|上海|天津|重慶|重庆)/.test(admin1.longText)) {
        city = admin1
    } else if (ADMIN1_AS_CITY.has(countryCode)) {
        city = admin1 ?? locality
    } else if (countryCode === 'JP' && admin1 && /^(東京|Tokyo)/.test(admin1.longText)) {
        city = admin1
    } else {
        city = locality ?? find('administrative_area_level_2') ?? admin1
    }

    return {
        countryCode,
        countryName,
        cityName: normalizeCityName(countryCode, (city ?? country).longText),
    }
}

const safeId = (s: string) => s.replace(/[/\s.#$[\]]+/g, '_')

export const countryId = (countryCode: string) => `country_${countryCode}`
export const cityId = (countryCode: string, cityName: string) => `city_${countryCode}_${safeId(cityName)}`
export const placeId = (googlePlaceId: string) => `place_${safeId(googlePlaceId)}`

const REGION_TYPES = ['locality', 'postal_town', 'administrative_area_level_1', 'administrative_area_level_2', 'colloquial_area']

/** 由 Google 的地點類型判斷它是國家、城市，還是一個地點 */
export function locationTypeOf(types: string[]): 'country' | 'city' | 'place' {
    if (types.includes('country')) return 'country'
    if (types.some((t) => REGION_TYPES.includes(t))) return 'city'
    return 'place'
}

/** 兩點距離（公尺） */
export function distanceMeters(a: LatLng, b: LatLng): number {
    const rad = Math.PI / 180
    const dLat = (b.lat - a.lat) * rad
    const dLng = (b.lng - a.lng) * rad
    const h =
        Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
    return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

export const inJapan = ({ lat, lng }: LatLng) => lat > 24 && lat < 46 && lng > 122.5 && lng < 149

const worldPixel = ({ lat, lng }: LatLng, zoom: number) => {
    const size = 256 * 2 ** zoom
    const sin = Math.sin((lat * Math.PI) / 180)
    return { x: (lng / 360 + 0.5) * size, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size }
}

// 車站圖示以車站座標為中心，站名與各家鐵路的標誌往左右延伸
export const STATION_HIT = { x: 72, y: 20 }

/** 點擊位置落在哪個車站的圖示上；都沒有則回傳 undefined */
export function stationAt<T extends { position: LatLng }>(stations: T[], click: LatLng, zoom: number): T | undefined {
    const at = worldPixel(click, zoom)
    return stations
        .map((station) => {
            const p = worldPixel(station.position, zoom)
            return { station, off: Math.max(Math.abs(p.x - at.x) / STATION_HIT.x, Math.abs(p.y - at.y) / STATION_HIT.y) }
        })
        .filter(({ off }) => off <= 1)
        .sort((a, b) => a.off - b.off)[0]?.station
}

/** 有 Google 地點 ID 就開啟該店家的頁面，否則（城市、國家、自己標的點）開啟座標 */
export function googleMapsUrl({ name, lat, lng, googlePlaceId }: LatLng & { name: string; googlePlaceId?: string }) {
    const params = new URLSearchParams({ api: '1', query: googlePlaceId && name ? name : `${lat},${lng}` })
    if (googlePlaceId) params.set('query_place_id', googlePlaceId)
    return `https://www.google.com/maps/search/?${params}`
}
