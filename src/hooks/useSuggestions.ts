import { useEffect, useState } from 'react'
import { useMap } from '@vis.gl/react-google-maps'
import { suggest, type Suggestion } from '@/services/googlePlaces'

/** Google 地點建議，輸入停頓 220ms 後才查詢 */
export function useSuggestions(query: string, citiesOnly = false) {
    const map = useMap()
    const [result, setResult] = useState<{ query: string; items: Suggestion[]; failed: boolean }>({ query: '', items: [], failed: false })
    const q = query.trim()

    useEffect(() => {
        if (!q) return
        let stale = false
        const timer = setTimeout(() => {
            suggest(q, (map?.getZoom() ?? 0) >= 9 ? map?.getBounds() : undefined, citiesOnly)
                .then((items) => !stale && setResult({ query: q, items, failed: false }))
                .catch((e) => {
                    console.error(e)
                    if (!stale) setResult({ query: q, items: [], failed: true })
                })
        }, 220)
        return () => {
            stale = true
            clearTimeout(timer)
        }
    }, [q, map, citiesOnly])

    return { items: q ? result.items : [], failed: !!q && result.failed, loading: !!q && result.query !== q }
}
