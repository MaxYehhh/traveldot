import { isMobile } from '@/hooks/useIsMobile'
import type { AtlasLocation, Bounds, LatLng } from '@/domain/types'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore } from '@/stores/uiStore'

/** 被面板蓋住的區域，讓焦點落在看得到的地圖範圍內 */
export function freePadding(cardOpen: boolean): google.maps.Padding {
    const { libraryOpen, cardWide } = useUiStore.getState()
    if (isMobile()) {
        // 手機橫拿時高度很小，留白不能超過畫面
        const height = window.innerHeight
        if (height < 480) return { top: 20, left: 36, right: 36, bottom: 40 }
        return { top: 130, left: 36, right: 36, bottom: cardOpen ? Math.round(height * 0.55) + 24 : 100 }
    }
    return {
        top: 110,
        bottom: 60,
        left: libraryOpen ? 372 : 60,
        right: cardOpen ? (cardWide ? Math.min(820, window.innerWidth * 0.6) : 500) : 80,
    }
}

const PLACE_SPAN = 0.0035
const CITY_SPAN = 0.06

export function focusLocation(map: google.maps.Map, location: AtlasLocation) {
    const padding = freePadding(true)
    if (location.type === 'place') {
        const { lat, lng } = location
        // 已經在看附近時不移動地圖，除非標記被面板遮住
        if ((map.getZoom() ?? 0) >= 14 && isInFreeArea(map, { lat, lng }, padding)) return
        map.fitBounds(
            { north: lat + PLACE_SPAN, south: lat - PLACE_SPAN, east: lng + PLACE_SPAN, west: lng - PLACE_SPAN },
            padding,
        )
        return
    }
    if (location.type === 'city') {
        // 對準記過的地點，讓它們直接出現在畫面上；還沒有地點時看市中心
        const children = Object.values(useAtlasStore.getState().atlas.locations).filter((l) => l.parentId === location.id)
        const { north, south, east, west } = boundsOf(children.length ? children : [location])!
        const lat = Math.max(0, CITY_SPAN - (north - south)) / 2
        const lng = Math.max(0, CITY_SPAN - (east - west)) / 2
        map.fitBounds({ north: north + lat, south: south - lat, east: east + lng, west: west - lng }, padding)
        return
    }
    if (location.bounds) map.fitBounds(location.bounds, padding)
    else {
        map.panTo(location)
        map.setZoom(6)
    }
}

function isInFreeArea(map: google.maps.Map, point: LatLng, padding: google.maps.Padding): boolean {
    const bounds = map.getBounds()?.toJSON()
    const projection = map.getProjection()
    const div = map.getDiv()
    if (!bounds || !projection) return false
    const nw = projection.fromLatLngToPoint({ lat: bounds.north, lng: bounds.west })
    const p = projection.fromLatLngToPoint(point)
    if (!nw || !p) return false
    const scale = 2 ** (map.getZoom() ?? 0)
    const x = (p.x - nw.x) * scale
    const y = (p.y - nw.y) * scale
    return (
        x > (padding.left ?? 0) &&
        x < div.clientWidth - (padding.right ?? 0) &&
        y > (padding.top ?? 0) &&
        y < div.clientHeight - (padding.bottom ?? 0)
    )
}

export function boundsOf(points: LatLng[]): Bounds | null {
    if (!points.length) return null
    const lats = points.map((p) => p.lat)
    const lngs = points.map((p) => p.lng)
    const pad = 0.004
    return {
        north: Math.min(Math.max(...lats) + pad, 85),
        south: Math.max(Math.min(...lats) - pad, -85),
        east: Math.max(...lngs) + pad,
        west: Math.min(...lngs) - pad,
    }
}

export function focusAll(map: google.maps.Map, points: LatLng[], cardOpen = false) {
    const bounds = boundsOf(points)
    if (bounds) map.fitBounds(bounds, freePadding(cardOpen))
}
