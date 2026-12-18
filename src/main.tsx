import '@fontsource-variable/recursive/full.css'
// A letra do nome. Só o alfabeto latino: é a única coisa escrita com ela.
import '@fontsource/bagel-fat-one/latin.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { followLocale } from './i18n/index.ts'
import { startOnline } from './online/online.ts'
import './styles/tokens.css'
import './styles/art.css'
import './styles/app.css'
import './styles/motion.css'

followLocale()
startOnline()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
