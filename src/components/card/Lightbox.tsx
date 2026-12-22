import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react'
import { sized } from '@/services/photos'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore } from '@/stores/uiStore'

export function Lightbox() {
    const { lightbox, set } = useUiStore()
    if (!lightbox) return null
    return <Viewer key={lightbox.entryId} entryId={lightbox.entryId} start={lightbox.index} onClose={() => set({ lightbox: null })} />
}

function Viewer({ entryId, start, onClose }: { entryId: string; start: number; onClose: () => void }) {
    const photos = useAtlasStore((s) => s.atlas.entries[entryId]?.photos) ?? []
    const { readOnly, updateEntry } = useAtlasStore()
    const track = useRef<HTMLDivElement>(null)
    const [index, setIndex] = useState(start)

    // 新版瀏覽器的 scrollTo 會回傳 Promise，這裡不能把它傳回給 useEffect
    const go = (i: number, behavior: ScrollBehavior = 'smooth') => {
        track.current?.scrollTo({ left: i * track.current.clientWidth, behavior })
    }

    useEffect(() => {
        go(start, 'instant')
    }, [start])

    useEffect(() => {
        const key = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose()
            if (e.key === 'ArrowRight') go(index + 1)
            if (e.key === 'ArrowLeft') go(index - 1)
        }
        window.addEventListener('keydown', key)
        return () => window.removeEventListener('keydown', key)
    }, [index, onClose])

    const remove = () => {
        const rest = photos.filter((_, i) => i !== index)
        updateEntry(entryId, { photos: rest })
        if (!rest.length) onClose()
        else setIndex(Math.min(index, rest.length - 1))
    }

    const button = 'inline-flex h-11 w-11 items-center justify-center rounded-xl text-white/90 hover:bg-white/15'
    return (
        <div role="dialog" aria-modal="true" aria-label="照片" className="fixed inset-0 z-[70] flex flex-col bg-[#0c1b27]">
            <div className="flex items-center justify-between p-2 pt-[max(.5rem,env(safe-area-inset-top))] text-white">
                <button className={button} aria-label="關閉" onClick={onClose} autoFocus><X /></button>
                <span className="text-sm tabular-nums text-white/80">{index + 1} / {photos.length}</span>
                {readOnly ? <span className="w-11" /> : <button className={button} aria-label="刪除照片" onClick={remove}><Trash2 size={20} /></button>}
            </div>
            <div
                ref={track}
                className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
                onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
            >
                {photos.map((p) => (
                    <div key={p.id} className="flex h-full w-full shrink-0 snap-center items-center justify-center p-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
                        <img src={sized(p.url, 2000)} alt="" className="max-h-full max-w-full object-contain" />
                    </div>
                ))}
            </div>
            {photos.length > 1 && (
                <div className="max-md:hidden">
                    {index > 0 && <button className={`${button} absolute left-3 top-1/2`} aria-label="上一張" onClick={() => go(index - 1)}><ChevronLeft /></button>}
                    {index < photos.length - 1 && <button className={`${button} absolute right-3 top-1/2`} aria-label="下一張" onClick={() => go(index + 1)}><ChevronRight /></button>}
                </div>
            )}
        </div>
    )
}
