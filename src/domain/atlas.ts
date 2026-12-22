import { yearOf } from './dates'
import type { Atlas, AtlasLocation, Entry, Trip } from './types'

export interface Filter {
    tripId: string | null
    year: string | null
}

export const NO_FILTER: Filter = { tripId: null, year: null }
export const isFiltering = (f: Filter) => f.tripId !== null || f.year !== null

/** 依日期找出所屬旅程；有多趟重疊時取期間最短的那趟（最精確） */
export function matchTrip(trips: Trip[], date: string | null): Trip | null {
    if (!date) return null
    const span = (t: Trip) => Date.parse(t.endDate) - Date.parse(t.startDate)
    return (
        trips.filter((t) => t.startDate <= date && date <= t.endDate).sort((a, b) => span(a) - span(b))[0] ?? null
    )
}

/** 新的先排；沒有日期的排最後 */
export function compareEntries(a: Entry, b: Entry): number {
    if (a.date !== b.date) {
        if (!a.date) return 1
        if (!b.date) return -1
        return a.date < b.date ? 1 : -1
    }
    return b.createdAt - a.createdAt
}

export const entryMatches = (e: Entry, f: Filter) =>
    (!f.tripId || e.tripId === f.tripId) && (!f.year || yearOf(e.date) === f.year)

export interface AtlasIndex {
    /** 每個位置「自己」的紀錄（已套用篩選並排序） */
    entriesOf: Map<string, Entry[]>
    childrenOf: Map<string, AtlasLocation[]>
    /** 篩選後應顯示的位置 */
    visible: Set<string>
    /** 自己或底下任何位置的代表照片 */
    coverOf: Map<string, string>
    /** 底下（含自己）的地點數 */
    placeCount: Map<string, number>
}

export function buildIndex(atlas: Pick<Atlas, 'locations' | 'entries'>, filter: Filter): AtlasIndex {
    const entriesOf = new Map<string, Entry[]>()
    const childrenOf = new Map<string, AtlasLocation[]>()
    const visible = new Set<string>()
    const coverOf = new Map<string, string>()
    const placeCount = new Map<string, number>()
    const { locations } = atlas

    const ancestors = (id: string) => {
        const chain: AtlasLocation[] = []
        let current: AtlasLocation | undefined = locations[id]
        while (current && !chain.includes(current)) {
            chain.push(current)
            current = current.parentId ? locations[current.parentId] : undefined
        }
        return chain
    }

    for (const entry of Object.values(atlas.entries)) {
        if (!locations[entry.locationId] || !entryMatches(entry, filter)) continue
        const list = entriesOf.get(entry.locationId)
        if (list) list.push(entry)
        else entriesOf.set(entry.locationId, [entry])
    }
    entriesOf.forEach((list) => list.sort(compareEntries))

    for (const loc of Object.values(locations)) {
        if (isFiltering(filter) && !entriesOf.has(loc.id)) continue
        const own = entriesOf.get(loc.id)?.find((e) => e.photos.length)?.photos[0].url
        for (const node of ancestors(loc.id)) {
            visible.add(node.id)
            if (loc.type === 'place') placeCount.set(node.id, (placeCount.get(node.id) ?? 0) + 1)
            // 自己的照片優先於底下地點的照片
            if (own && (node.id === loc.id || !coverOf.has(node.id))) coverOf.set(node.id, own)
        }
    }

    for (const id of visible) {
        const loc = locations[id]
        if (!loc.parentId) continue
        const list = childrenOf.get(loc.parentId)
        if (list) list.push(loc)
        else childrenOf.set(loc.parentId, [loc])
    }
    childrenOf.forEach((list) => list.sort((a, b) => a.name.localeCompare(b.name, 'zh-TW')))

    return { entriesOf, childrenOf, visible, coverOf, placeCount }
}

export function pathOf(locations: Atlas['locations'], id: string): AtlasLocation[] {
    const path: AtlasLocation[] = []
    let current: AtlasLocation | undefined = locations[id]
    while (current && !path.includes(current)) {
        path.unshift(current)
        current = current.parentId ? locations[current.parentId] : undefined
    }
    return path
}

export function descendantsOf(locations: Atlas['locations'], id: string): AtlasLocation[] {
    const all = Object.values(locations)
    const result: AtlasLocation[] = []
    const queue = [id]
    while (queue.length) {
        const parent = queue.shift()
        for (const loc of all) {
            if (loc.parentId === parent && !result.includes(loc)) {
                result.push(loc)
                queue.push(loc.id)
            }
        }
    }
    return result
}

/**
 * 刪除一個位置時要一併移除的文件：它本身、底下所有位置、相關紀錄，
 * 以及因此變空的上層（自動建立的城市／國家，沒有紀錄也沒有其他地點）。
 */
export function collectRemoval(atlas: Pick<Atlas, 'locations' | 'entries'>, id: string): string[] {
    const { locations } = atlas
    const entries = Object.values(atlas.entries)
    const removed = new Set([id, ...descendantsOf(locations, id).map((l) => l.id)])

    let parent = locations[id]?.parentId ?? null
    while (parent && locations[parent]) {
        const current: string = parent
        const hasEntries = entries.some((e) => e.locationId === current)
        const hasChildren = Object.values(locations).some((l) => l.parentId === current && !removed.has(l.id))
        if (hasEntries || hasChildren) break
        removed.add(current)
        parent = locations[current].parentId
    }

    return [...removed, ...entries.filter((e) => removed.has(e.locationId)).map((e) => e.id)]
}

export interface EntryGroup {
    trip: Trip | null
    entries: Entry[]
}

/** 將紀錄依旅程分段，維持時間由新到舊 */
export function groupByTrip(entries: Entry[], trips: Atlas['trips']): EntryGroup[] {
    const groups: EntryGroup[] = []
    for (const entry of entries) {
        const trip = entry.tripId ? trips[entry.tripId] ?? null : null
        const group = groups.find((g) => g.trip?.id === trip?.id)
        if (group) group.entries.push(entry)
        else groups.push({ trip, entries: [entry] })
    }
    return groups
}

/** 判斷富文本是否有實際內容 */
export const hasText = (html: string) => html.replace(/<[^>]*>/g, '').trim().length > 0

export const plainText = (html: string) =>
    html
        .replace(/<\/(p|li|h[1-6]|blockquote)>/g, ' ')
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim()
