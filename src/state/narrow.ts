import { createStore } from './store.ts'

/**
 * O tamanho da tela, nas mesmas larguras em que o CSS muda o arranjo:
 * - wide: computador, com a coluna de notas ao lado da folha;
 * - tablet: até 900px, as notas descem pra cima da folha, em duas colunas;
 * - phone: até 700px, coluna única.
 *
 * Fora do computador, a coluna de notas não fica à vista enquanto a pessoa mexe na folha,
 * então os detalhes da peça escolhida abrem por cima: no tablet, numa janela no centro;
 * no celular, num painel na base da tela, perto do polegar (PieceSheet.tsx).
 */
export type Screen = 'wide' | 'tablet' | 'phone'

const media = (query: string) => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query) : null)
const tablet = media('(max-width: 900px)')
const phone = media('(max-width: 700px)')

const current = (): Screen => (phone?.matches ? 'phone' : tablet?.matches ? 'tablet' : 'wide')

export const screenSize = createStore<Screen>(current())

for (const m of [tablet, phone]) m?.addEventListener('change', () => screenSize.set(current()))

/**
 * A peça cujos detalhes a pessoa pediu pra ver, fora do computador: só um toque numa peça
 * da folha (sem arrastar) ou Enter nela. Acrescentar uma peça pela bancada também deixa
 * ela escolhida, mas não abre nada: senão a janela cobriria a bancada a cada peça nova.
 */
export const detailFor = createStore<string | null>(null)

/** Quanto o dedo pode se mexer (em pixels da tela) e ainda contar como toque, não como arrasto. */
export const TAP = 10
