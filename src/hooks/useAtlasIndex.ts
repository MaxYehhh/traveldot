import { useMemo } from 'react'
import { buildIndex, NO_FILTER } from '@/domain/atlas'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore } from '@/stores/uiStore'

/** filtered：依目前的旅程／年份篩選；false 則包含全部 */
export function useAtlasIndex(filtered = true) {
    const { locations, entries } = useAtlasStore((s) => s.atlas)
    const filter = useUiStore((s) => s.filter)
    const active = filtered ? filter : NO_FILTER
    return useMemo(() => buildIndex({ locations, entries }, active), [locations, entries, active])
}
