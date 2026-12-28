/** 回給前端的錯誤；message 不可包含任何機密 */
export class HttpError extends Error {
    readonly status: number
    constructor(status: number, message: string) {
        super(message)
        this.status = status
    }
}

export function requireEnv(name: string): string {
    const value = process.env[name]
    if (!value) throw new HttpError(500, `伺服器尚未設定 ${name}`)
    return value
}

export async function handle(run: () => Promise<unknown>): Promise<Response> {
    try {
        return Response.json(await run())
    } catch (e) {
        if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status })
        console.error(e)
        return Response.json({ error: '伺服器發生錯誤' }, { status: 500 })
    }
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
    const body: unknown = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') throw new HttpError(400, '請求格式錯誤')
    return body as Record<string, unknown>
}
