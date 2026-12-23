import { clockView, togglePlay } from './clock.ts'
import { game, hasReport } from './game.ts'
import type { GameState } from './game.ts'
import { createStore } from './store.ts'
import { tutorial } from './tutorial.ts'

export const verdictOpen = createStore(false)

// O fim da reprodução só abre a janela uma vez. O atalho na folha pode reabri-la.
let shown: GameState['result'] = null
let openedFrom: GameState['mode'] = 'play'

export function closeVerdict(): void {
  verdictOpen.set(false)
}

export function openVerdict(): void {
  const s = game.get()
  if (!hasReport(s)) return
  if (clockView.get().playing) togglePlay()
  shown = s.result
  openedFrom = s.mode
  verdictOpen.set(true)
}

function sync(): void {
  const s = game.get()
  const view = clockView.get()
  if (verdictOpen.get() && (view.playing || s.mode !== openedFrom || s.result !== shown || !hasReport(s))) {
    closeVerdict()
  }
  if (s.mode !== 'play' || !s.revealed || s.watching !== null || !view.done || view.playing || s.result === shown) return
  shown = s.result
  // No tutorial, reprovar faz parte da aula: o guia explica na faixa dele, com a folha à vista.
  if (tutorial.get() !== null && !s.result?.verdict.passed) return
  openVerdict()
}

game.subscribe(sync)
clockView.subscribe(sync)
