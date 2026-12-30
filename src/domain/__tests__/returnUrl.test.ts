import { describe, expect, it } from 'vitest'
import { returnPath } from '../returnUrl'

const from = (url: string) => returnPath(`?returnUrl=${encodeURIComponent(url)}`)

describe('returnPath', () => {
    it('保留站內路徑與查詢字串', () => {
        expect(from('/map?c=place_1')).toBe('/map?c=place_1')
        expect(from('/profile')).toBe('/profile')
    })

    it('沒有指定時回到地圖', () => {
        expect(returnPath('')).toBe('/map')
    })

    it.each(['https://example.com/', '//example.com/', '/\\example.com/', '/\t/example.com/', '/.//example.com/', 'javascript:alert(1)', '//'])(
        '不接受外部網址 %j',
        (url) => expect(from(url)).toBe('/map'),
    )
})
