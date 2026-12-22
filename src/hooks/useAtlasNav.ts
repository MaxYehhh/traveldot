import { useCallback } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useMap } from '@vis.gl/react-google-maps'
import { toast } from 'sonner'
import { focusLocation } from '@/components/map/camera'
import { matchTrip } from '@/domain/atlas'
import { today } from '@/domain/dates'
import type { AtlasLocation, Entry, LatLng } from '@/domain/types'
import { newId } from '@/services/atlasRepo'
import { resolveGooglePlace, resolvePoint } from '@/services/googlePlaces'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore } from '@/stores/uiStore'

/**
 * 新紀錄的預設值：正在看某趟旅程時就記到那趟；否則沿用上次手動設定的日期，再不然就是今天。
 */
export function buildEntry(locationId: string): Entry {
    const { trips, entries } = useAtlasStore.getState().atlas
    const { filter, lastDate } = useUiStore.getState()
    const trip = filter.tripId ? trips[filter.tripId] : undefined

    let date = lastDate ?? today()
    if (trip && !(trip.startDate <= date && date <= trip.endDate)) {
        const dates = Object.values(entries).filter((e) => e.tripId === trip.id && e.date).map((e) => e.date!)
        date = dates.sort().pop() ?? trip.startDate
    }
    const matched = matchTrip(Object.values(trips), date)?.id ?? null
    return {
        id: newId(),
        kind: 'entry',
        locationId,
        date,
        tripId: trip?.id ?? matched,
        tripPinned: !!trip && matched !== trip.id,
        text: '',
        photos: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
    }
}

/** 目前開啟的卡片記在網址 ?c=，所以手機的返回鍵可以關閉卡片，重新整理也不會跑掉。 */
export function useAtlasNav() {
    const map = useMap()
    const navigate = useNavigate()
    const { pathname } = useLocation()
    const [params] = useSearchParams()
    const selectedId = params.get('c')

    const select = useCallback(
        (id: string | null) => {
            const current = new URLSearchParams(window.location.search).get('c')
            if (current === id) return
            navigate(id ? `${pathname}?c=${encodeURIComponent(id)}` : pathname, { replace: !!current })
        },
        [navigate, pathname],
    )

    const show = useCallback(
        (location: AtlasLocation) => {
            useUiStore.getState().set({ sheet: 'half' })
            select(location.id)
            if (map) focusLocation(map, location)
        },
        [map, select],
    )

    const openLocation = useCallback(
        (id: string) => {
            const location = useAtlasStore.getState().atlas.locations[id]
            if (location) show(location)
        },
        [show],
    )

    const openChain = useCallback(
        (chain: AtlasLocation[]) => {
            const target = chain[chain.length - 1]
            const saved = useAtlasStore.getState().atlas.locations[target.id]
            if (!saved) useUiStore.getState().set({ draft: { chain, entry: buildEntry(target.id) } })
            show(saved ?? target)
        },
        [show],
    )

    const known = () => useAtlasStore.getState().atlas.locations

    const openGooglePlace = useCallback(
        async (source: string | google.maps.places.Place) => {
            try {
                openChain(await resolveGooglePlace(source, known()))
                return true
            } catch (e) {
                console.error(e)
                toast.error('無法取得這個地點的資訊，請稍後再試')
                return false
            }
        },
        [openChain],
    )

    const openPoint = useCallback(
        async (position: LatLng) => openChain(await resolvePoint(position, known())),
        [openChain],
    )

    const close = useCallback(() => select(null), [select])

    return { selectedId, openLocation, openChain, openGooglePlace, openPoint, close }
}
