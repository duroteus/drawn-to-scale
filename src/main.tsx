import '@fontsource-variable/recursive/full.css'
// A letra do nome. Só o alfabeto latino: é a única coisa escrita com ela.
import '@fontsource/bagel-fat-one/latin.css'
import { Analytics } from '@vercel/analytics/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { followLocale } from './i18n/index.ts'
import { startOnline } from './online/online.ts'
import { followNames } from './state/names.ts'
import { followAddress } from './state/address.ts'
import './styles/tokens.css'
import './styles/art.css'
import './styles/app.css'
import './styles/estimates.css'
import './styles/tutorial.css'
import './styles/sheets.css'
import './styles/motion.css'

followLocale()
followNames()
followAddress()
startOnline()

// A contagem de visitas da Vercel (sem cookies) só existe no site publicado lá.
const COUNT_VISITS = import.meta.env.PROD && Boolean(import.meta.env.VITE_ON_VERCEL)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    {COUNT_VISITS && <Analytics />}
  </StrictMode>,
)
