import type { Page } from '@playwright/test'
import { library, login, openPlaces, press } from './support/app'
import { chiangMai, entry, japan, place, taipei, taiwan, thailand, tokyo, trip } from './support/data'
import { seed } from './support/emulator'
import { expect, test } from './support/test'

const noodle = place('noodle', '老麵店', tokyo)
const temple = place('temple', '山上的寺', chiangMai)
const cafe = place('cafe', '巷口咖啡', taipei)
const names = [noodle, temple, cafe].map((p) => p.name)

/** 清單裡列出的地點要剛好是這些 */
async function expectListed(page: Page, expected: string[]) {
    const list = await openPlaces(page)
    for (const name of names) {
        await expect(list.getByRole('button', { name, exact: true })).toHaveCount(expected.includes(name) ? 1 : 0)
    }
    await press(list.getByRole('button', { name: '關閉回憶清單' }))
    await expect(library(page)).toBeHidden()
}

const expectPins = (page: Page, ids: string[]) =>
    expect.poll(() => page.locator('[data-pin]').evaluateAll((all) => all.map((e) => e.getAttribute('data-pin')).sort())).toEqual([...ids].sort())

async function pick(page: Page, menu: '旅程' | '年份', option: string) {
    await press(page.getByRole('button', { name: `篩選${menu}` }))
    await press(page.getByRole('menuitem', { name: option }))
}

test('依旅程與年份篩選地圖和清單', async ({ page, user }) => {
    const spring = trip('spring', '東京賞櫻', '2023-03-20', '2023-03-28')
    const winter = trip('winter', '清邁過冬', '2024-01-05', '2024-01-12')
    await seed(user.uid, [
        japan, tokyo, noodle, thailand, chiangMai, temple, taiwan, taipei, cafe, spring, winter,
        entry(noodle, '2023-03-21', '', { tripId: spring.id }),
        entry(temple, '2024-01-06', '', { tripId: winter.id }),
        entry(cafe, '2024-08-01'),
    ])
    await login(page, user)
    await expectListed(page, names)

    await pick(page, '旅程', spring.title)
    await expectPins(page, [noodle.id])
    await expectListed(page, [noodle.name])

    await press(page.getByRole('button', { name: '清除旅程篩選' }))
    await expectListed(page, names)

    await pick(page, '年份', '2024 年')
    await expectPins(page, [chiangMai.id, taipei.id])
    await expectListed(page, [temple.name, cafe.name])

    // 兩個條件要同時符合
    await pick(page, '旅程', winter.title)
    await expectPins(page, [temple.id])
    await expectListed(page, [temple.name])
})
