import { Component, type ReactNode } from 'react'

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
    state = { failed: false }

    static getDerivedStateFromError() {
        return { failed: true }
    }

    render() {
        if (!this.state.failed) return this.props.children
        return (
            <main className="flex h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
                <h1 className="text-xl font-bold">畫面出了點問題</h1>
                <p className="text-ink-soft">已經儲存的紀錄不會受影響，重新整理就能繼續。</p>
                <button className="btn-primary mt-2" onClick={() => window.location.reload()}>重新整理</button>
            </main>
        )
    }
}
