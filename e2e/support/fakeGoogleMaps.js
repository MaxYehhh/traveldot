/**
 * 測試用的假 Google 地圖：取代 https://maps.googleapis.com/maps/api/js，不連線、不計費。
 * 只實作 src/ 用到的部分。投影公式與 Google 相同，所以標記位置、縮放層級、鏡頭移動都是真的計算；
 * 沒有圖磚、店家圖示與手勢。搜尋與地址資料固定為下面的 PLACES。
 */
(() => {
    const JAPAN = { long_name: '日本', short_name: 'JP', types: ['country', 'political'] }
    const TOKYO = { long_name: '東京都', short_name: '東京都', types: ['administrative_area_level_1', 'political'] }
    const PLACES = [
        {
            id: 'e2e-noodle', name: '測試麵店', address: '日本東京都台東區 1-1', category: '拉麵店',
            types: ['ramen_restaurant', 'restaurant'], lat: 35.7118, lng: 139.7967, parts: [TOKYO, JAPAN],
        },
    ]

    const SIZE = 256
    const toWorld = ({ lat, lng }) => {
        const sin = Math.sin((lat * Math.PI) / 180)
        return { x: (lng / 360 + 0.5) * SIZE, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * SIZE }
    }
    const fromWorld = ({ x, y }) => ({
        lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / SIZE))) * 180) / Math.PI,
        lng: (x / SIZE - 0.5) * 360,
    })

    class LatLng {
        constructor(lat, lng) {
            Object.assign(this, { _lat: lat, _lng: lng })
        }
        lat() { return this._lat }
        lng() { return this._lng }
        toJSON() { return { lat: this._lat, lng: this._lng } }
    }
    const literal = (p) => (p instanceof LatLng ? p.toJSON() : { lat: p.lat, lng: p.lng })

    class LatLngBounds {
        constructor(box) { this.box = box }
        toJSON() { return { ...this.box } }
        getNorthEast() { return new LatLng(this.box.north, this.box.east) }
        getSouthWest() { return new LatLng(this.box.south, this.box.west) }
    }

    class Point {
        constructor(x, y) { Object.assign(this, { x, y }) }
    }

    class Events {
        addListener(name, fn) {
            this.listeners ??= new Map()
            if (!this.listeners.has(name)) this.listeners.set(name, new Set())
            this.listeners.get(name).add(fn)
            return { remove: () => this.listeners.get(name)?.delete(fn) }
        }
        emit(name, ...args) {
            for (const fn of [...(this.listeners?.get(name) ?? [])]) fn.apply(this, args)
        }
    }

    const projection = {
        fromLatLngToPoint: (p) => toWorld(literal(p)),
        fromPointToLatLng: (p) => {
            const { lat, lng } = fromWorld(p)
            return new LatLng(lat, lng)
        },
    }

    class FakeMap extends Events {
        constructor(div, options) {
            super()
            this.div = div
            this.center = literal(options.center ?? { lat: 0, lng: 0 })
            this.zoom = options.zoom ?? 3
            this.minZoom = options.minZoom ?? 0
            this.overlays = new Set()
            div.style.overflow = 'hidden'
            this.pane = document.createElement('div')
            this.pane.style.cssText = 'position:absolute;left:0;top:0'
            div.append(this.pane)
            setTimeout(() => {
                this.changed()
                this.emit('tilesloaded')
            })
        }
        getDiv() { return this.div }
        getZoom() { return this.zoom }
        getCenter() { return new LatLng(this.center.lat, this.center.lng) }
        getHeading() { return 0 }
        getTilt() { return 0 }
        getProjection() { return projection }
        setOptions({ center, zoom }) { this.moveCamera({ center, zoom }) }
        setCenter(center) { this.moveCamera({ center }) }
        panTo(center) { this.moveCamera({ center }) }
        setZoom(zoom) { this.moveCamera({ zoom }) }
        moveCamera({ center, zoom }) {
            const before = this.zoom
            if (center) this.center = literal(center)
            if (zoom !== undefined) this.zoom = Math.min(22, Math.max(this.minZoom, zoom))
            // 真的地圖也是稍後才送出事件
            if (center || zoom !== undefined) setTimeout(() => this.changed(before !== this.zoom))
        }
        changed(zoomed = true) {
            for (const overlay of this.overlays) overlay.draw()
            this.emit('bounds_changed')
            this.emit('center_changed')
            if (zoomed) this.emit('zoom_changed')
            this.emit('idle')
        }
        toPixel(p) {
            const scale = 2 ** this.zoom
            const [c, w] = [toWorld(this.center), toWorld(literal(p))]
            return new Point((w.x - c.x) * scale + this.div.clientWidth / 2, (w.y - c.y) * scale + this.div.clientHeight / 2)
        }
        getBounds() {
            const scale = 2 ** this.zoom
            const c = toWorld(this.center)
            const [w, h] = [this.div.clientWidth / 2 / scale, this.div.clientHeight / 2 / scale]
            const nw = fromWorld({ x: c.x - w, y: c.y - h })
            const se = fromWorld({ x: c.x + w, y: c.y + h })
            return new LatLngBounds({ north: nw.lat, south: se.lat, west: nw.lng, east: se.lng })
        }
        fitBounds(bounds, padding = 0) {
            const box = bounds instanceof LatLngBounds ? bounds.toJSON() : bounds
            const pad = typeof padding === 'number' ? { top: padding, right: padding, bottom: padding, left: padding } : padding
            const nw = toWorld({ lat: box.north, lng: box.west })
            const se = toWorld({ lat: box.south, lng: box.east })
            const width = Math.max(1, this.div.clientWidth - pad.left - pad.right)
            const height = Math.max(1, this.div.clientHeight - pad.top - pad.bottom)
            const zoom = Math.max(this.minZoom, Math.min(22, Math.floor(Math.log2(Math.min(width / (se.x - nw.x), height / (se.y - nw.y))))))
            const scale = 2 ** zoom
            this.moveCamera({
                zoom,
                center: fromWorld({
                    x: (nw.x + se.x) / 2 + (pad.right - pad.left) / 2 / scale,
                    y: (nw.y + se.y) / 2 + (pad.bottom - pad.top) / 2 / scale,
                }),
            })
        }
    }

    class OverlayView {
        static preventMapHitsFrom() {}
        setMap(map) {
            if (this.map) {
                this.map.overlays.delete(this)
                this.onRemove()
            }
            this.map = map
            if (!map) return
            map.overlays.add(this)
            setTimeout(() => {
                if (this.map !== map) return
                this.onAdd()
                this.draw()
            })
        }
        getPanes() { return { overlayMouseTarget: this.map.pane } }
        getProjection() { return this.map && { fromLatLngToDivPixel: (p) => this.map.toPixel(p) } }
    }

    // 只記錄有沒有加到地圖上，不畫出來
    class Shape extends Events {
        setMap() {}
    }
    class Data extends Shape {
        addGeoJson() {}
        setStyle() {}
    }

    class Place {
        constructor({ id }) { this.id = id }
        async fetchFields() {
            const p = PLACES.find((x) => x.id === this.id)
            if (!p) throw new Error(`假地圖沒有這個地點：${this.id}`)
            Object.assign(this, {
                displayName: p.name,
                formattedAddress: p.address,
                location: new LatLng(p.lat, p.lng),
                types: p.types,
                primaryTypeDisplayName: p.category,
                addressComponents: p.parts.map((c) => ({ longText: c.long_name, shortText: c.short_name, types: c.types })),
            })
        }
        static async searchNearby() { return { places: [] } }
    }

    const AutocompleteSuggestion = {
        fetchAutocompleteSuggestions: async ({ input }) => ({
            suggestions: PLACES.filter((p) => p.name.includes(input)).map((p) => ({
                placePrediction: {
                    placeId: p.id, mainText: { text: p.name }, secondaryText: { text: p.address }, text: { text: p.name }, types: p.types,
                    toPlace: () => new Place({ id: p.id }),
                },
            })),
        }),
    }

    const area = (component, lat, lng) => ({
        address_components: [component, ...(component === JAPAN ? [] : [JAPAN])],
        formatted_address: component.long_name,
        types: component.types,
        geometry: {
            location: new LatLng(lat, lng),
            viewport: new LatLngBounds({ north: lat + 1, south: lat - 1, east: lng + 1, west: lng - 1 }),
        },
    })
    class Geocoder {
        async geocode({ address }) {
            return { results: [address ? area(TOKYO, 35.6764, 139.65) : area(JAPAN, 36.2, 138.25)] }
        }
    }

    const event = {
        addListener: (target, name, fn) => target.addListener(name, fn),
        addListenerOnce: (target, name, fn) => {
            const listener = target.addListener(name, (...args) => {
                listener.remove()
                fn(...args)
            })
            return listener
        },
        clearInstanceListeners: (target) => target.listeners?.clear(),
    }

    const libraries = {
        core: { LatLng, LatLngBounds, Point, event },
        maps: { Map: FakeMap, OverlayView, Data, Polyline: Shape },
        places: { Place, AutocompleteSuggestion, AutocompleteSessionToken: class {}, SearchNearbyRankPreference: { DISTANCE: 'DISTANCE' } },
        geocoding: { Geocoder },
    }
    window.google = {
        maps: {
            version: '3.99.0',
            ...libraries.core,
            ...libraries.maps,
            importLibrary: async (name) => {
                if (!libraries[name]) throw new Error(`假地圖沒有這個程式庫：${name}`)
                return libraries[name]
            },
        },
    }
    window.__googleMapsCallback__()
})()
