import { toDateString } from './dates'
import { distanceMeters } from './geo'
import type { LatLng } from './types'

export interface PhotoMeta<T = unknown> {
    ref: T
    takenAt: Date | null
    position: LatLng | null
}

export interface PhotoGroup<T = unknown> {
    items: PhotoMeta<T>[]
    date: string | null
    position: LatLng | null
}

const SAME_PLACE_METERS = 120
const SAME_VISIT_MS = 3 * 3600_000
const ATTACH_MS = 45 * 60_000

/** 把一批照片依「同一地點、同一時段」分組，每組對應一筆紀錄。 */
export function groupPhotos<T>(photos: PhotoMeta<T>[]): PhotoGroup<T>[] {
    const time = (p: PhotoMeta<T>) => p.takenAt?.getTime() ?? Infinity
    const sorted = [...photos].sort((a, b) => (time(a) === time(b) ? 0 : time(a) - time(b)))
    const groups: PhotoGroup<T>[] = []

    for (const photo of sorted.filter((p) => p.position)) {
        const match = groups.find((g) => {
            const last = g.items[g.items.length - 1]
            const near = distanceMeters(g.position!, photo.position!) <= SAME_PLACE_METERS
            const close = !last.takenAt || !photo.takenAt || time(photo) - time(last) <= SAME_VISIT_MS
            return near && close
        })
        if (match) match.items.push(photo)
        else groups.push({ items: [photo], position: photo.position, date: photo.takenAt ? toDateString(photo.takenAt) : null })
    }

    // 沒有 GPS 的照片：時間接近某一組就併入，否則依日期自成一組
    for (const photo of sorted.filter((p) => !p.position)) {
        let best: PhotoGroup<T> | null = null
        let bestGap = ATTACH_MS
        if (photo.takenAt) {
            for (const g of groups) {
                if (!g.position) continue
                for (const item of g.items) {
                    if (!item.takenAt || !item.position) continue
                    const gap = Math.abs(time(item) - time(photo))
                    if (gap <= bestGap) {
                        best = g
                        bestGap = gap
                    }
                }
            }
        }
        const date = photo.takenAt ? toDateString(photo.takenAt) : null
        const target = best ?? groups.find((g) => !g.position && g.date === date)
        if (target) target.items.push(photo)
        else groups.push({ items: [photo], position: null, date })
    }

    return groups.sort((a, b) => time(a.items[0]) - time(b.items[0]) || 0)
}
