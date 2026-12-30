import { cardBody, login, note, openPlaces, pin, press, searchBox } from './support/app'
import { entry, japan, place, taiwan, taipei, tokyo } from './support/data'
import { seed, serverAtlas } from './support/emulator'
import { expect, test } from './support/test'

test('搜尋店家、輸入文字會自動儲存，重新整理後還在', async ({ page, user }) => {
    await login(page, user)
    await searchBox(page).fill('測試麵')
    await press(page.getByRole('option', { name: /測試麵店/ }))

    await expect(page.getByLabel('地點名稱')).toHaveValue('測試麵店')
    await press(note(page))
    await note(page).pressSequentially('湯頭很濃，下次還要來')

    // 要真的存到伺服器，不能只看瀏覽器裡的快取
    const saved = async () => Object.values((await serverAtlas(user.uid)).entries).map((e) => e.text)
    await expect.poll(saved).toEqual(['<p>湯頭很濃，下次還要來</p>'])
    await expect(page.getByText('已自動儲存')).toBeVisible()
    const { locations } = await serverAtlas(user.uid)
    expect(Object.values(locations).map((l) => l.name).sort(), '自動建立國家與城市').toEqual(['日本', '東京', '測試麵店'].sort())

    await page.reload()
    await expect(note(page)).toHaveText(['湯頭很濃，下次還要來'])
})

test('打開已有筆記的卡片不會當掉', async ({ page, user }) => {
    const noodle = place('noodle', '老麵店', tokyo)
    const cafe = place('cafe', '巷口咖啡', taipei)
    await seed(user.uid, [
        japan, tokyo, noodle, taiwan, taipei, cafe,
        entry(noodle, '2024-03-02', '<h2>第一次來</h2><p>排隊<strong>四十分鐘</strong></p><ul><li><p>叉燒</p></li></ul>'),
        entry(noodle, '2019-05-01', '<p>五年前也來過</p>'),
        entry(tokyo, '2024-03-01', '<p>東京的春天</p>'),
        entry(cafe, '2023-01-01', '<blockquote><p>下雨的下午</p></blockquote>'),
    ])

    // 直接打開網址指定的卡片：編輯器這時還沒下載，是最容易出錯的時機
    await login(page, user, `/map?c=${noodle.id}`)
    await expect(note(page)).toHaveText(['第一次來排隊四十分鐘叉燒', '五年前也來過'])

    await page.reload()
    await expect(note(page)).toHaveCount(2)

    // 切換到上層的城市，再從清單打開另一張
    await press(page.getByRole('navigation', { name: '所在位置' }).getByRole('button', { name: '東京' }))
    await expect(note(page)).toHaveText(['東京的春天'])
    const list = await openPlaces(page)
    await press(list.getByRole('button', { name: '巷口咖啡', exact: true }))
    await expect(note(page)).toHaveText(['下雨的下午'])

    // 關掉後從地圖上的標記再打開
    await press(page.getByRole('button', { name: '關閉卡片' }))
    await expect(cardBody(page)).toBeHidden()
    await press(pin(page, cafe.id))
    await expect(note(page)).toHaveText(['下雨的下午'])
    await expect(page.getByText('畫面出了點問題')).toBeHidden()
})
