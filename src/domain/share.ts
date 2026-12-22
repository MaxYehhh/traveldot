import { descendantsOf, pathOf } from './atlas'
import type { Atlas, ShareTarget } from './types'

export interface SharePayload {
    title: string
    ownerName: string
    target: ShareTarget
    atlas: Pick<Atlas, 'locations' | 'entries' | 'trips'>
}

/**
 * 只挑出分享範圍內的內容。上層的城市／國家只帶名稱與座標（供地圖與路徑顯示），
 * 不會帶出它們的紀錄。
 */
export function selectShared(atlas: Atlas, target: ShareTarget): SharePayload['atlas'] {
    const inScope = (() => {
        if (target.scope !== 'location') return () => true
        const ids = new Set([target.id, ...descendantsOf(atlas.locations, target.id).map((l) => l.id)])
        return (locationId: string) => ids.has(locationId)
    })()

    const entries = Object.values(atlas.entries).filter(
        (e) => atlas.locations[e.locationId] && inScope(e.locationId) && (target.scope !== 'trip' || e.tripId === target.id),
    )

    const locationIds = new Set<string>(entries.map((e) => e.locationId))
    if (target.scope === 'location') {
        locationIds.add(target.id)
        descendantsOf(atlas.locations, target.id).forEach((l) => locationIds.add(l.id))
    }
    if (target.scope === 'all') Object.keys(atlas.locations).forEach((id) => locationIds.add(id))

    const locations: Atlas['locations'] = {}
    locationIds.forEach((id) => pathOf(atlas.locations, id).forEach((l) => (locations[l.id] = l)))

    const trips: Atlas['trips'] = {}
    entries.forEach((e) => {
        if (e.tripId && atlas.trips[e.tripId]) trips[e.tripId] = atlas.trips[e.tripId]
    })

    return { locations, entries: Object.fromEntries(entries.map((e) => [e.id, e])), trips }
}

export const sameTarget = (a: ShareTarget, b: ShareTarget) =>
    a.scope === b.scope && ('id' in a ? a.id : '') === ('id' in b ? b.id : '')

/** Firestore 單一文件上限 1MB；中文字最多佔 3 bytes，保守以 25 萬字切段 */
export function splitChunks(text: string, size = 250_000): string[] {
    const chunks: string[] = []
    for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size))
    return chunks.length ? chunks : ['']
}
