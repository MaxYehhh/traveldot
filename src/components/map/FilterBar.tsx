import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { CalendarDays, Check, ChevronDown, Luggage, X } from 'lucide-react'
import { yearOf } from '@/domain/dates'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore } from '@/stores/uiStore'
import { cn } from '@/lib/utils'

export function FilterBar() {
    const { trips, entries } = useAtlasStore((s) => s.atlas)
    const { filter, setFilter } = useUiStore()

    const tripList = Object.values(trips).sort((a, b) => (a.startDate < b.startDate ? 1 : -1))
    const years = [...new Set(Object.values(entries).flatMap((e) => yearOf(e.date) ?? []))].sort().reverse()
    if (!tripList.length && years.length < 2) return null

    const pill = 'flex h-9 touch:h-10 items-center gap-1.5 rounded-xl bg-white pl-3 pr-2.5 text-[13px] shadow-float'
    const menu = (label: string, icon: React.ReactNode, value: string | null, options: { id: string; label: string }[], onChange: (id: string | null) => void) => (
        <div className={cn(pill, 'min-w-0', value && 'bg-ink pr-0 text-white')}>
            <DropdownMenu.Root>
                <DropdownMenu.Trigger className="flex h-full min-w-0 items-center gap-1.5" aria-label={`篩選${label}`}>
                    {icon}
                    <span className="truncate">{options.find((o) => o.id === value)?.label ?? label}</span>
                    {!value && <ChevronDown size={14} className="shrink-0 text-ink-faint" />}
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                    <DropdownMenu.Content className="menu max-h-[50vh] overflow-y-auto" align="start" sideOffset={6}>
                        {options.map((o) => (
                            <DropdownMenu.Item key={o.id} className="menu-item" onSelect={() => onChange(o.id)}>
                                <span className="flex-1 truncate">{o.label}</span>
                                {o.id === value && <Check size={16} className="text-coral-deep" />}
                            </DropdownMenu.Item>
                        ))}
                    </DropdownMenu.Content>
                </DropdownMenu.Portal>
            </DropdownMenu.Root>
            {value && <button className="flex h-full w-8 shrink-0 items-center justify-center" aria-label={`清除${label}篩選`} onClick={() => onChange(null)}><X size={14} /></button>}
        </div>
    )

    return (
        <div className="flex gap-2">
            {tripList.length > 0 && menu('旅程', <Luggage size={15} className="shrink-0" />, filter.tripId, tripList.map((t) => ({ id: t.id, label: t.title })), (tripId) => setFilter({ tripId }))}
            {years.length > 1 && menu('年份', <CalendarDays size={15} className="shrink-0" />, filter.year, years.map((y) => ({ id: y, label: `${y} 年` })), (year) => setFilter({ year }))}
        </div>
    )
}
