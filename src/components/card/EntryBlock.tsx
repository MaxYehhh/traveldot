import { useRef } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { CalendarDays, Check, ImagePlus, Luggage, MoreHorizontal, Plus, Trash2 } from 'lucide-react'
import { hasText, matchTrip } from '@/domain/atlas'
import { formatDate, formatRange } from '@/domain/dates'
import type { Entry } from '@/domain/types'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore } from '@/stores/uiStore'
import { useUploadStore } from '@/stores/uploadStore'
import { NoteEditor } from './NoteEditor'
import { PhotoGrid } from './PhotoGrid'
import { ReadOnlyNote } from './ReadOnlyNote'

interface Props {
    entry: Entry
    placeholder: string
    /** 草稿狀態下，第一次修改前要先把地點與紀錄建立起來 */
    ensureSaved: () => void
    onFocus?: () => void
}

export function EntryBlock({ entry, placeholder, ensureSaved, onFocus }: Props) {
    const { atlas, readOnly, updateEntry, setEntryDate, removeEntry } = useAtlasStore()
    const setUi = useUiStore((s) => s.set)
    const allUploads = useUploadStore((s) => s.uploads)
    const addUploads = useUploadStore((s) => s.add)
    const fileInput = useRef<HTMLInputElement>(null)
    const dateInput = useRef<HTMLInputElement>(null)

    const uploads = allUploads.filter((u) => u.entryId === entry.id)
    const trips = Object.values(atlas.trips).sort((a, b) => (a.startDate < b.startDate ? 1 : -1))
    const trip = entry.tripId ? atlas.trips[entry.tripId] : undefined

    const edit = (patch: Parameters<typeof updateEntry>[1]) => {
        ensureSaved()
        updateEntry(entry.id, patch)
    }
    const addFiles = (files: File[]) => {
        if (!files.length) return
        ensureSaved()
        addUploads(entry.id, files)
    }
    const setDate = (date: string | null) => {
        ensureSaved()
        setEntryDate(entry.id, date)
        setUi({ lastDate: date })
    }
    const setTrip = (tripId: string | null) =>
        edit({ tripId, tripPinned: tripId !== (matchTrip(trips, entry.date)?.id ?? null) })

    const openPhoto = (index: number) => setUi({ lightbox: { entryId: entry.id, index } })

    if (readOnly) {
        return (
            <article className="space-y-3">
                <p className="text-[13px] text-ink-soft">{formatDate(entry.date)}</p>
                <PhotoGrid photos={entry.photos} uploads={[]} editable={false} onReorder={() => {}} onRemove={() => {}} onOpen={openPhoto} />
                {/* 內容由 TipTap 產生；以唯讀編輯器的 schema 重新解析，避免注入 */}
                {hasText(entry.text) && <ReadOnlyNote html={entry.text} />}
            </article>
        )
    }

    return (
        <article
            className="group/entry space-y-3"
            data-entry={entry.id}
            onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
            onDrop={(e) => {
                if (!e.dataTransfer.files.length) return
                e.preventDefault()
                addFiles([...e.dataTransfer.files])
            }}
        >
            <div className="-mx-2.5 flex items-center gap-0.5">
                <div className="relative shrink-0">
                    <button type="button" className="chip whitespace-nowrap" onClick={() => dateInput.current?.showPicker?.()}>
                        <CalendarDays size={15} className="shrink-0" />
                        {formatDate(entry.date)}
                    </button>
                    <input
                        ref={dateInput}
                        type="date"
                        aria-label="日期"
                        value={entry.date ?? ''}
                        onChange={(e) => setDate(e.target.value || null)}
                        className="absolute inset-0 cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full"
                    />
                </div>

                <DropdownMenu.Root>
                    <DropdownMenu.Trigger className="chip min-w-0">
                        <Luggage size={15} className="shrink-0" />
                        <span className="truncate">{trip?.title ?? '選擇旅程'}</span>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Portal>
                        <DropdownMenu.Content className="menu max-h-[50vh] overflow-y-auto" align="start" sideOffset={4}>
                            {trips.map((t) => (
                                <DropdownMenu.Item key={t.id} className="menu-item" onSelect={() => setTrip(t.id)}>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate">{t.title}</span>
                                        <span className="block text-xs text-ink-soft">{formatRange(t.startDate, t.endDate)}</span>
                                    </span>
                                    {t.id === entry.tripId && <Check size={16} className="text-coral-deep" />}
                                </DropdownMenu.Item>
                            ))}
                            {entry.tripId && <DropdownMenu.Item className="menu-item" onSelect={() => setTrip(null)}>不屬於任何旅程</DropdownMenu.Item>}
                            {(trips.length > 0 || entry.tripId) && <DropdownMenu.Separator className="my-1 h-px bg-line" />}
                            <DropdownMenu.Item
                                className="menu-item"
                                onSelect={() => {
                                    ensureSaved()
                                    setUi({ tripEditor: { startDate: entry.date ?? undefined, onSaved: setTrip } })
                                }}
                            >
                                <Plus size={16} />建立新旅程
                            </DropdownMenu.Item>
                        </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                </DropdownMenu.Root>

                <div className="ml-auto flex shrink-0">
                    <button type="button" className="chip" onClick={() => fileInput.current?.click()}>
                        <ImagePlus size={16} />
                        <span>照片</span>
                    </button>
                    <DropdownMenu.Root>
                        <DropdownMenu.Trigger className="chip px-1.5" aria-label="這次紀錄的更多選項"><MoreHorizontal size={16} /></DropdownMenu.Trigger>
                        <DropdownMenu.Portal>
                            <DropdownMenu.Content className="menu" align="end" sideOffset={4}>
                                {entry.date && <DropdownMenu.Item className="menu-item" onSelect={() => setDate(null)}><CalendarDays size={16} />不記得日期</DropdownMenu.Item>}
                                <DropdownMenu.Item className="menu-item text-coral-deep" onSelect={() => removeEntry(entry.id)}><Trash2 size={16} />刪除這次紀錄</DropdownMenu.Item>
                            </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                </div>
            </div>

            <input
                ref={fileInput}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => {
                    addFiles([...(e.target.files ?? [])])
                    e.target.value = ''
                }}
            />

            <PhotoGrid
                photos={entry.photos}
                uploads={uploads}
                editable
                onReorder={(photos) => edit({ photos })}
                onRemove={(id) => edit({ photos: entry.photos.filter((p) => p.id !== id) })}
                onOpen={openPhoto}
            />

            <NoteEditor
                value={entry.text}
                placeholder={placeholder}
                onChange={(text) => edit({ text })}
                onAddPhotos={() => fileInput.current?.click()}
                onPasteFiles={addFiles}
                onFocus={onFocus}
            />
        </article>
    )
}
