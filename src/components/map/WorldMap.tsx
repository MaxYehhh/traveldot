import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Map, useMap, type MapCameraChangedEvent, type MapMouseEvent } from '@vis.gl/react-google-maps'
import { LocateFixed, Maximize2, Minus, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { countryId, inJapan } from '@/domain/geo'
import { useAtlasIndex } from '@/hooks/useAtlasIndex'
import { useAtlasNav } from '@/hooks/useAtlasNav'
import { findStationAt } from '@/services/googlePlaces'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore } from '@/stores/uiStore'
import { cn } from '@/lib/utils'
import { focusAll, focusLocation } from './camera'
import { CountryLayer } from './CountryLayer'
import { mapStyle } from './mapStyle'
import { MarkerLayer, type MarkerItem } from './MarkerLayer'
import { CityPin, CountryPin, Dot, PlacePin } from './pins'
import { TripRoute } from './TripRoute'

const tierOf = (zoom: number) => (zoom < 4 ? 'country' : zoom < 10 ? 'city' : 'place')
const LONG_PRESS_MS = 550
const STATION_MIN_ZOOM = 13

export function WorldMap() {
    const map = useMap()
    const { atlas, status, readOnly, shared } = useAtlasStore()
    const { filter, draft } = useUiStore()
    const index = useAtlasIndex()
    const { selectedId, openLocation, openGooglePlace, openPoint, close } = useAtlasNav()
    const [zoom, setZoom] = useState(3)
    const tier = tierOf(zoom)

    const items = useMemo<MarkerItem[]>(() => {
        const list = Object.values(atlas.locations).filter((l) => index.visible.has(l.id) && l.type === tier)
        const markers = list.map((l): MarkerItem => {
            const cover = index.coverOf.get(l.id)
            const count = index.placeCount.get(l.id) ?? 0
            const selected = l.id === selectedId
            return {
                id: l.id,
                lat: l.lat,
                lng: l.lng,
                label: l.name,
                selected,
                priority: (cover ? 1000 : 0) + count,
                render: (compact) =>
                    compact ? (
                        <Dot selected={selected} />
                    ) : l.type === 'country' ? (
                        <CountryPin name={l.name} count={count} selected={selected} />
                    ) : l.type === 'city' ? (
                        <CityPin name={l.name} cover={cover} selected={selected} />
                    ) : (
                        <PlacePin name={l.name} cover={cover} selected={selected} showLabel={zoom >= 13 || selected} />
                    ),
            }
        })
        // 尚未存檔的地點也要在地圖上看得到
        const target = draft?.chain[draft.chain.length - 1]
        if (target && target.id === selectedId && !atlas.locations[target.id]) {
            markers.push({
                id: target.id, lat: target.lat, lng: target.lng, label: target.name, selected: true, priority: 0,
                render: () => <PlacePin name={target.name} selected showLabel={!!target.name} />,
            })
        }
        return markers
    }, [atlas.locations, index, tier, zoom, selectedId, draft])

    // 第一次載入：直接看到自己去過的所有地方；若網址指定了卡片則移到該處
    const initialized = useRef(false)
    useEffect(() => {
        if (!map || status !== 'ready' || initialized.current) return
        initialized.current = true
        const all = Object.values(atlas.locations)
        const target =
            atlas.locations[selectedId ?? ''] ??
            (shared?.target.scope === 'location' ? atlas.locations[shared.target.id] : undefined)
        if (target) focusLocation(map, target)
        else if (all.length) focusAll(map, all.filter((l) => l.type !== 'country' || all.length === 1))
    }, [map, status, atlas.locations, selectedId, shared])

    // 切換篩選時，把鏡頭移到篩選結果
    const lastFilter = useRef(filter)
    useEffect(() => {
        if (!map || lastFilter.current === filter) return
        lastFilter.current = filter
        const points = Object.values(atlas.locations).filter((l) => index.entriesOf.has(l.id) && l.type !== 'country')
        focusAll(map, points, !!selectedId)
    }, [map, filter, atlas.locations, index, selectedId])

    const visited = useMemo(
        () =>
            new Set(
                Object.values(atlas.locations)
                    .filter((l) => l.type === 'country' && index.visible.has(l.id))
                    .map((l) => l.countryCode),
            ),
        [atlas.locations, index],
    )
    const selectCountry = useCallback((code: string) => openLocation(countryId(code)), [openLocation])

    const longPressed = useRef(0)
    const addAt = useCallback(
        (position: google.maps.LatLngLiteral) => {
            longPressed.current = Date.now()
            void openPoint(position)
        },
        [openPoint],
    )

    // 日本的車站圖示不會送出地點 ID，要自己判斷是否點到車站
    const lastClick = useRef(0)
    const openStation = async (position: google.maps.LatLngLiteral, closing?: Promise<void>) => {
        const click = lastClick.current
        const zoomNow = map?.getZoom() ?? 0
        if (readOnly || zoomNow < STATION_MIN_ZOOM || !inJapan(position)) return
        const id = await findStationAt(position, zoomNow).catch((e) => {
            console.error(e)
            return undefined
        })
        await closing
        // 查詢期間使用者又點了別處，就不要打斷
        const moved = click !== lastClick.current || new URLSearchParams(window.location.search).has('c')
        if (id && !moved) void openGooglePlace(id)
    }

    const onClick = (e: MapMouseEvent) => {
        lastClick.current++
        // 長按放開時 Google 仍會送出一次 click，要忽略
        if (Date.now() - longPressed.current < 900) return
        const poi = e.detail.placeId
        if (poi) {
            e.stop() // 不要跳出 Google 內建的資訊視窗
            if (!readOnly) void openGooglePlace(poi)
            return
        }
        const closing = selectedId ? close() : undefined
        if (e.detail.latLng) void openStation(e.detail.latLng, closing)
    }

    // 觸控長按＝在這個位置新增（電腦上用右鍵）
    useEffect(() => {
        if (!map || readOnly) return
        const div = map.getDiv()
        let timer: ReturnType<typeof setTimeout> | undefined
        let start = { x: 0, y: 0 }
        const cancel = () => clearTimeout(timer)
        const down = (e: TouchEvent) => {
            cancel()
            if (e.touches.length !== 1 || (e.target as HTMLElement).closest('.pin')) return
            start = { x: e.touches[0].clientX, y: e.touches[0].clientY }
            timer = setTimeout(() => {
                const rect = div.getBoundingClientRect()
                const bounds = map.getBounds()
                const projection = map.getProjection()
                if (!bounds || !projection) return
                const nw = projection.fromLatLngToPoint(new google.maps.LatLng(bounds.getNorthEast().lat(), bounds.getSouthWest().lng()))!
                const scale = 2 ** map.getZoom()!
                const point = projection.fromPointToLatLng(
                    new google.maps.Point(nw.x + (start.x - rect.left) / scale, nw.y + (start.y - rect.top) / scale),
                )
                if (point) addAt(point.toJSON())
            }, LONG_PRESS_MS)
        }
        const move = (e: TouchEvent) => {
            const t = e.touches[0]
            if (Math.hypot(t.clientX - start.x, t.clientY - start.y) > 8) cancel()
        }
        div.addEventListener('touchstart', down, { passive: true, capture: true })
        div.addEventListener('touchmove', move, { passive: true, capture: true })
        div.addEventListener('touchend', cancel, true)
        return () => {
            cancel()
            div.removeEventListener('touchstart', down, true)
            div.removeEventListener('touchmove', move, true)
            div.removeEventListener('touchend', cancel, true)
        }
    }, [map, readOnly, addAt])

    const locate = () => {
        navigator.geolocation.getCurrentPosition(
            ({ coords }) => {
                map?.panTo({ lat: coords.latitude, lng: coords.longitude })
                map?.setZoom(17)
            },
            () => toast.error('無法取得目前位置，請確認瀏覽器的定位權限'),
            { enableHighAccuracy: true, timeout: 10_000 },
        )
    }

    const controls = 'icon-btn rounded-none bg-white'
    return (
        <>
            <Map
                defaultCenter={{ lat: 24, lng: 115 }}
                defaultZoom={3}
                minZoom={2}
                styles={mapStyle}
                backgroundColor="#cfe2e9"
                disableDefaultUI
                clickableIcons={!readOnly}
                gestureHandling="greedy"
                restriction={{ latLngBounds: { north: 85, south: -85, west: -180, east: 180 }, strictBounds: false }}
                onClick={onClick}
                onContextmenu={(e) => !readOnly && e.detail.latLng && addAt(e.detail.latLng)}
                onZoomChanged={(e: MapCameraChangedEvent) => setZoom(e.detail.zoom)}
            >
                <CountryLayer visited={visited} onSelect={selectCountry} />
                <TripRoute atlas={atlas} tripId={filter.tripId} />
                <MarkerLayer items={items} spacing={tier === 'country' ? 60 : 46} onSelect={openLocation} />
            </Map>

            <div
                className={cn(
                    'absolute bottom-24 right-3 z-10 flex flex-col overflow-hidden rounded-xl shadow-float md:bottom-6 md:right-4',
                    selectedId && 'max-md:hidden md:right-[492px]',
                )}
            >
                <button className={cn(controls, 'max-md:hidden')} aria-label="放大" onClick={() => map?.setZoom((map.getZoom() ?? 3) + 1)}><Plus size={18} /></button>
                <button className={cn(controls, 'max-md:hidden')} aria-label="縮小" onClick={() => map?.setZoom((map.getZoom() ?? 3) - 1)}><Minus size={18} /></button>
                {Object.keys(atlas.locations).length > 0 && (
                    <button
                        className={controls}
                        aria-label="顯示所有去過的地方"
                        title="顯示所有去過的地方"
                        onClick={() => map && focusAll(map, Object.values(atlas.locations).filter((l) => index.visible.has(l.id) && l.type !== 'country'))}
                    >
                        <Maximize2 size={18} />
                    </button>
                )}
                {!readOnly && <button className={controls} aria-label="移到我的位置" title="移到我的位置" onClick={locate}><LocateFixed size={18} /></button>}
            </div>
        </>
    )
}
