import { levelAt, pathOf } from '../game/paths.ts'
import { CASES, levelById } from '../game/levels.ts'
import type { GameLevel } from '../game/levels.ts'
import { furthestOpen, game, isUnlocked, levelOf, openInvited, openSheet, say } from './game.ts'
import type { GameState } from './game.ts'
import { endTutorial } from './tutorial.ts'
import { invitation } from './ui.ts'

/**
 * O endereço do site acompanha a prancha aberta (/p/embarque), e abrir um endereço desses
 * leva direto pra ela. Quem entra pela página inicial continua com o endereço limpo até
 * trocar de prancha.
 */

/** A prancha de verdade: ao rever o tutorial, a da frente é só uma cópia de treino. */
const real = (s: GameState): GameState => s.practiceReturn?.state ?? s

/** Pra onde um endereço leva este jogador. Numa entrevista, a etapa em que ele está. */
export function targetOf(s: GameState, linked: GameLevel): GameLevel {
  if (pathOf(levelOf(s)) === pathOf(linked)) return levelOf(s)
  return linked.kind === 'case' ? furthestOpen(s, CASES[linked.case][0]) : linked
}

/** O endereço que a barra do navegador representa agora. */
let shown = ''
let arriving = false

function mark(level: GameLevel, how: 'push' | 'replace', path?: string): void {
  shown = pathOf(level)
  try {
    // O que vem depois do `?` (o idioma escolhido no link) continua valendo.
    const url = path && path + location.search
    if (how === 'push') history.pushState({ sheet: level.id }, '', url)
    else history.replaceState({ sheet: level.id }, '', url)
  } catch {
    // Página que não pode mudar de endereço: o jogo segue sem isso.
  }
}

function visit(linked: GameLevel): void {
  if (game.get().practiceReturn) endTutorial()
  const target = targetOf(game.get(), linked)
  shown = pathOf(target)
  if (isUnlocked(game.get(), target)) {
    invitation.set(null)
    openSheet(target.id)
  } else {
    invitation.set(target)
  }
}

/** Aceita o convite: joga a prancha do link, e só ela sai da ordem. */
export function acceptInvitation(): void {
  const level = invitation.get()
  if (!level) return
  invitation.set(null)
  // Destravar e abrir são dois passos: no meio deles o endereço já é o do convite.
  arriving = true
  openInvited(level)
  arriving = false
}

/** Fecha o convite: fica na prancha em que já estava, e o endereço volta a ser o dela. */
export function declineInvitation(): void {
  if (!invitation.get()) return
  invitation.set(null)
  const level = levelOf(real(game.get()))
  mark(level, 'replace', pathOf(level))
}

export function followAddress(): void {
  const linked = levelAt(location.pathname)
  if (linked === null || linked === 'unknown') {
    mark(levelOf(game.get()), 'replace', linked === 'unknown' ? '/' : undefined)
    if (linked === 'unknown') say({ type: 'bad-link' }, 'bad')
  } else {
    // Um tutorial pela metade termina sozinho ao abrir outra prancha.
    visit(linked)
    mark(targetOf(game.get(), linked), 'replace')
  }

  game.subscribe(() => {
    if (arriving) return
    const s = real(game.get())
    const invited = invitation.get()
    if (invited) {
      // Entrou na conta e lá a prancha já estava liberada: não precisa mais do convite.
      if (isUnlocked(s, invited)) acceptInvitation()
      return
    }
    const level = levelOf(s)
    if (pathOf(level) !== shown) mark(level, 'push', pathOf(level))
  })

  window.addEventListener('popstate', (e: PopStateEvent) => {
    const at = levelAt(location.pathname)
    const kept = (e.state as { sheet?: unknown } | null)?.sheet
    if (at && at !== 'unknown') visit(at)
    else if (typeof kept === 'string') visit(levelById(kept))
  })
}
