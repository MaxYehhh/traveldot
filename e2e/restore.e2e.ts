import type { Page } from '@playwright/test'
import { buildExport } from '../src/domain/export'
import { buildManifest, listPhotos } from '../src/domain/photoBackup'
import type { Atlas, AtlasDoc, Photo } from '../src/domain/types'
import { createZip } from '../src/domain/zip'
import { cardBody, login, note, openPlaces, press } from './support/app'
import { chiangMai, entry, japan, place, share, thailand, tokyo, trip } from './support/data'
import { seed, serverAtlas, type TestUser } from './support/emulator'
import { collectFiles } from './support/files'
import { expect, test, type Cloud } from './support/test'

interface Upload {
    name: string
    mimeType: string
    buffer: Buffer
}

const own = (user: TestUser, id: string): Photo => ({
    id, url: `https://res.cloudinary.com/fake/image/upload/v1/traveldot/${user.uid}/${id}.jpg`, width: 192, height: 192,
})
const fileId = (url: string) => /([\w-]+)\.jpg$/.exec(url)![1]

/** 雲端已經沒有的照片回答 404；其他照常 */
const loseFromCloud = (page: Page, isGone: (id: string) => boolean) =>
    page.route('https://res.cloudinary.com/**', (route) =>
        isGone(fileId(route.request().url()))
            ? route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } })
            : route.fallback(),
    )
const deletedBy = (cloud: Cloud) => (id: string) => cloud.deleted.some((url) => fileId(url) === id)

const atlasOf = (docs: AtlasDoc[]): Atlas => {
    const pick = (kind: AtlasDoc['kind']) => Object.fromEntries(docs.filter((d) => d.kind === kind).map((d) => [d.id, d]))
    return { locations: pick('location'), entries: pick('entry'), trips: pick('trip'), shares: {} } as Atlas
}
const jsonOf = (docs: AtlasDoc[], change = {}): Upload => ({
    name: 'traveldot-2026-01-01.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...buildExport(atlasOf(docs), new Date()), ...change })),
})
async function zipOf(docs: AtlasDoc[], name = 'traveldot-photos-2026-01-01.zip'): Promise<Upload> {
    const photos = listPhotos(atlasOf(docs))
    const manifest = buildManifest(photos, [], { index: 1, total: 1, retry: false }, new Date())
    const zip = await createZip([
        { path: 'manifest.json', data: new Blob([JSON.stringify(manifest)]), date: '2026-01-01' },
        ...photos.map((p) => ({ path: p.path, data: new Blob([`照片 ${p.photo.id}`]), date: '2026-01-01' })),
    ])
    return { name, mimeType: 'application/zip', buffer: Buffer.from(await zip.arrayBuffer()) }
}

const panel = (page: Page) => page.getByRole('region', { name: '匯入還原' })
const button = (page: Page, name: string) => panel(page).getByRole('button', { name })

async function choose(page: Page, ...files: Upload[]) {
    const chooser = page.waitForEvent('filechooser')
    await press(button(page, '選擇備份檔案'))
    await (await chooser).setFiles(files)
    await press(button(page, '檢查可以補回的內容'))
}

const noodle = place('noodle', '老麵店', tokyo)
const temple = place('temple', '山上的寺', chiangMai)
const spring = trip('spring', '東京賞櫻', '2023-03-20', '2023-03-28')

test('匯出、刪除、匯入後，內容與照片都回來，現有內容不被覆蓋', async ({ page, user, cloud }, testInfo) => {
    const saved = await collectFiles(page, testInfo.project.name === 'iPhone')
    await loseFromCloud(page, deletedBy(cloud))
    const lost = [
        japan, tokyo, noodle,
        entry(noodle, '2023-03-21', '<p>湯頭很濃</p>', { tripId: spring.id, photos: [own(user, 'a'), own(user, 'b')] }),
        entry(tokyo, '2023-03-22', '<p>散步</p>', { tripId: spring.id }),
    ]
    const stay = entry(temple, '2024-01-06', '<p>舊的</p>')
    await seed(user.uid, [...lost, spring, thailand, chiangMai, temple, stay])
    await login(page, user)
    await page.goto('/profile')
    await press(page.getByRole('button', { name: '下載我的資料' }))
    await expect(page.getByText(/已匯出 6 個地點/)).toBeVisible()
    await press(page.getByRole('button', { name: '下載我的照片' }))
    await expect(page.getByText('全部 2 張照片都已下載')).toBeVisible()
    const files = (await saved()).map((f) => ({ name: f.name, mimeType: '', buffer: Buffer.from(f.bytes) }))
    expect(files).toHaveLength(2)

    // 匯出之後又改過的內容，要留著新的
    await seed(user.uid, [{ ...stay, text: '<p>新的</p>' }])
    await page.goto(`/map?c=${japan.id}`)
    await press(page.getByRole('button', { name: '更多選項' }))
    await press(page.getByRole('menuitem', { name: /^刪除/ }))
    await expect.poll(async () => Object.keys((await serverAtlas(user.uid)).locations)).toHaveLength(3)
    await expect.poll(() => cloud.deleted.length, { message: '雲端照片也刪掉了', timeout: 20_000 }).toBe(2)

    await page.goto('/profile')
    await choose(page, ...files)
    await expect(panel(page).getByText('3 個地點（含國家與城市）')).toBeVisible()
    await expect(panel(page).getByText('2 筆紀錄')).toBeVisible()
    await expect(panel(page).getByText('2 張照片，其中 2 張從 ZIP 重新上傳')).toBeVisible()
    expect(Object.keys((await serverAtlas(user.uid)).entries), '確認之前不可以寫入').toHaveLength(1)
    await press(button(page, '確認補回'))
    await expect(panel(page).getByText('已經補回')).toBeVisible()

    const atlas = await serverAtlas(user.uid)
    expect(cloud.uploaded).toHaveLength(2)
    for (const doc of lost) {
        const actual = doc.kind === 'entry' ? atlas.entries[doc.id] : atlas.locations[doc.id]
        if (doc.kind === 'entry' && doc.photos.length) {
            const { photos, ...rest } = actual as typeof doc
            expect(rest).toEqual({ ...rest, ...doc, photos: undefined })
            expect(photos.map((p) => p.id)).toEqual(['a', 'b'])
            expect(photos.map((p) => p.url).sort()).toEqual([...cloud.uploaded].sort())
        } else expect(actual).toEqual(doc)
    }
    expect(atlas.entries[stay.id].text).toBe('<p>新的</p>')

    // 同一批檔案再匯入一次
    await press(button(page, '完成'))
    await choose(page, ...files)
    await expect(panel(page).getByText('沒有需要補回的內容')).toBeVisible()
    expect(cloud.uploaded).toHaveLength(2)
    expect(await serverAtlas(user.uid)).toEqual(atlas)

    await page.goto('/map')
    const list = await openPlaces(page)
    await press(list.getByRole('button', { name: '老麵店', exact: true }))
    await expect(note(page)).toHaveText('湯頭很濃')
    const images = cardBody(page).getByRole('button', { name: '放大照片' }).locator('img')
    await expect(images).toHaveCount(2)
    await expect.poll(() => images.evaluateAll((all) => all.every((i) => (i as HTMLImageElement).naturalWidth > 0))).toBe(true)
})

test('只有資料檔時也能還原，救不回來的照片會列出，之後可用 ZIP 補上', async ({ page, user, cloud }) => {
    await loseFromCloud(page, (id) => id === 'gone')
    const visit = entry(noodle, '2023-03-21', '<p>好吃</p>', { photos: [own(user, 'here'), own(user, 'gone')] })
    const docs = [japan, tokyo, noodle, visit]
    await seed(user.uid, [share('e2erestore', tokyo)])
    await login(page, user, '/profile')
    await choose(page, jsonOf(docs))
    await expect(panel(page).getByText('這 1 張照片救不回來')).toBeVisible()
    await expect(panel(page).getByText('老麵店・2023年3月21日・第 2 張')).toBeVisible()
    await expect(panel(page).getByText(/你有分享連結/)).toBeVisible()
    await press(button(page, '確認補回'))
    await expect(panel(page).getByText('已經補回')).toBeVisible()
    expect((await serverAtlas(user.uid)).entries[visit.id]).toEqual(visit)
    expect(cloud.uploaded).toEqual([])

    // 只選 ZIP：修復破圖，其他內容不動
    await press(button(page, '完成'))
    await choose(page, await zipOf(docs))
    await expect(panel(page).getByText('修復現有紀錄裡的 1 張照片')).toBeVisible()
    await press(button(page, '確認補回'))
    await expect(panel(page).getByText('已經補回')).toBeVisible()
    expect((await serverAtlas(user.uid)).entries[visit.id]).toEqual({
        ...visit, photos: [visit.photos[0], { ...visit.photos[1], url: cloud.uploaded[0] }],
    })
})

test('上傳到一半斷線後可以繼續，不會重複', async ({ page, user, cloud }) => {
    await loseFromCloud(page, () => true)
    const visit = entry(noodle, '2023-03-21', '', { photos: ['a', 'b', 'c', 'd', 'e'].map((id) => own(user, id)) })
    let left = 2
    await page.route('https://api.cloudinary.com/**', (route) =>
        route.request().method() === 'POST' && left-- <= 0 ? route.abort('internetdisconnected') : route.fallback(),
    )
    await login(page, user, '/profile')
    await choose(page, jsonOf([japan, tokyo, noodle, visit]), await zipOf([japan, tokyo, noodle, visit]))
    await press(button(page, '確認補回'))
    await expect(panel(page).getByText('還有 3 張照片沒有上傳')).toBeVisible()
    left = Infinity
    await press(button(page, '繼續'))
    await expect(panel(page).getByText('已經補回')).toBeVisible()
    const { entries, locations } = await serverAtlas(user.uid)
    expect(Object.keys(locations)).toHaveLength(3)
    expect(entries[visit.id].photos.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(entries[visit.id].photos.map((p) => p.url).sort()).toEqual([...cloud.uploaded].sort())
})

test('壞檔、別的檔案與較新版本都不會寫入', async ({ page, user }) => {
    const docs = [japan, tokyo, noodle, entry(noodle, '2023-03-21')]
    const good = jsonOf(docs)
    const zip = await zipOf(docs)
    await login(page, user, '/profile')
    const cases: [Upload, string][] = [
        [{ ...good, buffer: good.buffer.subarray(0, 300) }, '不是 TravelDot 匯出的資料檔'],
        [jsonOf(docs, { version: 2 }), '較新版本'],
        [jsonOf(docs, { trips: [{ id: 'x' }] }), '檔案內容不正確'],
        [{ ...zip, buffer: zip.buffer.subarray(0, 300) }, 'ZIP 檔不完整'],
    ]
    for (const [file, message] of cases) {
        await choose(page, file)
        await expect(panel(page).getByRole('alert')).toContainText(message)
        await expect(button(page, '確認補回')).toBeHidden()
        await press(button(page, `移除 ${file.name}`))
    }
    expect(await serverAtlas(user.uid)).toEqual({ locations: {}, entries: {}, trips: {}, shares: {} })
})
