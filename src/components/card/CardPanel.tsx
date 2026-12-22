import { useEffect, useRef, type PointerEvent } from 'react'
import { useAtlasNav } from '@/hooks/useAtlasNav'
import { useIsMobile } from '@/hooks/useIsMobile'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore, type SheetSnap } from '@/stores/uiStore'
import { cn } from '@/lib/utils'
import { LocationCard } from './LocationCard'

export function CardPanel() {
    const { selectedId, openGooglePlace, close } = useAtlasNav()
    const { atlas, status, readOnly } = useAtlasStore()
    const { draft, cardWide, set } = useUiStore()
    const mobile = useIsMobile()

    const saved = selectedId ? atlas.locations[selectedId] : undefined
    const drafted = draft?.chain[draft.chain.length - 1]
    const isDraft = !saved && !!drafted && drafted.id === selectedId
    const location = saved ?? (isDraft ? drafted : undefined)

    // 重新整理或打開連結時，網址上的地點可能還沒存檔：重新向 Google 取得
    const requested = useRef<string | null>(null)
    useEffect(() => {
        // 已經顯示過的（例如剛被刪除）不再重新取得
        if (location) requested.current = location.id
        if (!selectedId || location || status !== 'ready' || requested.current === selectedId) return
        requested.current = selectedId
        if (readOnly || !selectedId.startsWith('place_')) return close()
        void openGooglePlace(selectedId.slice('place_'.length)).then((ok) => !ok && close())
    }, [selectedId, location, status, readOnly, openGooglePlace, close])

    useEffect(() => {
        if (!selectedId) set({ draft: null })
    }, [selectedId, set])

    useEffect(() => {
        const key = (e: KeyboardEvent) => {
            const editing = (e.target as HTMLElement).closest('input, textarea, [contenteditable], [role=menu], [role=dialog]')
            if (e.key === 'Escape' && !editing && !e.defaultPrevented) close()
        }
        window.addEventListener('keydown', key)
        return () => window.removeEventListener('keydown', key)
    }, [close])

    if (!location) return null
    const card = <LocationCard key={location.id} location={location} isDraft={isDraft} />

    if (mobile) return <Sheet onClose={close}>{card}</Sheet>
    return (
        <aside
            aria-label={location.name}
            className={cn(
                'absolute bottom-3 right-3 top-3 z-20 flex animate-slide-in flex-col rounded-2xl bg-white shadow-panel transition-[width] duration-200',
                cardWide ? 'w-[min(60vw,800px)]' : 'w-[464px]',
            )}
        >
            {card}
        </aside>
    )
}

const SNAPS: SheetSnap[] = ['full', 'half', 'peek']
const topOf = (snap: SheetSnap) => {
    const h = window.innerHeight
    return snap === 'full' ? 12 : snap === 'half' ? Math.round(h * 0.45) : h - 150
}

/** 手機底部卡片：拖曳把手在三種高度間切換，往下拖到底則關閉 */
function Sheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
    const { sheet, set } = useUiStore()
    const ref = useRef<HTMLDivElement>(null)
    const drag = useRef<{ y: number; top: number; at: number; moved: boolean } | null>(null)

    useEffect(() => {
        const place = () => ref.current?.style.setProperty('--top', `${topOf(sheet)}px`)
        place()
        window.addEventListener('resize', place)
        return () => window.removeEventListener('resize', place)
    }, [sheet])

    const start = (e: PointerEvent) => {
        drag.current = { y: e.clientY, top: topOf(sheet), at: Date.now(), moved: false }
        e.currentTarget.setPointerCapture(e.pointerId)
        ref.current!.style.transition = 'none'
    }
    const move = (e: PointerEvent) => {
        if (!drag.current) return
        const dy = e.clientY - drag.current.y
        if (Math.abs(dy) > 4) drag.current.moved = true
        ref.current!.style.setProperty('--top', `${Math.max(12, drag.current.top + dy)}px`)
    }
    const end = (e: PointerEvent) => {
        if (!drag.current) return
        const { y, top, at, moved } = drag.current
        drag.current = null
        const el = ref.current!
        el.style.transition = ''
        if (!moved) return set({ sheet: sheet === 'full' ? 'half' : 'full' })
        const dy = e.clientY - y
        const velocity = dy / Math.max(1, Date.now() - at)
        const target = top + dy + velocity * 180
        if (target > window.innerHeight - 70) return onClose()
        const next = SNAPS.reduce((a, b) => (Math.abs(topOf(b) - target) < Math.abs(topOf(a) - target) ? b : a))
        el.style.setProperty('--top', `${topOf(next)}px`)
        set({ sheet: next })
    }

    return (
        <div
            ref={ref}
            className="fixed inset-x-0 bottom-0 top-[var(--top)] z-30 flex animate-rise flex-col rounded-t-2xl bg-white shadow-panel transition-[top] duration-200 ease-out"
        >
            <button
                type="button"
                aria-label={sheet === 'full' ? '縮小卡片' : '展開卡片'}
                className="flex h-7 w-full shrink-0 touch-none items-center justify-center"
                onPointerDown={start}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
            >
                <span className="h-1 w-10 rounded-full bg-ink-faint/60" />
            </button>
            {children}
        </div>
    )
}
