import { sized } from '@/services/photos'
import { cn } from '@/lib/utils'

const centered = 'absolute -translate-x-1/2 -translate-y-1/2'

export function Dot({ selected }: { selected?: boolean }) {
    return (
        <div className={cn(centered, 'p-2')}>
            <div className={cn('h-3 w-3 rounded-full border-2 border-white bg-coral shadow-float', selected && 'h-4 w-4')} />
        </div>
    )
}

export function CountryPin({ name, count, selected }: { name: string; count: number; selected: boolean }) {
    return (
        <div className={cn(centered, 'whitespace-nowrap rounded-full bg-white px-3 py-1 text-[13px] font-medium shadow-float', selected && 'bg-ink text-white')}>
            {name}
            {count > 0 && <span className={cn('ml-1.5 tabular-nums text-coral-deep', selected && 'text-white')}>{count}</span>}
        </div>
    )
}

const Label = ({ children }: { children: string }) => (
    <span className="absolute left-1/2 top-full mt-0.5 max-w-[140px] -translate-x-1/2 truncate whitespace-nowrap text-[13px] font-medium text-ink [text-shadow:0_0_3px_#fff,0_0_3px_#fff,0_0_3px_#fff,0_0_3px_#fff]">
        {children}
    </span>
)

export function CityPin({ name, cover, selected }: { name: string; cover?: string; selected: boolean }) {
    return (
        <div className={centered}>
            {cover ? (
                <img
                    src={sized(cover, 112, 112)}
                    alt=""
                    draggable={false}
                    className={cn('h-12 w-12 max-w-none rounded-full border-[3px] border-white bg-mist object-cover shadow-float', selected && 'border-coral')}
                />
            ) : (
                <div className={cn('mx-auto h-4 w-4 rounded-full border-[3px] border-white bg-coral shadow-float', selected && 'h-5 w-5')} />
            )}
            <Label>{name}</Label>
        </div>
    )
}

export function PlacePin({ name, cover, selected, showLabel }: { name: string; cover?: string; selected: boolean; showLabel: boolean }) {
    return (
        <div className="absolute origin-bottom -translate-x-1/2 -translate-y-full pb-[7px]">
            <div className={cn('relative rounded-[14px] bg-white p-[3px] shadow-float', selected && 'bg-coral')}>
                {cover ? (
                    <img src={sized(cover, 112, 112)} alt="" draggable={false} className="h-12 w-12 max-w-none rounded-[11px] bg-mist object-cover" />
                ) : (
                    <div className="flex h-7 w-7 items-center justify-center rounded-[11px] bg-coral">
                        <div className="h-2 w-2 rounded-full bg-white" />
                    </div>
                )}
                <div className={cn('absolute -bottom-[5px] left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 rounded-[2px] bg-white', selected && 'bg-coral', '-z-10')} />
            </div>
            {showLabel && <Label>{name}</Label>}
        </div>
    )
}
