import type { AtlasLocation, Entry, Photo, ShareLink, Trip } from '../../src/domain/types'

const createdAt = Date.UTC(2024, 0, 1)

export const country = (code: string, name: string, lat: number, lng: number): AtlasLocation => ({
    id: `country_${code}`, kind: 'location', type: 'country', name, lat, lng, countryCode: code, parentId: null, createdAt,
})

export const city = (code: string, name: string, lat: number, lng: number): AtlasLocation => ({
    id: `city_${code}_${name}`, kind: 'location', type: 'city', name, lat, lng, countryCode: code, parentId: `country_${code}`, createdAt,
})

export const place = (id: string, name: string, parent: AtlasLocation): AtlasLocation => ({
    id: `place_${id}`, kind: 'location', type: 'place', name, lat: parent.lat + 0.01, lng: parent.lng + 0.01,
    countryCode: parent.countryCode, parentId: parent.id, createdAt,
})

export const trip = (id: string, title: string, startDate: string, endDate: string): Trip => ({
    id: `trip_${id}`, kind: 'trip', title, startDate, endDate, createdAt,
})

export const entry = (location: AtlasLocation, date: string, text = '', extra: Partial<Entry> = {}): Entry => ({
    id: `entry_${location.id}_${date}`, kind: 'entry', locationId: location.id, tripId: null, tripPinned: false,
    date, text, photos: [], createdAt, updatedAt: createdAt, ...extra,
})

export const photo = (id: string): Photo => ({
    id, url: `https://res.cloudinary.com/fake/image/upload/v1/traveldot/seed/${id}.jpg`, width: 192, height: 192,
})

export const share = (id: string, location: AtlasLocation): ShareLink => ({
    id, kind: 'share', target: { scope: 'location', id: location.id }, title: location.name, createdAt,
})

export const japan = country('JP', '日本', 36.2, 138.25)
export const tokyo = city('JP', '東京', 35.6764, 139.65)
export const thailand = country('TH', '泰國', 15.87, 100.99)
export const chiangMai = city('TH', '清邁', 18.7883, 98.9853)
export const taiwan = country('TW', '台灣', 23.7, 121)
export const taipei = city('TW', '台北', 25.033, 121.5654)
