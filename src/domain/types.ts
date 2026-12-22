export type LocationType = 'country' | 'city' | 'place'

export interface LatLng {
    lat: number
    lng: number
}

export interface Bounds {
    north: number
    south: number
    east: number
    west: number
}

/** 地理實體。跨旅程共用，id 由地理資訊決定，所以同一個地方不會重複建立。 */
export interface AtlasLocation {
    id: string
    kind: 'location'
    type: LocationType
    name: string
    lat: number
    lng: number
    countryCode: string
    /** 地點 → 城市、城市 → 國家、國家 → null */
    parentId: string | null
    googlePlaceId?: string
    address?: string
    category?: string
    bounds?: Bounds
    createdAt: number
}

export interface Photo {
    id: string
    url: string
    width?: number
    height?: number
}

/** 某一次造訪的紀錄。 */
export interface Entry {
    id: string
    kind: 'entry'
    locationId: string
    tripId: string | null
    /** 使用者手動指定旅程後，改日期不再自動變更旅程 */
    tripPinned: boolean
    /** YYYY-MM-DD；null 代表不確定日期 */
    date: string | null
    text: string
    photos: Photo[]
    createdAt: number
    updatedAt: number
}

export interface Trip {
    id: string
    kind: 'trip'
    title: string
    startDate: string
    endDate: string
    createdAt: number
}

export type ShareTarget =
    | { scope: 'all' }
    | { scope: 'trip'; id: string }
    | { scope: 'location'; id: string }

/** 使用者自己的分享連結清單；公開內容另外存在 shares/{token} */
export interface ShareLink {
    id: string
    kind: 'share'
    target: ShareTarget
    title: string
    createdAt: number
}

export type AtlasDoc = AtlasLocation | Entry | Trip | ShareLink

export interface Atlas {
    locations: Record<string, AtlasLocation>
    entries: Record<string, Entry>
    trips: Record<string, Trip>
    shares: Record<string, ShareLink>
}

export const emptyAtlas = (): Atlas => ({ locations: {}, entries: {}, trips: {}, shares: {} })
