import { Link } from 'react-router-dom'
import { useAuthStore } from '@/stores/authStore'
import logo from '@/assets/logo_home.png'

const steps = [
    ['找到那個地方', '搜尋店名，或直接點地圖上的店家。城市和國家會自動歸好。'],
    ['寫下當時的感受', '打字、放照片，不用按儲存。只放照片也可以，之後想到再補。'],
    ['以後點一下就想起來', '縮小地圖，看見去過的每個國家；放大，回到那間麵店。'],
]

export default function HomePage() {
    const user = useAuthStore((s) => s.currentUser)
    const start = user ? '/map' : '/register'

    return (
        <div className="min-h-dvh overflow-x-hidden bg-white">
            <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 md:px-8">
                <img src={logo} alt="TravelDot" className="h-9" />
                {user ? <Link className="btn-primary" to="/map">打開我的地圖</Link> : <Link className="btn-line" to="/login">登入</Link>}
            </nav>

            <header className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-8 md:grid-cols-[5fr_7fr] md:px-8 md:pb-24 md:pt-14">
                <div>
                    <h1 className="font-journal text-[40px] font-bold leading-[1.25] md:text-[54px]">把回憶放回<br />它發生的地方</h1>
                    <p className="mt-5 max-w-md text-[17px] leading-relaxed text-ink-soft">
                        吃過的麵店、走過的老城、記得的那個下午。在地圖上點一下，就能寫下來；多年以後再點一下，就能想起來。
                    </p>
                    <Link className="btn-primary mt-8 h-12 px-7 text-base" to={start}>{user ? '打開我的地圖' : '開始記錄'}</Link>
                </div>
                <img
                    src="/preview.webp"
                    width={1280}
                    height={800}
                    alt="TravelDot 地圖畫面：清邁的地圖上有照片標記，右側打開一張寫著回憶的卡片"
                    className="w-full rounded-2xl border shadow-panel md:w-[120%] md:max-w-none"
                />
            </header>

            <section className="bg-mist">
                <ol className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-3 md:px-8">
                    {steps.map(([title, text]) => (
                        <li key={title}>
                            <h2 className="font-journal text-[22px] font-bold">{title}</h2>
                            <p className="mt-2 leading-relaxed text-ink-soft">{text}</p>
                        </li>
                    ))}
                </ol>
            </section>

            <footer className="mx-auto max-w-6xl px-5 py-8 text-sm text-ink-soft md:px-8">TravelDot — Every Dot Tells a Story.</footer>
        </div>
    )
}
