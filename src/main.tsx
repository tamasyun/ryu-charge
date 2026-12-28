import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import AppStartup from './app/startup/AppStartup'

// 古いタブで分割ファイルを取得できない場合、同じビルドからの自動復帰は一度に限る。
window.addEventListener('vite:preloadError', () => {
  if (!navigator.onLine) return
  const key = 'ryu-charge:bundle-reload'
  try {
    if (sessionStorage.getItem(key) === import.meta.url) return
    sessionStorage.setItem(key, import.meta.url)
  } catch {
    // 再読み込みの記録を保持できない場合は画面から再試行してもらう。
    return
  }
  window.location.reload()
})

const root = document.getElementById('root')
if (!root) throw new Error('マウント先 #root がありません')
createRoot(root).render(
  <StrictMode>
    <AppStartup />
  </StrictMode>,
)
