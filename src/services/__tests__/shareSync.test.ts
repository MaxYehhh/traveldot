import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from 'firebase/auth'
import { emptyAtlas, type Atlas } from '@/domain/types'

const user = vi.hoisted(() => ({ uid: 'alice', email: 'a@example.com', displayName: 'A' }))
const calls = vi.hoisted(() => ({ fetch: vi.fn(), update: vi.fn() }))

vi.mock('firebase/firestore', () => ({ waitForPendingWrites: async () => {} }))
vi.mock('../firebase', () => ({ auth: { currentUser: user }, db: {} }))
vi.mock('../atlasRepo', () => ({ fetchAtlas: calls.fetch, newId: () => crypto.randomUUID() }))
vi.mock('../shares', () => ({ updateShare: calls.update }))

const { markUnsynced, publishShares, resumeShareSync, unsyncedEdit } = await import('../shareSync')

const atlas: Atlas = {
    ...emptyAtlas(),
    shares: { s: { id: 's', kind: 'share', target: { scope: 'all' }, title: 't', createdAt: 0 } },
}

describe('shareSync', () => {
    beforeEach(() => {
        localStorage.clear()
        calls.fetch.mockReset().mockResolvedValue(atlas)
        calls.update.mockReset().mockResolvedValue(undefined)
    })

    it('沒有未同步的編輯時，不讀也不寫伺服器', async () => {
        await resumeShareSync()
        expect(calls.fetch).not.toHaveBeenCalled()
        expect(calls.update).not.toHaveBeenCalled()
    })

    it('補同步成功後就不再重複', async () => {
        markUnsynced('alice')
        await resumeShareSync()
        await resumeShareSync()
        expect(calls.update).toHaveBeenCalledTimes(1)
    })

    it('補同步失敗時留到下次', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {})
        calls.update.mockRejectedValueOnce(new Error('offline'))
        markUnsynced('alice')
        await resumeShareSync()
        expect(unsyncedEdit('alice')).not.toBeNull()
        await resumeShareSync()
        expect(unsyncedEdit('alice')).toBeNull()
    })

    it('讀取期間又有新的編輯時，不用舊資料蓋掉分享', async () => {
        calls.fetch.mockImplementationOnce(async () => {
            markUnsynced('alice')
            return atlas
        })
        markUnsynced('alice')
        await resumeShareSync()
        expect(calls.update).not.toHaveBeenCalled()
        expect(unsyncedEdit('alice')).not.toBeNull()
    })

    it('發布期間又有新的編輯時，仍記為未同步', async () => {
        markUnsynced('alice')
        calls.update.mockImplementationOnce(async () => markUnsynced('alice'))
        await publishShares(user as unknown as User, atlas)
        expect(unsyncedEdit('alice')).not.toBeNull()
    })
})
