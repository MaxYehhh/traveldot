import { useEffect, useState, type ComponentProps } from 'react'
import { loadedNotes, preloadNotes, type Notes } from './preloadNotes'

// 不用 React.lazy：Suspense 會延後把畫面放上去，TipTap 編輯器在那段空檔會自行銷毀，打開卡片就會當掉
function useNotes() {
    const [notes, setNotes] = useState<Notes | null>(loadedNotes)
    useEffect(() => {
        if (!notes) preloadNotes().then(setNotes).catch(console.error)
    }, [notes])
    return notes
}

const placeholder = <div className="min-h-24" aria-hidden />

export function NoteEditor(props: ComponentProps<Notes['NoteEditor']>) {
    const notes = useNotes()
    return notes ? <notes.NoteEditor {...props} /> : placeholder
}

export function ReadOnlyNote(props: ComponentProps<Notes['ReadOnlyNote']>) {
    const notes = useNotes()
    return notes ? <notes.ReadOnlyNote {...props} /> : placeholder
}
