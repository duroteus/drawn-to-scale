import { createStore } from './store.ts'

/**
 * A tela é de celular (a coluna única, até 700px)? É a mesma largura em que o CSS empilha
 * as notas em cima da folha. Nela, os detalhes da peça escolhida abrem num painel na base
 * da tela, perto do dedo, e não na coluna de notas, que fica lá em cima, fora da vista.
 */
const QUERY = '(max-width: 700px)'

const media = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null

export const narrowScreen = createStore(media?.matches ?? false)

media?.addEventListener('change', (e) => narrowScreen.set(e.matches))
