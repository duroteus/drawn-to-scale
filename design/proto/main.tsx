import './setup.ts'
import '@fontsource/bagel-fat-one/latin.css'
import './styles/tokens.css'
import './styles/art.css'
import './styles/app.css'
import './styles/motion.css'
import './styles/proto.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { followLocale } from '../../src/i18n/index.ts'
import { game } from '../../src/state/game.ts'
import App from './App.tsx'
import { protoTitle } from './text.ts'

followLocale((m) => protoTitle(m.locale))

// Primeira visita ao protótipo: abre direto numa prancha que já tem peças e deixa todas
// liberadas, pra dar pra avaliar o design sem ter que jogar tudo em ordem.
let firstVisit = true
try {
  firstVisit = localStorage.getItem('prancheta:v1') === null
} catch {
  // Sem armazenamento (visualização embutida): toda visita é a primeira.
}
if (firstVisit) game.set((s) => ({ ...s, levelId: 'saiu-no-jornal', unlockAll: true }))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
