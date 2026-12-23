export const loadNotes = () =>
    Promise.all([import('./NoteEditor'), import('./ReadOnlyNote')]).then(([a, b]) => ({ ...a, ...b }))

export type Notes = Awaited<ReturnType<typeof loadNotes>>

let loaded: Notes | null = null
export const loadedNotes = () => loaded

/** 編輯器很大，打開地圖時用不到。等地圖畫好後先在背景下載，打開卡片時就不用等。 */
export const preloadNotes = async () => (loaded ??= await loadNotes())
