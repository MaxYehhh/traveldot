import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { List } from 'lucide-react'
import { AtlasShell } from '@/components/map/AtlasShell'
import { MapSkeleton } from '@/components/ui/MapSkeleton'
import { fetchShare } from '@/services/shares'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore } from '@/stores/uiStore'
import logo from '@/assets/logo_sidebar.png'

export default function SharePage() {
    const { token = '' } = useParams()
    const { shared, openShared } = useAtlasStore()
    const { libraryOpen, set, clearFilter } = useUiStore()
    const [missing, setMissing] = useState(false)

    useEffect(() => {
        clearFilter()
        fetchShare(token)
            .then((payload) => (payload ? openShared(payload) : setMissing(true)))
            .catch((e) => {
                console.error(e)
                setMissing(true)
            })
    }, [token, openShared, clearFilter])

    if (missing) {
        return (
            <main className="flex h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
                <img src={logo} alt="TravelDot" className="mb-4 h-9" />
                <h1 className="font-journal text-2xl font-bold">這個連結已經不能看了</h1>
                <p className="text-ink-soft">對方可能已經停止分享，或是連結不完整。</p>
                <Link to="/home" className="btn-line mt-3">認識 TravelDot</Link>
            </main>
        )
    }
    if (!shared) return <MapSkeleton />

    return (
        <AtlasShell
            banner={
                <div className="flex items-center gap-2 rounded-2xl bg-white p-2 pl-4 shadow-float">
                    <div className="min-w-0 flex-1">
                        <h1 className="truncate font-journal text-lg font-bold leading-snug">{shared.title}</h1>
                        <p className="truncate text-[13px] text-ink-soft">{shared.ownerName} 分享的回憶</p>
                    </div>
                    <button className="icon-btn" aria-label="所有地點" aria-expanded={libraryOpen} onClick={() => set({ libraryOpen: !libraryOpen })}><List size={20} /></button>
                </div>
            }
        />
    )
}
