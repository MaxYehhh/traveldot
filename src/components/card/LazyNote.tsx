import { lazy, Suspense, type ComponentProps } from 'react'
import { loadEditor, loadReader } from './preloadNotes'

const Editor = lazy(() => loadEditor().then((m) => ({ default: m.NoteEditor })))
const Reader = lazy(() => loadReader().then((m) => ({ default: m.ReadOnlyNote })))

const placeholder = <div className="min-h-24" aria-hidden />

export const NoteEditor = (props: ComponentProps<typeof Editor>) => <Suspense fallback={placeholder}><Editor {...props} /></Suspense>
export const ReadOnlyNote = (props: ComponentProps<typeof Reader>) => <Suspense fallback={placeholder}><Reader {...props} /></Suspense>
