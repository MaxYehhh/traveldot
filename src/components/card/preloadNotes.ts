export const loadEditor = () => import('./NoteEditor')
export const loadReader = () => import('./ReadOnlyNote')

/** 編輯器很大，打開地圖時用不到。等地圖畫好後先在背景下載，打開卡片時就不用等。 */
export const preloadNotes = () => Promise.all([loadEditor(), loadReader()]).catch(() => undefined)
