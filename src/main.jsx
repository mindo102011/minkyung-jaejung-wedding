import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './index.css'

let lastWidth = window.innerWidth
function setVh() {
  document.documentElement.style.setProperty('--vh', `${window.innerHeight}px`)
  lastWidth = window.innerWidth
}
setVh()
window.addEventListener('resize', () => {
  if (window.innerWidth !== lastWidth) setVh()
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
