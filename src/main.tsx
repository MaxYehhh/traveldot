import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'

// 部署新版後，還開著的舊頁面會抓不到已經換掉的程式檔：自動重新載入一次取得新版
window.addEventListener('vite:preloadError', (event) => {
  const key = 'reloaded-for-update'
  if (Date.now() - Number(sessionStorage.getItem(key) ?? 0) < 30_000) return
  event.preventDefault()
  sessionStorage.setItem(key, String(Date.now()))
  window.location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
