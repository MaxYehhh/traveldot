// iPad 會自稱是 Mac，用觸控點數分辨
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

function download(file: File) {
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    document.body.append(link)
    link.click()
    link.remove()
    // 瀏覽器開始讀取後才能釋放
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * 把檔案存到裝置。
 * iPhone 從主畫面開啟時，下載連結會停在沒有返回鍵的預覽畫面，所以改用系統的分享選單（儲存到檔案）。
 * - cancelled：使用者關掉了分享選單
 * - needs-tap：距離上次點擊太久，瀏覽器不讓分享選單跳出，要請使用者再點一次
 */
export async function saveFile(file: File): Promise<'saved' | 'cancelled' | 'needs-tap'> {
    if (!isIOS || !navigator.canShare?.({ files: [file] })) {
        download(file)
        return 'saved'
    }
    try {
        await navigator.share({ files: [file] })
        return 'saved'
    } catch (e) {
        const { name } = e as DOMException
        if (name === 'AbortError') return 'cancelled'
        if (name === 'NotAllowedError') return 'needs-tap'
        throw e
    }
}
