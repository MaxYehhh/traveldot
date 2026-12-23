import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, MapPin, Menu, Search, X } from 'lucide-react'
import { pathOf, plainText } from '@/domain/atlas'
import type { AtlasLocation } from '@/domain/types'
import { useAtlasNav } from '@/hooks/useAtlasNav'
import { useSuggestions } from '@/hooks/useSuggestions'
import { sized } from '@/services/photos'
import { useAtlasIndex } from '@/hooks/useAtlasIndex'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore } from '@/stores/uiStore'
import { cn } from '@/lib/utils'

interface Option {
    key: string
    title: string
    subtitle: string
    cover?: string
    mine: boolean
    run: () => Promise<unknown> | void
}

/** 同時搜尋自己的回憶（地名與文字內容）和 Google 地圖 */
export function SearchBar() {
    const { atlas } = useAtlasStore()
    const index = useAtlasIndex(false)
    const { libraryOpen, set } = useUiStore()
    const { openLocation, openGooglePlace } = useAtlasNav()
    const [query, setQuery] = useState('')
    const [open, setOpen] = useState(false)
    const [active, setActive] = useState(0)
    const [busy, setBusy] = useState(false)
    const input = useRef<HTMLInputElement>(null)
    const { items, loading, failed } = useSuggestions(query)

    const mine = useMemo<{ location: AtlasLocation; subtitle: string }[]>(() => {
        const q = query.trim().toLowerCase()
        if (!q) return []
        return Object.values(atlas.locations)
            .flatMap((location) => {
                const text = (index.entriesOf.get(location.id) ?? []).map((e) => plainText(e.text)).join(' ')
                const at = text.toLowerCase().indexOf(q)
                const named = location.name.toLowerCase().includes(q)
                if (!named && at < 0) return []
                const path = pathOf(atlas.locations, location.id).slice(0, -1).map((l) => l.name).join(' › ')
                const excerpt = at >= 0 ? `${at > 8 ? '…' : ''}${text.slice(Math.max(0, at - 8), at + 24)}` : ''
                return [{ location, subtitle: named ? path || '國家' : excerpt, rank: named ? 0 : 1 }]
            })
            .sort((a, b) => a.rank - b.rank)
            .slice(0, 4)
    }, [query, atlas.locations, index])

    const mineIds = new Set(mine.map((m) => m.location.googlePlaceId))
    const options: Option[] = [
        ...mine.map(({ location, subtitle }): Option => ({
            key: location.id, title: location.name, subtitle, mine: true,
            cover: index.coverOf.get(location.id),
            run: () => openLocation(location.id),
        })),
        ...items.filter((s) => !mineIds.has(s.id)).map((s): Option => ({
            key: s.id, title: s.title, subtitle: s.subtitle, mine: false, run: () => openGooglePlace(s.toPlace()),
        })),
    ]

    const choose = async (option?: Option) => {
        if (!option || busy) return
        setBusy(true)
        await option.run()
        setBusy(false)
        setQuery('')
        setOpen(false)
        input.current?.blur()
    }

    useEffect(() => {
        const key = (e: KeyboardEvent) => {
            if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea, [contenteditable]'))) {
                e.preventDefault()
                input.current?.focus()
            }
        }
        window.addEventListener('keydown', key)
        return () => window.removeEventListener('keydown', key)
    }, [])

    const showList = open && !!query.trim()
    return (
        <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
            <div className="flex h-12 items-center rounded-2xl bg-white pr-1 shadow-float focus-within:shadow-panel">
                <button className="icon-btn m-1" aria-label={libraryOpen ? '關閉回憶清單' : '打開回憶清單'} aria-expanded={libraryOpen} onClick={() => set({ libraryOpen: !libraryOpen })}>
                    <Menu size={20} />
                </button>
                <input
                    ref={input}
                    type="text"
                    enterKeyHint="search"
                    role="combobox"
                    aria-expanded={showList}
                    aria-controls="search-results"
                    aria-label="搜尋地點或回憶"
                    placeholder="搜尋店家、景點、城市"
                    className="h-full min-w-0 flex-1 bg-transparent text-[15px] placeholder:text-ink-faint focus:outline-none"
                    value={query}
                    onFocus={() => setOpen(true)}
                    onChange={(e) => {
                        setQuery(e.target.value)
                        setActive(0)
                        setOpen(true)
                    }}
                    onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing) return
                        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                            e.preventDefault()
                            const step = e.key === 'ArrowDown' ? 1 : -1
                            setActive((a) => (options.length ? (a + step + options.length) % options.length : 0))
                        } else if (e.key === 'Enter') void choose(options[active])
                        else if (e.key === 'Escape') {
                            setQuery('')
                            input.current?.blur()
                        }
                    }}
                />
                {busy || (loading && open) ? (
                    <span className="flex h-10 w-10 items-center justify-center text-ink-faint"><Loader2 size={18} className="animate-spin" /></span>
                ) : query ? (
                    <button className="icon-btn" aria-label="清除搜尋" onClick={() => { setQuery(''); input.current?.focus() }}><X size={18} /></button>
                ) : (
                    <span className="flex h-10 w-10 items-center justify-center text-ink-faint"><Search size={18} /></span>
                )}
            </div>

            {showList && (options.length > 0 || !loading) && (
                <ul id="search-results" role="listbox" className="absolute inset-x-0 top-full z-30 mt-2 max-h-[min(60vh,calc(100dvh-var(--kb)-5.5rem))] overflow-y-auto overscroll-contain rounded-2xl bg-white p-1.5 shadow-panel">
                    {options.map((o, i) => (
                        <li key={o.key} role="option" aria-selected={i === active}>
                            <button
                                type="button"
                                tabIndex={-1}
                                className={cn('flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left', i === active && 'bg-mist')}
                                onPointerMove={() => setActive(i)}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => void choose(o)}
                            >
                                {o.cover ? (
                                    <img src={sized(o.cover, 80, 80)} alt="" className="h-9 w-9 rounded-lg object-cover" />
                                ) : (
                                    <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-mist text-ink-faint', o.mine && 'bg-coral-soft text-coral-deep')}><MapPin size={17} /></span>
                                )}
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[15px]">{o.title}</span>
                                    <span className="block truncate text-[13px] text-ink-soft">{o.subtitle}</span>
                                </span>
                                {o.mine && <span className="shrink-0 text-xs text-coral-deep">我的回憶</span>}
                            </button>
                        </li>
                    ))}
                    {!options.length && !loading && (
                        <li className="px-3 py-4 text-sm leading-relaxed text-ink-soft">
                            {failed ? '搜尋暫時無法使用，請稍後再試。' : '找不到這個地點。也可以在地圖上長按（電腦按右鍵），直接在那個位置新增。'}
                        </li>
                    )}
                </ul>
            )}
        </div>
    )
}
