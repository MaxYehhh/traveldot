import { LANGUAGE } from './googleMaps'
import {
    cityId,
    countryId,
    distanceMeters,
    hasHan,
    locationTypeOf,
    normalizeCityName,
    placeId,
    resolveRegion,
    STATION_HIT,
    stationAt,
    type AddressPart,
} from '@/domain/geo'
import { mergeStations, stationKeyword } from '@/domain/stationSearch'
import type { AtlasLocation, Bounds, LatLng } from '@/domain/types'
import { newId } from './atlasRepo'


// 只取必要欄位。評分、照片、營業時間屬於較貴的計費等級，這裡刻意不取。
const FIELDS = [
    'id',
    'displayName',
    'formattedAddress',
    'location',
    'addressComponents',
    'types',
    'primaryTypeDisplayName',
    'viewport',
]

export interface Suggestion {
    id: string
    title: string
    subtitle: string
    types: string[]
    toPlace: () => google.maps.places.Place
}

export interface NearbyPlace {
    googlePlaceId: string
    name: string
    category?: string
    position: LatLng
}

const placesLib = () => google.maps.importLibrary('places') as Promise<google.maps.PlacesLibrary>

let session: google.maps.places.AutocompleteSessionToken | null = null

const STATION_TYPES = ['train_station', 'subway_station', 'light_rail_station', 'transit_station']

export async function suggest(input: string, bias?: google.maps.LatLngBounds, citiesOnly = false): Promise<Suggestion[]> {
    const { AutocompleteSuggestion, AutocompleteSessionToken } = await placesLib()
    const sessionToken = (session ??= new AutocompleteSessionToken())
    const search = async (text: string, includedPrimaryTypes?: string[]): Promise<Suggestion[]> => {
        const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: text,
            language: LANGUAGE,
            sessionToken,
            ...(bias ? { locationBias: bias } : {}),
            ...(includedPrimaryTypes ? { includedPrimaryTypes } : {}),
        })
        return suggestions.flatMap(({ placePrediction: p }) =>
            p
                ? [{
                    id: p.placeId,
                    title: p.mainText?.text ?? p.text.text,
                    subtitle: p.secondaryText?.text ?? '',
                    types: p.types,
                    toPlace: () => p.toPlace(),
                }]
                : [],
        )
    }
    if (citiesOnly) return search(input, ['(cities)'])

    // 搜尋「旭川站」時 Google 只會給附近的飯店，所以另外限定車站類型再找一次
    const keyword = stationKeyword(input)
    if (!keyword) return search(input)
    const [items, stations] = await Promise.all([search(input), search(keyword, STATION_TYPES).catch(() => [])])
    return mergeStations(keyword, items, stations)
}

const toBounds = (b?: google.maps.LatLngBounds | null): Bounds | undefined => b?.toJSON()

const toParts = (components: google.maps.places.AddressComponent[] = []): AddressPart[] =>
    components.map((c) => ({ longText: c.longText ?? '', shortText: c.shortText ?? '', types: c.types }))

async function geocode(request: google.maps.GeocoderRequest) {
    const { Geocoder } = (await google.maps.importLibrary('geocoding')) as google.maps.GeocodingLibrary
    try {
        return (await new Geocoder().geocode({ ...request, language: LANGUAGE })).results
    } catch {
        return []
    }
}

const partsOf = (r: google.maps.GeocoderResult): AddressPart[] =>
    r.address_components.map((c) => ({ longText: c.long_name, shortText: c.short_name, types: c.types }))

type Known = Record<string, AtlasLocation>

interface Area extends LatLng {
    name: string
    bounds?: Bounds
}

const areaCache = new Map<string, Promise<Area | null>>()
const AREA_RADIUS = 250_000

/** 查詢城市的中文名稱與範圍。Google 的地址常給原文（例如 Chang Wat Chiang Mai），正向查詢才會得到「清邁府」。 */
function findCity(name: string, countryCode: string, near: LatLng): Promise<Area | null> {
    const key = `${countryCode}|${name}`
    const cached = areaCache.get(key)
    if (cached) return cached
    const d = 1.5
    const search = async (address: string) => {
        const results = await geocode({
            address,
            componentRestrictions: { country: countryCode },
            bounds: { north: near.lat + d, south: near.lat - d, east: near.lng + d, west: near.lng - d },
        })
        return results.find(
            (r) => locationTypeOf(r.types) === 'city' && distanceMeters(r.geometry.location.toJSON(), near) < AREA_RADIUS,
        )
    }
    const lookup = search(name).then(async (first) => {
        // 「清邁府」的中心在山區，改用市區「清邁」的位置
        const found = first?.address_components[0].long_name ?? ''
        const town = normalizeCityName(countryCode, found)
        const hit = (countryCode === 'TH' && town !== found && (await search(town))) || first
        return hit
            ? { name: hit.address_components[0].long_name, ...hit.geometry.location.toJSON(), bounds: toBounds(hit.geometry.viewport) }
            : null
    })
    areaCache.set(key, lookup)
    return lookup
}

/** 建立「國家 → 城市」；已存在的直接沿用 */
async function regionChain(parts: AddressPart[], position: LatLng, known: Known): Promise<AtlasLocation[]> {
    const region = resolveRegion(parts)
    if (!region) return []
    const { countryCode, countryName } = region
    const base = { kind: 'location' as const, countryCode, createdAt: Date.now() }
    const parentId = countryId(countryCode)

    const country = async (): Promise<AtlasLocation> => {
        if (known[parentId]) return known[parentId]
        const [hit] = await geocode({ componentRestrictions: { country: countryCode } })
        const at = hit ? { ...hit.geometry.location.toJSON(), bounds: toBounds(hit.geometry.viewport) } : position
        return { ...base, ...at, id: parentId, type: 'country', name: countryName, parentId: null }
    }
    const city = async (): Promise<AtlasLocation> => {
        const listed = known[cityId(countryCode, region.cityName)]
        if (listed) return listed
        const area = await findCity(region.cityName, countryCode, position)
        const name = area && !hasHan(region.cityName) ? normalizeCityName(countryCode, area.name) : region.cityName
        const id = cityId(countryCode, name)
        const { lat, lng, bounds } = area ?? { ...position, bounds: undefined }
        return known[id] ?? { ...base, id, type: 'city', name, lat, lng, bounds, parentId }
    }
    return Promise.all([country(), city()])
}

/** 取得一個 Google 地點，回傳由國家到該地點的完整路徑（最後一個就是它自己） */
export async function resolveGooglePlace(source: string | google.maps.places.Place, known: Known): Promise<AtlasLocation[]> {
    const { Place } = await placesLib()
    const place = typeof source === 'string' ? new Place({ id: source, requestedLanguage: LANGUAGE }) : source
    await place.fetchFields({ fields: FIELDS })
    session = null

    const position = place.location!.toJSON()
    const types = place.types ?? []
    const type = locationTypeOf(types)
    const chain = await regionChain(toParts(place.addressComponents), position, known)
    if (type === 'country' && chain.length) return [chain[0]]

    const country = chain[0]
    const countryCode = country?.countryCode ?? ''
    if (type === 'city' && country) {
        const name = normalizeCityName(countryCode, place.displayName ?? chain[1].name)
        const id = cityId(countryCode, name)
        return [
            country,
            known[id] ?? {
                id, kind: 'location', type: 'city', name, ...position, bounds: toBounds(place.viewport),
                countryCode, parentId: country.id, createdAt: Date.now(),
            },
        ]
    }

    return [
        ...chain,
        {
            id: placeId(place.id),
            kind: 'location',
            type: 'place',
            name: place.displayName ?? '未命名地點',
            ...position,
            countryCode,
            parentId: chain[1]?.id ?? null,
            googlePlaceId: place.id,
            address: place.formattedAddress ?? undefined,
            category: place.primaryTypeDisplayName ?? undefined,
            createdAt: Date.now(),
        },
    ]
}

/** 地圖上任意一點（沒有店家資料）：由使用者自己命名 */
export async function resolvePoint(position: LatLng, known: Known, name = ''): Promise<AtlasLocation[]> {
    const [hit] = await geocode({ location: position })
    const chain = hit ? await regionChain(partsOf(hit), position, known) : []
    return [
        ...chain,
        {
            id: placeId(newId()),
            kind: 'location',
            type: 'place',
            name,
            ...position,
            countryCode: chain[0]?.countryCode ?? '',
            parentId: chain[1]?.id ?? null,
            address: hit?.formatted_address,
            createdAt: Date.now(),
        },
    ]
}

/** 只判斷座標所在的國家與城市 */
export async function resolveCityAt(position: LatLng, known: Known): Promise<AtlasLocation[]> {
    const [hit] = await geocode({ location: position })
    return hit ? regionChain(partsOf(hit), position, known) : []
}

export async function nearbyPlaces(position: LatLng): Promise<NearbyPlace[]> {
    const { Place, SearchNearbyRankPreference } = await placesLib()
    const { places } = await Place.searchNearby({
        fields: ['id', 'displayName', 'location', 'primaryTypeDisplayName'],
        locationRestriction: { center: position, radius: 80 },
        rankPreference: SearchNearbyRankPreference.DISTANCE,
        maxResultCount: 15,
        language: LANGUAGE,
    })
    return places.map((p) => ({
        googlePlaceId: p.id,
        name: p.displayName ?? '',
        category: p.primaryTypeDisplayName ?? undefined,
        position: p.location!.toJSON(),
    }))
}

const STATION_RADIUS = 2500
const STATION_LIMIT = 20
const stationAreas: { center: LatLng; covered: number; stations: { id: string; position: LatLng }[] }[] = []

/**
 * Google 的網頁地圖沒有開放點選日本的車站圖示（其他國家可以），所以改用點擊位置查詢附近車站。
 * 查過的範圍會記住，在同一帶點擊不會重複計費。
 */
export async function findStationAt(click: LatLng, zoom: number): Promise<string | undefined> {
    const reach = (STATION_HIT.x * 156543 * Math.cos((click.lat * Math.PI) / 180)) / 2 ** zoom
    let area = stationAreas.find((a) => distanceMeters(a.center, click) + reach <= a.covered)
    if (!area) {
        const { Place, SearchNearbyRankPreference } = await placesLib()
        const { places } = await Place.searchNearby({
            fields: ['id', 'location'],
            includedTypes: ['train_station', 'subway_station', 'light_rail_station'],
            locationRestriction: { center: click, radius: STATION_RADIUS },
            rankPreference: SearchNearbyRankPreference.DISTANCE,
            maxResultCount: STATION_LIMIT,
        })
        const stations = places.map((p) => ({ id: p.id, position: p.location!.toJSON() }))
        // 達到筆數上限時，只有到最遠那一站為止的範圍是完整的
        const covered =
            stations.length < STATION_LIMIT ? STATION_RADIUS : Math.max(...stations.map((s) => distanceMeters(s.position, click)))
        area = { center: click, covered, stations }
        stationAreas.push(area)
    }
    return stationAt(area.stations, click, zoom)?.id
}
