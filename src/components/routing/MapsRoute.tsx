import { Suspense } from 'react'
import { APIProvider } from '@vis.gl/react-google-maps'
import { Outlet } from 'react-router-dom'
import { MapSkeleton } from '@/components/ui/MapSkeleton'
import { LANGUAGE, MAPS_KEY, REGION } from '@/services/googleMaps'

/** 需要地圖的頁面。放在登入檢查與頁面程式之外，讓 Google 地圖和它們同時下載，不必排隊。 */
export function MapsRoute() {
    return (
        <APIProvider apiKey={MAPS_KEY} language={LANGUAGE} region={REGION}>
            <Suspense fallback={<MapSkeleton />}>
                <Outlet />
            </Suspense>
        </APIProvider>
    )
}
