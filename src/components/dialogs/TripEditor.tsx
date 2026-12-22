import { useState } from 'react'
import { today } from '@/domain/dates'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore } from '@/stores/uiStore'
import { Modal } from '../ui/Modal'

export function TripEditor() {
    const { tripEditor, set } = useUiStore()
    const { atlas, saveTrip } = useAtlasStore()
    const existing = tripEditor?.id ? atlas.trips[tripEditor.id] : undefined
    const initial = existing?.startDate ?? tripEditor?.startDate ?? today()
    const [title, setTitle] = useState(existing?.title ?? '')
    const [start, setStart] = useState(initial)
    const [end, setEnd] = useState(existing?.endDate ?? initial)
    const close = () => set({ tripEditor: null })
    const valid = title.trim() && start && end && start <= end

    const submit = (e: React.FormEvent) => {
        e.preventDefault()
        if (!valid) return
        const id = saveTrip({ id: existing?.id, title: title.trim(), startDate: start, endDate: end })
        tripEditor?.onSaved?.(id)
        close()
    }

    return (
        <Modal
            title={existing ? '編輯旅程' : '新增旅程'}
            description="這段期間內的紀錄會自動歸到這趟旅程。"
            onClose={close}
            footer={
                <>
                    <button className="btn-quiet" onClick={close}>取消</button>
                    <button className="btn-primary" form="trip-form" type="submit" disabled={!valid}>{existing ? '儲存' : '建立旅程'}</button>
                </>
            }
        >
            <form id="trip-form" onSubmit={submit} className="space-y-4">
                <label className="block text-sm">
                    旅程名稱
                    <input className="field mt-1.5" autoFocus maxLength={60} placeholder="例如：2019 泰北小旅行" value={title} onChange={(e) => setTitle(e.target.value)} />
                </label>
                <div className="grid grid-cols-2 gap-3">
                    <label className="block min-w-0 text-sm">
                        出發
                        <input
                            type="date"
                            className="field mt-1.5"
                            value={start}
                            onChange={(e) => {
                                setStart(e.target.value)
                                if (e.target.value > end) setEnd(e.target.value)
                            }}
                        />
                    </label>
                    <label className="block min-w-0 text-sm">
                        回來
                        <input type="date" className="field mt-1.5" min={start} value={end} onChange={(e) => setEnd(e.target.value)} />
                    </label>
                </div>
            </form>
        </Modal>
    )
}
