import { create } from 'zustand'
import { toast } from 'sonner'
import { collectRemoval, matchTrip } from '@/domain/atlas'
import { selectShared, sameTarget, type SharePayload } from '@/domain/share'
import { emptyAtlas, type Atlas, type AtlasDoc, type AtlasLocation, type Entry, type ShareTarget, type Trip } from '@/domain/types'
import { newId, patchDoc, putDocs, removeDocs, subscribeAtlas } from '@/services/atlasRepo'
import { createShare, revokeShare, updateShare } from '@/services/shares'
import { markUnsynced, ownerNameOf, publishShares, resumeShareSync } from '@/services/shareSync'
import { flushPhotoTrash, holdPhotos, keepPhotos, releasePhotos } from '@/services/photoTrash'
import { photoUrlsOf } from '@/domain/photoTrash'
import { useAuthStore } from './authStore'

interface AtlasState {
    atlas: Atlas
    status: 'idle' | 'loading' | 'ready' | 'error'
    uid: string | null
    /** 觀看別人分享的內容時為 true，所有編輯功能關閉 */
    readOnly: boolean
    shared: SharePayload | null
    pendingWrites: number
}

interface AtlasActions {
    connect: (uid: string) => () => void
    openShared: (payload: SharePayload) => void
    saveLocations: (chain: AtlasLocation[]) => void
    renameLocation: (id: string, name: string) => void
    moveToCity: (id: string, chain: AtlasLocation[]) => void
    removeLocation: (id: string) => void
    addEntry: (entry: Entry) => void
    /** 把草稿存成正式紀錄：路徑上缺的位置與紀錄在同一批寫入 */
    commitDraft: (chain: AtlasLocation[], entry: Entry) => void
    updateEntry: (id: string, patch: Partial<Omit<Entry, 'id' | 'kind'>>) => void
    setEntryDate: (id: string, date: string | null) => void
    removeEntry: (id: string) => void
    /** 移除單張照片（可復原） */
    removePhoto: (entryId: string, photoId: string) => void
    saveTrip: (trip: Omit<Trip, 'id' | 'kind' | 'createdAt'> & { id?: string }) => string
    removeTrip: (id: string) => void
    createShare: (target: ShareTarget, title: string) => Promise<string>
    removeShare: (token: string) => Promise<void>
}

const bucketOf = (doc: AtlasDoc): keyof Atlas =>
    doc.kind === 'location' ? 'locations' : doc.kind === 'entry' ? 'entries' : doc.kind === 'trip' ? 'trips' : 'shares'

export function withDocs(atlas: Atlas, docs: AtlasDoc[]): Atlas {
    const next: Atlas = { ...atlas }
    for (const d of docs) {
        const key = bucketOf(d)
        next[key] = { ...next[key], [d.id]: d } as never
    }
    return next
}

function withoutDocs(atlas: Atlas, ids: string[]): Atlas {
    const drop = new Set(ids)
    const keep = <T,>(bucket: Record<string, T>) =>
        Object.fromEntries(Object.entries(bucket).filter(([id]) => !drop.has(id)))
    return {
        locations: keep(atlas.locations),
        entries: keep(atlas.entries),
        trips: keep(atlas.trips),
        shares: keep(atlas.shares),
    }
}

const docsById = (atlas: Atlas, ids: string[]): AtlasDoc[] =>
    ids.flatMap((id) => atlas.locations[id] ?? atlas.entries[id] ?? atlas.trips[id] ?? atlas.shares[id] ?? [])

const SYNC_DELAY = 3000
const SETTLE_MS = 600

export const useAtlasStore = create<AtlasState & AtlasActions>((set, get) => {
    // 畫面先更新，再寫入 Firestore；離線時 Firestore 會排隊等待恢復連線
    const track = (write: Promise<unknown>) => {
        set((s) => ({ pendingWrites: s.pendingWrites + 1 }))
        write
            .catch((e) => {
                console.error(e)
                toast.error('儲存失敗，請稍後再試')
            })
            .finally(() => set((s) => ({ pendingWrites: s.pendingWrites - 1 })))
    }

    // 連續寫入時，Firestore 會先回報只含前幾筆的中間狀態。
    // 剛寫入的文件在短時間內以本機版本為準，避免畫面倒退或蓋掉剛加入的照片。
    let snapshot: Atlas | null = null
    let settleTimer: ReturnType<typeof setTimeout> | undefined
    const recent = new Map<string, { doc: AtlasDoc | null; until: number }>()

    const applySnapshot = () => {
        if (!snapshot) return
        const now = Date.now()
        for (const [id, r] of recent) if (r.until <= now) recent.delete(id)
        const docs = [...recent.values()].flatMap((r) => r.doc ?? [])
        const removed = [...recent].flatMap(([id, r]) => (r.doc ? [] : id))
        set({ atlas: withDocs(withoutDocs(snapshot, removed), docs), status: 'ready' })
        clearTimeout(settleTimer)
        if (recent.size) settleTimer = setTimeout(applySnapshot, SETTLE_MS)
    }
    const remember = (id: string, doc: AtlasDoc | null) => recent.set(id, { doc, until: Date.now() + SETTLE_MS })

    const put = (docs: AtlasDoc[]) => {
        const { uid, readOnly } = get()
        if (!uid || readOnly || !docs.length) return
        docs.forEach((d) => remember(d.id, d))
        set((s) => ({ atlas: withDocs(s.atlas, docs) }))
        track(putDocs(uid, docs))
        scheduleShareSync()
    }

    const drop = (ids: string[]) => {
        const { uid, readOnly } = get()
        if (!uid || readOnly || !ids.length) return
        ids.forEach((id) => remember(id, null))
        set((s) => ({ atlas: withoutDocs(s.atlas, ids) }))
        track(removeDocs(uid, ids))
        scheduleShareSync()
    }

    const patch = (doc: AtlasDoc | undefined, changes: Record<string, unknown>) => {
        const { uid, readOnly } = get()
        if (!uid || readOnly || !doc) return
        const next = { ...doc, ...changes } as AtlasDoc
        remember(doc.id, next)
        set((s) => ({ atlas: withDocs(s.atlas, [next]) }))
        track(patchDoc(uid, doc.id, changes))
        scheduleShareSync()
    }

    /** 顯示復原提示。移除掉的照片在提示結束後才刪除雲端檔案。 */
    const offerUndo = (message: string, photoUrls: string[], undo: () => boolean) => {
        holdPhotos(photoUrls)
        const release = () => releasePhotos(photoUrls)
        toast(message, {
            action: { label: '復原', onClick: () => undo() && keepPhotos(photoUrls) },
            duration: 8000,
            onAutoClose: release,
            onDismiss: release,
        })
    }

    /** 刪除並提供復原 */
    const dropWithUndo = (ids: string[], message: string) => {
        if (!get().uid || get().readOnly) return
        const backup = docsById(get().atlas, ids)
        drop(ids)
        offerUndo(message, photoUrlsOf(backup), () => {
            put(backup)
            return true
        })
    }

    const payloadFor = (target: ShareTarget, title: string): SharePayload => ({
        title,
        target,
        ownerName: ownerNameOf(useAuthStore.getState().currentUser),
        atlas: selectShared(get().atlas, target),
    })

    // 分享連結的內容是公開副本，編輯後自動更新，朋友看到的就會是最新版
    let syncTimer: ReturnType<typeof setTimeout> | undefined
    const scheduleShareSync = () => {
        const { uid } = get()
        if (uid) markUnsynced(uid)
        clearTimeout(syncTimer)
        syncTimer = setTimeout(syncShares, SYNC_DELAY)
    }

    /** 立刻送出等待中的同步；沒有等待中的就不做事 */
    const syncShares = () => {
        if (syncTimer === undefined) return
        clearTimeout(syncTimer)
        syncTimer = undefined
        const { uid, atlas, status } = get()
        const user = useAuthStore.getState().currentUser
        // 已經登出：編輯仍記為未同步，下次登入再補
        if (!uid || user?.uid !== uid) return
        // 自己的資料還沒載入完，不知道有哪些分享
        if (status !== 'ready') return void resumeShareSync()
        publishShares(user, atlas).catch((e) => console.error('share sync failed', e))
    }

    // 關掉網頁或切到背景後計時器不一定會執行，所以當下就送。
    // 切換分頁的事件掛在 window，才會排在編輯器（掛在 document）把文字存起來之後
    window.addEventListener('visibilitychange', () => document.hidden && syncShares())
    window.addEventListener('pagehide', syncShares)

    return {
        atlas: emptyAtlas(),
        status: 'idle',
        uid: null,
        readOnly: false,
        shared: null,
        pendingWrites: 0,

        connect: (uid) => {
            set({ uid, status: 'loading', readOnly: false, shared: null, atlas: emptyAtlas() })
            // 上次沒刪完的雲端照片
            void flushPhotoTrash()
            // 上次沒同步完的分享內容
            void resumeShareSync()
            const stop = subscribeAtlas(
                uid,
                (atlas) => {
                    snapshot = atlas
                    applySnapshot()
                },
                (e) => {
                    console.error(e)
                    set({ status: 'error' })
                },
            )
            return () => {
                syncShares()
                stop()
                clearTimeout(settleTimer)
                snapshot = null
                recent.clear()
                set({ uid: null, status: 'idle', atlas: emptyAtlas() })
            }
        },

        openShared: (payload) =>
            set({
                uid: null,
                readOnly: true,
                shared: payload,
                status: 'ready',
                atlas: { ...payload.atlas, shares: {} },
            }),

        saveLocations: (chain) => put(chain.filter((l) => !get().atlas.locations[l.id])),

        renameLocation: (id, name) => patch(get().atlas.locations[id], { name }),

        moveToCity: (id, chain) => {
            const { locations, entries } = get().atlas
            const target = chain[chain.length - 1]
            if (!locations[id] || !target) return
            const oldParent = locations[id].parentId
            put([
                ...chain.filter((l) => !locations[l.id]),
                { ...locations[id], parentId: target.id, countryCode: target.countryCode },
            ])
            // 原本的城市如果因此變空就一併移除
            const stillUsed =
                !oldParent ||
                oldParent === target.id ||
                Object.values(entries).some((e) => e.locationId === oldParent) ||
                Object.values(get().atlas.locations).some((l) => l.parentId === oldParent)
            if (!stillUsed) drop(collectRemoval(get().atlas, oldParent))
        },

        removeLocation: (id) => {
            const { atlas } = get()
            const name = atlas.locations[id]?.name
            if (name) dropWithUndo(collectRemoval(atlas, id), `已刪除「${name}」`)
        },

        addEntry: (entry) => put([entry]),

        commitDraft: (chain, entry) => put([...chain.filter((l) => !get().atlas.locations[l.id]), entry]),

        updateEntry: (id, changes) =>
            patch(get().atlas.entries[id], { ...changes, updatedAt: Date.now() }),

        setEntryDate: (id, date) => {
            const { entries, trips } = get().atlas
            const entry = entries[id]
            if (!entry) return
            const tripId = entry.tripPinned ? entry.tripId : matchTrip(Object.values(trips), date)?.id ?? null
            get().updateEntry(id, { date, tripId })
        },

        removeEntry: (id) => dropWithUndo([id], '已刪除這次紀錄'),

        removePhoto: (entryId, photoId) => {
            const entry = get().atlas.entries[entryId]
            const index = entry?.photos.findIndex((p) => p.id === photoId) ?? -1
            if (!get().uid || get().readOnly || index < 0) return
            const photo = entry.photos[index]
            get().updateEntry(entryId, { photos: entry.photos.filter((p) => p.id !== photoId) })
            offerUndo('已移除照片', [photo.url], () => {
                const current = get().atlas.entries[entryId]
                if (!current) return false
                const photos = [...current.photos.slice(0, index), photo, ...current.photos.slice(index)]
                get().updateEntry(entryId, { photos })
                return true
            })
        },

        saveTrip: ({ id, title, startDate, endDate }) => {
            const { trips, entries } = get().atlas
            const trip: Trip = {
                id: id ?? newId(),
                kind: 'trip',
                title,
                startDate,
                endDate,
                createdAt: (id && trips[id]?.createdAt) || Date.now(),
            }
            // 期間有變動時，重新歸類所有未手動指定旅程的紀錄
            const all = [...Object.values(trips).filter((t) => t.id !== trip.id), trip]
            const moved = Object.values(entries).flatMap((e) => {
                if (e.tripPinned) return []
                const tripId = matchTrip(all, e.date)?.id ?? null
                return tripId === e.tripId ? [] : [{ ...e, tripId }]
            })
            put([trip, ...moved])
            return trip.id
        },

        removeTrip: (id) => {
            const { trips, entries } = get().atlas
            const title = trips[id]?.title
            const affected = Object.values(entries).filter((e) => e.tripId === id)
            const backup = [trips[id], ...affected]
            const rest = Object.values(trips).filter((t) => t.id !== id)
            put(affected.map((e) => ({ ...e, tripPinned: false, tripId: matchTrip(rest, e.date)?.id ?? null })))
            drop([id])
            toast(`已刪除旅程「${title}」，紀錄都還在`, {
                action: { label: '復原', onClick: () => put(backup) },
                duration: 8000,
            })
        },

        createShare: async (target, title) => {
            const { uid, atlas } = get()
            if (!uid) throw new Error('尚未登入')
            const existing = Object.values(atlas.shares).find((s) => sameTarget(s.target, target))
            const token = existing?.id ?? newId().replace(/-/g, '')
            await (existing ? updateShare : createShare)(token, uid, payloadFor(target, title))
            if (!existing) put([{ id: token, kind: 'share', target, title, createdAt: Date.now() }])
            return token
        },

        removeShare: async (token) => {
            await revokeShare(token)
            drop([token])
        },
    }
})
