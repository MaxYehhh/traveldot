import { useState } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Building2, ChevronRight, ExternalLink, Luggage, Maximize2, Minimize2, MoreHorizontal, PenLine, Plus, Share, Trash2, X } from 'lucide-react'
import { groupByTrip, hasText, pathOf, plainText } from '@/domain/atlas'
import { formatRange } from '@/domain/dates'
import type { AtlasLocation } from '@/domain/types'
import { useAtlasIndex } from '@/hooks/useAtlasIndex'
import { buildEntry, useAtlasNav } from '@/hooks/useAtlasNav'
import { sized } from '@/services/photos'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore } from '@/stores/uiStore'
import { cn } from '@/lib/utils'
import { CityPicker } from '../dialogs/CityPicker'
import { EntryBlock } from './EntryBlock'

const PROMPTS = {
    place: '在這裡發生了什麼？味道、心情、遇到的人……',
    city: '這座城市給你的感覺？',
    country: '想到這個國家，你會想起什麼？',
}

export function LocationCard({ location, isDraft }: { location: AtlasLocation; isDraft: boolean }) {
    const { atlas, readOnly, pendingWrites, commitDraft, addEntry, renameLocation, removeLocation } = useAtlasStore()
    const { draft, cardWide, set } = useUiStore()
    const index = useAtlasIndex(false)
    const { openLocation, close } = useAtlasNav()
    const [cityPicker, setCityPicker] = useState(false)

    const chain = isDraft && draft ? draft.chain : pathOf(atlas.locations, location.id)
    const parents = chain.slice(0, -1)
    const children = index.childrenOf.get(location.id) ?? []
    const saved = index.entriesOf.get(location.id) ?? []
    const entries = isDraft && draft ? [draft.entry] : saved
    const groups = groupByTrip(entries, atlas.trips)

    const ensureSaved = () => {
        const { atlas: now } = useAtlasStore.getState()
        if (!isDraft || !draft || now.entries[draft.entry.id]) return
        commitDraft(draft.chain.map((l) => (l.name ? l : { ...l, name: '未命名地點' })), draft.entry)
    }
    const addVisit = () => addEntry(buildEntry(location.id))

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <header className="shrink-0 px-5 pb-3 md:pt-4">
                <div className="-mr-2 flex items-center gap-1">
                    <nav aria-label="所在位置" className="-ml-1.5 flex min-w-0 flex-1 items-center text-[13px] text-ink-soft">
                        {parents.map((p) => (
                            <span key={p.id} className={cn('flex items-center', p.type === 'country' ? 'shrink-0' : 'min-w-0')}>
                                <button
                                    className="truncate rounded-md px-1.5 py-1 hover:bg-mist hover:text-ink disabled:pointer-events-none"
                                    disabled={!atlas.locations[p.id]}
                                    onClick={() => openLocation(p.id)}
                                >
                                    {p.name}
                                </button>
                                {p !== parents[parents.length - 1] && <ChevronRight size={14} className="shrink-0 text-ink-faint" />}
                            </span>
                        ))}
                        {!parents.length && <span className="px-1.5">{location.type === 'country' ? '國家' : '地點'}</span>}
                    </nav>
                    {!readOnly && !isDraft && (
                        <button className="icon-btn" aria-label="分享" title="分享" onClick={() => set({ shareTarget: { scope: 'location', id: location.id } })}>
                            <Share size={18} />
                        </button>
                    )}
                    {!isDraft && (
                        <DropdownMenu.Root>
                            <DropdownMenu.Trigger className="icon-btn" aria-label="更多選項"><MoreHorizontal size={18} /></DropdownMenu.Trigger>
                            <DropdownMenu.Portal>
                                <DropdownMenu.Content className="menu" align="end" sideOffset={4}>
                                    <DropdownMenu.Item className="menu-item" asChild>
                                        <a
                                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location.googlePlaceId ? location.name : `${location.lat},${location.lng}`)}${location.googlePlaceId ? `&query_place_id=${location.googlePlaceId}` : ''}`}
                                            target="_blank"
                                            rel="noreferrer"
                                        >
                                            <ExternalLink size={16} />在 Google Maps 開啟
                                        </a>
                                    </DropdownMenu.Item>
                                    {!readOnly && location.type === 'place' && (
                                        <DropdownMenu.Item className="menu-item" onSelect={() => setCityPicker(true)}><Building2 size={16} />更改所屬城市</DropdownMenu.Item>
                                    )}
                                    {!readOnly && (
                                        <DropdownMenu.Item
                                            className="menu-item text-coral-deep"
                                            onSelect={() => {
                                                removeLocation(location.id)
                                                close()
                                            }}
                                        >
                                            <Trash2 size={16} />
                                            {children.length ? `刪除，包含底下 ${children.length} 個${location.type === 'country' ? '城市' : '地點'}` : `刪除這個${location.type === 'place' ? '地點' : location.type === 'city' ? '城市' : '國家'}`}
                                        </DropdownMenu.Item>
                                    )}
                                </DropdownMenu.Content>
                            </DropdownMenu.Portal>
                        </DropdownMenu.Root>
                    )}
                    <button className="icon-btn max-md:hidden" aria-label={cardWide ? '縮小卡片' : '展開卡片'} title={cardWide ? '縮小卡片' : '展開卡片'} onClick={() => set({ cardWide: !cardWide })}>
                        {cardWide ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
                    </button>
                    <button className="icon-btn" aria-label="關閉卡片" onClick={close}><X size={19} /></button>
                </div>
                <Title
                    key={location.id}
                    location={location}
                    editable={!readOnly && location.type === 'place'}
                    onRename={(name) => {
                        if (isDraft && draft) {
                            const next = { ...draft, chain: [...draft.chain.slice(0, -1), { ...location, name }] }
                            set({ draft: next })
                            commitDraft(next.chain, next.entry)
                        } else renameLocation(location.id, name)
                    }}
                />
                {(location.category || location.address) && (
                    <p className="mt-0.5 truncate text-[13px] text-ink-soft" title={location.address}>
                        {[location.category, location.address].filter(Boolean).join('・')}
                    </p>
                )}
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-8" data-card-body>
                {groups.map((group) => (
                    <section key={group.trip?.id ?? 'none'} className="mb-7">
                        {group.trip && (groups.length > 1 || readOnly) && (
                            <h3 className="mb-2 flex items-baseline gap-2 border-b pb-1.5 text-sm font-medium">
                                <Luggage size={15} className="shrink-0 self-center text-coral-deep" />
                                <span className="truncate">{group.trip.title}</span>
                                <span className="shrink-0 text-xs font-normal text-ink-soft">{formatRange(group.trip.startDate, group.trip.endDate)}</span>
                            </h3>
                        )}
                        {!group.trip && groups.length > 1 && <h3 className="mb-2 border-b pb-1.5 text-sm font-medium">未歸入旅程</h3>}
                        <div className="space-y-7">
                            {group.entries.map((entry) => (
                                <EntryBlock
                                    key={entry.id}
                                    entry={entry}
                                    placeholder={PROMPTS[location.type]}
                                    ensureSaved={ensureSaved}
                                    onFocus={() => set({ sheet: 'full' })}
                                />
                            ))}
                        </div>
                    </section>
                ))}

                {!readOnly && !isDraft && (
                    <button className={cn('mb-7 w-full', entries.length ? 'btn-quiet -ml-4 w-auto text-ink-soft' : 'btn-line')} onClick={addVisit}>
                        {entries.length ? <Plus size={16} /> : <PenLine size={16} />}
                        {entries.length ? '再記一次造訪' : `寫下對${location.name}的回憶`}
                    </button>
                )}

                {children.length > 0 && (
                    <section>
                        <h3 className="mb-1 text-sm font-medium">
                            在{location.name}的 {children.length} 個{location.type === 'country' ? '城市' : '地點'}
                        </h3>
                        <ul className="-mx-2">
                            {children.map((child) => {
                                const cover = index.coverOf.get(child.id)
                                const excerpt = index.entriesOf.get(child.id)?.map((e) => e.text).find(hasText)
                                const count = index.placeCount.get(child.id) ?? 0
                                return (
                                    <li key={child.id}>
                                        <button className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-mist" onClick={() => openLocation(child.id)}>
                                            {cover ? (
                                                <img src={sized(cover, 112, 112)} alt="" loading="lazy" className="h-12 w-12 rounded-lg bg-mist object-cover" />
                                            ) : (
                                                <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-mist"><span className="h-2.5 w-2.5 rounded-full bg-coral" /></span>
                                            )}
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-[15px]">{child.name}</span>
                                                <span className="block truncate text-[13px] text-ink-soft">
                                                    {excerpt ? plainText(excerpt) : child.type === 'city' ? `${count} 個地點` : child.category ?? ''}
                                                </span>
                                            </span>
                                        </button>
                                    </li>
                                )
                            })}
                        </ul>
                    </section>
                )}
            </div>

            {isDraft ? (
                <footer className="shrink-0 border-t p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
                    <button className="btn-primary h-11 w-full" onClick={ensureSaved}>記下這裡</button>
                </footer>
            ) : (
                !readOnly && <SaveStatus pending={pendingWrites > 0} />
            )}

            {cityPicker && <CityPicker location={location} onClose={() => setCityPicker(false)} />}
        </div>
    )
}

function Title({ location, editable, onRename }: { location: AtlasLocation; editable: boolean; onRename: (name: string) => void }) {
    const [value, setValue] = useState(location.name)
    const style = 'mt-0.5 w-full font-journal text-[26px] font-bold leading-tight'
    if (!editable) return <h2 className={style}>{location.name}</h2>
    return (
        <input
            className={cn(style, '-mx-1.5 rounded-lg bg-transparent px-1.5 placeholder:text-ink-faint hover:bg-mist focus:bg-mist focus:outline-none max-md:!text-[24px]')}
            aria-label="地點名稱"
            placeholder="這個地方叫什麼？"
            autoFocus={!location.name}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.currentTarget.blur()}
            onBlur={() => {
                const name = value.trim()
                if (name && name !== location.name) onRename(name)
                else setValue(location.name)
            }}
        />
    )
}

function SaveStatus({ pending }: { pending: boolean }) {
    return (
        <p className="shrink-0 border-t px-5 py-2 pb-[max(.5rem,env(safe-area-inset-bottom))] text-xs text-ink-soft" aria-live="polite">
            {!pending ? '已自動儲存' : navigator.onLine ? '儲存中…' : '目前離線，恢復連線後會自動同步'}
        </p>
    )
}
