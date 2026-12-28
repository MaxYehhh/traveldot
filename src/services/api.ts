import { auth } from './firebase'

export class ApiError extends Error {
    readonly status: number
    constructor(status: number, message: string) {
        super(message)
        this.status = status
    }
}

/** 呼叫自家後端（api/），帶上目前登入者的 Firebase ID token */
export async function postToApi<T>(path: string, body: unknown): Promise<T> {
    const token = await auth.currentUser?.getIdToken()
    if (!token) throw new Error('請先登入')
    const response = await fetch(path, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok || !data) throw new ApiError(response.status, data?.error ?? `伺服器沒有回應（${response.status}）`)
    return data as T
}
