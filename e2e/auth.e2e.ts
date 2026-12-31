import { cardBody, fillLogin, library, login, press, searchBox } from './support/app'
import { entry, japan, place, tokyo } from './support/data'
import { seed } from './support/emulator'
import { expect, test } from './support/test'

test('登入後進入地圖，登出後不能再打開地圖', async ({ page, user }) => {
    await login(page, user)
    await expect(page).toHaveURL(/\/map$/)

    await page.reload()
    await expect(searchBox(page), '重新整理後仍然是登入狀態').toBeVisible()

    await press(page.getByRole('button', { name: '打開回憶清單' }))
    await press(library(page).getByRole('button', { name: '帳號設定' }))
    await expect(page.getByText(user.username)).toBeVisible()
    await press(page.getByRole('button', { name: '登出' }))
    await expect(page).toHaveURL(/\/login$/)
    // 等登入頁真的出現再換頁：程式下載到一半就離開時，WebKit 會讓 index.html 的 recoverLoad 誤以為網站換版而重新整理
    await expect(page.getByRole('button', { name: '登入', exact: true })).toBeVisible()

    await page.goto('/map')
    await expect(page).toHaveURL(/\/login\?returnUrl=%2Fmap$/)
})

test('密碼錯誤時不能登入，並顯示原因', async ({ page, user }) => {
    await page.goto('/login')
    await fillLogin(page, user.username, 'wrong-password')
    await expect(page.getByText('帳號或密碼錯誤')).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
})

test('沒有登入時打開卡片網址，登入後直接打開那張卡片', async ({ page, user }) => {
    const noodle = place('noodle', '老麵店', tokyo)
    await seed(user.uid, [japan, tokyo, noodle, entry(noodle, '2024-03-02', '<p>湯頭很清</p>')])
    await page.goto(`/map?c=${noodle.id}`)
    await expect(page).toHaveURL(/\/login\?returnUrl=/)
    await fillLogin(page, user.username, user.password)
    await expect(cardBody(page).getByText('湯頭很清')).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`/map\\?c=${noodle.id}$`))
})

for (const url of ['https://example.com/', '//example.com/', '/\\example.com/']) {
    test(`登入後不會被帶到外部網站：${url}`, async ({ page, user }) => {
        await page.goto(`/login?returnUrl=${encodeURIComponent(url)}`)
        await fillLogin(page, user.username, user.password)
        await expect(searchBox(page)).toBeVisible()
        await expect(page).toHaveURL(/^http:\/\/localhost:\d+\/map$/)
    })
}
