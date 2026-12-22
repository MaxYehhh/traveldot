import { useState } from 'react'
import { Check, Copy, Loader2, Share } from 'lucide-react'
import { toast } from 'sonner'
import { sameTarget, selectShared } from '@/domain/share'
import { useUiStore } from '@/stores/uiStore'
import { useAtlasStore } from '@/stores/atlasStore'
import { isPermissionError } from '@/services/shares'
import { Modal } from '../ui/Modal'

export function ShareDialog() {
    const { shareTarget, set } = useUiStore()
    const { atlas, createShare, removeShare } = useAtlasStore()
    const [busy, setBusy] = useState(false)
    const [copied, setCopied] = useState(false)
    if (!shareTarget) return null

    const title =
        shareTarget.scope === 'all'
            ? '我的旅行地圖'
            : shareTarget.scope === 'trip'
              ? atlas.trips[shareTarget.id]?.title ?? ''
              : atlas.locations[shareTarget.id]?.name ?? ''
    const link = Object.values(atlas.shares).find((s) => sameTarget(s.target, shareTarget))
    const url = link ? `${window.location.origin}/s/${link.id}` : ''
    const content = selectShared(atlas, shareTarget)
    const photos = Object.values(content.entries).reduce((n, e) => n + e.photos.length, 0)
    const close = () => set({ shareTarget: null })

    const run = async (action: () => Promise<unknown>) => {
        setBusy(true)
        try {
            await action()
        } catch (e) {
            console.error(e)
            toast.error(isPermissionError(e) ? '分享功能還沒啟用：需要先在 Firebase 發布新的存取規則' : '操作失敗，請稍後再試')
        } finally {
            setBusy(false)
        }
    }
    const copy = async () => {
        await navigator.clipboard.writeText(url)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
    }

    return (
        <Modal
            title={`分享「${title}」`}
            description={
                link
                    ? '拿到連結的人不用註冊就能看，但不能修改。你之後的編輯會自動同步過去。'
                    : '會建立一個公開的唯讀連結。拿到連結的人不用註冊就能看。'
            }
            onClose={close}
        >
            <p className="rounded-xl bg-mist px-4 py-3 text-sm">
                會公開 {Object.keys(content.entries).length} 筆紀錄的文字與日期、{photos} 張照片。其他回憶不會被看到。
            </p>
            {link ? (
                <div className="mt-4 space-y-3">
                    <input className="field text-sm" readOnly aria-label="分享連結" value={url} onFocus={(e) => e.target.select()} />
                    <div className="flex gap-2">
                        <button className="btn-primary flex-1" onClick={() => void copy()}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? '已複製' : '複製連結'}</button>
                        {'share' in navigator && (
                            <button className="btn-line flex-1" onClick={() => void navigator.share({ title, url }).catch(() => {})}><Share size={16} />傳送給朋友</button>
                        )}
                    </div>
                    <button className="btn-quiet w-full text-coral-deep" disabled={busy} onClick={() => void run(() => removeShare(link.id))}>停止分享</button>
                </div>
            ) : (
                <button className="btn-primary mt-4 h-11 w-full" disabled={busy} onClick={() => void run(() => createShare(shareTarget, title))}>
                    {busy && <Loader2 size={16} className="animate-spin" />}建立分享連結
                </button>
            )}
        </Modal>
    )
}
