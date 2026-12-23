import { useEffect, useState } from 'react'
import { useMap } from '@vis.gl/react-google-maps'
import type { Topology, GeometryCollection } from 'topojson-specification'
import { alpha2FromNumeric } from '@/domain/countries'
import { preloadNotes } from '../card/preloadNotes'

interface Props {
    visited: Set<string>
    onSelect: (countryCode: string) => void
}

let shapes: Promise<GeoJSON.Feature[]> | null = null

function loadShapes() {
    shapes ??= Promise.all([import('world-atlas/countries-50m.json'), import('topojson-client')]).then(
        ([world, { feature }]) => {
            const topology = world.default as unknown as Topology<{ countries: GeometryCollection }>
            return feature(topology, topology.objects.countries).features.flatMap((f) => {
                const code = alpha2FromNumeric(f.id)
                return code ? [{ ...f, id: code }] : []
            })
        },
    )
    return shapes
}

/** 去過的國家整塊上色。拉近後逐漸淡出，把畫面讓給城市與店家。 */
export function CountryLayer({ visited, onSelect }: Props) {
    const map = useMap()
    const [features, setFeatures] = useState<GeoJSON.Feature[]>([])
    const codes = [...visited].sort().join(',')

    // 國界資料較大：等地圖第一次畫完再下載，不跟地圖搶頻寬
    useEffect(() => {
        if (!map) return
        const first = google.maps.event.addListenerOnce(map, 'tilesloaded', () => {
            loadShapes().then(setFeatures).catch(console.error)
            preloadNotes().catch(console.error)
        })
        return () => first.remove()
    }, [map])

    useEffect(() => {
        if (!map || !features.length) return
        const wanted = new Set(codes.split(','))
        const layer = new google.maps.Data({ map })
        layer.addGeoJson({ type: 'FeatureCollection', features: features.filter((f) => wanted.has(String(f.id))) })
        const click = layer.addListener('click', (e: google.maps.Data.MouseEvent) => onSelect(String(e.feature.getId())))

        const restyle = () => {
            const z = map.getZoom() ?? 3
            const far = z < 5
            layer.setStyle({
                fillColor: '#ee5f4b',
                fillOpacity: far ? 0.42 : z < 7 ? 0.16 : 0,
                strokeColor: '#c9412e',
                strokeOpacity: far ? 0.7 : z < 8 ? 0.35 : 0,
                strokeWeight: 1,
                clickable: far,
            })
        }
        restyle()
        const zoomed = map.addListener('zoom_changed', restyle)
        return () => {
            click.remove()
            zoomed.remove()
            layer.setMap(null)
        }
    }, [map, features, codes, onSelect])

    return null
}
