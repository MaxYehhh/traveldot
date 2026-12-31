import {
    assertFails,
    assertSucceeds,
    initializeTestEnvironment,
    type RulesTestContext,
    type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
    collection,
    collectionGroup,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    query,
    setDoc,
    setLogLevel,
    updateDoc,
    where,
    writeBatch,
} from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

type Db = ReturnType<RulesTestContext['firestore']>

let env: RulesTestEnvironment
let owner: Db
let other: Db
let anonymous: Db

beforeAll(async () => {
    // 被拒絕是預期的結果，不需要印出警告
    setLogLevel('silent')
    // 模擬器的位址由 firebase emulators:exec 以環境變數提供
    env = await initializeTestEnvironment({
        projectId: 'demo-traveldot',
        firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
    })
    owner = env.authenticatedContext('owner').firestore()
    other = env.authenticatedContext('other').firestore()
    anonymous = env.unauthenticatedContext().firestore()
})
afterAll(() => env?.cleanup())

/** 不受規則限制，用來準備資料 */
const seed = (docs: Record<string, object>) =>
    env.withSecurityRulesDisabled(async (admin) => {
        for (const [path, data] of Object.entries(docs)) await setDoc(doc(admin.firestore(), path), data)
    })

const strangers = [
    ['未登入的人', () => anonymous],
    ['別的帳號', () => other],
] as const

describe('使用者的資料', () => {
    const paths = ['users/owner', 'users/owner/trips/atlas-v2', 'users/owner/trips/atlas-v2/places/entry1']
    const collections = ['users/owner/trips', 'users/owner/trips/atlas-v2/places']

    beforeEach(async () => {
        await env.clearFirestore()
        await seed(Object.fromEntries(paths.map((path) => [path, { text: '原本的內容' }])))
    })

    describe.each(strangers)('%s', (_, db) => {
        it.each(paths)('不能讀、新增、修改、刪除 %s', async (path) => {
            await assertFails(getDoc(doc(db(), path)))
            await assertFails(updateDoc(doc(db(), path), { text: '被改掉了' }))
            await assertFails(deleteDoc(doc(db(), path)))
            // 同一層還不存在的文件。users 這一層換成另一個人的帳號
            const missing = path === 'users/owner' ? 'users/newcomer' : `${path}-new`
            await assertFails(setDoc(doc(db(), missing), { text: '新的' }))
        })

        it.each(collections)('不能列出 %s', async (path) => {
            await assertFails(getDocs(collection(db(), path)))
        })

        it('不能列出所有使用者，也不能跨使用者搜尋', async () => {
            await assertFails(getDocs(collection(db(), 'users')))
            await assertFails(getDocs(collectionGroup(db(), 'trips')))
            await assertFails(getDocs(collectionGroup(db(), 'places')))
        })
    })

    describe('本人', () => {
        it.each(paths)('可以讀、修改、刪除、新增 %s', async (path) => {
            const ref = doc(owner, path)
            expect((await assertSucceeds(getDoc(ref))).data()).toEqual({ text: '原本的內容' })
            await assertSucceeds(updateDoc(ref, { text: '新的內容' }))
            await assertSucceeds(deleteDoc(ref))
            await assertSucceeds(setDoc(ref, { text: '重新建立' }))
        })

        it.each(collections)('可以列出 %s', async (path) => {
            expect((await assertSucceeds(getDocs(collection(owner, path)))).size).toBe(1)
        })
    })
})

describe('分享', () => {
    const SHARE = 'shares/token1'
    const PART = `${SHARE}/parts/0`

    beforeEach(async () => {
        await env.clearFirestore()
        await seed({ [SHARE]: { ownerId: 'owner', parts: 1 }, [PART]: { text: '分享的內容' } })
    })

    it('不用登入，知道連結就能讀', async () => {
        for (const db of [anonymous, other, owner]) {
            await assertSucceeds(getDoc(doc(db, SHARE)))
            expect((await assertSucceeds(getDoc(doc(db, PART)))).data()).toEqual({ text: '分享的內容' })
        }
    })

    it('任何人都不能列舉分享，擁有者也不行', async () => {
        for (const db of [anonymous, other, owner]) {
            await assertFails(getDocs(collection(db, 'shares')))
            await assertFails(getDocs(query(collection(db, 'shares'), where('ownerId', '==', 'owner'))))
            await assertFails(getDocs(collectionGroup(db, 'parts')))
        }
    })

    describe.each(strangers)('%s', (_, db) => {
        it('不能修改、覆蓋、刪除別人的分享', async () => {
            await assertFails(updateDoc(doc(db(), SHARE), { parts: 2 }))
            await assertFails(updateDoc(doc(db(), SHARE), { ownerId: 'other' }))
            await assertFails(setDoc(doc(db(), SHARE), { ownerId: 'other', parts: 1 }))
            await assertFails(deleteDoc(doc(db(), SHARE)))
        })

        it('不能列出、新增、修改、刪除別人的分段', async () => {
            await assertFails(getDocs(collection(db(), `${SHARE}/parts`)))
            await assertFails(setDoc(doc(db(), `${SHARE}/parts/1`), { text: '塞進來的' }))
            await assertFails(updateDoc(doc(db(), PART), { text: '被改掉了' }))
            await assertFails(deleteDoc(doc(db(), PART)))
        })

        it('不能在同一批寫入裡先搶走擁有者身分再改分段', async () => {
            const batch = writeBatch(db())
            batch.set(doc(db(), SHARE), { ownerId: 'other', parts: 1 })
            batch.set(doc(db(), PART), { text: '被改掉了' })
            await assertFails(batch.commit())
        })

        it('不能冒用別人的名義建立分享，也不能替不存在的分享寫分段', async () => {
            await assertFails(setDoc(doc(db(), 'shares/token2'), { ownerId: 'owner', parts: 1 }))
            await assertFails(setDoc(doc(db(), 'shares/token2'), { parts: 1 }))
            await assertFails(setDoc(doc(db(), 'shares/token2/parts/0'), { text: '沒有主人的分段' }))
        })
    })

    it('未登入的人不能建立分享', async () => {
        await assertFails(setDoc(doc(anonymous, 'shares/token2'), { ownerId: 'other', parts: 1 }))
        await assertFails(setDoc(doc(anonymous, 'shares/token2'), { ownerId: null, parts: 1 }))
    })

    it('擁有者不能把分享改成別人的', async () => {
        await assertFails(updateDoc(doc(owner, SHARE), { ownerId: 'other' }))
        await assertFails(setDoc(doc(owner, SHARE), { ownerId: 'other', parts: 1 }))
        await assertFails(setDoc(doc(owner, SHARE), { parts: 1 }))
    })

    it('擁有者可以發布、更新、清掉多餘的分段、停止分享', async () => {
        const publish = writeBatch(owner)
        publish.set(doc(owner, 'shares/token2'), { ownerId: 'owner', parts: 2 })
        publish.set(doc(owner, 'shares/token2/parts/0'), { text: '一' })
        publish.set(doc(owner, 'shares/token2/parts/1'), { text: '二' })
        await assertSucceeds(publish.commit())

        const update = writeBatch(owner)
        update.update(doc(owner, 'shares/token2'), { ownerId: 'owner', parts: 1 })
        update.set(doc(owner, 'shares/token2/parts/0'), { text: '新的' })
        await assertSucceeds(update.commit())
        await assertSucceeds(deleteDoc(doc(owner, 'shares/token2/parts/1')))

        const parts = await assertSucceeds(getDocs(collection(owner, 'shares/token2/parts')))
        expect(parts.docs.map((d) => d.id)).toEqual(['0'])
        const revoke = writeBatch(owner)
        parts.forEach((p) => revoke.delete(p.ref))
        revoke.delete(doc(owner, 'shares/token2'))
        await assertSucceeds(revoke.commit())
    })
})

describe('規則沒有列出的路徑', () => {
    const paths = [
        'settings/global',
        'users/owner/private/note',
        'users/owner/trips/atlas-v2/photos/photo1',
        'users/owner/trips/atlas-v2/places/entry1/history/1',
        'shares/token1/comments/1',
        'shares/token1/parts/0/extra/1',
    ]

    beforeEach(async () => {
        await env.clearFirestore()
        await seed({
            'shares/token1': { ownerId: 'owner', parts: 1 },
            ...Object.fromEntries(paths.map((path) => [path, { ownerId: 'owner' }])),
        })
    })

    // 連擁有者都不行，其他人更不行
    it.each(paths)('任何人都不能使用 %s', async (path) => {
        for (const db of [anonymous, other, owner]) {
            const ref = doc(db, path)
            await assertFails(getDoc(ref))
            await assertFails(getDocs(collection(db, path.slice(0, path.lastIndexOf('/')))))
            await assertFails(updateDoc(ref, { text: '被改掉了' }))
            await assertFails(deleteDoc(ref))
            await assertFails(setDoc(doc(db, `${path}-new`), { ownerId: 'owner' }))
        }
    })
})
