import type { PieceKind } from '../engine/types.ts'
import { CASES, CASE_IDS, LEVELS, SHEETS, TIERS } from '../game/levels.ts'
import type { CaseId, GameLevel, Tier } from '../game/levels.ts'
import type { Messages } from '../i18n/types.ts'
import type { GameState } from '../state/game.ts'

const tierArt: Record<Tier, PieceKind> = { tutorial: 'server', junior: 'lb', pleno: 'cache', senior: 'replica' }
const caseArt: Partial<Record<CaseId, PieceKind>> = { encurtador: 'cdn', notificacoes: 'queue', video: 'worker', loja: 'breaker', feed: 'replica', api: 'limiter' }
export const PAGE_SIZE = 10
export const FILTERS = ['all', 'started', 'new', 'complete'] as const
export type Filter = (typeof FILTERS)[number]

export interface SheetGroup {
  id: string
  title: string
  art: PieceKind
  levels: GameLevel[]
  passed: number
  status: Exclude<Filter, 'all'>
}

export function catalog(t: Messages, progress: GameState['progress']) {
  function group(id: string, title: string, art: PieceKind, levels: GameLevel[]): SheetGroup {
    const passed = levels.filter((l) => progress[l.id]?.passed).length
    const attempted = levels.some((l) => progress[l.id])
    const status = passed === levels.length ? 'complete' : attempted ? 'started' : 'new'
    return { id, title, art, levels, passed, status }
  }
  const project = TIERS.map((id) => group(id, t.tiers[id].name, tierArt[id], LEVELS.filter((l) => l.tier === id)))
  const interviews = CASE_IDS.map((id) => group(id, t.cases[id].title, caseArt[id] ?? 'server', CASES[id]))
  // Enquanto couberem numa página, as entrevistas mantêm a ordem do jogo.
  if (interviews.length > PAGE_SIZE) {
    interviews.sort((a, b) => FILTERS.indexOf(a.status) - FILTERS.indexOf(b.status) || a.title.localeCompare(b.title, t.tag))
  }
  return { project, interviews }
}

export function suggestedGroup(groups: SheetGroup[]) {
  return groups.find((g) => g.status === 'started') ?? groups.find((g) => g.status === 'new') ?? groups[0]
}

export function interviewPage(groups: SheetGroup[], filter: Filter, page: number) {
  const matches = filter === 'all' ? groups : groups.filter((g) => g.status === filter)
  const last = Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1)
  const start = Math.min(page, last) * PAGE_SIZE
  return { groups: matches.slice(start, start + PAGE_SIZE), start, total: matches.length }
}

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ')

/** O contexto acompanha o resultado, mesmo quando várias entrevistas têm a mesma etapa. */
export function sheetContext(t: Messages, level: GameLevel) {
  if (level.kind === 'case') return t.cases[level.case].title
  if (level.kind === 'project') return `${t.index.project} · ${t.tiers[level.tier].name}`
  return t.index.advanced
}

export function searchSheets(t: Messages, query: string) {
  if (!query.trim()) return []
  const terms = normalize(query).split(' ')
  return SHEETS.filter((level) => {
    const { title, ask, lesson } = t.levels[level.id]
    const track = level.kind === 'case' ? t.index.interviews : level.kind === 'project' ? t.block.project : ''
    const text = normalize([track, sheetContext(t, level), title, ask, lesson.title].join(' '))
    return terms.every((term) => text.includes(term))
  })
}
