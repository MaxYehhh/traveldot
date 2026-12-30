import { collection, doc, getDoc, getDocFromServer, getDocs, writeBatch } from 'firebase/firestore'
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
 * 把分享內容換成最新版。
 * 只更新還存在的分享：使用者可能剛停止分享（包含在另一台裝置上），晚到的更新會整批被伺服器拒絕，不會讓連結復活。
 */
export async function updateShare(token: string, uid: string, payload: SharePayload) {
    try {
        await shareBatch(token, uid, payload, true).commit()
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
