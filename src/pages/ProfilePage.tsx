import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowLeft, Camera, Download, Loader2, LogOut } from 'lucide-react'
import { PhotoBackup } from '@/components/profile/PhotoBackup'
import { RestoreData } from '@/components/profile/RestoreData'
import { getUserLabel, getUsername } from '@/lib/authIdentifier'
import { today } from '@/domain/dates'
import { buildExport } from '@/domain/export'
import { fetchAtlas } from '@/services/atlasRepo'
import { sized, uploadAvatar } from '@/services/photos'
import { saveFile } from '@/services/saveFile'
import { trashPhotos } from '@/services/photoTrash'
import { useAuthStore } from '@/stores/authStore'

export default function ProfilePage() {
    const navigate = useNavigate()
    const { currentUser, logout, updateUserProfile } = useAuthStore()
    const [name, setName] = useState(currentUser?.displayName ?? '')
    const [savedName, setSavedName] = useState(name)
    const [avatar, setAvatar] = useState(currentUser?.photoURL ?? null)
    const [busy, setBusy] = useState<'avatar' | 'name' | 'export' | null>(null)
    const input = useRef<HTMLInputElement>(null)
    if (!currentUser) return null

    const run = async (kind: 'avatar' | 'name', action: () => Promise<void>, done: string) => {
        setBusy(kind)
        try {
            await action()
            toast.success(done)
        } catch {
            toast.error('更新失敗，請稍後再試')
        } finally {
            setBusy(null)
        }
    }

    const changeAvatar = (file?: File) =>
        file &&
        run('avatar', async () => {
            const previous = avatar
            const photoURL = await uploadAvatar(file)
            await updateUserProfile({ photoURL })
            setAvatar(photoURL)
            if (previous) trashPhotos([previous])
        }, '頭像已更新')

    const saveName = (e: React.FormEvent) => {
        e.preventDefault()
        void run('name', async () => {
            await updateUserProfile({ displayName: name.trim() })
            setSavedName(name.trim())
        }, '名稱已更新')
    }

    const save = async (file: File, done: string) => {
        const result = await saveFile(file)
        if (result === 'saved') toast.success(done)
        else if (result === 'needs-tap') {
            toast('檔案準備好了', {
                action: { label: '儲存檔案', onClick: () => void save(file, done).catch(exportFailed) },
                duration: Infinity,
            })
        }
    }

    const exportFailed = (e: unknown) => {
        console.error(e)
        toast.error('匯出失敗，請確認網路後再試一次')
    }

    const exportData = async () => {
        setBusy('export')
        try {
            const data = buildExport(await fetchAtlas(currentUser.uid), new Date())
            const { locations, entries, trips } = data.counts
            const file = new File([JSON.stringify(data, null, 2)], `traveldot-${today()}.json`, { type: 'application/json' })
            await save(file, `已匯出 ${locations} 個地點、${entries} 筆紀錄、${trips} 趟旅程`)
        } catch (e) {
            exportFailed(e)
        } finally {
            setBusy(null)
        }
    }

    const username = getUsername(currentUser.email)
    return (
        <div className="min-h-dvh bg-mist">
            <main className="mx-auto max-w-md px-5 py-6">
                <button className="btn-quiet -ml-3 px-3" onClick={() => navigate('/map')}><ArrowLeft size={17} />回到地圖</button>
                <h1 className="mt-4 text-2xl font-bold">帳號設定</h1>

                <div className="mt-6 rounded-2xl bg-white p-5">
                    <div className="flex items-center gap-4">
                        <button
                            className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-coral-soft text-2xl font-bold text-coral-deep"
                            aria-label="更換頭像"
                            disabled={busy === 'avatar'}
                            onClick={() => input.current?.click()}
                        >
                            {avatar ? <img src={sized(avatar, 160, 160)} alt="" className="h-full w-full object-cover" /> : (getUserLabel(currentUser)[0] ?? '').toUpperCase()}
                            <span className="absolute inset-x-0 bottom-0 flex h-6 items-center justify-center bg-ink/60 text-white">
                                {busy === 'avatar' ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
                            </span>
                        </button>
                        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => void changeAvatar(e.target.files?.[0])} />
                        <div className="min-w-0 text-sm text-ink-soft">
                            <p>{username ? '帳號' : 'Email'}</p>
                            <p className="truncate text-base text-ink">{username ?? currentUser.email}</p>
                        </div>
                    </div>

                    <form onSubmit={saveName} className="mt-5">
                        <label className="block text-sm">
                            顯示名稱
                            <input className="field mt-1.5" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
                        </label>
                        <p className="mt-1.5 text-[13px] text-ink-soft">分享回憶時，朋友會看到這個名稱。</p>
                        {name.trim() !== savedName && <button className="btn-primary mt-3" disabled={busy === 'name'}>儲存名稱</button>}
                    </form>
                </div>

                <div className="mt-4 rounded-2xl bg-white p-5">
                    <h2 className="text-base font-bold">匯出資料</h2>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
                        下載所有地點（含國家與城市）、紀錄和旅程，存成一個 JSON 檔。這個檔案只有照片的網址，照片本身請從下面下載。
                    </p>
                    <button className="btn-line mt-3 h-11 w-full" disabled={busy === 'export'} onClick={() => void exportData()}>
                        {busy === 'export' ? <Loader2 size={17} className="animate-spin" /> : <Download size={17} />}
                        {busy === 'export' ? '匯出中…' : '下載我的資料'}
                    </button>
                    <PhotoBackup uid={currentUser.uid} />
                </div>

                <RestoreData uid={currentUser.uid} />

                <button
                    className="btn-line mt-4 h-11 w-full text-coral-deep"
                    onClick={() => void logout().then(() => navigate('/login'))}
                >
                    <LogOut size={17} />登出
                </button>
            </main>
        </div>
    )
}
