/**
 * 雲端照片的刪除佇列。照片從紀錄移除後先排進佇列，復原時間過了才真的刪除；
 * 佇列存在 localStorage，中途關掉 App 或離線時，下次打開再補刪。
 */
import { waitForPendingWrites } from 'firebase/firestore'
import { addToTrash, referencedUrls, removeFromTrash, type TrashItem } from '@/domain/photoTrash'
import { selectShared } from '@/domain/share'
import { getUserLabel } from '@/lib/authIdentifier'
import { ApiError, postToApi } from './api'
import { fetchAtlas } from './atlasRepo'
import { auth, db } from './firebase'
import { publishShare } from './shares'

/** 復原提示還開著時的保護時間：避免另一個分頁先把照片刪掉 */
const HOLD_MS = 60_000

/** 這個分頁中復原提示還開著的照片 */
const held = new Set<string>()
let running = false
let again = false
let timer: ReturnType<typeof setTimeout> | undefined

const keyOf = (uid: string) => `traveldot:photo-trash:${uid}`

function read(uid: string): TrashItem[] {
    try {
        return JSON.parse(localStorage.getItem(keyOf(uid)) ?? '[]')
    } catch {
        return []
    }
}

function change(fn: (items: TrashItem[]) => TrashItem[]) {
    const uid = auth.currentUser?.uid
    if (!uid) return
    try {
        localStorage.setItem(keyOf(uid), JSON.stringify(fn(read(uid))))
    } catch (e) {
        console.error(e)
    }
}

/** 照片剛移除、還能復原 */
export function holdPhotos(urls: string[]) {
    urls.forEach((url) => held.add(url))
    change((items) => addToTrash(items, urls, Date.now() + HOLD_MS))
}

/** 使用者按了復原 */
export function keepPhotos(urls: string[]) {
    urls.forEach((url) => held.delete(url))
    change((items) => removeFromTrash(items, urls))
}

/** 復原時間結束（已復原的照片不在佇列裡，不受影響） */
export function releasePhotos(urls: string[]) {
    const released = urls.filter((url) => held.delete(url))
    if (!released.length) return
    change((items) => items.map((i) => (released.includes(i.url) ? { ...i, after: Date.now() } : i)))
    void flushPhotoTrash()
}

/** 不需要復原時間的照片（例如換掉的舊頭像） */
export function trashPhotos(urls: string[]) {
    change((items) => addToTrash(items, urls, Date.now()))
    void flushPhotoTrash()
}

/** 刪掉佇列裡到期的照片；失敗的留著下次再試 */
export async function flushPhotoTrash(): Promise<void> {
    if (running) {
        again = true
        return
    }
    const user = auth.currentUser
    if (!user) return
    running = true
    clearTimeout(timer)
    try {
        const due = () => read(user.uid).filter((i) => !held.has(i.url) && i.after <= Date.now())
        if (due().length) {
            // 一定要以伺服器上的資料判斷：移除還沒同步，或其他紀錄仍在使用的照片都不能刪
            await waitForPendingWrites(db)
            const atlas = await fetchAtlas(user.uid)
            const used = referencedUrls(atlas)
            if (user.photoURL) used.add(user.photoURL)
            change((items) => removeFromTrash(items, due().map((i) => i.url).filter((url) => used.has(url))))

            const targets = due()
            if (targets.length) {
                // 分享連結是公開副本，先換成新版，朋友才不會看到破圖
                const ownerName = getUserLabel(user).split('@')[0]
                await Promise.all(
                    Object.values(atlas.shares).map(({ id, target, title }) =>
                        publishShare(id, user.uid, { title, target, ownerName, atlas: selectShared(atlas, target) }),
                    ),
                )
                for (const { url } of targets) {
                    if (auth.currentUser?.uid !== user.uid) return
                    try {
                        await postToApi('/api/photos/delete', { urls: [url] })
                    } catch (e) {
                        // 403 代表不是自己資料夾裡的檔案，重試也不會成功
                        if (!(e instanceof ApiError && e.status === 403)) throw e
                    }
                    change((items) => removeFromTrash(items, [url]))
                }
            }
        }
    } catch (e) {
        console.error('photo cleanup failed', e)
    } finally {
        running = false
        const rerun = again
        again = false
        const waiting = read(user.uid).filter((i) => i.after > Date.now())
        if (rerun) void flushPhotoTrash()
        else if (waiting.length) {
            timer = setTimeout(() => void flushPhotoTrash(), Math.min(...waiting.map((i) => i.after)) - Date.now())
        }
    }
}

window.addEventListener('online', () => void flushPhotoTrash())
