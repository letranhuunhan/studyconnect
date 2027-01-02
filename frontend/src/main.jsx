import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Hiện thanh cuộn mỏng khi người dùng đang cuộn và tự ẩn sau 700ms
const scrollTimers = new WeakMap()
window.addEventListener(
  'scroll',
  (event) => {
    const rawTarget = event.target
    const el =
      rawTarget === document || rawTarget === window
        ? document.documentElement
        : rawTarget instanceof HTMLElement
          ? rawTarget
          : null
    if (!el) return

    el.classList.add('is-scrolling')
    const prevTimer = scrollTimers.get(el)
    if (prevTimer) window.clearTimeout(prevTimer)

    scrollTimers.set(
      el,
      window.setTimeout(() => {
        el.classList.remove('is-scrolling')
        scrollTimers.delete(el)
      }, 700),
    )
  },
  { capture: true, passive: true },
)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
