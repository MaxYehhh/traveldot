import type { Page } from '@playwright/test'
import { cardBody, isPhone, login, press } from './support/app'
import { entry, japan, photo, place, tokyo } from './support/data'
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
    await press(viewer.getByRole('button', { name: '關閉' }))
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

test('放大照片刪除後，復原提示不會蓋住關閉鈕與刪除鈕 @手機', async ({ page, user }) => {
    const noodle = place('noodle', '老麵店', tokyo)
    const visit = entry(noodle, '2024-03-02', '', { photos: [photo('a'), photo('b'), photo('c')] })
    await seed(user.uid, [japan, tokyo, noodle, visit])
    await login(page, user, `/map?c=${noodle.id}`)
    await press(cardBody(page).getByRole('button', { name: '放大照片' }).first())

    const viewer = page.getByRole('dialog', { name: '照片' })
    const remove = viewer.getByRole('button', { name: '刪除照片' })
    const close = viewer.getByRole('button', { name: '關閉' })
    const undo = page.getByRole('button', { name: '復原' })
    // 提示 8 秒後會自己消失，所以限時 2 秒，避免等到提示消失才點到
    const now = { timeout: 2_000 }

    await remove.tap()
    await expect(viewer.getByText('1 / 2')).toBeVisible()
    // 等提示滑到定位後再檢查按鈕有沒有被蓋住
    await undo.tap({ trial: true })
    await close.tap({ trial: true, ...now })
    await remove.tap({ trial: true, ...now })

    await undo.tap(now)
    // 畫面可能停在原本正在看的那張，所以只看總張數
    await expect(viewer.getByText(/^\d \/ 3$/), '不用關閉照片就能復原').toBeVisible()
    await expect(undo).toBeHidden()

    await remove.tap(now)
    await undo.tap({ trial: true })
    await remove.tap(now)
    await expect(viewer.getByText('1 / 1'), '提示還在時可以繼續刪下一張').toBeVisible()
    await close.tap(now)
    await expect(viewer).toBeHidden()
    await expect(undo.first()).toBeVisible()
})
