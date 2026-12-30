import { pathOf } from './atlas'
import type { Atlas, AtlasLocation, Photo, Trip } from './types'

/** 備份裡的一張照片。同一張照片用在兩筆紀錄時算兩張，每筆紀錄都能各自還原。 */
export interface BackupPhoto {
    photo: Photo
    entryId: string
    /** 在紀錄裡的順序，從 0 開始 */
    position: number
    date: string | null
    /** 由國家到地點；找不到所屬位置時是空的 */
    place: AtlasLocation[]
    trip: Trip | null
    /** ZIP 裡的路徑，整份備份中不重複 */
    path: string
}

/** 每一包的預估上限。iPhone 分頁的記憶體有限，超過數百 MB 會被系統關掉 */
export const PART_BYTES = 100 * 1024 * 1024

/** 檔名在 Windows、macOS、iPhone 都能用：去掉不合法與看不見的字元，並統一中日韓文字的編碼形式 */
export function safeName(name: string, fallback: string): string {
    const clean = name.normalize('NFC').replace(/[\\/:*?"<>|]/g, '_').replace(/\p{C}/gu, '').replace(/\s+/g, ' ')
    const short = [...clean].slice(0, 40).join('').replace(/^[\s.]+|[\s.]+$/g, '')
    if (!short) return fallback
    // Windows 保留的裝置名稱
    return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(short) ? `_${short}` : short
}

const extensionOf = (url: string) => /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(url.slice(url.lastIndexOf('/')))?.[1].toLowerCase() ?? 'jpg'

/** null 排最後 */
const compare = (a: string | null, b: string | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1)

/** 帳號裡的每一張照片，依旅程、日期排序。同樣的資料每次結果都相同，所以可以只重新下載其中一包。 */
export function listPhotos(atlas: Atlas): BackupPhoto[] {
    const tripOf = (id: string | null) => (id ? atlas.trips[id] ?? null : null)
    const entries = Object.values(atlas.entries).sort((a, b) => {
        const [ta, tb] = [tripOf(a.tripId), tripOf(b.tripId)]
        return (
            compare(ta?.startDate ?? null, tb?.startDate ?? null) ||
            compare(ta?.id ?? null, tb?.id ?? null) ||
            compare(a.date, b.date) ||
            a.createdAt - b.createdAt ||
            compare(a.id, b.id)
        )
    })

    const folders = new Map<string | null, string>()
    const folderOf = (trip: Trip | null) => {
        const key = trip?.id ?? null
        const known = folders.get(key)
        if (known) return known
        const base = trip ? safeName(trip.title, '未命名旅程') : '未歸屬旅程'
        const used = new Set([...folders.values()].map((f) => f.toLowerCase()))
        let folder = base
        for (let n = 2; used.has(folder.toLowerCase()); n++) folder = `${base} (${n})`
        folders.set(key, folder)
        return folder
    }

    const counters = new Map<string, number>()
    return entries.flatMap((entry) => {
        const trip = tripOf(entry.tripId)
        const place = pathOf(atlas.locations, entry.locationId)
        return entry.photos.map((photo, position) => {
            const name = safeName(place[place.length - 1]?.name ?? '', '地點不明')
            const base = `${folderOf(trip)}/${entry.date ?? '日期不詳'}_${name}`
            const n = (counters.get(base.toLowerCase()) ?? 0) + 1
            counters.set(base.toLowerCase(), n)
            const path = `${base}_${String(n).padStart(2, '0')}.${extensionOf(photo.url)}`
            return { photo, entryId: entry.id, position, date: entry.date, place, trip, path }
        })
    })
}

/** 依像素估計檔案大小：上傳時壓縮過的照片每像素約 0.15–0.35 位元組，取高的 */
const estimate = ({ photo }: BackupPhoto) => (photo.width && photo.height ? photo.width * photo.height * 0.35 : 1024 * 1024)

export const estimateBytes = (photos: BackupPhoto[]) => photos.reduce((sum, p) => sum + estimate(p), 0)

export function splitParts(photos: BackupPhoto[], limit = PART_BYTES): BackupPhoto[][] {
    const parts: BackupPhoto[][] = []
    let size = 0
    for (const photo of photos) {
        const bytes = estimate(photo)
        if (!parts.length || size + bytes > limit) {
            parts.push([])
            size = 0
        }
        parts[parts.length - 1].push(photo)
        size += bytes
    }
    return parts
}

interface ManifestPhoto {
    id: string
    entryId: string
    position: number
    url: string
    width?: number
    height?: number
    date: string | null
    location: { id: string; name: string; path: string[] } | null
    trip: { id: string; title: string } | null
}

/** 每一包裡的 manifest.json，給之後的匯入還原使用。格式說明在 docs/SPEC.md */
export interface PhotoManifest {
    app: 'TravelDot'
    type: 'photos'
    /** 檔案格式的版本，欄位有不相容的變動時加一 */
    version: 1
    exportedAt: string
    part: { index: number; total: number; retry: boolean }
    counts: { photos: number; missing: number }
    photos: (ManifestPhoto & { path: string })[]
    /** 應該在這一包、但下載失敗的照片 */
    missing: ManifestPhoto[]
}

export const MANIFEST_NAME = 'manifest.json'
export const LIST_NAME = '照片清單.csv'

const describe = ({ photo, entryId, position, date, place, trip }: BackupPhoto): ManifestPhoto => {
    const location = place[place.length - 1]
    return {
        id: photo.id,
        entryId,
        position,
        url: photo.url,
        width: photo.width,
        height: photo.height,
        date,
        location: location ? { id: location.id, name: location.name, path: place.map((l) => l.name) } : null,
        trip: trip && { id: trip.id, title: trip.title },
    }
}

export function buildManifest(
    photos: BackupPhoto[],
    missing: BackupPhoto[],
    part: PhotoManifest['part'],
    now: Date,
): PhotoManifest {
    return {
        app: 'TravelDot',
        type: 'photos',
        version: 1,
        exportedAt: now.toISOString(),
        part,
        counts: { photos: photos.length, missing: missing.length },
        photos: photos.map((p) => ({ ...describe(p), path: p.path })),
        missing: missing.map(describe),
    }
}

/** 給人看的對照清單。開頭的 BOM 讓 Excel 以 UTF-8 開啟，中文才不會變亂碼 */
export function buildList(photos: BackupPhoto[], missing: BackupPhoto[]): string {
    const cell = (value: string) => {
        // 開頭是這些字元時，Excel 會當成公式執行
        const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
        return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
    }
    const nameOf = (p: BackupPhoto, type: AtlasLocation['type']) => p.place.find((l) => l.type === type)?.name ?? ''
    const row = (p: BackupPhoto, file: string, status: string) =>
        [file, p.date ?? '', nameOf(p, 'place'), nameOf(p, 'city'), nameOf(p, 'country'), p.trip?.title ?? '', status, p.photo.url]
    const rows = [
        ['檔案', '日期', '地點', '城市', '國家', '旅程', '狀態', '原始網址'],
        ...photos.map((p) => row(p, p.path, '已下載')),
        ...missing.map((p) => row(p, '', '下載失敗')),
    ]
    return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}
