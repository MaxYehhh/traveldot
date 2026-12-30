import type { Page } from '@playwright/test'
import { cardBody, login, note, pin, press, searchBox } from './support/app'
import { entry, japan, photo, place, taipei, taiwan, tokyo } from './support/data'
import { anonymous, atlasDocPath, seed, serverAtlas } from './support/emulator'
import { expect, test } from './support/test'

const noodle = place('noodle', '老麵店', tokyo)
const secret = place('secret', '秘密基地', taipei)
const visit = entry(noodle, '2024-03-02', '<p>第一版感想</p>', { photos: [photo('a')] })
const diary = entry(secret, '2024-05-01', '<p>不想給別人看</p>')

const openShareDialog = (page: Page) => press(page.getByRole('button', { name: '分享', exact: true }))

test('分享：朋友看得到但不能改，修改會同步，停止後連結失效', async ({ page, user, openVisitor }) => {
    await seed(user.uid, [japan, tokyo, noodle, visit, taiwan, taipei, secret, diary])
    await login(page, user, `/map?c=${noodle.id}`)
    await openShareDialog(page)
    await press(page.getByRole('button', { name: '建立分享連結' }))
    const link = await page.getByLabel('分享連結').inputValue()
    expect(link).toMatch(/\/s\/[0-9a-f]{32}$/)
    const token = link.split('/').pop()!
    await press(page.getByRole('button', { name: '關閉', exact: true }))

    // 朋友：沒有登入
    const friend = await openVisitor()
    await friend.goto(link)
    await expect(friend.getByRole('heading', { name: noodle.name })).toBeVisible()
    await expect(friend.getByText(`${user.username} 分享的回憶`)).toBeVisible()
    await press(pin(friend, noodle.id))
    await expect(cardBody(friend)).toContainText('第一版感想')
    await expect(friend.getByRole('button', { name: '放大照片' })).toHaveCount(1)

    // 沒有任何可以編輯的東西
    await expect(friend.locator('[contenteditable=true], input, textarea')).toHaveCount(0)
    await expect(searchBox(friend)).toHaveCount(0)
    for (const name of ['照片', '分享', '更多選項', '這次紀錄的更多選項', '再記一次造訪', '移除照片']) {
        await expect(friend.getByRole('button', { name, exact: true }), name).toHaveCount(0)
    }

    // 繞過畫面直接存取資料庫也不行，而且分享內容不包含其他回憶
    const content = await anonymous('GET', `shares/${token}/parts/0`)
    expect(content.body).toContain('第一版感想')
    expect(content.body).not.toContain('不想給別人看')
    expect(content.body).not.toContain(secret.name)
    expect((await anonymous('PATCH', `shares/${token}/parts/0`)).status).toBe(403)
    expect((await anonymous('DELETE', `shares/${token}`)).status).toBe(403)
    expect((await anonymous('GET', atlasDocPath(user.uid, diary.id))).status).toBe(403)
    expect((await anonymous('PATCH', atlasDocPath(user.uid, visit.id))).status).toBe(403)

    // 修改後，朋友重新整理就看到新內容
    await press(note(page))
    await page.keyboard.press('ControlOrMeta+End')
    await page.keyboard.type('，後來又去了一次')
    await expect(async () => {
        await friend.reload()
        await expect(cardBody(friend)).toContainText('第一版感想，後來又去了一次', { timeout: 2000 })
    }).toPass({ timeout: 20_000 })

    // 停止分享
    await openShareDialog(page)
    await press(page.getByRole('button', { name: '停止分享' }))
    await expect(page.getByRole('button', { name: '建立分享連結' })).toBeVisible()
    await friend.reload()
    await expect(friend.getByRole('heading', { name: '這個連結已經不能看了' })).toBeVisible()
    expect((await anonymous('GET', `shares/${token}`)).status).toBe(404)
    expect((await anonymous('GET', `shares/${token}/parts/0`)).status).toBe(404)
})

test('停止分享後，另一台裝置晚送出的同步不會讓連結復活', async ({ page, user, openVisitor }) => {
    await seed(user.uid, [japan, tokyo, noodle, visit, taiwan, taipei, secret, diary])
    await login(page, user, `/map?c=${noodle.id}`)
    await openShareDialog(page)
    await press(page.getByRole('button', { name: '建立分享連結' }))
    const token = (await page.getByLabel('分享連結').inputValue()).split('/').pop()!

    // 同一個帳號的另一台裝置：斷線時繼續寫，分享的同步也跟著排隊等連線
    const other = await openVisitor()
    await login(other, user, `/map?c=${secret.id}`)
    await expect(note(other)).toHaveText('不想給別人看')
    await expect.poll(async () => Object.keys((await serverAtlas(user.uid)).shares)).toEqual([token])
    await other.context().setOffline(true)
    await press(note(other))
    await other.keyboard.press('ControlOrMeta+End')
    await other.keyboard.type('，離線寫的')
    // 編輯後 3 秒才會同步分享內容
    await other.waitForTimeout(4500)

    await press(page.getByRole('button', { name: '停止分享' }))
    await expect(page.getByRole('button', { name: '建立分享連結' })).toBeVisible()

    // 寫入會依序送出：最後這次編輯到了伺服器，代表排在前面的同步也已經處理完
    await other.context().setOffline(false)
    await other.keyboard.type('，連線後寫的')
    await expect
        .poll(async () => (await serverAtlas(user.uid)).entries[diary.id].text, { timeout: 25_000 })
        .toBe('<p>不想給別人看，離線寫的，連線後寫的</p>')
    expect((await anonymous('GET', `shares/${token}`)).status).toBe(404)
    expect((await anonymous('GET', `shares/${token}/parts/0`)).status).toBe(404)
    expect((await serverAtlas(user.uid)).shares).toEqual({})
})
