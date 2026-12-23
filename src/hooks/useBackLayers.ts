import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { isMobile } from '@/hooks/useIsMobile'
import { useUiStore } from '@/stores/uiStore'

const levelNow = () => (window.history.state?.usr?.layer as number | undefined) ?? 0

/** 目前疊在地圖或卡片上面的畫面，由下到上 */
function layersOf({ libraryOpen, tripEditor, shareTarget, importOpen, lightbox }: ReturnType<typeof useUiStore.getState>) {
    return [
        // 電腦上的清單是側欄，不會蓋住地圖
        libraryOpen && isMobile() && { libraryOpen: false },
        (tripEditor || shareTarget || importOpen) && { tripEditor: null, shareTarget: null, importOpen: false },
        lightbox && { lightbox: null },
    ].filter((l) => !!l)
}

/**
 * 讓手機返回鍵（或 iPhone 的側滑）先關閉最上層的畫面，而不是關到底下的卡片或離開網站。
 * 每多一層就在瀏覽紀錄加一筆；從畫面上關閉時再把那一筆收回。
 */
export function useBackLayers() {
    const navigate = useNavigate()
    const depth = useUiStore((s) => layersOf(s).length)
    const retreating = useRef(false)

    useEffect(() => {
        const sync = () => {
            if (retreating.current) return
            const now = layersOf(useUiStore.getState()).length
            const level = levelNow()
            if (now > level) {
                const { pathname, search } = window.location
                navigate(pathname + search, { state: { ...window.history.state?.usr, layer: now } })
            } else if (now < level) {
                retreating.current = true
                navigate(now - level)
            }
        }
        const onPop = () => {
            if (retreating.current) {
                retreating.current = false
                return sync()
            }
            const extra = layersOf(useUiStore.getState()).slice(levelNow())
            if (extra.length) useUiStore.getState().set(Object.assign({}, ...extra))
        }
        sync()
        window.addEventListener('popstate', onPop)
        return () => window.removeEventListener('popstate', onPop)
    }, [depth, navigate])
}
