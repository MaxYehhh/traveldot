import { test as base, expect, type BrowserContext, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { createUser, type TestUser } from './emulator'

const FAKE_MAPS = fileURLToPath(new URL('./fakeGoogleMaps.js', import.meta.url))
/** 上傳用的測試照片，也是假 Cloudinary 回傳的圖片 */
export const PHOTO_FILE = fileURLToPath(new URL('../../public/icon-192.png', import.meta.url))

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }

/** WebKit 換頁時會中斷還在等待的資料庫連線，並當成頁面錯誤回報。停在同一頁時不會出現，不是網站的問題。 */
const LEAVING_PAGE = /^Fetch API cannot load http:\/\/127\.0\.0\.1:8080\/\S+ due to access control checks\.$/m

/** 假的雲端照片服務收到的請求 */
export interface Cloud {
    uploaded: string[]
    deleted: string[]
}

interface Fixtures {
    cloud: Cloud
    user: TestUser
    /** 開一個沒有登入、與目前使用者完全分開的瀏覽器 */
    openVisitor: () => Promise<Page>
}

/**
 * 攔下所有對外連線：Google 地圖、Cloudinary 與照片用的後端改用假回應，其餘一律擋下並讓測試失敗。
 * 網站本身與 Firebase 模擬器都在 localhost，不受影響。
 */
async function isolate(context: BrowserContext, cloud: Cloud, problems: string[]) {
    context.on('page', (page) =>
        page.on('pageerror', (e) => {
            const text = e.stack ?? e.message
            if (!LEAVING_PAGE.test(text)) problems.push(`頁面發生錯誤：${text}`)
        }),
    )
    const isLocal = (url: URL) => ['localhost', '127.0.0.1'].includes(url.hostname) || !url.protocol.startsWith('http')
    await context.route(
        (url) => !isLocal(url) || url.pathname.startsWith('/api/'),
        async (route) => {
            const request = route.request()
            const url = new URL(request.url())
            const json = (data: unknown) => route.fulfill({ json: data, headers: CORS })

            if (url.hostname === 'maps.googleapis.com' && url.pathname === '/maps/api/js') {
                return route.fulfill({ path: FAKE_MAPS, contentType: 'text/javascript' })
            }
            if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return route.fulfill({ body: '', contentType: 'text/css' })
            if (url.pathname.startsWith('/api/') && !request.headers().authorization?.startsWith('Bearer ')) {
                return route.fulfill({ status: 401, json: { error: '沒有登入憑證' } })
            }
            if (url.pathname === '/api/photos/sign') {
                return json({ url: 'https://api.cloudinary.com/v1_1/fake/image/upload', fields: { signature: 'fake' } })
            }
            if (url.pathname === '/api/photos/delete') {
                cloud.deleted.push(...request.postDataJSON().urls)
                return json({})
            }
            if (url.hostname === 'api.cloudinary.com') {
                if (request.method() !== 'POST') return route.fulfill({ status: 200, headers: CORS })
                const secure_url = `https://res.cloudinary.com/fake/image/upload/v1/traveldot/${crypto.randomUUID()}.jpg`
                cloud.uploaded.push(secure_url)
                return json({ secure_url, width: 192, height: 192 })
            }
            if (url.hostname === 'res.cloudinary.com') return route.fulfill({ path: PHOTO_FILE, headers: CORS })
            // Firebase 連不上資料庫時，會抓這張小圖確認有沒有網路。擋下來等於回答「沒有網路」
            if (url.href.startsWith('https://www.google.com/images/cleardot.gif')) return route.abort()

            problems.push(`沒有模擬的對外連線：${request.method()} ${request.url()}`)
            return route.abort()
        },
    )
}

export const test = base.extend<Fixtures & { problems: string[] }>({
    // 任何測試中只要頁面丟出未處理的錯誤，或連到沒有模擬的網站，就算失敗
    problems: async ({}, provide) => {
        const problems: string[] = []
        await provide(problems)
        expect(problems).toEqual([])
    },
    cloud: async ({}, provide) => {
        await provide({ uploaded: [], deleted: [] })
    },
    context: async ({ context, cloud, problems }, provide) => {
        await isolate(context, cloud, problems)
        await provide(context)
    },
    user: async ({}, provide) => {
        await provide(await createUser())
    },
    openVisitor: async ({ browser, cloud, problems }, provide) => {
        const contexts: BrowserContext[] = []
        await provide(async () => {
            const context = await browser.newContext()
            contexts.push(context)
            await isolate(context, cloud, problems)
            return context.newPage()
        })
        await Promise.all(contexts.map((c) => c.close()))
    },
})

export { expect }
