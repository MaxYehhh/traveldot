import type { Atlas, AtlasDoc } from '../../src/domain/types'

/** 直接讀寫 Firebase 模擬器：準備測試資料，以及確認內容真的存到伺服器，而不只是留在瀏覽器快取 */
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1'
const FIRESTORE = 'http://127.0.0.1:8080/v1/projects/demo-traveldot/databases/(default)/documents'
// 模擬器的管理者身分，不受安全規則限制
const ADMIN = { authorization: 'Bearer owner' }

export interface TestUser {
    uid: string
    username: string
    password: string
}

type Value = Record<string, unknown>

function encode(v: unknown): Value {
    if (v === null) return { nullValue: null }
    if (typeof v === 'string') return { stringValue: v }
    if (typeof v === 'boolean') return { booleanValue: v }
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
    if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } }
    return { mapValue: { fields: encodeFields(v as object) } }
}
const encodeFields = (o: object) =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, encode(v)]))

function decode(v: Value): unknown {
    if ('integerValue' in v) return Number(v.integerValue)
    if ('arrayValue' in v) return ((v.arrayValue as { values?: Value[] }).values ?? []).map(decode)
    if ('mapValue' in v) return decodeFields((v.mapValue as { fields?: Record<string, Value> }).fields)
    return Object.values(v)[0]
}
const decodeFields = (fields: Record<string, Value> = {}) =>
    Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decode(v)]))

async function request(url: string, init: RequestInit) {
    const response = await fetch(url, init)
    if (!response.ok) throw new Error(`模擬器回應 ${response.status}：${await response.text()}`)
    return response.json()
}

export async function createUser(): Promise<TestUser> {
    const username = `e2e-${crypto.randomUUID().slice(0, 12)}`
    const password = crypto.randomUUID()
    const { localId } = await request(`${AUTH}/accounts:signUp?key=fake`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: `${username}@traveldot.invalid`, password }),
    })
    return { uid: localId, username, password }
}

const atlasPath = (uid: string) => `users/${uid}/trips/atlas-v2/places`

export async function seed(uid: string, docs: AtlasDoc[]) {
    const root = FIRESTORE.slice(FIRESTORE.indexOf('projects/'))
    await request(`${FIRESTORE}:commit`, {
        method: 'POST',
        headers: ADMIN,
        body: JSON.stringify({
            writes: docs.map((d) => ({ update: { name: `${root}/${atlasPath(uid)}/${d.id}`, fields: encodeFields(d) } })),
        }),
    })
}

/** 以管理者身分直接寫一份文件 */
export const putRaw = (path: string, fields: object) =>
    request(`${FIRESTORE}/${path}`, { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields: encodeFields(fields) }) })

/** 伺服器上目前的資料 */
export async function serverAtlas(uid: string): Promise<Atlas> {
    const { documents = [] } = await request(`${FIRESTORE}/${atlasPath(uid)}?pageSize=300`, { headers: ADMIN })
    const atlas: Atlas = { locations: {}, entries: {}, trips: {}, shares: {} }
    const bucket = { location: 'locations', entry: 'entries', trip: 'trips', share: 'shares' } as const
    for (const d of documents as { fields: Record<string, Value> }[]) {
        const doc = decodeFields(d.fields) as unknown as AtlasDoc
        Object.assign(atlas[bucket[doc.kind]], { [doc.id]: doc })
    }
    return atlas
}

/** 以沒有登入的身分直接呼叫資料庫，回傳 HTTP 狀態碼與內容（受 firestore.rules 限制） */
export async function anonymous(method: 'GET' | 'PATCH' | 'DELETE', path: string) {
    const response = await fetch(`${FIRESTORE}/${path}`, {
        method,
        ...(method === 'PATCH' ? { body: JSON.stringify({ fields: encodeFields({ text: '被改掉了' }) }) } : {}),
    })
    return { status: response.status, body: await response.text() }
}

export const atlasDocPath = (uid: string, id: string) => `${atlasPath(uid)}/${id}`
