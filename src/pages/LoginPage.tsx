import { useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { LoginForm } from '@/components/auth/LoginForm'
import logoAuth from '@/assets/logo_auth.png'

export default function LoginPage() {
    const navigate = useNavigate()

    // 趁輸入帳密時先下載地圖頁，登入後就能直接打開
    useEffect(() => {
        import('./MapPage').catch(() => undefined)
    }, [])

    // onToggleMode 換為導航到 /register
    const handleToggleMode = () => {
        navigate('/register')
    }

    return (
        <div className="h-screen w-screen overflow-hidden relative">
            {/* Background Image */}
            <div
                className="absolute inset-0 bg-cover bg-center"
                style={{ backgroundImage: 'url(/auth-bg.webp)' }}
            />
            {/* Dark overlay */}
            <div className="absolute inset-0 bg-black/30" />

            {/* Content: single-column centered */}
            <div className="relative z-10 flex flex-col items-center justify-center h-full gap-0">
                {/* Logo */}
                <div className="flex flex-col items-center -mb-32">
                    <Link to="/home">
                        <img
                            src={logoAuth}
                            alt="TravelDot"
                            className="w-[min(400px,92vw)] object-contain drop-shadow-lg hover:opacity-90 transition-opacity cursor-pointer"
                        />
                    </Link>
                </div>

                {/* Form */}
                <div className="w-full max-w-[420px] px-6">
                    <LoginForm onToggleMode={handleToggleMode} />
                </div>
            </div>
        </div>
    )
}
