import {
    collection,
    doc,
    documentId,
    getDoc,
    getDocFromServer,
    getDocs,
    getDocsFromServer,
    query,
    runTransaction,
    where,
    writeBatch,
} from 'firebase/firestore'
import { splitChunks, type SharePayload } from '@/domain/share'
import { db } from './firebase'

const shareRef = (token: string) => doc(db, 'shares', token)
const partsRef = (token: string) => collection(db, 'shares', token, 'parts')

function shareBatch(token: string, uid: string, payload: SharePayload, exists: boolean) {
    const chunks = splitChunks(JSON.stringify(payload))
    const batch = writeBatch(db)
    const head = { ownerId: uid, parts: chunks.length, updatedAt: Date.now() }
    if (exists) batch.update(shareRef(token), head)
    else batch.set(shareRef(token), head)
    chunks.forEach((text, i) => batch.set(doc(partsRef(token), String(i)), { text }))
    return batch
}

/** 建立一份公開的唯讀內容。token 即為連結，無法被列舉。 */
export const createShare = (token: string, uid: string, payload: SharePayload) => shareBatch(token, uid, payload, false).commit()

/**
 * 刪掉內容變短後多出來的分段；分享頁不會用到，但知道連結的人仍能直接讀取。
 * 要在發布之後執行：離線時發布會排隊等連線，而這裡一定要問伺服器。
 */
async function dropExtraParts(token: string) {
    // 第 0 段一定會用到，不必讀；大部分的分享只有一段，查詢結果是空的
    const rest = await getDocsFromServer(query(partsRef(token), where(documentId(), '>', '0')))
    if (rest.empty) return
    // 用交易確認段數：另一台裝置可能剛發布更長的內容，不能刪到它的分段
    await runTransaction(db, async (tx) => {
        const head = await tx.get(shareRef(token))
        if (!head.exists()) return
        const count = head.data().parts as number
        rest.docs.filter((d) => Number(d.id) >= count).forEach((d) => tx.delete(d.ref))
    })
}

/**
 * 把分享內容換成最新版，並清掉多餘的分段。
 * 只更新還存在的分享：使用者可能剛停止分享（包含在另一台裝置上），晚到的更新會整批被伺服器拒絕，不會讓連結復活。
 */
export async function updateShare(token: string, uid: string, payload: SharePayload) {
    try {
        await shareBatch(token, uid, payload, true).commit()
        await dropExtraParts(token)
    } catch (e) {
        // 已經停止分享就不需要更新，不算失敗
        if ((await getDocFromServer(shareRef(token))).exists()) throw e
    }
}

export async function fetchShare(token: string): Promise<SharePayload | null> {
    const head = await getDoc(shareRef(token))
    if (!head.exists()) return null
    const count = head.data().parts as number
    const parts = await Promise.all(
        Array.from({ length: count }, (_, i) => getDoc(doc(partsRef(token), String(i)))),
    )
    if (parts.some((p) => !p.exists())) return null
    return JSON.parse(parts.map((p) => p.data()!.text as string).join('')) as SharePayload
}

export async function revokeShare(token: string) {
    const parts = await getDocs(partsRef(token))
    const batch = writeBatch(db)
    parts.forEach((p) => batch.delete(p.ref))
    batch.delete(shareRef(token))
    await batch.commit()
}

export const isPermissionError = (e: unknown) => (e as { code?: string })?.code === 'permission-denied'
