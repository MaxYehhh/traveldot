import { useSyncExternalStore } from 'react'

const query = '(max-width: 767px)'

const subscribe = (notify: () => void) => {
    const media = window.matchMedia(query)
    media.addEventListener('change', notify)
    return () => media.removeEventListener('change', notify)
}

export const isMobile = () => window.matchMedia(query).matches
export const useIsMobile = () => useSyncExternalStore(subscribe, isMobile)
