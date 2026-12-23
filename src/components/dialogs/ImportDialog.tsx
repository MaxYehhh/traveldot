import { useEffect, useRef, useState } from 'react'
import { useMap } from '@vis.gl/react-google-maps'
import { Images, Loader2, MapPin, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { matchTrip, pathOf } from '@/domain/atlas'
import { distanceMeters } from '@/domain/geo'
import { groupPhotos, type PhotoGroup, type PhotoMeta } from '@/domain/photoGroups'
import type { AtlasLocation, LatLng } from '@/domain/types'
import { useSuggestions } from '@/hooks/useSuggestions'
import { newId } from '@/services/atlasRepo'
import { nearbyPlaces, resolveCityAt, resolveGooglePlace, type NearbyPlace } from '@/services/googlePlaces'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore } from '@/stores/uiStore'
import { useUploadStore } from '@/stores/uploadStore'
import { focusAll } from '../map/camera'
import { Modal } from '../ui/Modal'
import { cn } from '@/lib/utils'

type Source = { file: File; url: string }
type Choice = { key: string; label: string; resolve: () => Promise<AtlasLocation[]> }

interface Row {
    id: string
    group: PhotoGroup<Source>
    date: string
    include: boolean
    choice: Choice | null
}

async function readMeta(file: File): Promise<PhotoMeta<Source>> {
    const ref = { file, url: URL.createObjectURL(file) }
    try {
        const { parse } = await import('exifr')
        const data = await parse(file, { gps: true, pick: ['DateTimeOriginal', 'CreateDate', 'GPSLatitude', 'GPSLongitude', 'GPSLatitudeRef', 'GPSLongitudeRef'] })
        const takenAt = data?.DateTimeOriginal ?? data?.CreateDate
        const position: LatLng | null =
            Number.isFinite(data?.latitude) && Number.isFinite(data?.longitude) ? { lat: data.latitude, lng: data.longitude } : null
        return { ref, takenAt: takenAt instanceof Date && !isNaN(takenAt.getTime()) ? takenAt : null, position }
    } catch {
        return { ref, takenAt: null, position: null }
    }
}

const known = () => useAtlasStore.getState().atlas.locations

export function ImportDialog() {
    const map = useMap()
    const set = useUiStore((s) => s.set)
    const [rows, setRows] = useState<Row[]>([])
    const [stage, setStage] = useState<'pick' | 'reading' | 'review' | 'saving'>('pick')
    const input = useRef<HTMLInputElement>(null)
    const urls = useRef<string[]>([])
    useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])

    const close = () => set({ importOpen: false })
    const update = (id: string, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...patch } : r)))

    const read = async (files: File[]) => {
        if (!files.length) return
        setStage('reading')
        const metas: PhotoMeta<Source>[] = []
        for (let i = 0; i < files.length; i += 8) metas.push(...(await Promise.all(files.slice(i, i + 8).map(readMeta))))
        urls.current = metas.map((m) => m.ref.url)
        setRows(groupPhotos(metas).map((group) => ({ id: newId(), group, date: group.date ?? '', include: true, choice: null })))
        setStage('review')
    }

    const ready = rows.filter((r) => r.include && r.choice)
    const waiting = rows.filter((r) => r.include && !r.choice).length

    const save = async () => {
        setStage('saving')
        const touched: AtlasLocation[] = []
        let failed = 0
        for (const row of ready) {
            try {
                const chain = await row.choice!.resolve()
                const target = chain[chain.length - 1]
                if (!target) throw new Error('unresolved')
                const { saveLocations, addEntry, atlas } = useAtlasStore.getState()
                saveLocations(chain)
                const entryId = newId()
                addEntry({
                    id: entryId, kind: 'entry', locationId: target.id, date: row.date || null,
                    tripId: matchTrip(Object.values(atlas.trips), row.date || null)?.id ?? null, tripPinned: false,
                    text: '', photos: [], createdAt: Date.now(), updatedAt: Date.now(),
                })
                useUploadStore.getState().add(entryId, row.group.items.map((i) => i.ref.file))
                touched.push(target)
            } catch (e) {
                console.error(e)
                failed++
            }
        }
        if (failed) toast.error(`有 ${failed} 組沒有匯入成功，請再試一次`)
        if (touched.length) {
            toast.success(`已新增 ${touched.length} 筆紀錄，照片正在背景上傳，請先不要關閉網頁`)
            if (map) focusAll(map, touched)
        }
        close()
    }

    return (
        <Modal
            title="匯入舊照片"
            description="一次選一整趟的照片。會依照片裡的時間和位置分組，並找出附近的店家讓你選。"
            onClose={close}
            wide
            footer={
                stage === 'review' ? (
                    <>
                        <p className="mr-auto self-center text-sm text-ink-soft">{waiting > 0 && `還有 ${waiting} 組沒選地點，會先略過`}</p>
                        <button className="btn-primary" disabled={!ready.length} onClick={() => void save()}>新增 {ready.length} 筆紀錄</button>
                    </>
                ) : undefined
            }
        >
            <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => void read([...(e.target.files ?? [])])} />
            {stage === 'pick' && (
                <button
                    className="flex w-full flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-4 py-14 text-ink-soft hover:border-ink-faint hover:text-ink"
                    onClick={() => input.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                        e.preventDefault()
                        void read([...e.dataTransfer.files].filter((f) => f.type.startsWith('image/')))
                    }}
                >
                    <Images size={30} />
                    選擇照片
                </button>
            )}
            {(stage === 'reading' || stage === 'saving') && (
                <p className="flex items-center justify-center gap-3 py-16 text-ink-soft"><Loader2 className="animate-spin" size={20} />{stage === 'reading' ? '正在讀取照片資訊…' : '正在建立紀錄…'}</p>
            )}
            {stage === 'review' && (
                <ul className="divide-y">{rows.map((row) => <GroupRow key={row.id} row={row} onChange={(patch) => update(row.id, patch)} />)}</ul>
            )}
        </Modal>
    )
}

function GroupRow({ row, onChange }: { row: Row; onChange: (patch: Partial<Row>) => void }) {
    const { group } = row
    const [nearby, setNearby] = useState<NearbyPlace[] | null>(group.position ? null : [])
    const [city, setCity] = useState<AtlasLocation[]>([])
    const [searching, setSearching] = useState(!group.position)
    const [query, setQuery] = useState('')
    const { items } = useSuggestions(searching ? query : '')

    const { position } = group
    useEffect(() => {
        if (!position) return
        nearbyPlaces(position).then(setNearby).catch(() => setNearby([]))
        resolveCityAt(position, known()).then(setCity).catch(() => {})
    }, [position])

    // 自己記過的地點排在最前面；Google 上同名的重複資料只留一筆
    const locations = useAtlasStore((s) => s.atlas.locations)
    const mine = position
        ? Object.values(locations).filter((l) => l.type === 'place' && distanceMeters(l, position) < 150).slice(0, 3)
        : []
    const taken = new Set(mine.flatMap((l) => [l.name, l.googlePlaceId]))
    const found = (nearby ?? []).filter((p, i, all) => !taken.has(p.name) && !taken.has(p.googlePlaceId) && all.findIndex((o) => o.name === p.name) === i)

    const cityNode = city[city.length - 1]
    const choices: Choice[] = [
        ...mine.map((l) => ({ key: l.id, label: l.name, resolve: async () => pathOf(known(), l.id) })),
        ...found.slice(0, 5).map((p) => ({ key: p.googlePlaceId, label: p.name, resolve: () => resolveGooglePlace(p.googlePlaceId, known()) })),
        ...(cityNode ? [{ key: cityNode.id, label: `只記在${cityNode.name}`, resolve: async () => city }] : []),
    ]
    const picked = row.choice && !choices.some((c) => c.key === row.choice!.key) ? row.choice : null
    const pick = (choice: Choice) => onChange({ choice: row.choice?.key === choice.key ? null : choice, include: true })
    const pill = (c: Choice) => (
        <button
            key={c.key}
            aria-pressed={row.choice?.key === c.key}
            onClick={() => pick(c)}
            className={cn('max-w-full truncate rounded-lg border px-3 py-1.5 text-[13px] hover:bg-mist touch:min-h-10', row.choice?.key === c.key && 'border-ink bg-ink text-white hover:bg-ink')}
        >
            {c.label}
        </button>
    )

    return (
        <li className={cn('py-4 first:pt-1', !row.include && 'opacity-45')}>
            <div className="flex items-center gap-2">
                <input type="date" aria-label="日期" className="-ml-1 rounded-lg px-1 py-1 text-sm hover:bg-mist touch:h-10" value={row.date} onChange={(e) => onChange({ date: e.target.value })} />
                <span className="text-[13px] text-ink-soft">{group.items.length} 張照片</span>
                <button className="chip ml-auto" onClick={() => onChange({ include: !row.include })}>{row.include ? '略過這組' : '加回來'}</button>
            </div>
            <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
                {group.items.slice(0, 12).map((i) => <img key={i.ref.url} src={i.ref.url} alt="" className="h-16 w-16 shrink-0 rounded-lg bg-mist object-cover" />)}
                {group.items.length > 12 && <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-mist text-sm text-ink-soft">+{group.items.length - 12}</span>}
            </div>
            {row.include && (
                <div className="mt-2.5 space-y-2">
                    {!group.position && <p className="text-[13px] text-ink-soft">這組照片沒有位置資訊，請搜尋是在哪裡拍的。</p>}
                    <div className="flex flex-wrap gap-1.5">
                        {nearby === null && <span className="flex items-center gap-2 py-1.5 text-[13px] text-ink-soft"><Loader2 size={14} className="animate-spin" />尋找附近的店家…</span>}
                        {picked && pill(picked)}
                        {choices.map(pill)}
                        {!searching && <button className="chip" onClick={() => setSearching(true)}><Search size={14} />搜尋其他地點</button>}
                    </div>
                    {searching && !picked && (
                        <div>
                            <div className="relative">
                                <input className="field h-10 pr-10 text-sm" aria-label="搜尋地點" placeholder="店家、景點或城市" value={query} onChange={(e) => setQuery(e.target.value)} />
                                {group.position && <button className="icon-btn absolute right-0 top-0" aria-label="取消搜尋" onClick={() => { setSearching(false); setQuery('') }}><X size={16} /></button>}
                            </div>
                            {items.slice(0, 5).map((s) => (
                                <button
                                    key={s.id}
                                    className="menu-item py-2"
                                    onClick={() => {
                                        pick({ key: s.id, label: s.title, resolve: () => resolveGooglePlace(s.id, known()) })
                                        setQuery('')
                                    }}
                                >
                                    <MapPin size={15} className="shrink-0 text-ink-faint" />
                                    <span className="min-w-0 truncate text-sm">{s.title}<span className="ml-2 text-ink-soft">{s.subtitle}</span></span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </li>
    )
}
