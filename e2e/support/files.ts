import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'

export interface SavedFile {
    name: string
    bytes: Uint8Array
}

/**
 * 收集存到裝置的檔案。測試用的 WebKit 沒有 iPhone 的系統分享選單，改成假的；
 * 和真的一樣，每次打開都需要使用者剛點過畫面。
 */
export async function collectFiles(page: Page, iphone: boolean): Promise<() => Promise<SavedFile[]>> {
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
