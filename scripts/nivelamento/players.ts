import { mulberry32 } from '../../src/engine/rng.ts'
import type { Cause, Design, PieceKind } from '../../src/engine/types.ts'
import { debt, failed } from './sheet.ts'
import type { Build, Option, Part, Sheet, Tried } from './sheet.ts'

/**
 * Dois jogadores automáticos, uma mudança por ensaio.
 *
 * - `chute` não lê nada: faz qualquer mudança que a folha deixa. É o piso. Se ele aprova com
 *   facilidade, a prancha não pede nada de ninguém.
 * - `laudo` lê o recado que o jogo dá: escolhe uma das causas do laudo, segue uma das saídas
 *   que o conselho dela sugere e volta atrás quando piora. É a régua de dificuldade.
 *
 * Nenhum dos dois pensa. Servem pra comparar uma prancha com a outra, não pra dizer quanto
 * tempo uma pessoa leva.
 */
export type Style = 'chute' | 'laudo'

/** Por onde se começa: a folha como ela abre, com um servidor e um banco. Etapa de entrevista começa do que a anterior deixou. */
export function firstBuild(sheet: Sheet): Build {
  const { game, level } = sheet
  if (level.kind === 'case' && level.number > 1) return sheet.fromDesign(game.solve(game.trackOf(level)[level.number - 2]))
  let build = sheet.start
  for (const kind of ['server', 'db'] as const) if (!build.some((p) => p.kind === kind) && sheet.left(build, kind) > 0) build = [...build, sheet.piece(kind)]
  return build
}

// ───────────── ler o conselho ─────────────

/** O que o conselho está olhando: a montagem ensaiada e a peça acusada. */
interface Desk {
  sheet: Sheet
  build: Build
  accused: number
}

const has = (build: Build, kind: PieceKind) => build.some((p) => p.kind === kind)

/** Acrescenta peças que faltam. Nenhuma saída, se a prancha não deixa. */
function add({ sheet, build }: Desk, ...kinds: PieceKind[]): Build[] {
  let next = build
  for (const kind of kinds) {
    if (sheet.left(next, kind) <= 0) return []
    next = [...next, sheet.twin(next, kind)]
  }
  return [next]
}

const once = (kind: PieceKind) => (d: Desk) => (has(d.build, kind) ? [] : add(d, kind))

/** Troca a máquina da peça acusada (ou da que estiver em `at`) por uma que ganhe da dela em `measure`. */
function upgrade({ sheet, build, accused }: Desk, measure: (part: Part) => number, at = accused): Build[] {
  const part = build[at]
  if (!part || part.locked || !sheet.hasPower(part.kind)) return []
  return sheet
    .powers()
    .map((power) => ({ ...part, power }))
    .filter((next) => measure(next) > measure(part))
    .map((next) => build.map((p, i) => (i === at ? next : p)))
}

/** Quantos núcleos a peça tem. No modo básico, o tamanho dela. */
const cores = (sheet: Sheet) => (p: Part) => Math.floor(sheet.strength(p.power) / (sheet.advanced ? 1000 : 1))

/** Mais um servidor só serve com quem divida os pedidos. Sem balanceador, é ele que falta: sozinho, se já há outro servidor na folha. */
const moreServers = (d: Desk) => {
  if (has(d.build, 'lb')) return add(d, 'server')
  return d.build.filter((p) => p.kind === 'server').length > 1 ? add(d, 'lb') : add(d, 'lb', 'server')
}

/** Muda a escolha que não é de máquina numa peça deste tipo: pra qualquer outra opção, ou pra que o texto diz. */
const choose = (kind: PieceKind, to?: Option) => (d: Desk) =>
  d.sheet.moves(d.build).filter((next) => next.length === d.build.length && next.some((p, i) => p.kind === kind && p.option !== d.build[i].option && (!to || p.option === to)))

/** Em quantas das vezes quem lê o laudo segue o aviso de que uma peça não ajudou, e tira ela. */
const DROPS = 0.3

/** O laudo diz que falta força no banco, mesmo quando a causa é de outra peça: ela só está esperando por ele. */
const SLOW_DB = /com mais núcleos, o banco/

/**
 * As saídas que os textos do conselho sugerem, pelas palavras que eles usam. Se um texto
 * mudar e nenhuma palavra daqui aparecer nele, o teste deste programa acusa.
 */
const WAYS: [says: RegExp, way: (d: Desk) => Build[]][] = [
  // "E não de mais núcleos" é o conselho dizendo que núcleo não resolve: não conta como saída.
  [/máquina maior|(?<!não de )mais núcleos(?!, o banco)/, (d) => upgrade(d, cores(d.sheet))],
  [SLOW_DB, (d) => upgrade(d, cores(d.sheet), d.build.findIndex((p) => p.kind === 'db'))],
  [/servidores maiores/, (d) => d.build.flatMap((p, i) => (p.kind === 'server' && i !== d.accused ? upgrade(d, cores(d.sheet), i) : []))],
  // "Só mais memória troca a recusa por espera" é o conselho avisando do que não resolve.
  [/(?<!Só )mais memória/, (d) => upgrade(d, (p) => (typeof p.power === 'string' ? d.sheet.game.MACHINES[p.power].gb : 0))],
  [/mais servidores|mais de um servidor/, moreServers],
  [/até (?:um|cada) servidor|a peça que vai receber/, once('server')],
  [/um cache/, once('cache')],
  [/uma réplica/, once('replica')],
  [/mais uma réplica/, (d) => add(d, 'replica')],
  [/uma CDN/, once('cdn')],
  [/uma fila com workers/, (d) => (has(d.build, 'queue') ? [] : add(d, 'queue', 'worker'))],
  [/mais workers|um worker na fila/, (d) => add(d, 'worker')],
  [/um limitador/, once('limiter')],
  [/um disjuntor/i, once('breaker')],
  [/algoritmo|como o balanceador distribui/, choose('lb')],
  [/clique nos usuários/i, choose('client')],
  [/clique no cache/, choose('cache')],
  [/clicar no cache e fazer os outros esperarem/, choose('cache', 'one')],
  [/clicar no cache e deixar os outros receberem a antiga/, choose('cache', 'stale')],
  [/até (?:um|o) banco|no banco principal|o banco principal até/, once('db')],
]

/** A peça em que o laudo diz que falta força. Quase sempre é a da causa. */
export function weakPiece({ game, level }: Sheet, design: Design, cause: Cause): number {
  const { fix } = game.pt.advise(cause, design, game.scopeOf(level, design))
  if (SLOW_DB.test(fix)) return design.nodes.findIndex((n) => n.kind === 'db')
  // Lotou esperando outra peça: o laudo aponta ela, e é nela que o conselho mexe.
  return cause.behind ?? cause.node
}

/** Este programa entende o que o conselho manda fazer? */
export const understands = (fix: string): boolean => WAYS.some(([says]) => says.test(fix))

/** Tudo o que o conselho de uma causa manda fazer, separado por saída. Só entra o que a prancha deixa fazer. */
export function adviceFor(sheet: Sheet, build: Build, cause: Cause): Build[][] {
  const { game, level } = sheet
  const design = sheet.toDesign(build)
  const { fix } = game.pt.advise(cause, design, game.scopeOf(level, design))
  return WAYS.filter(([says]) => says.test(fix))
    .map(([, way]) => way({ sheet, build: sheet.group(build), accused: cause.behind ?? cause.node }))
    .filter((options) => options.length > 0)
}

// ───────────── jogar ─────────────

export interface Match {
  passed: boolean
  /** Tudo o que ensaiou, na ordem. A última montagem é com a que terminou. */
  path: Tried[]
  /** Quantos ensaios rodou. */
  tests: number
  /** Em quantos o laudo não deu nenhuma saída, e ele teve que chutar. */
  clueless: number
}

export function play(sheet: Sheet, style: Style, seed: number, cap: number): Match {
  const rng = mulberry32(seed)
  const pick = <T>(list: T[]): T => list[Math.floor(rng() * list.length)]
  let now = sheet.test(firstBuild(sheet))
  const path = [now]
  let clueless = 0
  for (let tests = 1; ; tests++) {
    if (now.result.passed || tests >= cap) return { passed: now.result.passed, path, tests, clueless }
    const [next, blind] = style === 'laudo' ? follow(sheet, now, rng, pick) : [pick(sheet.moves(now.build)), false]
    if (blind) clueless++
    const after = sheet.test(next)
    path.push(after)
    // Piorou: quem está lendo costuma desfazer. Nem sempre, senão nunca sairia do lugar.
    if (style === 'laudo' && debt(after.result) > debt(now.result) + 1e-9 && rng() < 0.7) continue
    now = after
  }
}

/** Uma jogada de quem lê o laudo. O segundo valor diz se faltou pista e foi no chute. */
function follow(sheet: Sheet, { build, result }: Tried, rng: () => number, pick: <T>(list: T[]) => T): [Build, boolean] {
  const others = result.checks.some((c) => !c.pass && c.req.type !== 'budget')
  if (failed(result, 'budget') && (!others || rng() < 0.5)) {
    const cheaper = sheet.moves(build).filter((next) => sheet.costOf(next) < result.cost)
    if (cheaper.length) return [pick(cheaper), false]
  }
  // O laudo diz que uma peça da folha não ajudou: quem lê às vezes tira ela, pra sobrar orçamento.
  if (result.useless.length && rng() < DROPS) {
    const count = (list: Build, kind: PieceKind) => list.filter((p) => p.kind === kind).length
    const kind = pick(result.useless)
    const without = sheet.moves(build).filter((next) => next.length === build.length - 1 && count(next, kind) === count(build, kind) - 1)
    if (without.length) return [pick(without), false]
  }
  // Das linhas que o laudo mostra, escolhe uma: mais vezes a que perdeu mais pedidos.
  const read = result.shown.map(({ cause, total }) => ({ total, ways: adviceFor(sheet, build, cause) })).filter(({ ways }) => ways.length)
  if (!read.length) return [pick(sheet.moves(build)), true]
  let x = rng() * read.reduce((sum, { total }) => sum + total, 0)
  const chosen = read.find(({ total }) => (x -= total) < 0) ?? read[0]
  return [pick(pick(chosen.ways)), false]
}

export interface Difficulty {
  /** Quantos ensaios até aprovar, na partida do meio. `null` se mais da metade não aprovou. */
  median: number | null
  /** De 0 a 1: quantas partidas aprovaram dentro do limite. */
  rate: number
  /** De 0 a 1: em quantos ensaios faltou pista. */
  clueless: number
  /** Com o que terminou cada partida aprovada. */
  endings: Tried[]
  /** As reprovadas que apareceram no caminho, uma vez cada. */
  failures: Tried[]
}

/** Ensaios que um jogador automático faz antes de desistir. */
export const CAP = 80

export function difficulty(sheet: Sheet, style: Style, games: number): Difficulty {
  const played = Array.from({ length: games }, (_, i) => play(sheet, style, 1000 + i, CAP))
  const tests = played.map((g) => (g.passed ? g.tests : Infinity)).sort((a, b) => a - b)
  const middle = tests[Math.floor(tests.length / 2)]
  const sum = (of: (g: Match) => number) => played.reduce((total, g) => total + of(g), 0)
  return {
    median: middle === Infinity ? null : middle,
    rate: sum((g) => Number(g.passed)) / games,
    clueless: sum((g) => g.clueless) / sum((g) => g.tests),
    endings: played.filter((g) => g.passed).map((g) => g.path[g.path.length - 1]),
    failures: [...new Set(played.flatMap((g) => g.path))].filter((t) => !t.result.passed),
  }
}
