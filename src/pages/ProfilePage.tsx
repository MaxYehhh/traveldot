import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowLeft, Camera, Loader2, LogOut } from 'lucide-react'
import { getUserLabel, getUsername } from '@/lib/authIdentifier'
import { sized, uploadAvatar } from '@/services/photos'
import { useAuthStore } from '@/stores/authStore'

export default function ProfilePage() {
    const navigate = useNavigate()
    const { currentUser, logout, updateUserProfile } = useAuthStore()
    const [name, setName] = useState(currentUser?.displayName ?? '')
    const [savedName, setSavedName] = useState(name)
    const [avatar, setAvatar] = useState(currentUser?.photoURL ?? null)
    const [busy, setBusy] = useState<'avatar' | 'name' | null>(null)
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
            const photoURL = await uploadAvatar(currentUser.uid, file)
            await updateUserProfile({ photoURL })
            setAvatar(photoURL)
        }, '頭像已更新')

    const saveName = (e: React.FormEvent) => {
        e.preventDefault()
        void run('name', async () => {
            await updateUserProfile({ displayName: name.trim() })
            setSavedName(name.trim())
        }, '名稱已更新')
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
