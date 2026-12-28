import { requireUid } from '../_lib/auth.js'
import { signUpload } from '../_lib/cloudinary.js'
import { handle, HttpError, readJson } from '../_lib/http.js'

export function POST(request: Request) {
    return handle(async () => {
        const uid = await requireUid(request)
        const { kind } = await readJson(request)
        if (kind !== 'photo' && kind !== 'avatar') throw new HttpError(400, '請求格式錯誤')
        return signUpload(uid, kind)
    })
}
