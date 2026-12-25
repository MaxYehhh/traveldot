import type { Atlas, AtlasLocation, Entry, Trip } from './types'

export interface AtlasExport {
    app: 'TravelDot'
    /** 檔案格式的版本，欄位有不相容的變動時加一 */
    version: 1
    exportedAt: string
    counts: { locations: number; entries: number; trips: number }
    locations: AtlasLocation[]
    entries: Entry[]
    trips: Trip[]
}

/** 完整保留每一筆資料的原始欄位。照片只有網址；分享連結不是回憶內容，不匯出。 */
export function buildExport(atlas: Atlas, now: Date): AtlasExport {
    const locations = Object.values(atlas.locations)
    const entries = Object.values(atlas.entries)
    const trips = Object.values(atlas.trips)
    return {
        app: 'TravelDot',
        version: 1,
        exportedAt: now.toISOString(),
        counts: { locations: locations.length, entries: entries.length, trips: trips.length },
        locations,
        entries,
        trips,
    }
}
