import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'

// 分頁程式抓不到時（多半是網站剛換版）也用 index.html 裡的方式重新載入
window.addEventListener('vite:preloadError', (event) => {
  if (window.recoverLoad?.()) event.preventDefault()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
