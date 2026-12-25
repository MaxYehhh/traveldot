import { collection, deleteDoc, doc, getDocsFromServer, onSnapshot, setDoc, updateDoc, writeBatch, type QuerySnapshot } from 'firebase/firestore'
import { emptyAtlas, type Atlas, type AtlasDoc } from '@/domain/types'
import { db } from './firebase'

// 位置、紀錄、旅程、分享清單都放在同一個集合，一次訂閱就能取得全部。
// 路徑沿用 users/{uid}/trips/{tripId}/places，因為這是目前已發布的安全規則允許的範圍；
// v1 的舊旅程在其他 tripId 底下，不會互相影響。
const root = (uid: string) => collection(db, 'users', uid, 'trips', 'atlas-v2', 'places')

const BATCH_LIMIT = 400

function toAtlas(snapshot: QuerySnapshot): Atlas {
    const atlas = emptyAtlas()
    snapshot.forEach((d) => {
        const data = { ...d.data(), id: d.id } as AtlasDoc
        if (data.kind === 'location') atlas.locations[data.id] = data
        else if (data.kind === 'entry') atlas.entries[data.id] = data
        else if (data.kind === 'trip') atlas.trips[data.id] = data
        else if (data.kind === 'share') atlas.shares[data.id] = data
    })
    return atlas
}

export function subscribeAtlas(uid: string, onData: (atlas: Atlas) => void, onError: (e: Error) => void) {
    return onSnapshot(root(uid), (snapshot) => onData(toAtlas(snapshot)), onError)
}

/** 直接向伺服器讀取全部資料。離線時會失敗，不會拿到可能不完整的本機快取。 */
export const fetchAtlas = async (uid: string) => toAtlas(await getDocsFromServer(root(uid)))

export const newId = () => crypto.randomUUID()

export async function putDocs(uid: string, docs: AtlasDoc[]) {
    if (docs.length === 1) return setDoc(doc(root(uid), docs[0].id), docs[0])
    for (let i = 0; i < docs.length; i += BATCH_LIMIT) {
        const batch = writeBatch(db)
        docs.slice(i, i + BATCH_LIMIT).forEach((d) => batch.set(doc(root(uid), d.id), d))
        await batch.commit()
    }
}

export const patchDoc = (uid: string, id: string, patch: Record<string, unknown>) =>
    updateDoc(doc(root(uid), id), patch)

export async function removeDocs(uid: string, ids: string[]) {
    if (ids.length === 1) return deleteDoc(doc(root(uid), ids[0]))
    for (let i = 0; i < ids.length; i += BATCH_LIMIT) {
        const batch = writeBatch(db)
        ids.slice(i, i + BATCH_LIMIT).forEach((id) => batch.delete(doc(root(uid), id)))
        await batch.commit()
    }
}
