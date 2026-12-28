import { requireUid } from '../_lib/auth.js'
import { destroyPhotos } from '../_lib/cloudinary.js'
import { handle, HttpError, readJson } from '../_lib/http.js'

const MAX_URLS = 20

export function POST(request: Request) {
    return handle(async () => {
        const uid = await requireUid(request)
        const { urls } = await readJson(request)
        if (!Array.isArray(urls) || !urls.length || urls.length > MAX_URLS || urls.some((u) => typeof u !== 'string')) {
            throw new HttpError(400, '請求格式錯誤')
        }
        return destroyPhotos(uid, urls as string[])
    })
}
