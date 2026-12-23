import { clockView } from './clock.ts'
import { game } from './game.ts'
import { createStore } from './store.ts'
import { tutorial } from './tutorial.ts'

/**
 * O laudo em janela. Quando o ensaio termina, o resultado sai por cima da prancha, com o
 * botão do que fazer agora bem à vista: abrir a próxima ou voltar ao desenho. Abre uma vez
 * por ensaio. Fechada, o mesmo laudo continua na coluna, com o diário.
 */
export const verdictOpen = createStore(false)

/** O ensaio que já teve a janela dele: rever o mesmo ensaio não abre de novo. */
let shown: unknown = null

function sync(): void {
  const s = game.get()
  const view = clockView.get()
  // Só com o ensaio oficial parado no fim. Rever, assistir a outro caso ou sair dele fecha a janela.
  const result = s.mode === 'play' && s.revealed && s.watching === null && view.done && !view.playing ? s.result : null
  if (!result) {
    if (verdictOpen.get()) verdictOpen.set(false)
    return
  }
  if (result === shown) return
  shown = result
  // No tutorial, reprovar faz parte da aula: o guia explica na faixa dele, com a folha à vista.
  if (tutorial.get() !== null && !result.verdict.passed) return
  verdictOpen.set(true)
}

game.subscribe(sync)
clockView.subscribe(sync)

export function closeVerdict(): void {
  verdictOpen.set(false)
}
