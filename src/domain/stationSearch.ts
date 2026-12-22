const SUFFIX = /(火車站|火车站|捷運站|地鐵站|車站|车站|站|駅)$/
// 以「站」結尾但不是車站的地方
const NOT_STATION = /(加油|充電|休息|服務)站$/

/** 從「旭川站」「JR 旭川車站」取出站名「旭川」；看起來不是在找車站時回傳 null */
export function stationKeyword(input: string): string | null {
    const text = input.trim()
    if (!SUFFIX.test(text) || NOT_STATION.test(text)) return null
    return text.replace(SUFFIX, '').replace(/^JR\s*/i, '').trim() || null
}

interface Item {
    id: string
    title: string
    types: string[]
}

const LIMIT = 2

/**
 * 把車站排到搜尋結果最前面。
 * @param items 一般搜尋結果
 * @param stations 限定車站類型的搜尋結果
 */
export function mergeStations<T extends Item>(keyword: string, items: T[], stations: T[]): T[] {
    const key = keyword.toLowerCase()
    const rail = stations.filter((s) => !s.types.includes('bus_stop'))
    const exact = rail.filter((s) => s.title.replace(SUFFIX, '').trim().toLowerCase() === key)
    const partial = rail.filter((s) => s.title.toLowerCase().includes(key))
    const picked = (exact.length ? exact : partial.length || items.length ? partial : rail).slice(0, LIMIT)

    // 兩邊都有的地點沿用一般結果的名稱，會比較貼近使用者輸入的寫法
    const top = picked.map((s) => items.find((i) => i.id === s.id) ?? s)
    const ids = new Set(top.map((s) => s.id))
    return [...top, ...items.filter((i) => !ids.has(i.id))]
}
