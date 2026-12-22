import { create } from 'zustand'
import { NO_FILTER, type Filter } from '@/domain/atlas'
import type { AtlasLocation, Entry, ShareTarget } from '@/domain/types'

/** 尚未存檔的新地點。開始打字、加照片或按下「記下這裡」時才真正建立。 */
export interface Draft {
    chain: AtlasLocation[]
    entry: Entry
}

export type SheetSnap = 'peek' | 'half' | 'full'

interface UiState {
    filter: Filter
    draft: Draft | null
    libraryOpen: boolean
    cardWide: boolean
    sheet: SheetSnap
    shareTarget: ShareTarget | null
    importOpen: boolean
    tripEditor: { id?: string; startDate?: string; onSaved?: (id: string) => void } | null
    lightbox: { entryId: string; index: number } | null
    /** 補記舊旅程時，沿用上一次手動指定的日期，不必每筆重設 */
    lastDate: string | null
}

interface UiActions {
    set: (patch: Partial<UiState>) => void
    setFilter: (patch: Partial<Filter>) => void
    clearFilter: () => void
}

export const useUiStore = create<UiState & UiActions>((set) => ({
    filter: NO_FILTER,
    draft: null,
    libraryOpen: false,
    cardWide: false,
    sheet: 'half',
    shareTarget: null,
    importOpen: false,
    tripEditor: null,
    lightbox: null,
    lastDate: null,

    set,
    setFilter: (patch) => set((s) => ({ filter: { ...s.filter, ...patch } })),
    clearFilter: () => set({ filter: NO_FILTER }),
}))
