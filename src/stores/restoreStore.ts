import { createStore } from 'zustand/vanilla'
import {
    parseBackup, photoKey, planRestore, readPhotoZip, RestoreError, sortPhotos, urlsToCheck,
    type Backup, type PhotoSummary, type RestorePhoto, type RestorePlan,
} from '@/domain/restore'
import { openZip, ZipError, type ZipEntry } from '@/domain/zip'
import { ApiError } from '@/services/api'
import { createMissingDocs, fetchAtlas, replacePhotoUrl } from '@/services/atlasRepo'
import { findGonePhotos } from '@/services/checkPhotos'
import { uploadOriginal } from '@/services/photos'
import { holdPhotos, keepPhotos, releasePhotos, rescuePhotos } from '@/services/photoTrash'
import { markUnsynced, resumeShareSync } from '@/services/shareSync'

export interface RestoreState {
    files: File[]
    /**
     * - preview：檢查完了，等使用者確認；還沒寫入任何東西
     * - paused：網路中斷，再按一次會從缺的地方繼續
     */
    status: 'idle' | 'checking' | 'preview' | 'restoring' | 'paused' | 'done'
    error: string | null
    progress: { label: string; done: number; total: number } | null
    plan: RestorePlan | null
    photos: PhotoSummary
    /** 帳號裡有分享連結，補回的內容會跟著公開 */
    shared: boolean
    uploaded: Set<RestorePhoto>
    /** ZIP 裡的檔案壞了，或雲端不接受 */
    rejected: Set<RestorePhoto>
    addFiles: (files: File[]) => void
    removeFile: (file: File) => void
    /** 讀取檔案並和帳號比對，不寫入 */
    check: (uid: string) => Promise<void>
    /** 寫入；中斷後再呼叫一次會繼續 */
    restore: (uid: string) => Promise<void>
    reset: () => void
    open: () => void
    close: () => void
}

const PARALLEL = 3
const MAX_JSON_BYTES = 100 * 1024 * 1024
const MAX_PHOTO_BYTES = 50 * 1024 * 1024

const nothing = {
    status: 'idle', error: null, progress: null, plan: null, shared: false,
    photos: { kept: [], upload: [], lost: [] }, uploaded: new Set<RestorePhoto>(), rejected: new Set<RestorePhoto>(),
} satisfies Partial<RestoreState>

/** 依內容而不是檔名判斷：手機下載時可能會改掉副檔名 */
async function readFiles(files: File[], cloudName: string) {
    let backup: Backup | null = null
    const zip = new Map<string, ZipEntry>()
    for (const file of files) {
        try {
            if ((await file.slice(0, 2).text()) === 'PK') {
                for (const [key, entry] of await readPhotoZip(await openZip(file))) zip.set(key, entry)
            } else {
                if (backup) throw new RestoreError('資料檔（JSON）一次只能選一個，請移除其中一個。')
                if (file.size > MAX_JSON_BYTES) throw new RestoreError('這個檔案太大，不是 TravelDot 的資料檔。')
                backup = parseBackup(await file.text(), cloudName)
            }
        } catch (e) {
            if (e instanceof RestoreError || e instanceof ZipError) throw new RestoreError(`「${file.name}」：${e.message}`)
            console.error(e)
            throw new RestoreError(`讀不到「${file.name}」，請重新選擇這個檔案。`)
        }
    }
    return { backup: backup ?? { locations: [], entries: [], trips: [] }, zip }
}

/** 每次打開帳號設定頁各建立一個，離開頁面就停止 */
export const createRestore = () =>
    createStore<RestoreState>((set, get) => {
        let leaving = new AbortController()
        let zip = new Map<string, ZipEntry>()
        /** 原本排隊等待刪除的照片：檢查之後可能已經被刪掉，要再確認一次 */
        let rescued: string[] = []

        /** 上傳還沒完成的照片。單張有問題就跳過；連續失敗代表是網路的問題，提早停止 */
        const uploadAll = async (uid: string) => {
            const { signal } = leaving
            const { upload } = get().photos
            const queue = upload.filter((p) => !get().uploaded.has(p) && !get().rejected.has(p))
            const report = () => {
                const done = get().uploaded.size + get().rejected.size
                set({ progress: { label: '上傳照片', done, total: upload.length } })
            }
            const mark = (key: 'uploaded' | 'rejected', p: RestorePhoto) => {
                set({ [key]: new Set(get()[key]).add(p) })
                report()
            }
            report()
            let failuresInRow = 0
            const work = async () => {
                while (failuresInRow < PARALLEL && !signal.aborted) {
                    const p = queue.shift()
                    if (!p) return
                    try {
                        const url = await uploadOriginal(await zip.get(photoKey(p.entryId, p.photo.id))!.read(MAX_PHOTO_BYTES))
                        // 先排進刪除佇列：網址沒寫進紀錄就中斷時，傳上去的檔案之後會自動清掉
                        holdPhotos([url])
                        let used = false
                        try {
                            used = await replacePhotoUrl(uid, p.entryId, p.photo, url)
                        } finally {
                            if (used) keepPhotos([url])
                            else releasePhotos([url])
                        }
                        markUnsynced(uid)
                        failuresInRow = 0
                        mark('uploaded', p)
                    } catch (e) {
                        console.error(e)
                        if (e instanceof ZipError || (e instanceof ApiError && e.status === 400)) mark('rejected', p)
                        else failuresInRow++
                    }
                }
            }
            await Promise.all(Array.from({ length: PARALLEL }, work))
        }

        return {
            files: [],
            ...nothing,
            addFiles: (files) => {
                const same = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified
                set((s) => ({ ...nothing, files: [...s.files, ...files.filter((f) => !s.files.some((o) => same(o, f)))] }))
            },
            removeFile: (file) => set((s) => ({ ...nothing, files: s.files.filter((f) => f !== file) })),
            check: async (uid) => {
                const { signal } = leaving
                set({ ...nothing, status: 'checking' })
                try {
                    const read = await readFiles(get().files, import.meta.env.VITE_CLOUDINARY_CLOUD_NAME)
                    zip = read.zip
                    rescued = []
                    const atlas = await fetchAtlas(uid)
                    const plan = planRestore(atlas, read.backup, new Set(zip.keys()), uid)
                    const urls = urlsToCheck(plan.photos)
                    const report = (done: number) => !signal.aborted && set({ progress: { label: '檢查照片', done, total: urls.length } })
                    const gone = await findGonePhotos(urls, signal, report)
                    set({
                        status: 'preview', progress: null, plan, photos: sortPhotos(plan.photos, gone),
                        shared: Object.keys(atlas.shares).length > 0,
                    })
                } catch (e) {
                    if (signal.aborted) return
                    if (!(e instanceof RestoreError)) console.error(e)
                    set({ ...nothing, error: e instanceof RestoreError ? e.message : '檢查到一半中斷了，請確認網路後再試一次。還沒有匯入任何東西。' })
                }
            },
            restore: async (uid) => {
                const { signal } = leaving
                const { plan } = get()
                if (!plan) return
                set({ status: 'restoring', error: null, progress: null })
                // 螢幕自動關閉會中斷上傳，不支援的瀏覽器就照常進行
                const lock = await navigator.wakeLock?.request('screen').catch(() => null)
                try {
                    // 剛移除的照片可能正要從雲端刪除，補回後不能再被刪掉
                    const queued = await rescuePhotos(get().photos.kept.map((p) => p.photo.url))
                    rescued = [...new Set([...rescued, ...queued])]
                    markUnsynced(uid)
                    await createMissingDocs(uid, [...plan.locations, ...plan.trips, ...plan.entries], signal)
                    markUnsynced(uid)
                    if (rescued.length) {
                        const gone = await findGonePhotos(rescued, signal)
                        rescued = []
                        const { kept, upload, lost } = get().photos
                        const again = sortPhotos(kept, gone)
                        set({ photos: { kept: again.kept, upload: [...upload, ...again.upload], lost: [...lost, ...again.lost] } })
                    }
                    await uploadAll(uid)
                    signal.throwIfAborted()
                    const left = get().photos.upload.length - get().uploaded.size - get().rejected.size
                    if (left) set({ status: 'paused', error: `網路中斷了，還有 ${left} 張照片沒有上傳。文字已經補回。` })
                    else set({ status: 'done' })
                } catch (e) {
                    if (signal.aborted) return
                    console.error(e)
                    set({ status: 'paused', error: '匯入到一半中斷了，請確認網路後繼續。已經補回的內容會保留。' })
                } finally {
                    set({ progress: null })
                    // 更新分享連結；沒完成的話，下次打開地圖會再補
                    void resumeShareSync()
                    await lock?.release().catch(() => {})
                }
            },
            reset: () => {
                zip = new Map()
                set({ files: [], ...nothing })
            },
            open: () => {
                leaving = new AbortController()
            },
            close: () => leaving.abort(),
        }
    })
