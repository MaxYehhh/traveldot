import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import Placeholder from '@tiptap/extension-placeholder'
import StarterKit from '@tiptap/starter-kit'
import { Bold, Heading2, ImagePlus, Italic, List, ListOrdered, Minus, Strikethrough, TextQuote, type LucideIcon } from 'lucide-react'
import { isMobile, useIsMobile } from '@/hooks/useIsMobile'
import { cn } from '@/lib/utils'

interface Props {
    value: string
    placeholder: string
    autoFocus?: boolean
    onChange: (html: string) => void
    onAddPhotos: () => void
    onPasteFiles: (files: File[]) => void
    onFocus?: () => void
}

interface Block {
    label: string
    keys: string
    icon: LucideIcon
    run: (editor: Editor) => void
}

const BLOCKS: Block[] = [
    { label: '小標題', keys: 'heading h 標題', icon: Heading2, run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run() },
    { label: '項目清單', keys: 'list bullet 清單', icon: List, run: (e) => e.chain().focus().toggleBulletList().run() },
    { label: '編號清單', keys: 'ordered number 編號', icon: ListOrdered, run: (e) => e.chain().focus().toggleOrderedList().run() },
    { label: '引用', keys: 'quote 引用', icon: TextQuote, run: (e) => e.chain().focus().toggleBlockquote().run() },
    { label: '分隔線', keys: 'divider hr 分隔', icon: Minus, run: (e) => e.chain().focus().setHorizontalRule().run() },
]

const PHOTO: Omit<Block, 'run'> = { label: '照片', keys: 'photo image 照片', icon: ImagePlus }

const matches = (query: string) =>
    [PHOTO, ...BLOCKS].filter((b) => (b.label + b.keys).toLowerCase().includes(query.toLowerCase()))

const SAVE_DELAY = 500
const KEEP_CLEAR = { top: 8, right: 0, bottom: 104, left: 0 }

export function NoteEditor({ value, placeholder, autoFocus, onChange, onAddPhotos, onPasteFiles, onFocus }: Props) {
    const mobile = useIsMobile()
    const [focused, setFocused] = useState(false)
    const [slash, setSlash] = useState<{ query: string; active: number } | null>(null)
    const slashRef = useRef(slash)
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
    const pending = useRef<string | null>(null)
    const handlers = useRef({ onChange, onAddPhotos, onPasteFiles })
    useEffect(() => {
        slashRef.current = slash
        handlers.current = { onChange, onAddPhotos, onPasteFiles }
    })


    const flush = () => {
        clearTimeout(timer.current)
        if (pending.current === null) return
        const html = pending.current
        pending.current = null
        handlers.current.onChange(html)
    }

    const pick = (editor: Editor, block: Block | typeof PHOTO) => {
        const { $from } = editor.state.selection
        editor.chain().focus().deleteRange({ from: $from.start(), to: $from.pos }).run()
        setSlash(null)
        if ('run' in block) block.run(editor)
        else handlers.current.onAddPhotos()
    }

    const editor = useEditor({
        extensions: [
            StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false, autolink: true } }),
            Placeholder.configure({ placeholder }),
        ],
        content: value,
        autofocus: autoFocus ? 'end' : false,
        editorProps: {
            // 手機的格式工具列貼在底部，捲動時要留出它的高度，游標那行才不會被擋住
            ...(isMobile() ? { scrollMargin: KEEP_CLEAR, scrollThreshold: KEEP_CLEAR } : {}),
            attributes: { 'aria-label': '紀錄內容' },
            handlePaste: (_view, event) => {
                const files = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
                if (files.length) handlers.current.onPasteFiles(files)
                return files.length > 0
            },
            handleKeyDown: (_view, event) => {
                const menu = slashRef.current
                if (!menu) return false
                const options = matches(menu.query)
                if (event.key === 'Escape') {
                    event.stopPropagation()
                    setSlash(null)
                    return true
                }
                if (!options.length) return false
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    const step = event.key === 'ArrowDown' ? 1 : -1
                    setSlash({ ...menu, active: (menu.active + step + options.length) % options.length })
                    return true
                }
                if (event.key === 'Enter') {
                    pick(editorRef.current!, options[menu.active] ?? options[0])
                    return true
                }
                return false
            },
        },
        onUpdate: ({ editor: e }) => {
            pending.current = e.isEmpty ? '' : e.getHTML()
            clearTimeout(timer.current)
            timer.current = setTimeout(flush, SAVE_DELAY)

            const { $from } = e.state.selection
            const before = $from.parent.textBetween(0, $from.parentOffset)
            const hit = $from.parent.type.name === 'paragraph' && /^[/／](\S{0,10})$/.exec(before)
            setSlash(hit ? { query: hit[1], active: 0 } : null)
        },
        onFocus: () => {
            setFocused(true)
            onFocus?.()
        },
        onBlur: () => {
            setFocused(false)
            setSlash(null)
            flush()
        },
    })
    const editorRef = useRef(editor)
    useEffect(() => {
        editorRef.current = editor
    }, [editor])

    // 關閉卡片、切換分頁或關掉瀏覽器前，把還沒存的內容存起來
    useEffect(() => {
        const save = () => flush()
        window.addEventListener('pagehide', save)
        document.addEventListener('visibilitychange', save)
        return () => {
            window.removeEventListener('pagehide', save)
            document.removeEventListener('visibilitychange', save)
            save()
        }
    }, [])

    // 其他裝置更新了內容，而這裡沒有正在編輯時才套用
    useEffect(() => {
        if (!editor || editor.isDestroyed || editor.isFocused || pending.current !== null) return
        const current = editor.isEmpty ? '' : editor.getHTML()
        if (current !== value) editor.commands.setContent(value, { emitUpdate: false })
    }, [editor, value])

    // 鍵盤彈出後可視範圍變小，把游標捲回看得到的地方
    useEffect(() => {
        const view = window.visualViewport
        if (!mobile || !focused || !editor || !view) return
        const reveal = () => requestAnimationFrame(() => editor.isFocused && editor.commands.scrollIntoView())
        view.addEventListener('resize', reveal)
        return () => view.removeEventListener('resize', reveal)
    }, [mobile, focused, editor])

    const active = useEditorState({
        editor,
        selector: ({ editor: e }) => ({
            bold: e.isActive('bold'),
            italic: e.isActive('italic'),
            strike: e.isActive('strike'),
            heading: e.isActive('heading'),
            bulletList: e.isActive('bulletList'),
            blockquote: e.isActive('blockquote'),
        }),
    })

    const options = slash ? matches(slash.query) : []
    const tool = (label: string, Icon: LucideIcon, on: boolean, run: () => void) => (
        <button
            key={label}
            type="button"
            aria-label={label}
            aria-pressed={on}
            onPointerDown={(e) => e.preventDefault()}
            onClick={run}
            className={cn('icon-btn h-9 w-9 rounded-lg touch:h-10 touch:w-10', on && 'bg-mist text-coral-deep')}
        >
            <Icon size={17} />
        </button>
    )
    const tools = [
        tool('粗體', Bold, active.bold, () => editor.chain().focus().toggleBold().run()),
        tool('斜體', Italic, active.italic, () => editor.chain().focus().toggleItalic().run()),
        tool('刪除線', Strikethrough, active.strike, () => editor.chain().focus().toggleStrike().run()),
        tool('小標題', Heading2, active.heading, () => editor.chain().focus().toggleHeading({ level: 2 }).run()),
        tool('項目清單', List, active.bulletList, () => editor.chain().focus().toggleBulletList().run()),
        tool('引用', TextQuote, active.blockquote, () => editor.chain().focus().toggleBlockquote().run()),
    ]

    return (
        <div className="relative">
            {!mobile && (
                <BubbleMenu editor={editor} className="menu flex min-w-0 gap-0.5">
                    {tools}
                </BubbleMenu>
            )}
            <EditorContent editor={editor} className="note" />
            {slash && options.length > 0 && (
                <div className="menu absolute left-0 top-full mt-1 w-52" role="listbox">
                    {options.map((block, i) => (
                        <button
                            key={block.label}
                            type="button"
                            role="option"
                            aria-selected={i === slash.active}
                            onPointerDown={(e) => e.preventDefault()}
                            onClick={() => pick(editor, block)}
                            className={cn('menu-item py-2', i === slash.active && 'bg-mist')}
                        >
                            <block.icon size={16} className="text-ink-soft" />
                            {block.label}
                        </button>
                    ))}
                </div>
            )}
            {mobile && focused && (
                <div className="sticky -bottom-6 z-10 mt-2 flex w-fit gap-0.5 rounded-xl border bg-white p-0.5 shadow-float">
                    {tool('加照片', ImagePlus, false, onAddPhotos)}
                    {tools}
                </div>
            )}
        </div>
    )
}
