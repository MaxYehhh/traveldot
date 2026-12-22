const pad = (n: number) => String(n).padStart(2, '0')

/** 以使用者當地時區輸出 YYYY-MM-DD（不用 toISOString，避免跨日誤差） */
export const toDateString = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const today = () => toDateString(new Date())

export const yearOf = (date: string | null) => (date ? date.slice(0, 4) : null)

export function formatDate(date: string | null): string {
    if (!date) return '日期不詳'
    const [y, m, d] = date.split('-').map(Number)
    return `${y}年${m}月${d}日`
}

export function formatRange(start: string, end: string): string {
    const [y1, m1, d1] = start.split('-').map(Number)
    const [y2, m2, d2] = end.split('-').map(Number)
    if (start === end) return `${y1}/${m1}/${d1}`
    if (y1 === y2 && m1 === m2) return `${y1}/${m1}/${d1}–${d2}`
    if (y1 === y2) return `${y1}/${m1}/${d1}–${m2}/${d2}`
    return `${y1}/${m1}/${d1}–${y2}/${m2}/${d2}`
}
