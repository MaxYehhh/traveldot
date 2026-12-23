import { DndContext, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { RotateCw, X } from 'lucide-react'
import type { Photo } from '@/domain/types'
import { sized } from '@/services/photos'
import { useUploadStore, type Upload } from '@/stores/uploadStore'
import { cn } from '@/lib/utils'

interface Props {
    photos: Photo[]
    uploads: Upload[]
    editable: boolean
    onReorder: (photos: Photo[]) => void
    onRemove: (id: string) => void
    onOpen: (index: number) => void
}

/** 第一張是主照片（也是地圖上的標記），放大顯示 */
const spanOf = (index: number, total: number) =>
    total === 1 ? 'col-span-6 aspect-[4/3]' : total === 2 ? 'col-span-3 aspect-square' : index === 0 ? 'col-span-6 aspect-[3/2]' : 'col-span-2 aspect-square'

export function PhotoGrid({ photos, uploads, editable, onReorder, onRemove, onOpen }: Props) {
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    )
    const total = photos.length + uploads.length
    if (!total) return null

    const onDragEnd = ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id) return
        const from = photos.findIndex((p) => p.id === active.id)
        const to = photos.findIndex((p) => p.id === over.id)
        onReorder(arrayMove(photos, from, to))
    }

    return (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={photos.map((p) => p.id)} strategy={rectSortingStrategy} disabled={!editable}>
                <div className="grid grid-cols-6 gap-1.5">
                    {photos.map((photo, i) => (
                        <Tile
                            key={photo.id}
                            photo={photo}
                            className={spanOf(i, total)}
                            large={i === 0 || total <= 2}
                            editable={editable}
                            onOpen={() => onOpen(i)}
                            onRemove={() => onRemove(photo.id)}
                        />
                    ))}
                    {uploads.map((u, i) => (
                        <UploadTile key={u.id} upload={u} className={spanOf(photos.length + i, total)} />
                    ))}
                </div>
            </SortableContext>
        </DndContext>
    )
}

function Tile({ photo, className, large, editable, onOpen, onRemove }: {
    photo: Photo
    className: string
    large: boolean
    editable: boolean
    onOpen: () => void
    onRemove: () => void
}) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: photo.id })
    return (
        <div
            ref={setNodeRef}
            style={{ transform: CSS.Translate.toString(transform), transition }}
            className={cn('group relative overflow-hidden rounded-lg bg-mist', className, isDragging && 'z-10 opacity-80 shadow-panel')}
        >
            <button
                type="button"
                aria-label="放大照片"
                className="block h-full w-full [-webkit-touch-callout:none]"
                {...(editable ? { ...attributes, ...listeners } : {})}
                onClick={onOpen}
            >
                <img src={sized(photo.url, large ? 960 : 360)} alt="" draggable={false} loading="lazy" className="h-full w-full object-cover" />
            </button>
            {/* 觸控裝置改在放大後刪除，避免誤觸 */}
            {editable && (
                <button
                    type="button"
                    aria-label="移除照片"
                    onClick={onRemove}
                    className="absolute right-1.5 top-1.5 hidden h-7 w-7 items-center justify-center rounded-lg bg-ink/70 text-white focus-visible:flex group-hover:flex touch:!hidden"
                >
                    <X size={15} />
                </button>
            )}
        </div>
    )
}

function UploadTile({ upload, className }: { upload: Upload; className: string }) {
    const { retry, dismiss } = useUploadStore()
    return (
        <div className={cn('relative overflow-hidden rounded-lg bg-mist', className)}>
            <img src={upload.previewUrl} alt="" className="h-full w-full object-cover opacity-50" />
            {upload.failed ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-white/75 p-1 text-xs">
                    上傳失敗
                    <div className="flex gap-1">
                        <button type="button" aria-label="重試上傳" className="icon-btn h-8 w-8 bg-white" onClick={() => retry(upload.id)}><RotateCw size={14} /></button>
                        <button type="button" aria-label="取消上傳" className="icon-btn h-8 w-8 bg-white" onClick={() => dismiss(upload.id)}><X size={14} /></button>
                    </div>
                </div>
            ) : (
                <div className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-white/80" role="progressbar" aria-label="上傳中">
                    <div className="h-full bg-coral transition-[width]" style={{ width: `${Math.max(6, upload.progress * 100)}%` }} />
                </div>
            )}
        </div>
    )
}
