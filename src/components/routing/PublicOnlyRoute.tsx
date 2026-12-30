import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthStore } from '@/stores/authStore'
import { MapSkeleton } from '@/components/ui/MapSkeleton'
import { returnPath } from '@/domain/returnUrl'

export function PublicOnlyRoute() {
    const { currentUser, isInitialized } = useAuthStore()
    const { search } = useLocation()

    if (!isInitialized) {
        return <MapSkeleton />
    }

    // 登入成功後由這裡跳轉：登入頁會立刻被換掉，來不及自己處理
    if (currentUser) {
        return <Navigate to={returnPath(search)} replace />
    }

    return <Outlet />
}
