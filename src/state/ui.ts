import { createStore } from './store.ts'

/** O índice de pranchas está aberto? */
export const indexOpen = createStore(false)

/** O modal de soluções (a galeria e os custos da prancha) está aberto? */
export const solutionsOpen = createStore(false)

/** O diálogo do apoio pelo cartão está aberto? */
export const donateOpen = createStore(false)

/** A abertura animada está na tela? As boas-vindas esperam ela sair. */
export const introPlaying = createStore(false)

const WELCOMED = 'drawn-welcome'

function welcomed(): boolean {
  try {
    return localStorage.getItem(WELCOMED) === '1'
  } catch {
    // Sem armazenamento: não insiste a cada visita.
    return true
  }
}

/** As boas-vindas estão abertas? Abrem sozinhas só no primeiro acesso. */
export const welcomeOpen = createStore(!welcomed())

/** Fecha as boas-vindas e lembra que já foram lidas. */
export function closeWelcome(): void {
  welcomeOpen.set(false)
  try {
    localStorage.setItem(WELCOMED, '1')
  } catch {
    // Sem armazenamento, sem problema.
  }
}
