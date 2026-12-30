import { expect, type Locator, type Page } from '@playwright/test'
import type { TestUser } from './emulator'

export const isPhone = (page: Page) => page.viewportSize()!.width < 768

/** 手機用觸控、電腦用滑鼠。滑鼠會留下 hover 狀態，手機不會，兩者的行為不同 */
export const press = (target: Locator) => (isPhone(target.page()) ? target.tap() : target.click())

/** 登入後打開指定的網址，預設停在地圖 */
export async function login(page: Page, user: TestUser, path?: string) {
    await page.goto('/login')
    await fillLogin(page, user.username, user.password)
    await expect(searchBox(page)).toBeVisible()
    if (path) await page.goto(path)
}

export async function fillLogin(page: Page, username: string, password: string) {
    await page.getByPlaceholder('使用者名稱').fill(username)
    await page.locator('input[type=password]').fill(password)
    await press(page.getByRole('button', { name: '登入', exact: true }))
}

export const searchBox = (page: Page) => page.getByRole('combobox', { name: '搜尋地點或回憶' })
export const cardBody = (page: Page) => page.locator('[data-card-body]')
export const note = (page: Page) => page.getByLabel('紀錄內容')
/** 地圖上的標記。外層只是定位點，大小為 0，看得到、點得到的是裡面的圖示 */
export const pin = (page: Page, id: string) => page.locator(`[data-pin="${id}"] > *`)
export const library = (page: Page) => page.getByRole('complementary', { name: '回憶清單' })

export async function openPlaces(page: Page) {
    await press(page.getByRole('button', { name: /打開回憶清單|所有地點/ }))
    await press(library(page).getByRole('tab', { name: '地方' }))
    return library(page)
}
