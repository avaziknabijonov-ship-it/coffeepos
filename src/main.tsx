import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { PublicFeedback } from './Marketing'
import PublicMenu from './PublicMenu'
import { initReceiptWidth } from './printer'

initReceiptWidth()

// Public guest pages work without login: /f/<company-slug>
const publicFeedback = /^\/f\/([a-z0-9-]{2,64})\/?$/i.exec(window.location.pathname)?.[1] ?? null
const publicMenu = /^\/m\/([a-z0-9-]{2,64})\/?$/i.exec(window.location.pathname)?.[1] ?? null

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {publicFeedback ? <PublicFeedback slug={publicFeedback} /> : publicMenu ? <PublicMenu slug={publicMenu} /> : <App />}
  </StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Network connectivity is tracked by the app. No false "offline ready" message.
    })
  })
}
