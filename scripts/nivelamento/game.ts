import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { CauseGroup, LossBeside, Unhelpful } from '../../src/engine/evaluate.ts'
import type { Machine, PieceSpec, SPEED } from '../../src/engine/pieces.ts'
import type { Cause, ChoiceId, Design, Level, PieceKind, PieceNode, ReqKind, Requirement, SimEvent } from '../../src/engine/types.ts'
import type { GameLevel } from '../../src/game/levels.ts'
import type { Medal } from '../../src/game/medals.ts'
import type { Scope } from '../../src/game/scope.ts'

/** A pasta do jogo onde este programa mora. */
export const HOME = fileURLToPath(new URL('../../', import.meta.url))

export type Vocab = Record<ReqKind, { one: string; many: string; female?: boolean }>

export interface SheetText {
  title: string
  ask: string
  story: string[]
  scenario: string
  phases: string[]
  hints: string[]
  lesson: { title: string; body: string; vertical?: string }
}

interface CaseText {
  requests: Partial<Vocab>
  given: [string, string][]
  estimates: Record<string, { question: string; unit: string; how: string; explain: string }>
}

/** Os textos de uma escolha que não é de máquina, como o algoritmo do balanceador. */
interface ChoiceText {
  pick: string
  names: Record<string, string>
  does: Record<string, string>
  note: string
  facts?(level: GameLevel): string[]
}

/**
 * O pedaço dos textos do jogo que este programa lê. O contrato inteiro (`Messages`) puxa os
 * tipos da interface, que só existem no navegador.
 */
export interface Texts extends Record<ChoiceId, ChoiceText> {
  pieces: Record<PieceKind, { name: string; does: string; facts(spec: PieceSpec): string[] }>
  pieceName(piece: Pick<PieceNode, 'kind' | 'tag'>): string
  requests: Vocab
  levels: Record<string, SheetText>
  cases: Record<string, CaseText>
  advanced: Record<string, { requests: Partial<Vocab> }>
  requirement: { label(req: Requirement, requests: Vocab): string; value(type: Requirement['type'], value: number): string }
  machines: {
    facts(kind: PieceKind, machine: Machine, packets: NonNullable<Level['packets']>): string[]
    sheet: { rules: string[]; managed: string; speed: Record<keyof typeof SPEED, string> }
    /** Só existe nas versões do jogo que mostram a tabela dos pacotes. */
    packets?: { note: string; scan: string }
  }
  event(event: SimEvent, design: Design, words: { phases: string[]; requests: Vocab }): string
  idle(pieces: Pick<PieceNode, 'kind' | 'tag'>[]): string
  /** Só existe nas versões do jogo em que o laudo junta as peças iguais numa linha. */
  same?(others: { piece: Pick<PieceNode, 'kind' | 'tag'>; count: number }[]): string
  /** Só existe nas versões do jogo em que o laudo aponta a peça que não ajudou. */
  unhelpful?(item: Exclude<Unhelpful, { why: 'idle' }>, design: Design): string
  cause(cause: Cause, design: Design, requests: Vocab): string
  explain(cause: Cause, design: Design, scope: Scope): string
  advise(cause: Cause, design: Design, scope: Scope): { fix: string; note: string }
  report: {
    allServed(total: number): string
    lost(lost: number, total: number): string
    overBudget(cost: string, max: string): string
    unfinished: string
    tolerated: string
    /** Só existe nas versões do jogo em que qualquer servidor pode cair. */
    toleratedCase?: string
    /** Só existe nas versões do jogo em que o laudo diz onde o tempo foi gasto. */
    slow?(loss: LossBeside): string
    /** Só existe nas versões do jogo em que a cópia do cache pode vencer. */
    old?(loss: LossBeside): string
  }
  medals: { name: Record<Medal, string>; goal(success: string | null, cost: string): string; note(medal: Medal, goal: string): string }
  score: { brief(time: number, cost: number, timeLimit: string, costLimit: string): string }
  format: { money(value: number): string; seconds(ms: number): string; clockTime(ms: number): string; rate(value: number): string; number(value: number): string }
}

type Modules = typeof import('../../src/engine/evaluate.ts') &
  typeof import('../../src/engine/pieces.ts') &
  typeof import('../../src/game/levels.ts') &
  typeof import('../../src/game/medals.ts') &
  typeof import('../../src/game/points.ts') &
  typeof import('../../src/game/scope.ts') &
  typeof import('../../src/game/score.ts') &
  typeof import('../../src/game/solutions.ts')

/** O jogo carregado de uma pasta: as regras, as pranchas e os textos dos dois idiomas. */
/** `classified`: esta versão do jogo diz a classe de cada causa do laudo (`rootOf`). As antigas não. */
export type Game = Modules & { root: string; pt: Texts; en: Texts; classified: boolean }

const MODULES = ['engine/evaluate', 'engine/pieces', 'game/levels', 'game/medals', 'game/points', 'game/scope', 'game/score', 'game/solutions']

/**
 * Carrega o jogo de uma pasta. Quem mede é sempre este programa; o que muda é o jogo medido.
 * É o que deixa comparar a versão que está no ar com a que ainda vai sair.
 */
export async function loadGame(root: string = HOME): Promise<Game> {
  const src = resolve(root, 'src')
  if (!existsSync(join(src, 'game/levels.ts'))) throw new Error(`Não achei o jogo em ${root}: falta src/game/levels.ts.`)
  const load = (name: string) => import(pathToFileURL(join(src, `${name}.ts`)).href)
  const [pt, en, ...modules] = await Promise.all(['i18n/pt', 'i18n/en', ...MODULES].map(load))
  const game = Object.assign({}, ...modules, { root: resolve(root), pt: pt.pt, en: en.en })
  game.classified = typeof game.rootOf === 'function'
  // Nas versões sem `CHOICES`, a única escolha que não era de máquina era o algoritmo do balanceador.
  game.CHOICES ??= { balance: { kind: 'lb', options: game.BALANCES, open: (level: GameLevel) => level.packets !== undefined } }
  // Nas versões em que o laudo não juntava as peças iguais, cada causa era uma linha, e a única
  // peça que ele apontava como parada era a que não tinha recebido nada.
  game.grouped ??= (causes: Cause[]): CauseGroup[] => causes.map((cause) => ({ cause, members: [cause], total: cause.count }))
  game.unhelpful ??= (run: { stats: { received: number }[] }, design: Design): Unhelpful[] =>
    design.nodes.flatMap((n, node) => (n.kind !== 'client' && run.stats[node].received === 0 ? [{ node, why: 'idle' as const }] : []))
  return game
}

export function sheetById(game: Game, id: string): GameLevel {
  const level = game.SHEETS.find((l) => l.id === id)
  if (!level) throw new Error(`Não existe a prancha "${id}". As que existem: ${game.SHEETS.map((l) => l.id).join(', ')}.`)
  return level
}

/** O nome dos pedidos nesta folha: cada cliente chama os dele de um jeito. */
export function requestsOf(texts: Texts, level: GameLevel): Vocab {
  const own = level.kind === 'case' ? texts.cases[level.case].requests : level.kind === 'advanced' ? texts.advanced[level.id].requests : {}
  return { ...texts.requests, ...own }
}

/** "avançado 2 de 5", "pleno 5 de 11", "entrevista encurtador, etapa 2 de 3" */
export function placeOf(game: Game, level: GameLevel): string {
  const total = game.trackOf(level).length
  if (level.kind === 'case') return `entrevista ${level.case}, etapa ${level.number} de ${total}`
  return `${level.kind === 'advanced' ? 'avançado' : level.tier} ${level.number} de ${total}`
}
