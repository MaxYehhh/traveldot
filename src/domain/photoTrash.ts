import type { Atlas, AtlasDoc } from './types'

/** 等待刪除雲端檔案的照片；after 之前不刪（可能還在復原時間內） */
export interface TrashItem {
    url: string
    after: number
}

export const photoUrlsOf = (docs: AtlasDoc[]) =>
    docs.flatMap((d) => (d.kind === 'entry' ? d.photos.map((p) => p.url) : []))

/** 仍被任何紀錄使用的照片網址 */
export const referencedUrls = (atlas: Pick<Atlas, 'entries'>) => new Set(photoUrlsOf(Object.values(atlas.entries)))

export const addToTrash = (items: TrashItem[], urls: string[], after: number): TrashItem[] => [
    ...items.filter((i) => !urls.includes(i.url)),
    ...urls.map((url) => ({ url, after })),
]

export const removeFromTrash = (items: TrashItem[], urls: Iterable<string>) => {
    const drop = new Set(urls)
    return items.filter((i) => !drop.has(i.url))
}
