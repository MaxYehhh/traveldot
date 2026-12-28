import { create } from 'zustand'
import { newId } from '@/services/atlasRepo'
import { uploadPhoto } from '@/services/photos'
import { trashPhotos } from '@/services/photoTrash'
import { useAtlasStore } from './atlasStore'

export interface Upload {
    id: string
    entryId: string
    file: File
    previewUrl: string
    progress: number
    failed: boolean
}

interface UploadState {
    uploads: Upload[]
    add: (entryId: string, files: File[]) => void
    retry: (id: string) => void
    dismiss: (id: string) => void
}

const PARALLEL = 3

export const useUploadStore = create<UploadState>((set, get) => {
    const active = new Set<string>()

    const update = (id: string, patch: Partial<Upload>) =>
        set((s) => ({ uploads: s.uploads.map((u) => (u.id === id ? { ...u, ...patch } : u)) }))

    const finish = (id: string) => {
        const upload = get().uploads.find((u) => u.id === id)
        if (upload) URL.revokeObjectURL(upload.previewUrl)
        set((s) => ({ uploads: s.uploads.filter((u) => u.id !== id) }))
    }

    const pump = () => {
        if (!useAtlasStore.getState().uid) return
        for (const upload of get().uploads) {
            if (active.size >= PARALLEL) return
            if (upload.failed || active.has(upload.id)) continue
            active.add(upload.id)
            uploadPhoto(upload.file, (progress) => update(upload.id, { progress }))
                .then((photo) => {
                    const { atlas, updateEntry } = useAtlasStore.getState()
                    const entry = atlas.entries[upload.entryId]
                    if (entry) updateEntry(entry.id, { photos: [...entry.photos, { id: upload.id, ...photo }] })
                    // 上傳途中紀錄被刪掉了，傳上去的檔案沒有地方用
                    else trashPhotos([photo.url])
                    finish(upload.id)
                })
                .catch(() => update(upload.id, { failed: true }))
                .finally(() => {
                    active.delete(upload.id)
                    pump()
                })
        }
    }

    return {
        uploads: [],
        add: (entryId, files) => {
            const uploads = files
                .filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name))
                .map((file) => ({
                    id: newId(), entryId, file, previewUrl: URL.createObjectURL(file), progress: 0, failed: false,
                }))
            set((s) => ({ uploads: [...s.uploads, ...uploads] }))
            pump()
        },
        retry: (id) => {
            update(id, { failed: false, progress: 0 })
            pump()
        },
        dismiss: finish,
    }
})
