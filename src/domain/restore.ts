import { matchTrip, pathOf } from './atlas'
import type { AtlasExport } from './export'
import { MANIFEST_NAME } from './photoBackup'
import type { Atlas, AtlasDoc, AtlasLocation, Bounds, Entry, LocationType, Photo, Trip } from './types'
import type { ZipEntry } from './zip'

/** 選到的檔案不能用；訊息可以直接給使用者看 */
export class RestoreError extends Error {}

const NOT_DATA = '這不是 TravelDot 匯出的資料檔，請選擇「下載我的資料」存下來的 JSON 檔。'
const NOT_PHOTOS = '這不是 TravelDot 的照片 ZIP，請選擇「下載我的照片」存下來的檔案。'
const NEWER = '這個檔案來自較新版本的 TravelDot，請重新整理網頁後再試一次。'
const BROKEN = '檔案內容不正確，可能已經損壞或被修改過，沒有匯入任何東西。'

type Raw = Record<string, unknown>

const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)

function check(ok: boolean): asserts ok {
    if (!ok) throw new RestoreError(BROKEN)
}

function parseJson(text: string, message: string): Raw {
    let data: unknown
    try {
        data = JSON.parse(text.replace(/^\ufeff/, ''))
    } catch {
        throw new RestoreError(message)
    }
    if (!isRaw(data) || data.app !== 'TravelDot') throw new RestoreError(message)
    return data
}

function checkVersion(version: unknown) {
    if (typeof version === 'number' && version > 1) throw new RestoreError(NEWER)
    check(version === 1)
}

const text = (v: unknown): string => {
    check(typeof v === 'string')
    return v
}
const optionalText = (v: unknown) => (v === undefined || v === null ? undefined : text(v))
const nullable = (v: unknown) => (v === null ? null : text(v))
const number = (v: unknown, limit = Infinity): number => {
    check(typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= limit)
    return v
}
const list = (v: unknown): Raw[] => {
    check(Array.isArray(v) && v.every(isRaw))
    return v
}
/** 要符合 Firestore 對文件 id 的限制 */
const docId = (v: unknown) => {
    const id = text(v)
    check(id.length > 0 && id.length <= 400 && !/\/|^\.\.?$|^__.*__$/.test(id))
    return id
}
/** 日期欄位可以輸入超過四位數的年份，匯出過的都要能匯回 */
const date = (v: unknown) => {
    const day = text(v)
    check(/^\d{4,6}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(day))
    return day
}
/** 沒有的欄位不留 undefined，內容才會和原本的完全相同 */
const compact = <T extends object>(value: T): T =>
    Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T

const RANK: Record<LocationType, number> = { country: 0, city: 1, place: 2 }

function toBounds(v: unknown): Bounds | undefined {
    if (v === undefined || v === null) return undefined
    check(isRaw(v))
    return { north: number(v.north), south: number(v.south), east: number(v.east), west: number(v.west) }
}

function toLocation(v: Raw): AtlasLocation {
    const type = text(v.type)
    check(v.kind === 'location' && ['country', 'city', 'place'].includes(type))
    return compact({
        id: docId(v.id), kind: 'location', type: type as LocationType, name: text(v.name),
        lat: number(v.lat, 90), lng: number(v.lng, 180), countryCode: text(v.countryCode), parentId: nullable(v.parentId),
        googlePlaceId: optionalText(v.googlePlaceId), address: optionalText(v.address), category: optionalText(v.category),
        bounds: toBounds(v.bounds), createdAt: number(v.createdAt),
    })
}

function toPhoto(v: Raw, cloudName: string): Photo {
    const url = text(v.url)
    const prefix = `https://res.cloudinary.com/${cloudName}/image/upload/`
    if (!cloudName || !url.startsWith(prefix) || /[?#\\\s]|\/\.\.?(\/|$)/.test(url)) {
        throw new RestoreError('檔案裡有照片不是存放在這個網站，沒有匯入任何東西。')
    }
    const size = (n: unknown) => (n === undefined || n === null ? undefined : number(n))
    const id = text(v.id)
    check(id.length > 0)
    return compact({ id, url, width: size(v.width), height: size(v.height) })
}

function toEntry(v: Raw, cloudName: string): Entry {
    check(v.kind === 'entry' && typeof v.tripPinned === 'boolean')
    return {
        id: docId(v.id), kind: 'entry', locationId: docId(v.locationId), tripId: nullable(v.tripId), tripPinned: v.tripPinned,
        date: v.date === null ? null : date(v.date), text: text(v.text),
        photos: list(v.photos).map((p) => toPhoto(p, cloudName)),
        createdAt: number(v.createdAt), updatedAt: number(v.updatedAt),
    }
}

function toTrip(v: Raw): Trip {
    check(v.kind === 'trip')
    return {
        id: docId(v.id), kind: 'trip', title: text(v.title), startDate: date(v.startDate), endDate: date(v.endDate),
        createdAt: number(v.createdAt),
    }
}

/** Firestore 單一文件的上限 */
const MAX_DOC_BYTES = 1024 * 1024

export type Backup = Pick<AtlasExport, 'locations' | 'entries' | 'trips'>

/** 檢查並讀出匯出檔。內容不可信任，只留下認得的欄位；有任何一筆不對就整份拒絕。 */
export function parseBackup(json: string, cloudName: string): Backup {
    const data = parseJson(json, NOT_DATA)
    if (data.type === 'photos') throw new RestoreError('這是照片 ZIP 裡的清單，請選擇整個 ZIP 檔。')
    checkVersion(data.version)
    const backup: Backup = {
        locations: list(data.locations).map(toLocation),
        entries: list(data.entries).map((e) => toEntry(e, cloudName)),
        trips: list(data.trips).map(toTrip),
    }
    const docs = [...backup.locations, ...backup.entries, ...backup.trips]
    check(new Set(docs.map((d) => d.id)).size === docs.length)
    const encoder = new TextEncoder()
    check(docs.every((d) => encoder.encode(JSON.stringify(d)).length < MAX_DOC_BYTES))
    return backup
}

export const photoKey = (entryId: string, photoId: string) => JSON.stringify([entryId, photoId])

const MAX_MANIFEST_BYTES = 50 * 1024 * 1024

/**
 * 找出 ZIP 裡的照片，以 photoKey 對應。
 * 一律以 manifest.json 為準；重新壓縮後多一層資料夾，或好幾包放在一起也可以。
 */
export async function readPhotoZip(entries: ZipEntry[]): Promise<Map<string, ZipEntry>> {
    // macOS 重新壓縮時，檔名的中日韓文字可能換成另一種編碼形式，Windows 可能用反斜線
    const normal = (path: string) => path.normalize('NFC').replace(/\\/g, '/')
    const files = new Map(entries.map((e) => [normal(e.path), e]))
    const photos = new Map<string, ZipEntry>()
    let found = false
    for (const [path, entry] of files) {
        if (path !== MANIFEST_NAME && !path.endsWith(`/${MANIFEST_NAME}`)) continue
        if (path.startsWith('__MACOSX/')) continue
        const manifest = parseJson(await (await entry.read(MAX_MANIFEST_BYTES)).text(), NOT_PHOTOS)
        if (manifest.type !== 'photos') throw new RestoreError(NOT_PHOTOS)
        checkVersion(manifest.version)
        found = true
        const folder = path.slice(0, -MANIFEST_NAME.length)
        for (const p of list(manifest.photos)) {
            const file = files.get(normal(folder + text(p.path)))
            if (file) photos.set(photoKey(text(p.entryId), text(p.id)), file)
        }
    }
    if (!found) throw new RestoreError(NOT_PHOTOS)
    return photos
}

/** 需要處理的一張照片 */
export interface RestorePhoto {
    entryId: string
    photo: Photo
    /** 給人看的位置，例如「老麵店」 */
    placeName: string
    date: string | null
    position: number
    /** 屬於這次要補回的紀錄；false 是帳號裡現有的紀錄 */
    isNew: boolean
    inZip: boolean
    /** 檔案在別的帳號的資料夾裡，那個帳號刪除後就會失效 */
    borrowed: boolean
}

export interface RestorePlan {
    /** 上層在前，中途斷線時不會留下看不到的紀錄 */
    locations: AtlasLocation[]
    trips: Trip[]
    entries: Entry[]
    /** 找不到所屬地點、補回也看不到的紀錄數 */
    homeless: number
    photos: RestorePhoto[]
    /** ZIP 裡的照片，所屬紀錄不在帳號也不在資料檔 */
    unmatched: number
}

/** 照片放在 traveldot/<uid>/ 底下，見 api/_lib/cloudinary.ts */
function isBorrowed(url: string, uid: string): boolean {
    const owner = /\/image\/upload\/(?:v\d+\/)?traveldot\/([^/]+)\/[^/]+$/.exec(url)?.[1]
    return owner !== undefined && owner !== uid
}

/** 比對帳號與備份，列出缺少的內容。現有的內容一律不動。 */
export function planRestore(current: Atlas, backup: Backup, zipKeys: Set<string>, uid: string): RestorePlan {
    const taken = new Set([current.locations, current.entries, current.trips, current.shares].flatMap((docs) => Object.keys(docs)))
    const missing = <T extends AtlasDoc>(docs: T[]) => docs.filter((d) => !taken.has(d.id))

    const known = new Map([...backup.locations, ...Object.values(current.locations)].map((l) => [l.id, l]))
    const trips = missing(backup.trips)
    const allTrips = new Map([...Object.values(current.trips), ...trips].map((t) => [t.id, t]))

    const lost = missing(backup.entries)
    const entries = lost
        .filter((e) => known.has(e.locationId))
        .map((e): Entry => {
            if (!e.tripId || allTrips.has(e.tripId)) return e
            return { ...e, tripPinned: false, tripId: matchTrip([...allTrips.values()], e.date)?.id ?? null }
        })

    // 上層不存在時改放在國家底下；連國家都沒有就放在最上層，清單與地圖仍看得到
    const parentOf = (l: AtlasLocation): string | null => {
        const valid = (id: string | null) => {
            const parent = id ? known.get(id) : undefined
            return parent && RANK[parent.type] < RANK[l.type] ? parent.id : null
        }
        return valid(l.parentId) ?? valid(`country_${l.countryCode}`)
    }
    let locations = missing(backup.locations)
        .map((l) => ({ ...l, parentId: parentOf(l) }))
        .sort((a, b) => RANK[a.type] - RANK[b.type])

    // 地點後來改到別的城市時，原本的城市會因為變空而自動移除，不能再補回一座空的城市
    const inUse = (all: AtlasLocation[], visits: Entry[]) => new Set([...all.map((l) => l.parentId), ...visits.map((e) => e.locationId)])
    const usedBefore = inUse(backup.locations, backup.entries)
    for (const type of ['city', 'country'] as const) {
        const usedAfter = inUse([...Object.values(current.locations), ...locations], [...Object.values(current.entries), ...entries])
        locations = locations.filter((l) => l.type !== type || usedAfter.has(l.id) || !usedBefore.has(l.id))
    }

    const merged = Object.fromEntries(known)
    const photosOf = (entry: Entry, isNew: boolean): RestorePhoto[] =>
        entry.photos.map((photo, position) => ({
            entryId: entry.id, photo, position, date: entry.date, isNew,
            placeName: pathOf(merged, entry.locationId).pop()?.name || '地點不明',
            inZip: zipKeys.has(photoKey(entry.id, photo.id)),
            borrowed: isBorrowed(photo.url, uid),
        }))
    const photos = [
        ...entries.flatMap((e) => photosOf(e, true)),
        ...Object.values(current.entries).flatMap((e) => photosOf(e, false)).filter((p) => p.inZip),
    ]

    const entryIds = new Set([...Object.keys(current.entries), ...entries.map((e) => e.id)])
    const unmatched = [...zipKeys].filter((key) => !entryIds.has((JSON.parse(key) as [string, string])[0])).length
    return { locations, trips, entries, homeless: lost.length - entries.length, photos, unmatched }
}

/** 不論雲端還在不在都要重新上傳，不用先檢查 */
const alwaysUpload = (p: RestorePhoto) => p.inZip && p.borrowed

export const urlsToCheck = (photos: RestorePhoto[]) => [...new Set(photos.filter((p) => !alwaysUpload(p)).map((p) => p.photo.url))]

export interface PhotoSummary {
    /** 補回的紀錄中，雲端檔案還在、沿用原網址的 */
    kept: RestorePhoto[]
    /** 從 ZIP 重新上傳的，包含修復現有紀錄 */
    upload: RestorePhoto[]
    /** 雲端和 ZIP 都沒有的 */
    lost: RestorePhoto[]
}

/** gone：雲端已經沒有的網址 */
export function sortPhotos(photos: RestorePhoto[], gone: Set<string>): PhotoSummary {
    const summary: PhotoSummary = { kept: [], upload: [], lost: [] }
    for (const p of photos) {
        if (alwaysUpload(p) || (p.inZip && gone.has(p.photo.url))) summary.upload.push(p)
        else if (gone.has(p.photo.url)) summary.lost.push(p)
        else if (p.isNew) summary.kept.push(p)
    }
    return summary
}
