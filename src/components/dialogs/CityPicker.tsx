import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import type { AtlasLocation } from '@/domain/types'
import { useSuggestions } from '@/hooks/useSuggestions'
import { resolveGooglePlace, type Suggestion } from '@/services/googlePlaces'
import { useAtlasStore } from '@/stores/atlasStore'
import { Modal } from '../ui/Modal'

export function CityPicker({ location, onClose }: { location: AtlasLocation; onClose: () => void }) {
    const { atlas, moveToCity } = useAtlasStore()
    const [query, setQuery] = useState('')
    const [busy, setBusy] = useState(false)
    const { items, loading } = useSuggestions(query, true)

    const choose = async (s: Suggestion) => {
        setBusy(true)
        try {
            const chain = await resolveGooglePlace(s.toPlace(), atlas.locations)
            if (chain[chain.length - 1].type !== 'city') throw new Error('not a city')
            moveToCity(location.id, chain)
            onClose()
        } catch {
            toast.error('無法使用這個城市，請換一個試試')
            setBusy(false)
        }
    }

    return (
        <Modal title="更改所屬城市" description={`「${location.name}」會移到你選的城市底下。`} onClose={onClose}>
            <input className="field" autoFocus aria-label="搜尋城市" placeholder="搜尋城市" value={query} onChange={(e) => setQuery(e.target.value)} />
            <ul className="mt-2 min-h-[180px]">
                {(loading || busy) && <li className="flex justify-center py-6 text-ink-faint"><Loader2 className="animate-spin" size={20} /></li>}
                {!loading && !busy && items.map((s) => (
                    <li key={s.id}>
                        <button className="menu-item block" onClick={() => void choose(s)}>
                            <span className="block text-[15px]">{s.title}</span>
                            <span className="block text-[13px] text-ink-soft">{s.subtitle}</span>
                        </button>
                    </li>
                ))}
            </ul>
        </Modal>
    )
}
