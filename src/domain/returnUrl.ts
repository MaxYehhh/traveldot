/**
 * 登入後要回到的頁面。只接受站內路徑，其他一律回到地圖。
 * 瀏覽器會把 `/\` 當成 `//`，也會忽略網址裡的換行與 Tab，所以要用解析後的結果判斷。
 */
export function returnPath(search: string): string {
    const target = new URLSearchParams(search).get('returnUrl')
    if (!target?.startsWith('/')) return '/map'
    try {
        const base = 'https://site.invalid'
        const url = new URL(target, base)
        const path = url.pathname + url.search + url.hash
        return url.origin === base && !path.startsWith('//') ? path : '/map'
    } catch {
        return '/map'
    }
}
