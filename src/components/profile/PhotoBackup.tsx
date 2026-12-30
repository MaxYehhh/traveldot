import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useStore } from 'zustand'
import { Check, Download, Images, Loader2, RotateCw } from 'lucide-react'
import { formatDate, formatRange } from '@/domain/dates'
import { estimateBytes, type BackupPhoto } from '@/domain/photoBackup'
import { createPhotoBackup, type Pack } from '@/stores/photoBackupStore'

const sizeLabel = (photos: BackupPhoto[]) => `約 ${Math.max(1, Math.round(estimateBytes(photos) / 1024 / 1024))} MB`

function rangeLabel(photos: BackupPhoto[]): string {
    const dates = photos.flatMap((p) => p.date ?? []).sort()
    return dates.length ? formatRange(dates[0], dates[dates.length - 1]) : '日期不詳'
}

const failedLabel = (p: BackupPhoto) =>
    `${p.place[p.place.length - 1]?.name ?? '地點不明'}・${formatDate(p.date)}・第 ${p.position + 1} 張`

/** 帳號設定頁的「下載照片」：把照片檔案分包成 ZIP 存到裝置 */
export function PhotoBackup({ uid }: { uid: string }) {
    const [store] = useState(createPhotoBackup)
    const { packs, total, loading, saved, failed, ...actions } = useStore(store)

    const { open, close } = actions
    useEffect(() => {
        open()
        return close
    }, [open, close])

    const run = (action: () => Promise<void>) => () =>
        void action().catch((e) => {
            console.error(e)
            toast.error('照片下載失敗，請再試一次')
        })

    const prepare = async () => {
        await actions.load(uid)
        const loaded = store.getState().packs
        // 只有一包時不用再選，直接下載
        if (loaded?.length === 1) await actions.startAll()
    }

    const active = packs?.find((p) => ['running', 'paused', 'ready'].includes(p.status))
    const running = active?.status === 'running'
    const waiting = packs?.filter((p) => p.status === 'idle') ?? []

    return (
        <section aria-label="下載照片" className="mt-5 border-t pt-4">
            <p className="text-[13px] leading-relaxed text-ink-soft">
                把照片檔案存成 ZIP，依旅程分資料夾，附上地點與日期的對照清單。照片是上傳時壓縮過的版本，不是手機裡的原檔。
            </p>

            {!packs && (
                <button className="btn-line mt-3 h-11 w-full" disabled={loading} onClick={run(prepare)}>
                    {loading ? <Loader2 size={17} className="animate-spin" /> : <Images size={17} />}
                    {loading ? '讀取照片清單…' : '下載我的照片'}
                </button>
            )}
            {packs && total === 0 && <p className="mt-3 text-sm">還沒有照片可以下載。</p>}

            {packs && total > 0 && (
                <>
                    <p role="status" className="mt-3 text-sm font-medium">
                        {saved.size === total ? `全部 ${total} 張照片都已下載` : `已下載 ${saved.size}／${total} 張照片`}
                    </p>
                    {running && (
                        <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
                            下載時請停在這一頁。瀏覽器詢問是否下載多個檔案時，請選「允許」。
                        </p>
                    )}
                    {!active && waiting.length > 1 && (
                        <>
                            <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
                                共 {sizeLabel(waiting.flatMap((p) => p.photos))}，建議使用 Wi-Fi。之前存過的不用重新下載，可以只選其中一包。
                            </p>
                            <button className="btn-line mt-3 h-11 w-full" onClick={run(actions.startAll)}>
                                <Download size={17} />依序下載 {waiting.length} 包
                            </button>
                        </>
                    )}

                    <ul className="mt-3 divide-y border-y">
                        {packs.map((pack) => (
                            <PackRow key={pack.id} pack={pack} busy={running} run={run} actions={actions} />
                        ))}
                    </ul>

                    {failed.size > 0 && !running && (
                        <div className="mt-4">
                            <p className="text-sm font-medium text-coral-deep">這 {failed.size} 張照片沒有下載成功</p>
                            <ul className="mt-1.5 max-h-48 overflow-y-auto text-[13px] leading-relaxed text-ink-soft">
                                {[...failed].map((p) => <li key={p.path}>{failedLabel(p)}</li>)}
                            </ul>
                            <button className="btn-line mt-3 h-11 w-full" onClick={run(actions.retryFailed)}>
                                <RotateCw size={17} />重試這 {failed.size} 張
                            </button>
                        </div>
                    )}
                </>
            )}
        </section>
    )
}

type Actions = Pick<ReturnType<ReturnType<typeof createPhotoBackup>['getState']>, 'start' | 'resume' | 'saveIncomplete' | 'saveReady'>

function PackRow({ pack, busy, run, actions }: {
    pack: Pack
    busy: boolean
    run: (action: () => Promise<void>) => () => void
    actions: Actions
}) {
    const { id, part, photos, status, done } = pack
    const count = photos.length
    const name = part.retry ? (part.total > 1 ? `補下載第 ${part.index} 包` : '補下載') : `第 ${part.index} 包`
    const missing = count - done
    return (
        <li aria-label={name} className="py-3">
            <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium">{name}</p>
                    <p className="text-[13px] text-ink-soft">{count} 張・{sizeLabel(photos)}・{rangeLabel(photos)}</p>
                </div>
                {status === 'running' && <Loader2 size={17} className="shrink-0 animate-spin text-ink-soft" />}
                {status === 'ready' && <button className="btn-primary shrink-0" onClick={run(actions.saveReady)}>儲存</button>}
                {(status === 'idle' || status === 'saved' || status === 'empty') && (
                    <button className="btn-line shrink-0" disabled={busy} onClick={run(() => actions.start(id))}>
                        {status === 'idle' ? '下載' : '再下載一次'}
                    </button>
                )}
            </div>
            {status === 'running' && (
                <div className="mt-2">
                    <div className="h-1.5 overflow-hidden rounded-full bg-mist">
                        <div className="h-full rounded-full bg-coral" style={{ width: `${(done / count) * 100}%` }} />
                    </div>
                    <p className="mt-1 text-[13px] text-ink-soft">{done < count ? `下載中 ${done}／${count}` : '正在準備檔案…'}</p>
                </div>
            )}
            {status === 'ready' && <p className="mt-1 text-[13px] text-ink-soft">檔案準備好了，點「儲存」選擇存放位置。</p>}
            {status === 'saved' && (
                <p className="mt-1 flex items-center gap-1 text-[13px] text-ink-soft">
                    <Check size={14} />已下載 {done} 張{missing > 0 && `，${missing} 張失敗`}
                </p>
            )}
            {status === 'empty' && <p className="mt-1 text-[13px] text-coral-deep">照片都下載失敗，沒有產生檔案</p>}
            {status === 'paused' && (
                <div className="mt-2">
                    <p className="text-[13px] text-coral-deep">
                        {missing > 0 ? `下載中斷了，還差 ${missing} 張。` : '打包失敗了。'}
                        {done > 0 && '已下載的照片還在，請不要離開這一頁。'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                        <button className="btn-primary" onClick={run(actions.resume)}>{missing > 0 ? '繼續下載' : '再試一次'}</button>
                        {done > 0 && missing > 0 && (
                            <button className="btn-line" onClick={run(actions.saveIncomplete)}>先儲存已下載的 {done} 張</button>
                        )}
                    </div>
                </div>
            )}
        </li>
    )
}
