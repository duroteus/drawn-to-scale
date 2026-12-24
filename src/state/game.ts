import { addPiece, addWire, canAdd, clampToSheet, covers, dragPiece, dropSpot, freeSpot, movePiece, removePiece, resolveWire, spliceInto, removeWire, resizePiece, restore, setChoice, setMachine, stepSize } from '../engine/design.ts'
import { runTest } from '../engine/evaluate.ts'
import { CHOICES, canResize, sizeOf } from '../engine/pieces.ts'
import type { Room } from '../engine/design.ts'
import type { ChoiceId, Choices, Design, MachineId, PieceKind, Requirement, SimResult, SimRun, Size, Verdict } from '../engine/types.ts'
import { WIDTHS, compact, homeOf, presetOf, rearrange, type Layout } from '../game/layout.ts'
import { ADVANCED, CASES, CASE_IDS, LEVELS, SHEETS, designKey, levelById, trackOf } from '../game/levels.ts'
import type { GameLevel } from '../game/levels.ts'
import type { Measure, Notice } from '../i18n/types.ts'
import { clock, clockView, seek, setClockSpeed, setOnDone, startClock, stopClock } from './clock.ts'
import { onSignIn, online, pullSave, pushSave, sendPending, submit } from '../online/online.ts'
import { pointsOf } from '../game/points.ts'
import { fingerprint, scoreDesign, successOf } from '../game/score.ts'
import { compareApproved } from '../game/medals.ts'
import type { LevelId } from '../game/levels.ts'
import { SAVE_REV, mergeSaves, rejudge, staleStart } from './merge.ts'
import type { Saved } from './merge.ts'
import { createStore } from './store.ts'

/** link é a primeira ponta escolhida por toque ou teclado, antes de escolher a segunda. */
/**
 * O que está escolhido na folha. Em `link`, `id` é a primeira ponta de um fio, e `marked` são as
 * outras pontas já marcadas com Ctrl ou Cmd apertado: ao soltar a tecla, liga em todas.
 */
export type Selection = { type: 'piece' | 'wire' | 'link'; id: string; marked?: string[] }

/**
 * Uma tentativa de ensaio, pra tabela de revisões da prancha. Guarda o número medido,
 * não a frase: quem escreve "96,9% atendidos" é o idioma em uso na hora de mostrar.
 */
export interface Revision {
  n: number
  passed: boolean
  /** O requisito principal e quanto ele mediu. Falta nas revisões guardadas por versões antigas. */
  main: Measure | null
  cost: number
  /** Modo avançado: a nota desta revisão, quando ela aprovou. */
  points?: number
  /**
   * O desenho que foi ensaiado, pra abrir de novo na folha. Fica só neste navegador: na
   * conta vai só o da melhor aprovação (`Progress.best`), que o progresso tem limite de tamanho.
   */
  design?: Design
}

export interface Progress {
  passed: boolean
  bestCost?: number
  /** A fração de pedidos atendidos na melhor aprovação: junto com o custo, decide a medalha. */
  bestSuccess?: number
  /** Modo avançado: a maior nota. Lá "melhor" é a nota mais alta, e não o custo mais baixo. */
  bestPoints?: number
  /** O desenho da melhor aprovação. É o que vai pra galeria quando o jogador entra. */
  best?: Design
  /** Em que revisão saiu a melhor aprovação. Falta no que foi guardado antes, ou veio de outro aparelho. */
  bestRev?: number
}

/** O desenho de uma revisão aberto na folha, e o que estava nela antes. */
export interface Reviewing {
  /** O número da revisão. `null` é a melhor aprovação, quando não se sabe em que revisão foi. */
  n: number | null
  design: Design
  back: Design
}

/** A linha de voz embaixo do desenho: avisos de ligação, dicas de uso. */
export interface Note {
  id: number
  /** O que dizer. A frase sai dos textos do idioma em uso (`notice`), na hora de mostrar. */
  notice: Notice
  tone: 'info' | 'bad'
}

export interface GameState {
  // ── guardado no navegador ──
  levelId: string
  designs: Record<string, Design>
  progress: Record<string, Progress>
  revisions: Record<string, Revision[]>
  hints: Record<string, number>
  /** As contas do começo das entrevistas, pela chave `caso:conta` ("encurtador:reads"). */
  estimates: Record<string, number>
  unlockAll: boolean
  /** As pranchas trancadas que o jogador abriu por um link: só elas, o resto segue a ordem. */
  invited: string[]
  speed: number
  // ── só da sessão ──
  /** Ao rever o tutorial, o projeto real fica intacto, inclusive o histórico de desfazer. */
  practiceReturn?: { state: GameState; time: number; playing: boolean }
  mode: 'edit' | 'play'
  selection: Selection | null
  /** Último ensaio da prancha atual, e o desenho exato que foi ensaiado. */
  result: SimResult | null
  resultDesign: Design | null
  /**
   * Quando a prancha roda um ensaio pra cada peça que pode cair: qual deles o jogador abriu
   * no laudo. `null` é o oficial, o pior deles, que é o que `result` guarda.
   */
  watching: number | null
  /** O laudo desse ensaio já saiu: a reprodução chegou ao fim, ou o jogador saiu dela. */
  revealed: boolean
  note: Note | null
  past: Design[]
  future: Design[]
  /** Peça da lista sob o cursor: a coluna de notas mostra a descrição dela. */
  peek: PieceKind | null
  /**
   * Os fios que o jogador acabou de puxar: um, ou todos os de um lote feito segurando Ctrl ou
   * Cmd. Enquanto o desenho não muda de novo, a folha oferece fazer as mesmas ligações nas
   * outras peças iguais (ver `restOf`).
   */
  lastWires: string[]
  /**
   * O jogador abriu na folha o desenho de uma revisão antiga. Vale enquanto ninguém mexer
   * nele (ver `reviewOf`): aí dá pra voltar ao que estava na folha, ou seguir a partir dele.
   */
  reviewing: Reviewing | null
}

const KEY = 'prancheta:v1'
const SPEEDS = [0.5, 1, 2, 4]
const MEASURES: Requirement['type'][] = ['success', 'fresh', 'p95', 'jobs', 'partner', 'budget']

/**
 * As revisões guardadas no navegador, conferidas campo a campo. Versões antigas do jogo
 * guardavam o resumo como frase pronta em português: essas ficam sem o resumo.
 */
/** O desenho de uma revisão guardada, se ele ainda serve pra prancha de hoje. */
function savedDesign(levelId: string, raw: unknown): Design | null {
  const level = SHEETS.find((l) => l.id === levelId)
  if (!level || !raw) return null
  try {
    // `restore` volta pro começo da prancha quando algo não bate: a diferença denuncia.
    const design = restore(raw, level)
    return fingerprint(design) === fingerprint(raw as Design) ? design : null
  } catch {
    return null
  }
}

function revisionsFrom(saved: unknown): Record<string, Revision[]> {
  const out: Record<string, Revision[]> = {}
  if (!saved || typeof saved !== 'object') return out
  for (const [id, list] of Object.entries(saved)) {
    if (!Array.isArray(list)) continue
    out[id] = list.flatMap((r: Partial<Revision> | null): Revision[] => {
      if (!r || typeof r.n !== 'number' || typeof r.passed !== 'boolean' || typeof r.cost !== 'number') return []
      const m = r.main
      const main = m && MEASURES.includes(m.type) && typeof m.value === 'number' ? { type: m.type, value: m.value } : null
      const design = savedDesign(id, r.design)
      return [{ n: r.n, passed: r.passed, main, cost: r.cost, ...(Number.isFinite(r.points) ? { points: r.points } : {}), ...(design ? { design } : {}) }]
    })
  }
  return out
}

function load(): GameState {
  let saved: unknown = {}
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}
  } catch {
    // Navegador sem armazenamento, ou dado corrompido: começa do zero.
  }
  return fromSaved(saved)
}

// ───────────── arranjo da folha ─────────────

/** Faixa de desenho inicial, escolhida pela folha ao se medir. */
let layout: Layout = 'wide'

/** As pranchas em que ninguém mexeu passam pro arranjo que cabe na tela. */
function arranged(s: GameState): GameState {
  let designs = s.designs
  const fix = (key: string, sheet: GameLevel) => {
    const current = designs[key]
    const next = current && rearrange(current, sheet, layout)
    if (next && next !== current) designs = { ...designs, [key]: next }
  }
  for (const level of [...LEVELS, ...ADVANCED]) fix(level.id, level)
  for (const id of CASE_IDS) fix(id, CASES[id][0])
  return designs === s.designs ? s : { ...s, designs }
}

/**
 * Progresso guardado antes de a medalha olhar os pedidos atendidos: só tinha o custo.
 * O desenho da melhor aprovação está guardado, e o ensaio é determinístico, então a
 * fração sai de rodar ele de novo (uma vez: depois fica guardada).
 */
function withSuccess(progress: Record<string, Progress>): Record<string, Progress> {
  let out = progress
  for (const [id, p] of Object.entries(progress)) {
    if (!p?.passed || p.bestSuccess != null || p.bestPoints != null || !p.best) continue
    const score = scoreDesign(id, p.best)
    if (score?.passed) out = { ...out, [id]: { ...p, bestSuccess: score.success } }
  }
  return out
}

/**
 * O estado do jogo a partir de um progresso guardado (do navegador ou da conta),
 * conferido campo a campo: o que não bate volta pro começo.
 */
function fromSaved(raw: unknown): GameState {
  const saved = (raw && typeof raw === 'object' ? raw : {}) as Partial<GameState>
  const rev = typeof (raw as Saved | null)?.rev === 'number' ? (raw as Saved).rev! : 1
  const designs: Record<string, Design> = {}
  for (const level of LEVELS) {
    const design = restore(saved.designs?.[level.id], level)
    // Prancha redesenhada depois que isto foi guardado: quem não tinha mexido nela recebe o começo novo.
    designs[level.id] = staleStart(rev, level.id, design, level.preset) ? structuredClone(level.preset) : design
  }
  // As etapas de uma entrevista dividem o desenho, e todas aceitam as mesmas peças.
  for (const id of CASE_IDS) designs[id] = restore(saved.designs?.[id], CASES[id][0])
  for (const level of ADVANCED) designs[level.id] = restore(saved.designs?.[level.id], level)
  const obj = <T>(v: unknown): Record<string, T> => (v && typeof v === 'object' ? (v as Record<string, T>) : {})
  const numbers = (v: unknown): Record<string, number> =>
    Object.fromEntries(Object.entries(obj<unknown>(v)).filter((e): e is [string, number] => Number.isFinite(e[1])))
  const levelId = SHEETS.some((l) => l.id === saved.levelId) ? saved.levelId! : LEVELS[0].id
  const state: GameState = {
    levelId,
    designs,
    // Aprovação de antes de a prancha virar outro exercício: fica, mas a medalha antiga não vale na nova.
    progress: withSuccess(rejudge(rev, obj<Progress>(saved.progress), scoreDesign)),
    revisions: revisionsFrom(saved.revisions),
    hints: obj<number>(saved.hints),
    estimates: numbers(saved.estimates),
    unlockAll: saved.unlockAll === true,
    invited: Array.isArray(saved.invited) ? SHEETS.map((l) => l.id as string).filter((id) => saved.invited!.includes(id)) : [],
    speed: SPEEDS.includes(saved.speed as number) ? (saved.speed as number) : 1,
    mode: 'edit',
    selection: null,
    result: null,
    resultDesign: null,
    watching: null,
    revealed: false,
    note: null,
    past: [],
    future: [],
    peek: null,
    lastWires: [],
    reviewing: null,
  }
  // Progresso salvo apontando pra uma folha trancada: abre na mais adiantada que ele libera.
  const level = levelById(levelId)
  if (!isUnlocked(state, level)) state.levelId = furthestOpen(state, level).id
  // O que foi salvo num celular e ninguém mexeu volta pro arranjo desta tela.
  return arranged(state)
}

export const game = createStore<GameState>(load())
setClockSpeed(game.get().speed)
setOnDone(reveal)

/** A parte do estado que fica guardada entre visitas. */
function snapshot(s: GameState): Saved {
  const base = s.practiceReturn?.state ?? s
  const { levelId, progress, revisions, hints, estimates, unlockAll, invited, speed } = base
  // Olhando uma revisão antiga, o que fica guardado é o desenho do jogador, não o que ele está olhando.
  const review = reviewOf(base)
  const designs = review ? { ...base.designs, [designKey(levelOf(base))]: review.back } : base.designs
  return { levelId, designs, progress, revisions, hints, estimates, unlockAll, invited, speed, rev: SAVE_REV }
}

/** O que sobe pra conta: tudo, menos o desenho de cada revisão (o progresso lá tem limite de tamanho). */
export function forAccount(saved: Saved): Saved {
  const revisions: Saved['revisions'] = {}
  for (const [id, list] of Object.entries(saved.revisions)) {
    revisions[id] = list.map((r) => {
      if (!r || typeof r !== 'object' || !('design' in r)) return r
      const { design: _, ...rest } = r as Revision
      return rest
    })
  }
  return { ...saved, revisions }
}

/** O desenho de uma prancha (ou de um caso) ainda está como ela começa? */
function isBlank(key: string, design: Design): boolean {
  const level = SHEETS.find((l) => l.id === key) ?? (CASE_IDS.includes(key as never) ? CASES[key as (typeof CASE_IDS)[number]][0] : undefined)
  return level ? fingerprint(design) === fingerprint(level.preset) : true
}

/** A conta já recebeu o progresso juntado? Antes disso, nada daqui sobe pra ela. */
let synced = false

// Quem entra junta o progresso deste aparelho com o da conta e leva pra galeria o que
// já tinha aprovado como visitante.
onSignIn(async () => {
  synced = false
  const remote = await pullSave()
  const local = snapshot(game.get())
  if (remote) {
    const merged = mergeSaves(local, snapshot(fromSaved(remote)), isBlank)
    if (JSON.stringify(merged) !== JSON.stringify(local)) {
      const next = fromSaved(merged)
      if (game.get().practiceReturn) {
        game.set((s) => ({ ...s, practiceReturn: { state: next, time: 0, playing: false } }))
      } else {
        stopClock()
        setClockSpeed(next.speed)
        game.set(next)
      }
    }
  }
  synced = await pushSave(forAccount(snapshot(game.get())))
  // Só o que a galeria ainda não tem desta conta, e poucas de cada vez (ver online/pending.ts).
  void sendPending(Object.entries(snapshot(game.get()).progress).flatMap(([levelId, p]): [string, Design][] => (p.passed && p.best ? [[levelId, p.best]] : [])))
})

/** Sobe o progresso pra conta, alguns segundos depois da última mudança. */
let pushTimer: ReturnType<typeof setTimeout> | undefined
function pushLater(): void {
  if (!synced || !online.get().player) return
  clearTimeout(pushTimer)
  pushTimer = setTimeout(() => void pushSave(forAccount(snapshot(game.get()))), 4000)
}

let saveTimer: ReturnType<typeof setTimeout> | undefined
let lastSaved = ''
game.subscribe(() => {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    const json = JSON.stringify(snapshot(game.get()))
    if (json === lastSaved) return
    lastSaved = json
    try {
      localStorage.setItem(KEY, json)
    } catch {
      // Sem armazenamento: o jogo segue, só não lembra na próxima visita.
    }
    pushLater()
  }, 250)
})

// ───────────── leitura ─────────────

export const levelOf = (s: GameState): GameLevel => levelById(s.levelId)
export const designOf = (s: GameState): Design => s.designs[designKey(levelOf(s))]

let drawn: { design: Design; layout: Layout; out: Design } | null = null

/**
 * O desenho como a folha mostra agora. No ensaio e no laudo, numa tela estreita, as peças
 * ficam juntas na largura dela (ver `compact`): ali só se olha, e um desenho feito na tela
 * larga caberia pela metade. No desenho, cada peça fica onde o jogador deixou.
 */
export function drawnOf(s: GameState): Design {
  const design = designOf(s)
  if (s.mode !== 'play' || layout === 'wide') return design
  if (drawn?.design !== design || drawn.layout !== layout) drawn = { design, layout, out: compact(design, WIDTHS[layout]) }
  return drawn.out
}

/** O desenho é o que está na folha? (As mesmas peças, ligações e escolhas; a posição não conta.) */
export function isOnSheet(s: GameState, design: Design): boolean {
  const current = designOf(s)
  return design === current || signature(design) === signature(current)
}

/** A revisão que o jogador está olhando na folha. Mexeu no desenho, deixou de ser ela. */
export function reviewOf(s: GameState): Reviewing | null {
  return s.reviewing && s.mode === 'edit' && designOf(s) === s.reviewing.design ? s.reviewing : null
}

/** A primeira folha de cada trilha está sempre aberta; as outras, depois de aprovar a anterior. */
/** O modo avançado está aberto? Abre quando todas as pranchas do projeto estão aprovadas. */
export function advancedOpen(s: Pick<GameState, 'progress' | 'unlockAll'>): boolean {
  return s.unlockAll || LEVELS.every((l) => s.progress[l.id]?.passed === true)
}

export function isUnlocked(s: GameState, level: GameLevel): boolean {
  if (s.unlockAll || s.invited.includes(level.id)) return true
  // O modo avançado só abre pra quem aprovou todas as pranchas do projeto.
  if (level.kind === 'advanced' && !advancedOpen(s)) return false
  if (level.number === 1) return true
  const previous = trackOf(level)[level.number - 2]
  return previous ? s.progress[previous.id]?.passed === true : true
}

const signatures = new WeakMap<Design, string>()

/** Guarda a assinatura enquanto o desenho for o mesmo, sem recalcular a cada interação. */
function signature(design: Design): string {
  let sig = signatures.get(design)
  if (sig === undefined) {
    // A galeria ignora a ordem. A reprodução usa os índices das peças e dos fios
    // gravados no ensaio, e a ordem dos fios também pode mudar o rodízio.
    sig = JSON.stringify([fingerprint(design), design.nodes.map((n) => n.id), design.wires.map((w) => w.id)])
    signatures.set(design, sig)
  }
  return sig
}

/**
 * O laudo ainda vale pro desenho que está na folha? Mover peças não muda o resultado
 * do ensaio. Acrescentar, tirar, religar ou reconfigurar uma peça muda, e aí as anotações
 * do revisor somem.
 */
export function resultIsCurrent(s: GameState): boolean {
  if (!s.result || !s.resultDesign) return false
  const design = designOf(s)
  return design === s.resultDesign || signature(design) === signature(s.resultDesign)
}

/** O laudo só fica disponível depois da primeira reprodução e enquanto o desenho ainda vale. */
export function hasReport(s: GameState): boolean {
  return s.revealed && resultIsCurrent(s)
}

/** O ensaio que está na tela: o oficial, ou o que o jogador abriu na lista do laudo. */
export function shownRun(s: GameState): SimRun | null {
  return (s.watching !== null && s.result?.cases?.all[s.watching]?.run) || s.result
}

/** O laudo do ensaio que está na tela. O que vale pra aprovar e pra nota é sempre `result.verdict`. */
export function shownVerdict(s: GameState): Verdict | null {
  return (s.watching !== null && s.result?.cases?.all[s.watching]?.verdict) || (s.result?.verdict ?? null)
}

// ───────────── avisos ─────────────

let noteId = 0
let noteTimer: ReturnType<typeof setTimeout> | undefined

export function say(notice: Notice, tone: Note['tone'] = 'info'): void {
  const id = ++noteId
  game.set((s) => ({ ...s, note: { id, notice, tone } }))
  clearTimeout(noteTimer)
  noteTimer = setTimeout(() => {
    game.set((s) => (s.note?.id === id ? { ...s, note: null } : s))
  }, 7000)
}

// ───────────── arranjo da folha ─────────────

export function setLayout(next: Layout): void {
  if (next === layout) return
  layout = next
  game.set(arranged)
}

// ───────────── edição do desenho ─────────────

/** O motivo da recusa anterior não se aplica ao novo fio. */
export function clearWireRefusal(): void {
  game.set((s) => (s.note?.notice.type === 'wire-refused' ? { ...s, note: null } : s))
}

/** Troca o desenho da prancha atual e guarda o anterior pra desfazer. */
function commit(next: Design, selection?: Selection | null): void {
  game.set((s) => {
    const current = designOf(s)
    if (next === current) return selection === undefined ? s : { ...s, selection }
    return {
      ...s,
      designs: { ...s.designs, [designKey(levelOf(s))]: next },
      past: [...s.past.slice(-60), current],
      future: [],
      note: s.note?.notice.type === 'wire-refused' ? null : s.note,
      selection: selection === undefined ? s.selection : selection,
      lastWires: [],
    }
  })
}

/**
 * Acrescenta uma peça. Sem posição, ela vai pro lugar de costume daquele tipo. Solta em
 * cima de um fio em que ela pode entrar (`into`), fica ali e entra no meio dele: é uma
 * ação só, e um Desfazer tira a peça e devolve o fio.
 */
export function place(kind: PieceKind, at?: { x: number; y: number }, into?: string | null): void {
  const s = game.get()
  if (s.mode !== 'edit') return
  const level = levelOf(s)
  if (!canAdd(designOf(s), level, kind)) {
    say({ type: 'none-left', kind }, 'bad')
    return
  }
  if (at && into) {
    const added = addPiece(designOf(s), kind, at.x, at.y)
    const spliced = spliceInto(added.design, added.id, into)
    if (spliced) {
      commit(spliced, { type: 'piece', id: added.id })
      return
    }
  }
  const home = homeOf(kind, level, layout)
  // Solta com o cursor, a peça fica no lugar vago mais perto dele. Vinda do clique, vai pro
  // lugar de costume do tipo dela, e as iguais se empilham numa coluna.
  const spot = at ? dropSpot(designOf(s), at.x, at.y) : freeSpot(designOf(s), home.x, home.y)
  const { design, id } = addPiece(designOf(s), kind, spot.x, spot.y)
  commit(design, { type: 'piece', id })
}

let drag: { id: string; start: Design; latest: Design } | null = null

/**
 * Durante o arrasto a peça fica exatamente embaixo do cursor, sem encaixar na malha e sem
 * encher o histórico de desfazer: o encaixe é ao soltar (`dragEnd`). Com `room`, ela pode
 * sair da folha até essa folga (é o caminho até a lixeira, na margem); sem ela, fica presa
 * na folha.
 */
export function dragTo(id: string, x: number, y: number, room?: Room): void {
  game.set((s) => {
    if (s.mode !== 'edit') return s
    const current = designOf(s)
    const before = current.nodes.find((n) => n.id === id)
    if (!before) return s
    if (drag?.id !== id || drag.latest !== current) drag = { id, start: current, latest: current }
    const next = dragPiece(current, id, x, y, room)
    const node = next.nodes.find((n) => n.id === id)!
    if (node.x === before.x && node.y === before.y) return s
    drag.latest = next
    return { ...s, designs: { ...s.designs, [designKey(levelOf(s))]: next } }
  })
}

/**
 * Onde a peça que está na mão vai encaixar se for solta agora. É a mesma conta de `dragEnd`:
 * o lugar que a folha destaca durante o arrasto é o lugar em que a peça fica.
 */
export function landingOf(id: string): { x: number; y: number } | null {
  const design = designOf(game.get())
  const node = design.nodes.find((n) => n.id === id)
  return node ? freeSpot(design, node.x, node.y, { moving: id }) : null
}

/**
 * Soltar na lixeira é uma ação só: Desfazer traz de volta a posição original e todos os
 * fios. Soltar uma peça sem fios em cima de um fio em que ela pode entrar (`into`) também:
 * ela muda de lugar e entra no meio dele de uma vez.
 */
export function dragEnd(action: 'move' | 'remove' | 'cancel' = 'move', into?: string | null): void {
  const gesture = drag
  drag = null
  if (!gesture) return
  const { start, latest, id } = gesture
  game.set((s) => {
    // Uma troca de prancha ou um Desfazer pode ter encerrado a edição enquanto o dedo estava na tela.
    if (s.mode !== 'edit' || designOf(s) !== latest) return s
    const key = designKey(levelOf(s))
    const before = start.nodes.find((n) => n.id === id)!
    const now = latest.nodes.find((n) => n.id === id)!
    // Ao soltar, a peça encaixa na linha mais próxima da malha. Solta fora da folha, sem
    // chegar na lixeira, ela volta pra dentro, na borda mais próxima. Solta em cima de outra
    // peça, vai pro lugar vago mais perto: duas no mesmo lugar parecem uma só.
    const inside = action === 'move' ? freeSpot(latest, now.x, now.y, { moving: id }) : clampToSheet(now.x, now.y)
    const settled = inside.x === now.x && inside.y === now.y ? latest : movePiece(latest, id, inside.x, inside.y)
    const moved = before.x !== inside.x || before.y !== inside.y
    const spliced = action === 'move' && into ? spliceInto(settled, id, into) : null
    const next = action === 'remove' ? removePiece(start, id) : spliced ? spliced : action === 'move' && moved ? settled : start
    if (next === start) return { ...s, designs: { ...s.designs, [key]: start } }
    return {
      ...s,
      designs: { ...s.designs, [key]: next },
      selection: action === 'remove' ? null : s.selection,
      past: [...s.past.slice(-60), start],
      future: [],
    }
  })
}

/**
 * Move com o teclado, um passo de grade por vez. Com outra peça no caminho, pula por cima
 * dela até o próximo lugar vago; sem lugar até a borda, fica onde está.
 */
export function nudge(id: string, dx: number, dy: number): void {
  const s = game.get()
  if (s.mode !== 'edit') return
  const design = designOf(s)
  const node = design.nodes.find((n) => n.id === id)
  if (!node) return
  let at = { x: node.x, y: node.y }
  for (;;) {
    const next = clampToSheet(at.x + dx, at.y + dy)
    if (next.x === at.x && next.y === at.y) return
    at = next
    if (!covers(design, at.x, at.y, id)) break
  }
  commit(movePiece(design, id, at.x, at.y))
}

/** Liga duas peças. Devolve se deu certo; se não deu, o motivo vai pra linha de voz. */
/** As peças que costumam vir em várias, todas com as mesmas ligações: ligar uma quase sempre quer dizer ligar as outras. */
const MANY: readonly PieceKind[] = ['server', 'worker']

/**
 * Um servidor chama o serviço de fora por um caminho só: direto, ou pelo disjuntor. O fio
 * novo tira o outro, senão sobra na folha um fio que não é usado (com os dois, o servidor
 * vai pelo disjuntor). Fica aqui, e não nas regras de ligação do motor, porque desenho já
 * guardado com os dois fios continua valendo.
 */
function onePathOut(design: Design, from: string, to: string): Design {
  const kind = (id: string) => design.nodes.find((n) => n.id === id)?.kind
  const other = kind(to) === 'breaker' ? 'partner' : kind(to) === 'partner' ? 'breaker' : null
  if (kind(from) !== 'server' || !other) return design
  const wires = design.wires.filter((w) => !(w.from === from && kind(w.to) === other))
  return wires.length === design.wires.length ? design : { nodes: design.nodes, wires }
}

/**
 * As ligações iguais às dos fios `wireIds` que ainda faltam: as outras peças do mesmo tipo da
 * origem, nos mesmos destinos (os outros servidores no cache e no banco), ou a mesma origem
 * nas outras peças do tipo do destino (o balanceador nos outros servidores, a fila nos outros
 * workers). `count` é quantas peças ganham fio: com três destinos, cada servidor conta uma vez.
 */
export function restOf(design: Design, wireIds: string[]): { kind: PieceKind; count: number; pairs: [string, string][] } | null {
  let kind: PieceKind | null = null
  const pairs: [string, string][] = []
  const pieces = new Set<string>()
  for (const id of wireIds) {
    const rest = restOfOne(design, id)
    if (!rest || (kind && rest.kind !== kind)) continue
    kind = rest.kind
    for (const pair of rest.pairs) {
      if (pairs.some(([a, b]) => a === pair[0] && b === pair[1])) continue
      pairs.push(pair)
      pieces.add(rest.side === 'from' ? pair[0] : pair[1])
    }
  }
  return kind && pairs.length ? { kind, count: pieces.size, pairs } : null
}

/** As ligações iguais à de um fio só, e de que lado delas estão as peças novas. */
function restOfOne(design: Design, wireId: string): { kind: PieceKind; side: 'from' | 'to'; pairs: [string, string][] } | null {
  const wire = design.wires.find((w) => w.id === wireId)
  const from = design.nodes.find((n) => n.id === wire?.from)
  const to = design.nodes.find((n) => n.id === wire?.to)
  if (!wire || !from || !to) return null
  const fits = (a: string, b: string): boolean => {
    const verdict = resolveWire(design, a, b)
    return verdict.ok && verdict.from === a
  }
  const linked = (a: string, b: string) => design.wires.some((w) => w.from === a && w.to === b)
  if (MANY.includes(from.kind)) {
    const pairs = design.nodes.filter((n) => n.kind === from.kind && n.id !== from.id && !linked(n.id, to.id) && fits(n.id, to.id)).map((n): [string, string] => [n.id, to.id])
    return pairs.length ? { kind: from.kind, side: 'from', pairs } : null
  }
  if (MANY.includes(to.kind) && (from.kind === 'lb' || from.kind === 'queue')) {
    const pairs = design.nodes.filter((n) => n.kind === to.kind && n.id !== to.id && !linked(from.id, n.id) && fits(from.id, n.id)).map((n): [string, string] => [from.id, n.id])
    return pairs.length ? { kind: to.kind, side: 'to', pairs } : null
  }
  return null
}

/** Os outros fios iguais a este: das outras peças do mesmo tipo pro mesmo destino, ou da mesma origem pras outras peças do tipo do destino. */
export function similarTo(design: Design, wireId: string | null): string[] {
  const wire = design.wires.find((w) => w.id === wireId)
  if (!wire) return []
  const kind = (id: string) => design.nodes.find((n) => n.id === id)?.kind
  const [from, to] = [kind(wire.from), kind(wire.to)]
  if (from && MANY.includes(from)) return design.wires.filter((w) => w.id !== wire.id && w.to === wire.to && kind(w.from) === from).map((w) => w.id)
  if (to && MANY.includes(to)) return design.wires.filter((w) => w.id !== wire.id && w.from === wire.from && kind(w.to) === to).map((w) => w.id)
  return []
}

export function connect(a: string, b: string): boolean {
  const s = game.get()
  if (s.mode !== 'edit') return false
  const before = designOf(s)
  const { design, verdict } = addWire(before, a, b)
  if (!verdict.ok) {
    say({ type: 'wire-refused', why: verdict.why }, 'bad')
    return false
  }
  const next = onePathOut(design, verdict.from, verdict.to)
  commit(next, s.selection?.type === 'link' ? null : undefined)
  // Daqui a folha oferece a mesma ligação nas outras peças iguais, até o desenho mudar de novo.
  game.set((now) => ({ ...now, lastWires: [`${verdict.from}>${verdict.to}`] }))
  const piece = (id: string | undefined) => before.nodes.find((n) => n.id === id)
  if (verdict.replaces) {
    // O fio dos usuários trocou de lugar: avisa de onde saiu e pra onde foi.
    const to = piece(verdict.to)
    if (to) say({ type: 'wire-moved', from: piece(verdict.movedFrom) ?? null, to })
  } else if (next !== design) {
    const from = piece(verdict.from)
    if (from) say({ type: 'path-swapped', piece: from, count: 1, direct: piece(verdict.to)?.kind === 'partner' })
  }
  return true
}

/** Faz nas outras peças iguais as ligações que acabaram de ser feitas. Tudo de uma vez: um Desfazer só. */
export function connectRest(): void {
  const s = game.get()
  if (s.mode !== 'edit') return
  const before = designOf(s)
  const rest = restOf(before, s.lastWires)
  if (!rest) return
  let design = before
  let swapped = 0
  let last: [string, string] | null = null
  for (const [a, b] of rest.pairs) {
    const step = addWire(design, a, b)
    if (!step.verdict.ok) continue
    const next = onePathOut(step.design, step.verdict.from, step.verdict.to)
    if (next !== step.design) swapped++
    design = next
    last = [step.verdict.from, step.verdict.to]
  }
  if (!last) return
  commit(design)
  if (swapped) {
    const from = before.nodes.find((n) => n.id === last![0])
    const direct = before.nodes.find((n) => n.id === last![1])?.kind === 'partner'
    if (from) say({ type: 'path-swapped', piece: from, count: swapped, direct })
  }
}

/** Tira o fio escolhido e os outros iguais a ele. Tudo de uma vez: um Desfazer só. */
export function disconnectSimilar(): void {
  const s = game.get()
  if (s.mode !== 'edit' || s.selection?.type !== 'wire') return
  const design = designOf(s)
  const gone = new Set([s.selection.id, ...similarTo(design, s.selection.id)])
  commit({ nodes: design.nodes, wires: design.wires.filter((w) => !gone.has(w.id)) }, null)
}

/**
 * Um segundo toque na origem cancela. Uma ligação inválida mantém a origem para tentar de novo.
 * `several`: com Ctrl ou Cmd apertado, o toque só marca a peça (ou desmarca), sem ligar ainda.
 */
export function pickEndpoint(id: string, several = false): void {
  const s = game.get()
  if (s.mode !== 'edit' || !designOf(s).nodes.some((n) => n.id === id)) return
  clearWireRefusal()
  if (s.selection?.type !== 'link') select({ type: 'link', id })
  else if (s.selection.id === id) {
    // Com a tecla apertada, um toque a mais na origem não desfaz o que já foi marcado.
    if (!several) select(null)
  } else if (several) mark(s.selection, id)
  else if (s.selection.marked?.length) {
    // A tecla foi solta fora da janela e o aviso não chegou: este toque fecha o lote, com ele junto.
    if (!s.selection.marked.includes(id)) mark(s.selection, id)
    connectMarked()
  } else connect(s.selection.id, id)
}

/** Marca (ou desmarca) mais uma ponta pro fio que sai de `link.id`. Peça que não pode ligar avisa, e não entra. */
function mark(link: Selection, id: string): void {
  const marked = link.marked ?? []
  if (marked.includes(id)) {
    game.set((s) => ({ ...s, selection: { ...link, marked: marked.filter((other) => other !== id) } }))
    return
  }
  const verdict = resolveWire(designOf(game.get()), link.id, id)
  if (!verdict.ok) return say({ type: 'wire-refused', why: verdict.why }, 'bad')
  game.set((s) => ({ ...s, selection: { ...link, marked: [...marked, id] } }))
}

/**
 * Soltou o Ctrl (ou o Cmd): liga a primeira ponta em todas as peças marcadas. Tudo de uma vez:
 * um Desfazer só. Sem nenhuma marcada, não faz nada, e a primeira ponta continua escolhida.
 */
export function connectMarked(): void {
  const s = game.get()
  if (s.mode !== 'edit' || s.selection?.type !== 'link' || !s.selection.marked?.length) return
  const before = designOf(s)
  let design = before
  let swapped = 0
  const made: [string, string][] = []
  for (const id of s.selection.marked) {
    const step = addWire(design, s.selection.id, id)
    if (!step.verdict.ok) continue
    const next = onePathOut(step.design, step.verdict.from, step.verdict.to)
    if (next !== step.design) swapped++
    design = next
    made.push([step.verdict.from, step.verdict.to])
  }
  if (!made.length) return select(null)
  const [from, to] = made[made.length - 1]
  commit(design, null)
  // Daqui a folha oferece as mesmas ligações nas outras peças iguais: todas as do lote, não só a última.
  game.set((now) => ({ ...now, lastWires: made.map(([a, b]) => `${a}>${b}`) }))
  if (swapped) {
    const piece = before.nodes.find((n) => n.id === from)
    const direct = before.nodes.find((n) => n.id === to)?.kind === 'partner'
    if (piece) say({ type: 'path-swapped', piece, count: swapped, direct })
  }
}

export function disconnect(wireId: string): void {
  const s = game.get()
  if (s.mode !== 'edit') return
  commit(removeWire(designOf(s), wireId), s.selection?.type === 'wire' && s.selection.id === wireId ? null : undefined)
}

export function removeSelected(): void {
  const s = game.get()
  if (s.mode !== 'edit' || !s.selection) return
  const design = designOf(s)
  if (s.selection.type === 'link') return select(null)
  if (s.selection.type === 'wire') {
    commit(removeWire(design, s.selection.id), null)
    return
  }
  const node = design.nodes.find((n) => n.id === s.selection!.id)
  if (!node) return
  if (node.fixed) {
    say({ type: 'fixed', piece: node }, 'bad')
    return
  }
  commit(removePiece(design, node.id), null)
}

/** Troca o tamanho de uma máquina, se a prancha deixa. Dá pra desfazer. */
export function resize(id: string, size: Size): void {
  const s = game.get()
  if (s.mode !== 'edit' || !levelOf(s).resize) return
  const design = designOf(s)
  const node = design.nodes.find((n) => n.id === id)
  if (!node) return
  if (!canResize(node.kind)) {
    say({ type: 'no-size', kind: node.kind }, 'bad')
    return
  }
  const next = resizePiece(design, id, size)
  if (next === design) return
  commit(next)
  say({ type: 'resized', piece: { kind: node.kind, tag: node.tag }, size })
}

/** Modo avançado: troca a máquina em que uma peça roda. Dá pra desfazer. */
export function chooseMachine(id: string, machine: MachineId): void {
  const s = game.get()
  if (s.mode !== 'edit' || !levelOf(s).packets) return
  const design = designOf(s)
  const next = setMachine(design, id, machine)
  if (next !== design) commit(next)
}

/** Modo avançado: troca uma escolha da peça que não é de máquina, como o algoritmo de um balanceador. Dá pra desfazer. */
export function choose<K extends ChoiceId>(id: string, what: K, value: Choices[K]): void {
  const s = game.get()
  if (s.mode !== 'edit' || !CHOICES[what].open(levelOf(s))) return
  const design = designOf(s)
  const next = setChoice(design, id, what, value)
  if (next !== design) commit(next)
}

/** Sobe (1) ou desce (-1) um tamanho a peça selecionada. É o que fazem as teclas + e −. */
export function resizeSelected(step: 1 | -1): void {
  const s = game.get()
  if (s.mode !== 'edit' || !levelOf(s).resize || s.selection?.type !== 'piece') return
  const id = s.selection.id
  const node = designOf(s).nodes.find((n) => n.id === id)
  if (!node) return
  if (!canResize(node.kind)) {
    say({ type: 'no-size', kind: node.kind }, 'bad')
    return
  }
  const size = stepSize(sizeOf(node), step)
  if (size) resize(id, size)
  else say({ type: 'size-limit', piece: { kind: node.kind, tag: node.tag }, max: step > 0 }, 'bad')
}

export function select(selection: Selection | null): void {
  game.set((s) => {
    const same =
      s.selection === selection ||
      (s.selection && selection && s.selection.type === selection.type && s.selection.id === selection.id)
    return same ? s : { ...s, selection }
  })
}

export function peek(kind: PieceKind | null): void {
  game.set((s) => (s.peek === kind ? s : { ...s, peek: kind }))
}

export function undo(): void {
  game.set((s) => {
    if (s.mode !== 'edit' || !s.past.length) return s
    const previous = s.past[s.past.length - 1]
    return {
      ...s,
      designs: { ...s.designs, [designKey(levelOf(s))]: previous },
      past: s.past.slice(0, -1),
      future: [designOf(s), ...s.future],
      selection: null,
    }
  })
}

export function redo(): void {
  game.set((s) => {
    if (s.mode !== 'edit' || !s.future.length) return s
    const [next, ...rest] = s.future
    return {
      ...s,
      designs: { ...s.designs, [designKey(levelOf(s))]: next },
      past: [...s.past, designOf(s)],
      future: rest,
      selection: null,
    }
  })
}

/** Volta a prancha ao que veio desenhado. Dá pra desfazer. */
export function resetSheet(): void {
  const s = game.get()
  if (s.mode !== 'edit') return
  commit(presetOf(levelOf(s), layout), null)
}

// ───────────── ensaio ─────────────

/**
 * Simula o ensaio inteiro de uma vez e começa a reprodução. O resultado já existe,
 * mas só conta (revisão, prancha aprovada) quando o laudo sai: ver `reveal`.
 */
export function runSheet(): void {
  const s = game.get()
  if (s.mode === 'play') return
  const design = designOf(s)
  const result = runTest(design, levelOf(s))
  // O relógio começa antes: quem redesenha por causa do novo estado já lê a duração certa.
  startClock(result)
  game.set({ ...s, mode: 'play', result, resultDesign: design, watching: null, revealed: false, selection: null, note: null, peek: null, reviewing: null })
}

/** Reproduz um ensaio já calculado, inclusive a partir do desenho. Não cria outra revisão.
 * Sem índice, repete o ensaio oficial. O carimbo e a nota não mudam ao assistir a outro caso. */
export function watchCase(index: number | null): void {
  const s = game.get()
  const run = index === null ? s.result : s.result?.cases?.all[index]?.run
  if (!run || !hasReport(s)) return
  startClock(run)
  game.set({ ...s, mode: 'play', watching: index, selection: null, note: null, peek: null })
}

/** O laudo sai: registra a revisão e, se passou, libera a próxima prancha. */
export function reveal(): void {
  const s = game.get()
  if (!s.result || s.revealed) return
  const { verdict } = s.result
  const list = s.revisions[s.levelId] ?? []
  // O que resume a tentativa: quantos pedidos foram atendidos (ou, sem esse requisito, o primeiro).
  const main = verdict.checks.find((c) => c.req.type === 'success') ?? verdict.checks[0]
  const was = s.progress[s.levelId]
  const level = levelOf(s)
  // Modo avançado: o que se guarda é a aprovação de maior nota. Nas outras, a mais barata.
  const points = level.kind === 'advanced' ? pointsOf(level, verdict) : null
  const revision: Revision = {
    n: (list[list.length - 1]?.n ?? 0) + 1,
    passed: verdict.passed,
    main: main ? { type: main.req.type, value: main.value } : null,
    cost: verdict.cost,
    ...(verdict.passed && points ? { points: points.total } : {}),
    ...(s.resultDesign ? { design: s.resultDesign } : {}),
  }
  const success = successOf(s.result)
  // Nas pranchas comuns fica a aprovação de medalha melhor e, empatando, a mais barata.
  const better =
    verdict.passed &&
    (!was?.passed || was.bestCost == null || compareApproved(s.levelId as LevelId, { cost: verdict.cost, success }, { cost: was.bestCost, success: was.bestSuccess ?? 1 }) < 0)
  let progress: Progress = was ?? { passed: false }
  if (verdict.passed && points) {
    progress =
      points.total > (was?.bestPoints ?? -1) || !was?.best
        ? { passed: true, bestCost: verdict.cost, bestPoints: points.total, best: s.resultDesign ?? undefined, bestRev: revision.n }
        : { ...was, passed: true }
  } else if (verdict.passed) {
    progress =
      better || !was?.best
        ? { passed: true, bestCost: verdict.cost, bestSuccess: success, best: s.resultDesign ?? undefined, bestRev: revision.n }
        : { ...was, passed: true }
  }
  // Aprovou: vai pra galeria (se o jogador entrou; senão, fica guardado pra quando entrar).
  if (!s.practiceReturn && verdict.passed && s.resultDesign) void submit(s.levelId, s.resultDesign)
  game.set({
    ...s,
    revealed: true,
    revisions: { ...s.revisions, [s.levelId]: [...list, revision].slice(-5) },
    progress: { ...s.progress, [s.levelId]: progress },
  })
}

/** Sai do ensaio e volta a desenhar. As anotações do revisor ficam até o desenho mudar. */
export function backToDrawing(): void {
  reveal()
  stopClock()
  game.set((s) => (s.mode === 'edit' ? s : { ...s, mode: 'edit', selection: null, watching: null }))
}

// ───────────── revisões ─────────────

/**
 * Põe na folha o desenho de uma revisão guardada (`'best'` é o da melhor aprovação). O que
 * estava na folha fica guardado: dá pra voltar a ele (`leaveRevision`) ou seguir a partir do
 * que abriu (`keepRevision`, ou é só mexer nele). Abrir outra revisão em seguida não perde o
 * desenho original.
 */
export function openRevision(which: number | 'best'): void {
  backToDrawing()
  const s = game.get()
  const progress = s.progress[s.levelId]
  const revision = which === 'best' ? undefined : s.revisions[s.levelId]?.find((r) => r.n === which)
  const design = which === 'best' ? progress?.best : revision?.design
  if (!design) return
  const review = reviewOf(s)
  const back = review ? review.back : designOf(s)
  // É o desenho que já está na folha: não há o que abrir.
  if (!review && signature(design) === signature(back)) return
  game.set({
    ...s,
    designs: { ...s.designs, [designKey(levelOf(s))]: design },
    // Um Desfazer também volta ao desenho original, uma vez só.
    past: review ? s.past : [...s.past.slice(-60), back],
    future: [],
    selection: null,
    note: null,
    reviewing: { n: which === 'best' ? (progress?.bestRev ?? null) : which, design, back },
  })
}

/** Segue a partir do desenho da revisão aberta: ele passa a ser o desenho da prancha. */
export function keepRevision(): void {
  game.set((s) => (s.reviewing ? { ...s, reviewing: null } : s))
}

/** Volta ao desenho que estava na folha antes de abrir a revisão. */
export function leaveRevision(): void {
  game.set((s) => {
    const review = reviewOf(s)
    if (!review) return s.reviewing ? { ...s, reviewing: null } : s
    return {
      ...s,
      designs: { ...s.designs, [designKey(levelOf(s))]: review.back },
      past: s.past[s.past.length - 1] === review.back ? s.past.slice(0, -1) : s.past,
      future: [],
      selection: null,
      reviewing: null,
    }
  })
}

// ───────────── navegação ─────────────

export function openSheet(levelId: string): void {
  const level = SHEETS.find((l) => l.id === levelId)
  if (!level || !isUnlocked(game.get(), level) || level.id === game.get().levelId) return
  // Quem só estava olhando uma revisão antiga deixa a prancha com o desenho que era dela.
  leaveRevision()
  // Sair no meio de um ensaio ainda conta como uma revisão da prancha que ficou pra trás.
  reveal()
  stopClock()
  game.set({
    ...game.get(),
    levelId,
    mode: 'edit',
    selection: null,
    result: null,
    resultDesign: null,
    watching: null,
    revealed: false,
    note: null,
    past: [],
    future: [],
    peek: null,
  })
}

/** A repetição do tutorial roda numa cópia descartável, sem gravar ensaios na conta. */
export function startPractice(): void {
  if (game.get().practiceReturn) return
  const state = game.get()
  const practiceReturn = { state, time: clock.t, playing: clockView.get().playing }
  stopClock()
  game.set({ ...fromSaved({ speed: state.speed }), practiceReturn })
}

export function leavePractice(): void {
  const original = game.get().practiceReturn
  if (!original) return
  stopClock()
  const s = arranged(original.state)
  setClockSpeed(s.speed)
  game.set(s)
  const run = shownRun(s)
  if (s.mode === 'play' && run) {
    startClock(run)
    seek(original.time, !original.playing)
  }
}

/** A folha seguinte na mesma trilha: a próxima prancha, ou a próxima etapa da entrevista. */
export function nextLevel(s: GameState): GameLevel | undefined {
  const level = levelOf(s)
  return trackOf(level)[level.number]
}

/** Guarda uma das contas do começo da entrevista. */
export function answerEstimate(key: string, value: number): void {
  if (!Number.isFinite(value)) return
  game.set((s) => (s.estimates[key] === value ? s : { ...s, estimates: { ...s.estimates, [key]: value } }))
}

/** Mostra a próxima dica da prancha. `total` é quantas dicas ela tem (as dicas são texto, ficam com o idioma). */
export function showHint(total: number): void {
  game.set((s) => {
    const shown = s.hints[s.levelId] ?? 0
    if (shown >= total) return s
    return { ...s, hints: { ...s.hints, [s.levelId]: shown + 1 } }
  })
}

/** Abre uma prancha trancada pra quem chegou nela por um link. As outras continuam trancadas. */
export function openInvited(level: GameLevel): void {
  game.set((s) => (isUnlocked(s, level) ? s : { ...s, invited: [...s.invited, level.id] }))
  openSheet(level.id)
}

export function unlockEverything(): void {
  game.set((s) => ({ ...s, unlockAll: true }))
}

/**
 * A folha mais adiantada que o progresso abre na mesma trilha. Serve pra quando a folha
 * aberta fica trancada: ao voltar a seguir a ordem, ou num progresso salvo que não bate mais.
 */
export function furthestOpen(s: GameState, level: GameLevel): GameLevel {
  // Trilha inteira trancada (o modo avançado, antes de abrir): volta pras pranchas do projeto.
  const track = isUnlocked(s, trackOf(level)[0]) ? trackOf(level) : LEVELS
  let open = track[0]
  for (const l of track) {
    if (!isUnlocked(s, l)) break
    open = l
  }
  return open
}

/** Desfaz o "destravar todas": as folhas voltam a abrir uma depois da outra. */
export function relock(): void {
  const s = { ...game.get(), unlockAll: false }
  const level = levelOf(s)
  if (isUnlocked(s, level)) {
    game.set(s)
    return
  }
  // A folha aberta ficou trancada: vai pra mais adiantada que o progresso abre, como em openSheet.
  reveal()
  stopClock()
  game.set({
    ...s,
    levelId: furthestOpen(s, level).id,
    mode: 'edit',
    selection: null,
    result: null,
    resultDesign: null,
    watching: null,
    revealed: false,
    note: null,
    past: [],
    future: [],
    peek: null,
  })
}

export function setSpeed(speed: number): void {
  if (!SPEEDS.includes(speed)) return
  game.set((s) => ({ ...s, speed }))
  setClockSpeed(speed)
}

export { SPEEDS }
