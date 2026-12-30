import { cardBody, library, login, openPlaces, pin, press } from './support/app'
import { entry, japan, photo, place, tokyo } from './support/data'
import { seed } from './support/emulator'
import { expect, test } from './support/test'

const noodle = place('noodle', '老麵店', tokyo)
const docs = [japan, tokyo, noodle, entry(noodle, '2024-03-02', '<p>好吃</p>', { photos: [photo('a'), photo('b')] })]

test('返回鍵先關照片或對話框，再關卡片', async ({ page, user }) => {
    await seed(user.uid, docs)
    await login(page, user)
    await press(pin(page, noodle.id))
    await expect(cardBody(page)).toBeVisible()

    const viewer = page.getByRole('dialog', { name: '照片' })
    await press(page.getByRole('button', { name: '放大照片' }).first())
    await expect(viewer).toBeVisible()
    await page.goBack()
    await expect(viewer).toBeHidden()
    await expect(cardBody(page)).toBeVisible()

    const dialog = page.getByRole('dialog', { name: /^分享/ })
    await press(page.getByRole('button', { name: '分享', exact: true }))
    await expect(dialog).toBeVisible()
    await page.goBack()
    await expect(dialog).toBeHidden()
    await expect(cardBody(page)).toBeVisible()

    // 用畫面上的按鈕關閉，不可以在瀏覽紀錄留下多餘的一筆
    await press(page.getByRole('button', { name: '放大照片' }).first())
    await press(viewer.getByRole('button', { name: '關閉' }))
    await expect(viewer).toBeHidden()
    await expect(cardBody(page)).toBeVisible()

    await page.goBack()
    await expect(cardBody(page)).toBeHidden()
    await expect(page).toHaveURL(/\/map$/)
    await expect(pin(page, noodle.id)).toBeVisible()
})

test('返回鍵依序關閉對話框、清單、卡片', { tag: '@手機' }, async ({ page, user }) => {
    await seed(user.uid, docs)
    await login(page, user)
    await press(pin(page, noodle.id))
    await expect(cardBody(page)).toBeVisible()
    await openPlaces(page)
    await press(library(page).getByRole('button', { name: '分享整張地圖' }))
    const dialog = page.getByRole('dialog', { name: /^分享/ })
    await expect(dialog).toBeVisible()

    await page.goBack()
    await expect(dialog).toBeHidden()
    await expect(library(page)).toBeVisible()

    await page.goBack()
    await expect(library(page)).toBeHidden()
    await expect(cardBody(page)).toBeVisible()

    await page.goBack()
    await expect(cardBody(page)).toBeHidden()
    await expect(page).toHaveURL(/\/map$/)
})
