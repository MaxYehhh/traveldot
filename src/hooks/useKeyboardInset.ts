import { useEffect } from 'react'

/**
 * iPhone 的鍵盤會直接蓋在頁面上，不像 Android 會縮小頁面。
 * 量出被蓋住的高度（--kb）與畫面被推移的距離（--vt），讓貼齊底部的面板停在鍵盤上方。
 */
export function useKeyboardInset() {
    useEffect(() => {
        const view = window.visualViewport
        if (!view) return
        const { style } = document.documentElement
        const measure = () => {
            const zoomed = view.scale > 1.05
            const hidden = zoomed ? 0 : window.innerHeight - view.height - view.offsetTop
            const open = hidden > 80
            style.setProperty('--kb', `${open ? Math.round(hidden) : 0}px`)
            style.setProperty('--vt', `${open ? Math.round(view.offsetTop) : 0}px`)
        }
        measure()
        view.addEventListener('resize', measure)
        view.addEventListener('scroll', measure)
        return () => {
            view.removeEventListener('resize', measure)
            view.removeEventListener('scroll', measure)
            style.removeProperty('--kb')
            style.removeProperty('--vt')
        }
    }, [])
}
