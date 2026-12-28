// @vitest-environment node
import { exportJWK, generateKeyPair, createLocalJWKSet, SignJWT } from 'jose'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { requireUid } from '../auth'
import { destroyPhotos, isOwnedBy, publicIdOf, signature, signUpload } from '../cloudinary'

beforeEach(() => {
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'demo')
    vi.stubEnv('VITE_CLOUDINARY_CLOUD_NAME', 'cloud')
    vi.stubEnv('CLOUDINARY_API_KEY', 'key')
    vi.stubEnv('CLOUDINARY_API_SECRET', 'secret')
})
afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

const url = (id: string) => `https://res.cloudinary.com/cloud/image/upload/v1/${id}.jpg`

describe('requireUid', () => {
    let keys: ReturnType<typeof createLocalJWKSet>
    let sign: (claims?: { iss?: string; aud?: string; exp?: string }) => Promise<string>

    beforeAll(async () => {
        const pair = await generateKeyPair('RS256')
        keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), alg: 'RS256' }] })
        sign = ({ iss = 'https://securetoken.google.com/demo', aud = 'demo', exp = '1h' } = {}) =>
            new SignJWT({}).setProtectedHeader({ alg: 'RS256' }).setSubject('alice')
                .setIssuer(iss).setAudience(aud).setExpirationTime(exp).sign(pair.privateKey)
    })

    const request = (token?: string) =>
        new Request('http://x', { headers: token ? { authorization: `Bearer ${token}` } : {} })

    it('接受本專案簽發的 token', async () => {
        expect(await requireUid(request(await sign()), keys)).toBe('alice')
    })

    it('拒絕未登入、別的專案、過期與偽造的 token', async () => {
        const bad = [
            undefined,
            'abc',
            await sign({ aud: 'other' }),
            await sign({ iss: 'https://securetoken.google.com/other' }),
            await sign({ exp: '-1h' }),
        ]
        for (const token of bad) await expect(requireUid(request(token), keys)).rejects.toMatchObject({ status: 401 })
    })
})

describe('Cloudinary', () => {
    it('簽名依參數名稱排序', () => {
        // Cloudinary 文件的算法：sha1("public_id=sample&timestamp=1315060510abcd")
        expect(signature({ timestamp: '1315060510', public_id: 'sample' }, 'abcd'))
            .toBe(signature({ public_id: 'sample', timestamp: '1315060510' }, 'abcd'))
    })

    it('上傳位置固定在自己的資料夾，回傳內容不含 secret', () => {
        const { fields } = signUpload('alice', 'avatar')
        expect(fields.public_id).toMatch(/^traveldot\/avatars\/alice\/[0-9a-f]{32}$/)
        expect(JSON.stringify(fields)).not.toContain('secret')
    })

    it('只認得自己帳號的原圖網址', () => {
        expect(publicIdOf(url('traveldot/alice/a'), 'cloud')).toBe('traveldot/alice/a')
        expect(publicIdOf('https://res.cloudinary.com/other/image/upload/v1/a.jpg', 'cloud')).toBeNull()
    })

    it('只有自己資料夾裡的照片算自己的', () => {
        expect(isOwnedBy('traveldot/alice/trip/a', 'alice')).toBe(true)
        expect(isOwnedBy('traveldot/avatars/alice/a', 'alice')).toBe(true)
        expect(isOwnedBy('traveldot/alice2/a', 'alice')).toBe(false)
        expect(isOwnedBy('traveldot/alice/../bob/a', 'alice')).toBe(false)
        expect(isOwnedBy('traveldot/avatars/bob/a', 'alice')).toBe(false)
    })

    it('混入別人的照片時一張都不刪', async () => {
        const fetch = vi.fn()
        vi.stubGlobal('fetch', fetch)
        await expect(destroyPhotos('alice', [url('traveldot/alice/a'), url('traveldot/bob/b')]))
            .rejects.toMatchObject({ status: 403 })
        expect(fetch).not.toHaveBeenCalled()
    })
})
