import { collection, doc, getDoc, getDocs, writeBatch } from 'firebase/firestore'
import { splitChunks, type SharePayload } from '@/domain/share'
import { db } from './firebase'

const shareRef = (token: string) => doc(db, 'shares', token)
const partsRef = (token: string) => collection(db, 'shares', token, 'parts')

/** 發布（或更新）一份公開的唯讀內容。token 即為連結，無法被列舉。 */
export async function publishShare(token: string, uid: string, payload: SharePayload) {
    const chunks = splitChunks(JSON.stringify(payload))
    const batch = writeBatch(db)
    batch.set(shareRef(token), { ownerId: uid, parts: chunks.length, updatedAt: Date.now() })
    chunks.forEach((text, i) => batch.set(doc(partsRef(token), String(i)), { text }))
    await batch.commit()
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
