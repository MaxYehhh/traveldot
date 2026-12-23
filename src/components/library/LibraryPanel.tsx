import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { useMap } from '@vis.gl/react-google-maps'
import { ChevronRight, Images, MoreHorizontal, Pencil, Plus, Settings, Share, Trash2, X } from 'lucide-react'
import { groupByTrip } from '@/domain/atlas'
import { formatRange } from '@/domain/dates'
import type { AtlasLocation, Trip } from '@/domain/types'
import { focusAll } from '@/components/map/camera'
import { useAtlasIndex } from '@/hooks/useAtlasIndex'
import { useAtlasNav } from '@/hooks/useAtlasNav'
import { isMobile } from '@/hooks/useIsMobile'
import { sized } from '@/services/photos'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore } from '@/stores/uiStore'
import { cn } from '@/lib/utils'
import logo from '@/assets/logo_sidebar.png'

export function LibraryPanel() {
    const { atlas, readOnly, shared, status } = useAtlasStore()
    const { libraryOpen, set } = useUiStore()
    const navigate = useNavigate()
    const [tab, setTab] = useState<'trips' | 'places'>('trips')
    if (!libraryOpen) return null

    const locations = Object.values(atlas.locations)
    // 還沒讀完時不能說「沒有回憶」，會讓人以為資料不見了
    const loading = status !== 'ready' && !locations.length
    const count = (type: AtlasLocation['type']) => locations.filter((l) => l.type === type).length
    const footer = 'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-ink-soft hover:bg-mist hover:text-ink'

    return (
        <aside
            aria-label="回憶清單"
            className="fixed inset-0 z-40 flex animate-rise flex-col bg-white md:absolute md:inset-auto md:bottom-3 md:left-3 md:top-3 md:z-20 md:w-[336px] md:rounded-2xl md:shadow-panel short:overflow-y-auto"
        >
            <div className="flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))]">
                <img src={logo} alt="TravelDot" className="h-8" />
                <button className="icon-btn -mr-2" aria-label="關閉回憶清單" onClick={() => set({ libraryOpen: false })}><X size={19} /></button>
            </div>

            <p className="px-5 pb-4 pt-3 text-[15px] leading-relaxed">
                {locations.length ? (
                    <>
                        {shared ? '這裡有' : '你去過'} <b className="text-coral-deep">{count('country')}</b> 個國家、<b className="text-coral-deep">{count('city')}</b> 座城市，記下了 <b className="text-coral-deep">{count('place')}</b> 個地點。
                    </>
                ) : loading ? (
                    <span className="text-ink-soft">{status === 'error' ? '讀取回憶時發生問題，請重新整理頁面。' : '正在讀取你的回憶…'}</span>
                ) : (
                    '還沒有任何回憶。搜尋一間你還記得的店，從那裡開始。'
                )}
            </p>

            <div className="mx-5 flex gap-5 border-b text-sm" role="tablist">
                {(['trips', 'places'] as const).map((t) => (
                    <button
                        key={t}
                        role="tab"
                        aria-selected={tab === t}
                        onClick={() => setTab(t)}
                        className={cn('-mb-px border-b-2 border-transparent pb-2 text-ink-soft touch:min-w-10 touch:pt-2.5', tab === t && 'border-coral font-medium text-ink')}
                    >
                        {t === 'trips' ? '旅程' : '地方'}
                    </button>
                ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2 short:flex-none short:overflow-visible">{!loading && (tab === 'trips' ? <Trips /> : <Places />)}</div>

            {!readOnly && (
                <div className="border-t p-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
                    <button className={footer} onClick={() => set({ importOpen: true, libraryOpen: !isMobile() })}><Images size={18} />匯入舊照片</button>
                    {locations.length > 0 && <button className={footer} onClick={() => set({ shareTarget: { scope: 'all' } })}><Share size={18} />分享整張地圖</button>}
                    <button className={footer} onClick={() => navigate('/profile')}><Settings size={18} />帳號設定</button>
                </div>
            )}
        </aside>
    )
}

function Trips() {
    const map = useMap()
    const { atlas, readOnly, removeTrip } = useAtlasStore()
    const { filter, setFilter, set } = useUiStore()
    const trips = Object.values(atlas.trips).sort((a, b) => (a.startDate < b.startDate ? 1 : -1))
    const groups = groupByTrip(Object.values(atlas.entries), atlas.trips)

    const toggle = (trip: Trip) => {
        const on = filter.tripId !== trip.id
        setFilter({ tripId: on ? trip.id : null, year: null })
        if (on && isMobile()) set({ libraryOpen: false })
        const entries = groups.find((g) => g.trip?.id === trip.id)?.entries ?? []
        if (on && map) focusAll(map, entries.map((e) => atlas.locations[e.locationId]).filter((l) => l && l.type !== 'country'))
    }

    return (
        <>
            {trips.map((trip) => {
                const entries = groups.find((g) => g.trip?.id === trip.id)?.entries ?? []
                const cover = entries.find((e) => e.photos.length)?.photos[0].url
                const places = new Set(entries.map((e) => e.locationId)).size
                const selected = filter.tripId === trip.id
                return (
                    <div key={trip.id} className={cn('group flex items-center rounded-xl hover:bg-mist', selected && 'bg-coral-soft hover:bg-coral-soft')}>
                        <button className="flex min-w-0 flex-1 items-center gap-3 p-2 text-left" aria-pressed={selected} onClick={() => toggle(trip)}>
                            {cover ? (
                                <img src={sized(cover, 112, 112)} alt="" className="h-14 w-14 rounded-lg object-cover" />
                            ) : (
                                <span className="h-14 w-14 shrink-0 rounded-lg bg-sea" />
                            )}
                            <span className="min-w-0">
                                <span className="block truncate font-journal text-[17px] font-bold">{trip.title}</span>
                                <span className="block text-[13px] text-ink-soft">{formatRange(trip.startDate, trip.endDate)}</span>
                                <span className="block text-[13px] text-ink-soft">{places ? `${places} 個地方` : '還沒有紀錄'}</span>
                            </span>
                        </button>
                        {!readOnly && (
                            <DropdownMenu.Root>
                                <DropdownMenu.Trigger className="icon-btn mr-1" aria-label={`${trip.title}的選項`}><MoreHorizontal size={18} /></DropdownMenu.Trigger>
                                <DropdownMenu.Portal>
                                    <DropdownMenu.Content className="menu" align="end">
                                        <DropdownMenu.Item className="menu-item" onSelect={() => set({ shareTarget: { scope: 'trip', id: trip.id } })}><Share size={16} />分享這趟旅程</DropdownMenu.Item>
                                        <DropdownMenu.Item className="menu-item" onSelect={() => set({ tripEditor: { id: trip.id } })}><Pencil size={16} />編輯名稱與日期</DropdownMenu.Item>
                                        <DropdownMenu.Item
                                            className="menu-item text-coral-deep"
                                            onSelect={() => {
                                                if (selected) setFilter({ tripId: null })
                                                removeTrip(trip.id)
                                            }}
                                        >
                                            <Trash2 size={16} />刪除旅程
                                        </DropdownMenu.Item>
                                    </DropdownMenu.Content>
                                </DropdownMenu.Portal>
                            </DropdownMenu.Root>
                        )}
                    </div>
                )
            })}
            {!readOnly && (
                <button className="flex w-full items-center gap-3 rounded-xl p-2 text-left text-sm text-ink-soft hover:bg-mist hover:text-ink" onClick={() => set({ tripEditor: {} })}>
                    <span className="flex h-14 w-14 items-center justify-center rounded-lg border border-dashed"><Plus size={20} /></span>
                    {trips.length ? '新增旅程' : '建立第一趟旅程'}
                </button>
            )}
            {!trips.length && !readOnly && (
                <p className="px-2 pt-2 text-[13px] leading-relaxed text-ink-soft">設定好旅程的日期後，那段期間的紀錄會自動歸進去。</p>
            )}
        </>
    )
}

function Places() {
    const { atlas } = useAtlasStore()
    const index = useAtlasIndex()
    const { openLocation, selectedId } = useAtlasNav()
    const set = useUiStore((s) => s.set)
    const [closed, setClosed] = useState<Set<string>>(() => new Set())

    const open = (id: string) => {
        if (isMobile()) set({ libraryOpen: false })
        openLocation(id)
    }
    const toggle = (id: string) =>
        setClosed((prev) => {
            const next = new Set(prev)
            if (!next.delete(id)) next.add(id)
            return next
        })

    const row = (l: AtlasLocation, depth: number): React.ReactNode => {
        const children = index.childrenOf.get(l.id) ?? []
        const expanded = !closed.has(l.id)
        return (
            <li key={l.id}>
                <div className={cn('flex items-center rounded-lg hover:bg-mist', selectedId === l.id && 'bg-coral-soft hover:bg-coral-soft')} style={{ paddingLeft: depth * 14 }}>
                    {children.length ? (
                        <button className="flex h-10 w-8 shrink-0 items-center justify-center text-ink-faint touch:w-10" aria-label={expanded ? `收合${l.name}` : `展開${l.name}`} aria-expanded={expanded} onClick={() => toggle(l.id)}>
                            <ChevronRight size={16} className={cn('transition-transform', expanded && 'rotate-90')} />
                        </button>
                    ) : (
                        <span className="flex h-10 w-8 shrink-0 items-center touch:w-10 justify-center"><span className="h-1.5 w-1.5 rounded-full bg-coral" /></span>
                    )}
                    <button className={cn('min-w-0 flex-1 truncate py-2 pr-2 text-left text-sm', l.type === 'country' && 'font-medium')} onClick={() => open(l.id)}>{l.name}</button>
                    {l.type !== 'place' && <span className="pr-3 text-xs tabular-nums text-ink-faint">{index.placeCount.get(l.id) ?? 0}</span>}
                </div>
                {expanded && children.length > 0 && <ul>{children.map((c) => row(c, depth + 1))}</ul>}
            </li>
        )
    }

    const roots = Object.values(atlas.locations)
        .filter((l) => index.visible.has(l.id) && (!l.parentId || !atlas.locations[l.parentId]))
        .sort((a, b) => a.name.localeCompare(b.name, 'zh-TW'))
    if (!roots.length) return <p className="p-2 text-sm leading-relaxed text-ink-soft">新增地點後，會自動依國家和城市整理在這裡。</p>
    return <ul>{roots.map((l) => row(l, 0))}</ul>
}
