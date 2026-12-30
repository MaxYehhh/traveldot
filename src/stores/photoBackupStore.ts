import { createStore } from 'zustand/vanilla'
import { today } from '@/domain/dates'
import {
    buildList, buildManifest, LIST_NAME, listPhotos, MANIFEST_NAME, splitParts, type BackupPhoto, type PhotoManifest,
} from '@/domain/photoBackup'
import { createZip } from '@/domain/zip'
import { fetchAtlas } from '@/services/atlasRepo'
import { downloadPhotos } from '@/services/downloadPhotos'
import { saveFile } from '@/services/saveFile'

export interface Pack {
    id: string
    part: PhotoManifest['part']
    photos: BackupPhoto[]
    /**
     * - paused：網路中斷，已下載的照片還留著，可以繼續
     * - ready：檔案準備好了，等使用者點「儲存」（iPhone）
     * - empty：這一包的照片全部下載失敗，沒有檔案可存
     */
    status: 'idle' | 'running' | 'paused' | 'ready' | 'saved' | 'empty'
    /** 目前已經拿到的張數 */
    done: number
}

export interface PhotoBackupState {
    /** null 代表還沒讀取照片清單 */
    packs: Pack[] | null
    total: number
    loading: boolean
    /** 已經存成檔案的照片 */
    saved: Set<BackupPhoto>
    failed: Set<BackupPhoto>
    load: (uid: string) => Promise<void>
    /** 依序下載所有還沒存的包 */
    startAll: () => Promise<void>
    /** 下載單獨一包 */
    start: (id: string) => Promise<void>
    /** 中斷後從缺的照片繼續 */
    resume: () => Promise<void>
    /** 中斷後不等了，先存已經拿到的，缺的列為失敗 */
    saveIncomplete: () => Promise<void>
    /** 再次打開儲存選單 */
    saveReady: () => Promise<void>
    /** 把失敗的照片另外打包 */
    retryFailed: () => Promise<void>
    /** 打開頁面 */
    open: () => void
    /** 離開頁面：停止下載 */
    close: () => void
}

export const fileNameOf = ({ index, total, retry }: PhotoManifest['part']) =>
    `traveldot-photos-${today()}${retry ? '-retry' : ''}${total > 1 ? `-${index}of${total}` : ''}.zip`

/** 目前處理中的那一包。一次只有一包，記憶體才夠用 */
interface Job {
    id: string
    blobs: Map<BackupPhoto, Blob>
    unavailable: Set<BackupPhoto>
    file?: File
}

const makePacks = (photos: BackupPhoto[], retry: boolean): Pack[] =>
    splitParts(photos).map((part, i, all) => ({
        id: crypto.randomUUID(), part: { index: i + 1, total: all.length, retry }, photos: part, status: 'idle', done: 0,
    }))

/** 每次打開帳號設定頁各建立一個，離開頁面就停止並釋放記憶體 */
export const createPhotoBackup = () =>
    createStore<PhotoBackupState>((set, get) => {
        let leaving = new AbortController()
        let job: Job | null = null
        /** 存完目前這包後，接著下載下一包 */
        let continuous = false

        const packOf = (id: string) => get().packs?.find((p) => p.id === id)
        const update = (id: string, patch: Partial<Pack>) =>
            set((s) => ({ packs: s.packs?.map((p) => (p.id === id ? { ...p, ...patch } : p)) ?? null }))

        const finish = (current: Job, pack: Pack, status: 'saved' | 'empty') => {
            const saved = new Set(get().saved)
            const failed = new Set(get().failed)
            for (const photo of pack.photos) {
                if (current.blobs.has(photo)) {
                    saved.add(photo)
                    failed.delete(photo)
                } else if (!saved.has(photo)) failed.add(photo)
            }
            job = null
            set({ saved, failed })
            update(pack.id, { status, done: current.blobs.size })
        }

        /** 回傳這一包是否處理完畢；還在等使用者點「儲存」時是 false */
        const save = async (current: Job, pack: Pack): Promise<boolean> => {
            if (!current.file) {
                const got = pack.photos.filter((p) => current.blobs.has(p))
                const missing = pack.photos.filter((p) => !current.blobs.has(p))
                if (!got.length) {
                    finish(current, pack, 'empty')
                    return true
                }
                const manifest = buildManifest(got, missing, pack.part, new Date())
                const zip = await createZip([
                    { path: MANIFEST_NAME, data: new Blob([JSON.stringify(manifest, null, 2)]), date: today() },
                    { path: LIST_NAME, data: new Blob([buildList(got, missing)]), date: today() },
                    ...got.map((p) => ({ path: p.path, data: current.blobs.get(p)!, date: p.date ?? today() })),
                ])
                current.file = new File([zip], fileNameOf(pack.part), { type: 'application/zip' })
            }
            leaving.signal.throwIfAborted()
            // 分享選單開著時維持處理中，避免又點一次「儲存」而重複執行
            update(pack.id, { status: 'running', done: current.blobs.size })
            if ((await saveFile(current.file)) !== 'saved') {
                update(pack.id, { status: 'ready' })
                return false
            }
            finish(current, pack, 'saved')
            return true
        }

        /** 下載並儲存目前這包，再視需要接著下一包 */
        const run = async (current: Job, incomplete = false) => {
            // 螢幕自動關閉會中斷下載，不支援的瀏覽器就照常進行
            const lock = await navigator.wakeLock?.request('screen').catch(() => null)
            try {
                for (let next: Job | null = current; next; ) {
                    const active: Job = next
                    const pack = packOf(active.id)
                    if (!pack) return
                    job = active
                    if (!active.file) {
                        update(pack.id, { status: 'running', done: active.blobs.size })
                        if (!incomplete) {
                            await downloadPhotos(
                                pack.photos, active.blobs, active.unavailable,
                                () => update(pack.id, { done: active.blobs.size }), leaving.signal,
                            )
                            if (active.blobs.size + active.unavailable.size < pack.photos.length) {
                                return update(pack.id, { status: 'paused' })
                            }
                        }
                    }
                    incomplete = false
                    if (!(await save(active, pack)) || !continuous) return
                    const following = get().packs?.find((p) => p.status === 'idle')
                    next = following ? newJob(following.id) : null
                }
            } catch (e) {
                if (leaving.signal.aborted) return
                // 打包（例如記憶體不足）或存檔失敗時，讓使用者能再試一次
                if (job) update(job.id, { status: job.file ? 'ready' : 'paused' })
                throw e
            } finally {
                await lock?.release().catch(() => {})
            }
        }

        const newJob = (id: string): Job => {
            // 放棄還沒存的另一包，釋放記憶體
            if (job && job.id !== id) update(job.id, { status: 'idle', done: 0 })
            return { id, blobs: new Map(), unavailable: new Set() }
        }

        return {
            packs: null,
            total: 0,
            loading: false,
            saved: new Set(),
            failed: new Set(),
            load: async (uid) => {
                set({ loading: true })
                try {
                    const photos = listPhotos(await fetchAtlas(uid))
                    if (leaving.signal.aborted) return
                    set({ packs: makePacks(photos, false), total: photos.length })
                } finally {
                    set({ loading: false })
                }
            },
            startAll: async () => {
                continuous = true
                const first = get().packs?.find((p) => p.status === 'idle')
                if (first) await run(newJob(first.id))
            },
            start: async (id) => {
                continuous = false
                await run(newJob(id))
            },
            resume: async () => {
                if (job) await run(job)
            },
            saveIncomplete: async () => {
                if (job) await run(job, true)
            },
            saveReady: async () => {
                if (job?.file) await run(job)
            },
            retryFailed: async () => {
                const failed = [...get().failed]
                if (!failed.length) return
                const packs = makePacks(failed, true)
                // 舊的補下載清單由新的取代
                set((s) => ({ packs: [...(s.packs ?? []).filter((p) => !p.part.retry), ...packs] }))
                continuous = true
                await run(newJob(packs[0].id))
            },
            open: () => {
                leaving = new AbortController()
            },
            close: () => leaving.abort(),
        }
    })
