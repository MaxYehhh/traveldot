import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from 'zustand'
import { Check, FileUp, Loader2, X } from 'lucide-react'
import { formatDate } from '@/domain/dates'
import type { RestorePhoto } from '@/domain/restore'
import { createRestore } from '@/stores/restoreStore'

const photoLabel = (p: RestorePhoto) => `${p.placeName}・${formatDate(p.date)}・第 ${p.position + 1} 張`

const Hint = ({ children }: { children: ReactNode }) => <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{children}</p>

function PhotoList({ title, photos, children }: { title: string; photos: RestorePhoto[]; children?: ReactNode }) {
    if (!photos.length) return null
    return (
        <div className="mt-4">
            <p className="text-sm font-medium text-coral-deep">{title}</p>
            <ul className="mt-1.5 max-h-48 overflow-y-auto text-[13px] leading-relaxed text-ink-soft">
                {photos.map((p) => <li key={`${p.entryId}/${p.position}`}>{photoLabel(p)}</li>)}
            </ul>
            {children}
        </div>
    )
}

/** 帳號設定頁的「匯入還原」：用匯出的 JSON 與照片 ZIP 補回缺少的內容 */
export function RestoreData({ uid }: { uid: string }) {
    const [store] = useState(createRestore)
    const { files, status, error, progress, plan, photos, shared, rejected, ...actions } = useStore(store)
    const input = useRef<HTMLInputElement>(null)

    const { open, close } = actions
    useEffect(() => {
        open()
        return close
    }, [open, close])

    const restoring = status === 'restoring'
    useEffect(() => {
        if (!restoring) return
        const warn = (e: BeforeUnloadEvent) => e.preventDefault()
        window.addEventListener('beforeunload', warn)
        return () => window.removeEventListener('beforeunload', warn)
    }, [restoring])

    const busy = status === 'checking' || restoring
    const started = restoring || status === 'paused' || status === 'done'
    const repairs = photos.upload.filter((p) => !p.isNew).length
    const newPhotos = photos.kept.length + photos.upload.length - repairs
    const docs = plan ? plan.locations.length + plan.entries.length + plan.trips.length : 0
    const empty = docs + photos.upload.length === 0
    const borrowed = photos.kept.filter((p) => p.borrowed).length

    return (
        <section aria-label="匯入還原" className="mt-4 rounded-2xl bg-white p-5">
            <h2 className="text-base font-bold">匯入還原</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
                用之前下載的檔案補回不見的內容，現有的內容不會被覆蓋或刪除。請選擇資料檔（JSON），照片的 ZIP 可以一起選，也可以分次加入。
            </p>

            <input
                ref={input}
                type="file"
                multiple
                hidden
                aria-label="選擇備份檔案"
                accept=".json,.zip,application/json,application/zip,application/x-zip-compressed,application/octet-stream,text/plain"
                onChange={(e) => {
                    const chosen = [...(e.target.files ?? [])]
                    // 清空後，移除的檔案才能再選一次
                    e.target.value = ''
                    if (chosen.length) actions.addFiles(chosen)
                }}
            />

            {!started && (
                <>
                    {files.length > 0 && (
                        <ul className="mt-3 divide-y border-y">
                            {files.map((file) => (
                                <li key={`${file.name}/${file.size}/${file.lastModified}`} className="flex items-center gap-2 text-sm">
                                    <span className="min-w-0 flex-1 truncate">{file.name}</span>
                                    <button className="icon-btn -mr-2" aria-label={`移除 ${file.name}`} disabled={busy} onClick={() => actions.removeFile(file)}>
                                        <X size={16} />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    <button className="btn-line mt-3 h-11 w-full" disabled={busy} onClick={() => input.current?.click()}>
                        <FileUp size={17} />{files.length ? '再加入檔案' : '選擇備份檔案'}
                    </button>
                </>
            )}
            {status === 'idle' && files.length > 0 && (
                <button className="btn-primary mt-2 h-11 w-full" onClick={() => void actions.check(uid)}>檢查可以補回的內容</button>
            )}

            {busy && (
                <div role="status" className="mt-3">
                    <p className="flex items-center gap-2 text-sm">
                        <Loader2 size={17} className="shrink-0 animate-spin text-ink-soft" />
                        {progress ? `${progress.label} ${progress.done}／${progress.total}` : restoring ? '正在補回…' : '正在讀取檔案…'}
                    </p>
                    {progress && progress.total > 0 && (
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-mist">
                            <div className="h-full rounded-full bg-coral" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
                        </div>
                    )}
                    {restoring && <Hint>完成前請停在這一頁。</Hint>}
                </div>
            )}

            {error && <p role="alert" className="mt-3 text-sm leading-relaxed text-coral-deep">{error}</p>}

            {plan && status !== 'checking' && (
                <>
                    {empty ? (
                        <p role="status" className="mt-4 text-sm font-medium">沒有需要補回的內容。</p>
                    ) : (
                        <div className="mt-4 text-sm leading-relaxed">
                            {status === 'done' ? (
                                <p role="status" className="flex items-center gap-1.5 font-medium"><Check size={16} />已經補回</p>
                            ) : (
                                <p className="font-medium">{status === 'preview' ? '確認後會補回' : '這次要補回'}</p>
                            )}
                            <ul className="mt-1 list-disc pl-5">
                                {docs > 0 && <li>{plan.locations.length} 個地點（含國家與城市）</li>}
                                {docs > 0 && <li>{plan.entries.length} 筆紀錄</li>}
                                {docs > 0 && <li>{plan.trips.length} 趟旅程</li>}
                                {docs > 0 && (
                                    <li>
                                        {newPhotos} 張照片
                                        {photos.upload.length > repairs && `，其中 ${photos.upload.length - repairs} 張從 ZIP 重新上傳`}
                                    </li>
                                )}
                                {repairs > 0 && <li>修復現有紀錄裡的 {repairs} 張照片</li>}
                            </ul>
                        </div>
                    )}
                    <PhotoList title={`這 ${photos.lost.length} 張照片救不回來`} photos={photos.lost}>
                        <Hint>雲端和選擇的 ZIP 裡都沒有這些照片，文字仍會補回。之後找到有這些照片的 ZIP，再匯入一次就能補上。</Hint>
                    </PhotoList>
                    <PhotoList title={`這 ${rejected.size} 張照片沒有上傳成功`} photos={[...rejected]}>
                        <Hint>ZIP 裡的檔案可能已經損壞，請換一份 ZIP 再匯入一次。</Hint>
                    </PhotoList>
                    {borrowed > 0 && (
                        <Hint>有 {borrowed} 張照片存放在另一個帳號，那個帳號刪除照片後就會看不到。一起選擇照片的 ZIP，就能存到這個帳號。</Hint>
                    )}
                    {plan.homeless > 0 && <Hint>有 {plan.homeless} 筆紀錄在檔案裡找不到所屬的地點，無法補回。</Hint>}
                    {plan.unmatched > 0 && <Hint>ZIP 裡有 {plan.unmatched} 張照片找不到對應的紀錄。要補回紀錄，請一起選擇資料檔（JSON）。</Hint>}
                    {shared && !empty && <Hint>你有分享連結，屬於分享範圍的內容補回後，拿到連結的人也看得到。</Hint>}
                </>
            )}

            {status === 'preview' && !empty && (
                <div className="mt-4 flex gap-2">
                    <button className="btn-primary h-11 flex-1" onClick={() => void actions.restore(uid)}>確認補回</button>
                    <button className="btn-line h-11" onClick={actions.reset}>取消</button>
                </div>
            )}
            {status === 'paused' && (
                <button className="btn-primary mt-4 h-11 w-full" onClick={() => void actions.restore(uid)}>繼續</button>
            )}
            {(status === 'done' || (status === 'preview' && empty)) && (
                <button className="btn-line mt-4 h-11 w-full" onClick={actions.reset}>完成</button>
            )}
        </section>
    )
}
