import { useEffect } from 'react'
import { AtlasShell } from '@/components/map/AtlasShell'
import { useAtlasStore } from '@/stores/atlasStore'
import { useAuthStore } from '@/stores/authStore'
import { useUploadStore } from '@/stores/uploadStore'

export default function MapPage() {
    const uid = useAuthStore((s) => s.currentUser?.uid)
    const connect = useAtlasStore((s) => s.connect)
    const uploading = useUploadStore((s) => s.uploads.some((u) => !u.failed))

    useEffect(() => (uid ? connect(uid) : undefined), [uid, connect])

    // 照片還在上傳時提醒，避免關掉頁面而遺失
    useEffect(() => {
        if (!uploading) return
        const warn = (e: BeforeUnloadEvent) => e.preventDefault()
        window.addEventListener('beforeunload', warn)
        return () => window.removeEventListener('beforeunload', warn)
    }, [uploading])

    return <AtlasShell />
}
