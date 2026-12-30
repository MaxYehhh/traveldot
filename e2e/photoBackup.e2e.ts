import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import type { PhotoManifest } from '../src/domain/photoBackup'
import type { Photo } from '../src/domain/types'
import { login, press } from './support/app'
import { chiangMai, entry, japan, photo, place, thailand, tokyo, trip } from './support/data'
import { seed, type TestUser } from './support/emulator'
import { expect, PHOTO_FILE, test } from './support/test'

interface SavedFile {
    name: string
    bytes: Uint8Array
}

/**
 * 收集存到裝置的檔案。測試用的 WebKit 沒有 iPhone 的系統分享選單，改成假的；
 * 和真的一樣，每次打開都需要使用者剛點過畫面。
 */
async function collectFiles(page: Page, iphone: boolean): Promise<() => Promise<SavedFile[]>> {
    if (!iphone) {
        const downloads: Promise<SavedFile>[] = []
        page.on('download', (d) => {
            downloads.push(d.path().then(async (path) => ({ name: d.suggestedFilename(), bytes: await readFile(path) })))
        })
        return () => Promise.all(downloads)
    }
    await page.addInitScript(() => {
        const files: File[] = []
        let tapped = false
        window.addEventListener('click', () => (tapped = true), true)
        Object.assign(window, { sharedFiles: files })
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true })
        Object.defineProperty(navigator, 'share', {
            configurable: true,
            value: async (data: { files: File[] }) => {
                if (!tapped) throw new DOMException('', 'NotAllowedError')
                tapped = false
                files.push(data.files[0])
            },
        })
    })
    return async () => {
        const files = await page.evaluate(() =>
            Promise.all((window as unknown as { sharedFiles: File[] }).sharedFiles.map(async (f) => ({
                name: f.name, bytes: [...new Uint8Array(await f.arrayBuffer())],
            }))),
        )
        return files.map((f) => ({ name: f.name, bytes: new Uint8Array(f.bytes) }))
    }
}

function open(file: SavedFile) {
    const files = unzipSync(file.bytes)
    const { 'manifest.json': manifest, '照片清單.csv': list, ...images } = files
    return { manifest: JSON.parse(strFromU8(manifest)) as PhotoManifest, list: strFromU8(list), images }
}

const backup = (page: Page) => page.getByRole('region', { name: '下載照片' })
const button = (page: Page, name: string | RegExp) => backup(page).getByRole('button', { name })

async function openBackup(page: Page, user: TestUser) {
    await login(page, user)
    await page.goto('/profile')
    await press(button(page, '下載我的照片'))
}

const noodle = place('noodle', '老麵店/本店', tokyo)
const temple = place('temple', '山上的寺', chiangMai)
const spring = trip('spring', '東京賞櫻', '2023-03-20', '2023-03-28')

test('下載的照片與帳號一致，並能對應回紀錄', async ({ page, user }, testInfo) => {
    const files = await collectFiles(page, testInfo.project.name === 'iPhone')
    const visits = [
        entry(noodle, '2023-03-21', '', { tripId: spring.id, photos: [photo('a'), photo('b')] }),
        entry(temple, '2024-01-06', '', { photos: [photo('c')] }),
        entry(tokyo, '2023-03-22', '<p>沒有照片</p>', { tripId: spring.id }),
    ]
    await seed(user.uid, [japan, tokyo, thailand, chiangMai, noodle, temple, spring, ...visits])
    await openBackup(page, user)
    await expect(backup(page).getByText('全部 3 張照片都已下載')).toBeVisible()

    const saved = await files()
    expect(saved).toHaveLength(1)
    expect(saved[0].name).toMatch(/^traveldot-photos-\d{4}-\d{2}-\d{2}\.zip$/)
    const { manifest, list, images } = open(saved[0])
    expect(manifest.counts).toEqual({ photos: 3, missing: 0 })
    expect(manifest.photos.map((p) => [p.id, p.entryId, p.position, p.path])).toEqual([
        ['a', visits[0].id, 0, '東京賞櫻/2023-03-21_老麵店_本店_01.jpg'],
        ['b', visits[0].id, 1, '東京賞櫻/2023-03-21_老麵店_本店_02.jpg'],
        ['c', visits[1].id, 0, '未歸屬旅程/2024-01-06_山上的寺_01.jpg'],
    ])
    const original = await readFile(PHOTO_FILE)
    expect(Object.keys(images).sort()).toEqual(manifest.photos.map((p) => p.path).sort())
    for (const image of Object.values(images)) expect(original.equals(image)).toBe(true)
    expect(list).toContain('2023-03-21,老麵店/本店,東京,日本,東京賞櫻')
})

test('網路中斷後從缺的照片繼續，雲端沒有的照片會列出來並可重試', async ({ page, user }, testInfo) => {
    const files = await collectFiles(page, testInfo.project.name === 'iPhone')
    const visit = entry(noodle, '2023-03-21', '', { photos: ['a', 'b', 'c', 'gone'].map(photo) })
    await seed(user.uid, [japan, tokyo, noodle, visit])

    let offline = true
    let missing = true
    const requested: string[] = []
    await page.route('https://res.cloudinary.com/**', (route) => {
        const id = /(\w+)\.jpg$/.exec(route.request().url())![1]
        requested.push(id)
        if (id === 'gone' && missing) return route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } })
        if (offline && id !== 'a') return route.abort('internetdisconnected')
        return route.fallback()
    })
    await openBackup(page, user)
    await expect(backup(page).getByText(/下載中斷了/)).toBeVisible()
    expect(await files(), '還沒下載完不可以存檔').toHaveLength(0)

    offline = false
    requested.length = 0
    await press(button(page, '繼續下載'))
    await expect(backup(page).getByText('已下載 3／4 張照片')).toBeVisible()
    expect(requested.sort(), '已經下載的不重新下載').toEqual(['b', 'c'])
    await expect(backup(page).getByText('這 1 張照片沒有下載成功')).toBeVisible()
    await expect(backup(page).getByText('老麵店/本店・2023年3月21日・第 4 張')).toBeVisible()
    const first = open((await files())[0]).manifest
    expect(first.counts).toEqual({ photos: 3, missing: 1 })
    expect(first.missing.map((p) => p.id)).toEqual(['gone'])

    missing = false
    await press(button(page, '重試這 1 張'))
    await expect(backup(page).getByText('全部 4 張照片都已下載')).toBeVisible()
    await expect(backup(page).getByText(/沒有下載成功/)).toBeHidden()
    const retry = (await files())[1]
    expect(retry.name).toMatch(/-retry\.zip$/)
    expect(open(retry).manifest.photos.map((p) => p.id)).toEqual(['gone'])
})

test('照片多時分成幾包，也可以只下載其中一包', async ({ page, user }, testInfo) => {
    const iphone = testInfo.project.name === 'iPhone'
    const files = await collectFiles(page, iphone)
    // 以尺寸預估檔案大小，每張約 67 MB，所以一張一包
    const huge = (id: string): Photo => ({ ...photo(id), width: 20_000, height: 10_000 })
    await seed(user.uid, [japan, tokyo, noodle, entry(noodle, '2023-03-21', '', { photos: ['a', 'b', 'c'].map(huge) })])
    await openBackup(page, user)

    const row = (n: number) => backup(page).getByRole('listitem', { name: `第 ${n} 包` })
    await expect(row(3)).toBeVisible()
    expect(await files(), '選擇之前不會開始下載').toHaveLength(0)
    await press(row(2).getByRole('button', { name: '下載' }))
    await expect(row(2).getByText('已下載 1 張')).toBeVisible()
    await expect(backup(page).getByText('已下載 1／3 張照片')).toBeVisible()

    await press(button(page, '依序下載 2 包'))
    await expect(row(1).getByText('已下載 1 張')).toBeVisible()
    // iPhone 每一包都要使用者點過才能打開分享選單
    if (iphone) await press(row(3).getByRole('button', { name: '儲存' }))
    await expect(backup(page).getByText('全部 3 張照片都已下載')).toBeVisible()

    const saved = await files()
    expect(saved.map((f) => /-(\dof\d)\.zip$/.exec(f.name)?.[1])).toEqual(['2of3', '1of3', '3of3'])
    expect(saved.flatMap((f) => open(f).manifest.photos.map((p) => p.id))).toEqual(['b', 'a', 'c'])
})
