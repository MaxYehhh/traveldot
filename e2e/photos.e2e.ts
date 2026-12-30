import type { Page } from '@playwright/test'
import { cardBody, isPhone, login, press } from './support/app'
import { entry, japan, place, tokyo } from './support/data'
import { seed, serverAtlas } from './support/emulator'
import { expect, PHOTO_FILE, test } from './support/test'

/** 電腦用照片上的叉叉刪除；觸控裝置要先放大才能刪 */
async function removeFirstPhoto(page: Page) {
    const first = page.getByRole('button', { name: '放大照片' }).first()
    if (!isPhone(page)) {
        await first.hover()
        await press(page.getByRole('button', { name: '移除照片' }).first())
        return
    }
    await expect(page.getByRole('button', { name: '移除照片' })).toHaveCount(0)
    await press(first)
    const viewer = page.getByRole('dialog', { name: '照片' })
    await press(viewer.getByRole('button', { name: '刪除照片' }))
    // 復原提示會蓋住左上角的關閉鈕，所以用返回鍵關閉
    await page.goBack()
    await expect(viewer).toBeHidden()
}

test('上傳照片、刪除後復原，沒有復原的才從雲端刪除', async ({ page, user, cloud }) => {
    const noodle = place('noodle', '老麵店', tokyo)
    const visit = entry(noodle, '2024-03-02')
    await seed(user.uid, [japan, tokyo, noodle, visit])
    await login(page, user, `/map?c=${noodle.id}`)
    const photos = cardBody(page).getByRole('button', { name: '放大照片' })
    const saved = async () => (await serverAtlas(user.uid)).entries[visit.id].photos.map((p) => p.url)

    const chooser = page.waitForEvent('filechooser')
    await press(cardBody(page).getByRole('button', { name: '照片', exact: true }))
    await (await chooser).setFiles([PHOTO_FILE, PHOTO_FILE])
    await expect(photos).toHaveCount(2)
    await expect.poll(saved).toHaveLength(2)
    const [first, second] = await saved()
    expect([first, second].sort()).toEqual([...cloud.uploaded].sort())
    await expect.poll(() => photos.locator('img').evaluateAll((all) => all.every((i) => (i as HTMLImageElement).naturalWidth > 0))).toBe(true)

    await removeFirstPhoto(page)
    await expect(photos).toHaveCount(1)
    await expect.poll(saved).toEqual([second])
    await press(page.getByRole('button', { name: '復原' }))
    await expect(photos).toHaveCount(2)
    await expect.poll(saved, '復原後回到原本的順序').toEqual([first, second])

    await removeFirstPhoto(page)
    await expect.poll(saved).toEqual([second])
    expect(cloud.deleted, '還能復原的時候不可以刪雲端檔案').toEqual([])
    await expect.poll(() => cloud.deleted, { timeout: 20_000 }).toEqual([first])

    await page.reload()
    await expect(photos).toHaveCount(1)
})
