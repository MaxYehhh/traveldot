import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { HttpError, requireEnv } from './http.js'

const GOOGLE_KEYS = createRemoteJWKSet(
    new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
)

/**
 * 驗證 Firebase ID token 並取回 uid。只需要公開金鑰與專案 ID，不需要服務帳戶金鑰。
 * keys 只有測試時會替換。
 */
export async function requireUid(request: Request, keys: JWTVerifyGetKey = GOOGLE_KEYS): Promise<string> {
    const projectId = requireEnv('VITE_FIREBASE_PROJECT_ID')
    const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
    if (!token) throw new HttpError(401, '請先登入')
    try {
        const { payload } = await jwtVerify(token, keys, {
            algorithms: ['RS256'],
            issuer: `https://securetoken.google.com/${projectId}`,
            audience: projectId,
            requiredClaims: ['exp', 'sub'],
        })
        // uid 會拿來組資料夾路徑，不接受含斜線的值
        if (!payload.sub || payload.sub.includes('/')) throw new Error('invalid sub')
        return payload.sub
    } catch {
        throw new HttpError(401, '登入已失效，請重新登入')
    }
}
