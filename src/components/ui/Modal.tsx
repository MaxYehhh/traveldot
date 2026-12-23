import type { ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Props {
    title: string
    description?: string
    onClose: () => void
    children: ReactNode
    footer?: ReactNode
    wide?: boolean
}

/** 電腦置中、手機貼齊底部 */
export function Modal({ title, description, onClose, children, footer, wide }: Props) {
    return (
        <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/35" />
                <Dialog.Content
                    {...(description ? {} : { 'aria-describedby': undefined })}
                    className={cn(
                        'fixed z-50 flex animate-rise flex-col bg-white shadow-panel focus:outline-none',
                        'inset-x-0 bottom-[var(--kb)] max-h-[calc(92dvh-var(--kb))] rounded-t-2xl',
                        'md:inset-0 md:m-auto md:h-fit md:max-h-[86vh] md:rounded-2xl',
                        wide ? 'md:max-w-2xl' : 'md:max-w-md',
                    )}
                >
                    <div className="flex items-start gap-3 px-5 pb-3 pt-4">
                        <div className="min-w-0 flex-1 pt-1.5">
                            <Dialog.Title className="text-lg font-bold">{title}</Dialog.Title>
                            {description && <Dialog.Description className="mt-1 text-sm leading-relaxed text-ink-soft">{description}</Dialog.Description>}
                        </div>
                        <Dialog.Close className="icon-btn -mr-2" aria-label="關閉"><X size={19} /></Dialog.Close>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
                    {footer && <div className="flex justify-end gap-2 border-t px-5 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
