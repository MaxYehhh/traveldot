import { useEffect } from 'react'
import { useMap } from '@vis.gl/react-google-maps'
import { compareEntries } from '@/domain/atlas'
import type { Atlas } from '@/domain/types'

/** 篩選單一旅程時，用虛線把去過的地方依日期連起來 */
export function TripRoute({ atlas, tripId }: { atlas: Atlas; tripId: string | null }) {
    const map = useMap()

    useEffect(() => {
        if (!map || !tripId) return
        const path = Object.values(atlas.entries)
            .filter((e) => e.tripId === tripId && e.date && atlas.locations[e.locationId]?.type !== 'country')
            .sort((a, b) => compareEntries(b, a))
            .map((e) => ({ lat: atlas.locations[e.locationId].lat, lng: atlas.locations[e.locationId].lng }))
        if (path.length < 2) return
        const line = new google.maps.Polyline({
            map,
            path,
            clickable: false,
            strokeOpacity: 0,
            icons: [
                {
                    icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.75, strokeColor: '#c9412e', strokeWeight: 2, scale: 2 },
                    offset: '0',
                    repeat: '11px',
                },
            ],
        })
        return () => line.setMap(null)
    }, [map, atlas, tripId])

    return null
}
