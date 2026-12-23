import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { ProtectedRoute } from '@/components/routing/ProtectedRoute'
import { MapsRoute } from '@/components/routing/MapsRoute'
import { PublicOnlyRoute } from '@/components/routing/PublicOnlyRoute'
import { ErrorBoundary } from '@/components/ui/ErrorBoundary'
import { MapSkeleton } from '@/components/ui/MapSkeleton'

const HomePage = lazy(() => import('@/pages/HomePage'))
const LoginPage = lazy(() => import('@/pages/LoginPage'))
const RegisterPage = lazy(() => import('@/pages/RegisterPage'))
const MapPage = lazy(() => import('@/pages/MapPage'))
const ProfilePage = lazy(() => import('@/pages/ProfilePage'))
const SharePage = lazy(() => import('@/pages/SharePage'))

export default function App() {
    return (
        <>
            <Toaster position="top-center" />
            <ErrorBoundary>
            <Suspense fallback={<MapSkeleton />}>
                <Routes>
                    <Route path="/" element={<Navigate to="/home" replace />} />
                    <Route path="/home" element={<HomePage />} />
                    <Route element={<PublicOnlyRoute />}>
                        <Route path="/login" element={<LoginPage />} />
                        <Route path="/register" element={<RegisterPage />} />
                    </Route>
                    <Route element={<ProtectedRoute />}>
                        <Route path="/profile" element={<ProfilePage />} />
                    </Route>
                    <Route element={<MapsRoute />}>
                        <Route path="/s/:token" element={<SharePage />} />
                        <Route element={<ProtectedRoute />}>
                            <Route path="/map" element={<MapPage />} />
                        </Route>
                    </Route>
                    <Route path="*" element={<Navigate to="/home" replace />} />
                </Routes>
            </Suspense>
            </ErrorBoundary>
        </>
    )
}
