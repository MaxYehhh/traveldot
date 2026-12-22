import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'

export function ReadOnlyNote({ html }: { html: string }) {
    const editor = useEditor({ extensions: [StarterKit], content: html, editable: false }, [html])
    return <EditorContent editor={editor} className="note" />
}
