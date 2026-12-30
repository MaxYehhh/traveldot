/**
 * 分享副本的同步狀態。每次編輯先在 localStorage 記一筆「還沒同步」，確定送到伺服器後才清掉；
 * 中途關掉網頁或同步失敗時，同一台裝置下次打開再補。
 */
import type { User } from 'firebase/auth'
import { waitForPendingWrites } from 'firebase/firestore'
import { selectShared } from '@/domain/share'
import type { Atlas } from '@/domain/types'
import { getUserLabel } from '@/lib/authIdentifier'
import { fetchAtlas, newId } from './atlasRepo'
import { auth, db } from './firebase'
import { updateShare } from './shares'

const keyOf = (uid: string) => `traveldot:share-sync:${uid}`

/** 還沒同步的編輯代號；每次編輯都不同，沒有未同步的編輯時為 null */
export function unsyncedEdit(uid: string): string | null {
    try {
        return localStorage.getItem(keyOf(uid))
    } catch {
        return null
    }
}

export function markUnsynced(uid: string) {
    try {
        localStorage.setItem(keyOf(uid), newId())
    } catch (e) {
        console.error(e)
    }
}

/** 同步期間又有新的編輯時代號會不同，要留給下一次同步 */
function markSynced(uid: string, edit: string | null) {
    if (edit && unsyncedEdit(uid) === edit) localStorage.removeItem(keyOf(uid))
}

export const ownerNameOf = (user: User | null) => getUserLabel(user).split('@')[0]

/** 把所有分享連結換成這份資料的內容 */
export async function publishShares(user: User, atlas: Atlas) {
    const edit = unsyncedEdit(user.uid)
    const ownerName = ownerNameOf(user)
    await Promise.all(
        Object.values(atlas.shares).map(({ id, target, title }) =>
            updateShare(id, user.uid, { title, target, ownerName, atlas: selectShared(atlas, target) }),
        ),
    )
    markSynced(user.uid, edit)
}

/** 補上次沒同步完的分享。沒有未同步的編輯時不讀也不寫伺服器。 */
export async function resumeShareSync() {
    const user = auth.currentUser
    const edit = user && unsyncedEdit(user.uid)
    if (!edit) return
    try {
        // 以伺服器的資料為準：剛打開時的本機快取可能比其他裝置的編輯還舊
        await waitForPendingWrites(db)
        const atlas = await fetchAtlas(user.uid)
        // 等待期間又有編輯或已經同步完，這份資料就可能是舊的，不能蓋上去
        if (auth.currentUser?.uid === user.uid && unsyncedEdit(user.uid) === edit) await publishShares(user, atlas)
    } catch (e) {
        console.error('share sync failed', e)
    }
}
