import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import type { AtlasExport } from '../src/domain/export'
import { login, press } from './support/app'
import { chiangMai, entry, japan, place, share, thailand, tokyo, trip } from './support/data'
import { seed } from './support/emulator'
import { expect, test } from './support/test'

/** 測試用的 WebKit 沒有 iPhone 的系統分享選單，改成假的並記下收到的檔案 */
const fakeShareSheet = (page: Page) =>
    page.addInitScript(() => {
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true })
        Object.defineProperty(navigator, 'share', {
            configurable: true,
            value: async ({ files: [file] }: { files: File[] }) => Object.assign(window, { sharedFile: { name: file.name, text: await file.text() } }),
        })
    })

test('匯出的檔案與筆數正確', async ({ page, user }, testInfo) => {
    const iphone = testInfo.project.name === 'iPhone'
    if (iphone) await fakeShareSheet(page)

    const places = [place('noodle', '老麵店', tokyo), place('sushi', '壽司店', tokyo), place('temple', '山上的寺', chiangMai)]
    const locations = [japan, tokyo, thailand, chiangMai, ...places]
    const trips = [trip('spring', '東京賞櫻', '2023-03-20', '2023-03-28'), trip('winter', '清邁過冬', '2024-01-05', '2024-01-12')]
    const entries = [
        entry(places[0], '2023-03-21', '<p>好吃</p>', { tripId: trips[0].id }),
        entry(places[0], '2019-01-01'),
        entry(places[1], '2023-03-22', '', { tripId: trips[0].id }),
        entry(places[2], '2024-01-06', '', { tripId: trips[1].id }),
        entry(tokyo, '2023-03-23', '<p>東京</p>', { tripId: trips[0].id }),
    ]
    // 分享連結不算回憶內容，不能出現在匯出檔裡
    await seed(user.uid, [...locations, ...trips, ...entries, share('e2eshare', tokyo)])
    await login(page, user)
    await page.goto('/profile')

    const download = iphone ? null : page.waitForEvent('download')
    await press(page.getByRole('button', { name: '下載我的資料' }))
    await expect(page.getByText('已匯出 7 個地點、5 筆紀錄、2 趟旅程')).toBeVisible()

    let file: { name: string; text: string }
    if (download) {
        const saved = await download
        file = { name: saved.suggestedFilename(), text: await readFile(await saved.path(), 'utf8') }
    } else {
        file = await page.evaluate(() => (window as unknown as { sharedFile: typeof file }).sharedFile)
    }
    expect(file.name).toMatch(/^traveldot-\d{4}-\d{2}-\d{2}\.json$/)
    const data = JSON.parse(file.text) as AtlasExport
    const byId = <T extends { id: string }>(items: T[]) => [...items].sort((a, b) => (a.id < b.id ? -1 : 1))
    expect(data.counts).toEqual({ locations: 7, entries: 5, trips: 2 })
    expect(byId(data.locations)).toEqual(byId(locations))
    expect(byId(data.entries)).toEqual(byId(entries))
    expect(byId(data.trips)).toEqual(byId(trips))
    expect(file.text).not.toContain('e2eshare')
})
