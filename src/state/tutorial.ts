import type { TutorialStep } from '../i18n/types.ts'
import { resolveWire } from '../engine/design.ts'
import { overBudgetOnly } from '../engine/evaluate.ts'
import { sizeOf } from '../engine/pieces.ts'
import { designOf, game, leavePractice, resultIsCurrent, startPractice } from './game.ts'
import type { GameState } from './game.ts'
import { detailFor } from './narrow.ts'
import { createStore } from './store.ts'

/** Só as ações que não dá pra deduzir olhando a folha. O desenho continua sendo a fonte de verdade. */
const exercises = ['move', 'remove', 'undoPart', 'cut', 'undoWire', 'run'] as const
type Exercise = (typeof exercises)[number]
const KEY = 'drawn-tutorial'

function resume(): Exercise | null {
  try {
    const saved = localStorage.getItem(KEY)
    return exercises.find((step) => step === saved) ?? null
  } catch {
    return null
  }
}

export const tutorial = createStore<Exercise | null>(resume())
tutorial.subscribe(() => {
  if (game.get().practiceReturn && tutorial.get()) return
  try {
    const step = tutorial.get()
    if (step) localStorage.setItem(KEY, step)
    else localStorage.removeItem(KEY)
  } catch {
    // Sem armazenamento, o guia vale só pra esta visita.
  }
})

export function beginTutorial(replay = false): void {
  detailFor.set(null)
  const s = game.get()
  // Na primeira montagem os ensaios valem de verdade. Quem volta treina sem perder o projeto.
  if (replay || s.levelId !== 'no-ar' || s.mode === 'play' || designOf(s).nodes.length > 1 || s.revisions['no-ar']?.length || s.progress['no-ar']?.passed) {
    startPractice()
  }
  tutorial.set('move')
}

export function endTutorial(): void {
  tutorial.set(null)
  if (game.get().practiceReturn) {
    detailFor.set(null)
    leavePractice()
  }
}

// Só conta mudanças já confirmadas no histórico. Um arrasto solto no mesmo lugar não vale.
let previousHistory = game.get().past
game.subscribe(() => {
  const s = game.get()
  const committed = s.past !== previousHistory
  previousHistory = s.past
  const exercise = tutorial.get()
  if (!exercise) return
  if (s.levelId === 'maquina-maior') return
  if (s.levelId !== 'no-ar') {
    endTutorial()
    return
  }
  if (!committed || s.mode !== 'edit') return
  const before = s.past.at(-1)
  if (!before) return
  const design = designOf(s)
  const server = design.nodes.find((n) => n.kind === 'server')
  const old = before.nodes.find((n) => n.kind === 'server')
  if (exercise === 'move' && server && old && (old.x !== server.x || old.y !== server.y)) tutorial.set('remove')
  else if ((exercise === 'move' || exercise === 'remove') && old && !server && design.nodes.length < before.nodes.length) tutorial.set('undoPart')
  else if (exercise === 'undoPart' && server) tutorial.set('cut')
  else if (exercise === 'cut' && design.nodes.length === before.nodes.length && design.wires.length < before.wires.length) tutorial.set('undoWire')
  else if (exercise === 'undoWire' && design.wires.length) tutorial.set('run')
})

/** Um passo depende do que ainda falta. Aceita outra ordem, teclado, fios nos dois sentidos e ligação por toque. */
export function tutorialStep(s: GameState, exercise: Exercise | null, detailId: string | null): TutorialStep | null {
  if (!exercise || (s.levelId !== 'no-ar' && s.levelId !== 'maquina-maior')) return null
  const first = s.levelId === 'no-ar'
  const design = designOf(s)
  const selection = s.selection
  if (selection?.type === 'link') {
    return design.nodes.some((n) => resolveWire(design, selection.id, n.id).ok) ? 'choose' : 'noTarget'
  }
  const verdict = s.revealed && resultIsCurrent(s) ? s.result?.verdict : null
  const server = design.nodes.find((n) => n.kind === 'server')
  const direct = design.wires.some((w) => w.from === 'client-1' && w.to === server?.id)
  const stored = design.wires.some((w) => w.from === server?.id && w.to === 'db-1')
  const database = design.nodes.find((n) => n.kind === 'db')
  const directPath = direct && stored && design.nodes.length === 3
  const basic = directPath && database && sizeOf(database) === 1

  if (verdict?.passed) return first ? 'next' : 'done'
  if (s.mode === 'play') {
    if (!verdict) return !first && basic ? 'peak' : 'watch'
    if (overBudgetOnly(verdict)) return 'budget'
    const overloaded = verdict.causes.some((c) => c.reason === 'overload' && design.nodes[c.node]?.id === server?.id)
    return !first && basic && overloaded ? 'bottleneck' : 'report'
  }
  if (!first) {
    if (directPath && !basic) return 'smallDb'
    if (!basic) return verdict ? 'adjust' : 'tryDesign'
    if (server && sizeOf(server) === 2) return 'retry'
    if (!s.revisions[s.levelId]?.length && server && sizeOf(server) === 1) return 'testLoad'
    return detailId === server?.id ? 'resize' : 'inspect'
  }

  const before = s.past.at(-1)
  if (!server) {
    if (exercise === 'undoPart' && before?.nodes.some((n) => n.kind === 'server')) return 'undoPart'
    return 'server'
  }
  if (!design.wires.length && !s.revisions[s.levelId]?.length) {
    if (exercise === 'move') return 'move'
    if (exercise === 'remove') return 'remove'
  }
  if (!database) return 'database'
  if (exercise === 'undoWire' && !design.wires.length && before?.wires.length) return 'undoWire'
  if (exercise === 'cut' && design.wires.length === 1) return s.selection?.type === 'wire' ? 'cut' : 'selectWire'
  if (!direct) return 'clientWire'
  if (!stored) return 'dbWire'
  return 'run'
}
