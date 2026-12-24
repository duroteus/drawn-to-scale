import { mulberry32 } from '../../src/engine/rng.ts'
import type { Cause, Design, MachineId, PieceKind, Requirement, Size } from '../../src/engine/types.ts'
import type { GameLevel } from '../../src/game/levels.ts'
import { adviceFor, difficulty, firstBuild, weakPiece } from './players.ts'
import type { Difficulty } from './players.ts'
import { CAUSE_CLASSES, Sheet, debt, failed } from './sheet.ts'
import type { CauseClass } from './sheet.ts'
import type { Build, Option, Result, Tried } from './sheet.ts'

/**
 * As provas. Nenhuma sabe o que cada prancha quer ensinar nem o que se espera achar nela:
 * só contam o que acontece. Quem julga lê os números depois.
 */

/** Em quantas das montagens conferidas aquilo aconteceu, com a primeira delas de exemplo. */
export interface Tally {
  count: number
  of: number
  example: Build | null
}

export const tally = (): Tally => ({ count: 0, of: 0, example: null })

export function note(out: Tally, hit: boolean, build: Build): void {
  out.of++
  if (!hit) return
  out.count++
  out.example ??= build
}

/** Uma amostra de até `limit`, espalhada pela lista inteira. */
export function sampled<T>(list: T[], limit: number): T[] {
  const step = Math.max(1, Math.ceil(list.length / limit))
  return list.filter((_, i) => i % step === 0)
}

// ───────────── procurar montagens ─────────────

/** Escolhas de `n` peças iguais, sem repetir as que só mudam a ordem. */
function multisets<T>(n: number, options: readonly T[]): T[][] {
  if (n === 0) return [[]]
  return options.flatMap((option, i) => multisets(n - 1, options.slice(i)).map((rest) => [option, ...rest]))
}

/** Todas as montagens que cabem no orçamento. Só no modo básico: com três tamanhos, dá pra passar por todas. */
export function everyBuild(sheet: Sheet): Build[] {
  const { start, level } = sheet
  let builds: Build[] = [start.filter((p) => !sheet.hasPower(p.kind) && !(p.kind in level.inventory))]
  const kinds = new Set([...start.filter((p) => sheet.hasPower(p.kind)).map((p) => p.kind), ...(Object.keys(level.inventory) as PieceKind[])])
  for (const kind of kinds) {
    const fixed = start.filter((p) => p.kind === kind)
    const choices: Build[] = []
    // As que já vêm na folha podem ficar sem fio, desde que sobre alguma no lugar.
    for (let loose = 0; loose <= (kind === 'server' ? fixed.length : 0); loose++) {
      for (let added = 0; added <= (level.inventory[kind] ?? 0); added++) {
        const parts = [...fixed.map((p, i) => ({ ...p, loose: i >= fixed.length - loose })), ...Array.from({ length: added }, () => sheet.piece(kind))]
        const used = parts.filter((p) => !p.loose)
        if (loose && !used.length) continue
        if (!sheet.hasPower(kind)) choices.push(parts)
        else {
          for (const powers of multisets<Size | MachineId>(used.length, [...sheet.powers()].reverse())) {
            choices.push([...used.map((p, i) => ({ ...p, power: powers[i] })), ...parts.filter((p) => p.loose)])
          }
        }
      }
    }
    builds = builds.flatMap((build) => choices.map((parts) => [...build, ...parts])).filter((build) => sheet.costOf(build) <= sheet.budget)
  }
  return builds
}

interface Climb {
  /** Quantos ensaios novos rodar. */
  tests: number
  /** Só anda por montagens que respeitam isto. */
  allow?: (build: Build) => boolean
}

/**
 * Procura montagens melhores a partir das que já foram ensaiadas: olha em volta das de maior
 * nota (ou das que estão mais perto de passar, se nenhuma passa) e repete.
 */
export function climb(sheet: Sheet, { tests, allow = () => true }: Climb): void {
  const expanded = new Set<string>()
  const worth = ({ result }: Tried) => (result.passed ? 1000 + (result.points ?? -result.cost / 100) : -debt(result))
  const before = sheet.seen.size
  while (sheet.seen.size - before < tests) {
    const edge = [...sheet.seen].filter(([key, { build }]) => !expanded.has(key) && allow(build))
    if (!edge.length) return
    edge.sort((a, b) => worth(b[1]) - worth(a[1]))
    for (const [key, { build }] of edge.slice(0, 10)) {
      expanded.add(key)
      for (const next of sheet.moves(build)) {
        if (sheet.seen.size - before >= tests) return
        if (allow(next) && sheet.costOf(next) <= sheet.budget) sheet.test(next)
      }
    }
  }
}

/** Montagens sorteadas dentro do orçamento, com servidor e banco: o quanto se acerta sem escolher. */
export function drawBuilds(sheet: Sheet, wanted: number): Build[] {
  const rng = mulberry32(4242)
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]
  const kinds = Object.keys(sheet.level.inventory) as PieceKind[]
  const out: Build[] = []
  for (let tries = 0; out.length < wanted && tries < wanted * 50; tries++) {
    let build = sheet.start
    for (const kind of kinds) {
      const floor = (kind === 'server' || kind === 'db') && !build.some((p) => p.kind === kind) ? 1 : 0
      const n = floor + Math.floor(rng() * (sheet.level.inventory[kind]! - floor + 1))
      for (let i = 0; i < n; i++) build = [...build, sheet.piece(kind)]
    }
    build = build.map((p) => ({ ...p, power: p.locked || !sheet.hasPower(p.kind) ? p.power : pick(sheet.powers()), option: p.option && pick(sheet.choiceOf(p.kind)!.options) }))
    if (sheet.costOf(build) <= sheet.budget) out.push(build)
  }
  return out
}

// ───────────── o que faz falta ─────────────

export interface Without {
  /** O que ficou de fora: "sem cache", "só round". */
  label: string
  /** A melhor montagem que passa assim mesmo. */
  best: Tried | null
}

/** O melhor resultado abrindo mão de cada coisa. É o que diz se a prancha pede mesmo o que ensina. */
function whatIsNeeded(sheet: Sheet, tests: number): Without[] {
  const { level, start } = sheet
  const rules: { label: string; allow: (build: Build) => boolean }[] = []
  const added = (build: Build, kind: PieceKind) => build.filter((p) => p.kind === kind && !p.fixed).length
  for (const kind of Object.keys(level.inventory) as PieceKind[]) {
    const given = start.some((p) => p.kind === kind)
    // Sem servidor ou sem banco nada funciona: não há o que medir.
    if (!given && (kind === 'server' || kind === 'db')) continue
    rules.push({ label: given ? `sem pôr mais ${kind}` : `sem ${kind}`, allow: (build) => added(build, kind) === 0 })
  }
  rules.push({ label: 'com um servidor só', allow: (build) => build.filter((p) => p.kind === 'server' && !p.loose).length <= 1 })
  for (const { kind, options } of usableChoices(sheet)) {
    for (const option of options) rules.push({ label: `${kind} só em ${option}`, allow: (build) => build.every((p) => p.kind !== kind || p.option === option) })
  }
  return rules.map(({ label, allow }) => {
    if (tests) climb(sheet, { tests, allow })
    return { label, best: sheet.byWorth(sheet.passing().filter((t) => allow(t.build)))[0] ?? null }
  })
}

/** As escolhas que não são de máquina, nas peças que esta prancha tem. */
const usableChoices = (sheet: Sheet) => sheet.choices.filter(({ kind }) => sheet.start.some((p) => p.kind === kind) || sheet.level.inventory[kind])

// ───────────── quem cai ─────────────

export interface Victims {
  /** Como a prancha escolhe a peça atingida, e quando. */
  rule: 'busiest' | 'first' | 'each' | 'named'
  kind: PieceKind | null
  at: number
  type: 'crash' | 'fault' | 'slow'
  /** Das aprovadas achadas: quantas foram conferidas, e quantas delas reprovam quando a peça atingida é outra do mesmo tipo. */
  checked: number
  lucky: number
  /** O mesmo, só com as montagens em que terminaram as partidas de quem segue o laudo. */
  endings: { checked: number; lucky: number }
  bestLucky: Tried | null
  bestFirm: Tried | null
}

/** Troca quem é atingido. A montagem que só passa com a vítima oficial foi feita pra ela. */
export function whoFalls(sheet: Sheet, endings: Tried[], limit: number): Victims | null {
  const event = sheet.level.events[0]
  if (!event) return null
  const base = { at: event.at, type: event.type, checked: 0, lucky: 0, endings: { checked: 0, lucky: 0 }, bestLucky: null, bestFirm: null }
  if (!('pick' in event.target) || sheet.single(event.target.kind)) return { ...base, rule: 'named', kind: null }
  const { pick: rule, kind } = event.target
  const out: Victims = { ...base, rule, kind }
  if (rule === 'each') return out
  const known = new Map<Tried, boolean>()
  const firm = (tried: Tried): boolean => {
    const design = sheet.toDesign(tried.build)
    const answer = known.get(tried) ?? design.nodes.filter((n) => n.kind === kind).every(({ id }) => sheet.game.runTest(design, sheet.aimedAt(id)).verdict.passed)
    known.set(tried, answer)
    return answer
  }
  out.endings = { checked: endings.length, lucky: endings.filter((tried) => !firm(tried)).length }
  // As melhores, que são as que alguém copiaria, e uma amostra das outras.
  const passing = sheet.byWorth(sheet.passing())
  const step = Math.max(1, Math.ceil(passing.length / limit))
  const list = passing.filter((_, i) => i < limit / 2 || i % step === 0).slice(0, limit)
  out.checked = list.length
  out.lucky = list.filter((tried) => !firm(tried)).length
  out.bestLucky = list.find((tried) => !firm(tried)) ?? null
  out.bestFirm = list.find(firm) ?? null
  return out
}

// ───────────── como as partidas terminam ─────────────

/** De 0 a 1: em quantas partidas aprovadas de quem segue o laudo cada peça e cada opção aparece. */
function whatTheyUse(sheet: Sheet, endings: Tried[]): { kinds: [PieceKind, number][]; choices: { kind: PieceKind; options: [Option, number][] }[] } {
  const share = (test: (build: Build) => boolean) => (endings.length ? endings.filter((t) => test(t.build)).length / endings.length : 0)
  const kinds = [...new Set([...sheet.start.filter((p) => p.kind === 'lb').map((p) => p.kind), ...(Object.keys(sheet.level.inventory) as PieceKind[])])]
  const starts = (kind: PieceKind) => sheet.start.filter((p) => p.kind === kind).length
  return {
    kinds: kinds.map((kind) => [kind, share((build) => build.filter((p) => p.kind === kind).length > (kind === 'lb' ? 0 : starts(kind)))]),
    choices: usableChoices(sheet).map(({ kind, options }) => ({ kind, options: options.map((option) => [option, share((build) => build.some((p) => p.kind === kind && p.option === option))]) })),
  }
}

// ───────────── o acidente ─────────────

/** Das reprovadas que cabem no orçamento: quantas passariam se o acidente não acontecesse. Zero é um acidente que não muda nada. */
function withoutAccident(sheet: Sheet, failing: Tried[], limit: number): Tally | null {
  if (!sheet.level.events.length) return null
  const calm: GameLevel = { ...sheet.level, events: [] }
  const out = tally()
  for (const { build } of sampled(failing, limit)) note(out, sheet.run(build, calm).passed, build)
  return out
}

// ───────────── sorte ─────────────

export interface Luck {
  draws: number
  /** Em quantos sorteios de tráfego cada uma passa. */
  reference: number
  top: { tried: Tried; passes: number }[]
  /** Das aprovadas: quantas reprovariam na maioria dos sorteios. Das reprovadas por pouco num requisito só: quantas passariam na maioria. */
  passed: { checked: number; flipped: number }
  failed: { checked: number; flipped: number }
  /**
   * Das aprovadas com máquinas diferentes: quantas mudam de resultado com as mesmas peças em outra
   * ordem. Sem balanceador os usuários só falam com o primeiro servidor: aí trocar a ordem é trocar
   * o desenho, e não entra na conta.
   */
  order: { checked: number; flipped: number }
}

export function passesWithOtherTraffic(sheet: Sheet, design: Design, draws: number, level: GameLevel = sheet.level): number {
  let passes = 0
  for (let i = 1; i <= draws; i++) if (sheet.game.runTest(design, sheet.reseeded(i, level)).verdict.passed) passes++
  return passes
}

function luck(sheet: Sheet, draws: number, sample: number): Luck {
  const passing = sheet.byWorth(sheet.passing())
  const near = [...sheet.seen.values()].filter(({ result }) => !result.passed && !failed(result, 'budget') && result.checks.filter((c) => !c.pass).length === 1 && debt(result) < 0.1)
  const few = 7
  const majority = (tried: Tried) => passesWithOtherTraffic(sheet, sheet.toDesign(tried.build), few) > few / 2
  const [good, bad] = [sampled(passing, sample), sampled(near, sample)]
  const shared = (build: Build) => build.some((p) => p.kind === 'lb') || build.filter((p) => p.kind === 'server').length < 2
  const mixed = sampled(passing.filter(({ build }) => shared(build) && sheet.say(sheet.tidy(build)) !== sheet.say(sheet.tidy(build, true))), sample)
  return {
    draws,
    reference: passesWithOtherTraffic(sheet, sheet.game.solve(sheet.level), draws),
    top: passing.slice(0, 5).map((tried) => ({ tried, passes: passesWithOtherTraffic(sheet, sheet.toDesign(tried.build), draws) })),
    passed: { checked: good.length, flipped: good.filter((t) => !majority(t)).length },
    failed: { checked: bad.length, flipped: bad.filter(majority).length },
    order: { checked: mixed.length, flipped: mixed.filter(({ build }) => !sheet.run(sheet.tidy(build)).passed || !sheet.run(sheet.tidy(build, true)).passed).length },
  }
}

// ───────────── o laudo ─────────────

/** As causas que falam de espera ou de peça cheia. */
const WEAK: Cause['reason'][] = ['timeout', 'no-answer', 'overload', 'memory', 'late']

/** As que dizem que faltou força numa peça: são as que dá pra conferir dando força a ela. A cópia vencida é culpa de um banco que demora a montar a nova. */
const BLAMES: Cause['reason'][] = [...WEAK, 'old']

export interface Accusation {
  kind: PieceKind
  accused: number
  /** Com a peça acusada 16 vezes mais forte, a perda (ou a demora, se era dela que o laudo falava) continuava igual ou maior. */
  innocent: number
  /** Nesses casos, que tipo de peça resolveria se fosse mais forte. */
  culprits: Partial<Record<PieceKind | 'nenhuma', number>>
  example: { build: Build; cause: Cause } | null
}

export interface ReportCheck {
  /** Montagens reprovadas que o jogador que lê o laudo encontrou no caminho. */
  sample: number
  accusations: Accusation[]
  /** Nenhuma saída sugerida, de nenhuma das causas mostradas, melhora alguma coisa. */
  deadEnds: Tally
  /** O laudo diz que um servidor vizinho tinha núcleo livre, e dividir os pedidos de outro jeito não diminui nada. */
  noRoom: Tally
  /** O laudo diz que boa parte do que chega na peça é repetição, e o que ele manda fazer pra repetir menos não diminui nada. */
  noWaste: Tally
  /** Reprovou no tempo de resposta, e nenhuma causa mostrada fala de espera ou de peça cheia. */
  silent: Tally
  /** O mesmo, contando só as que reprovaram no tempo e em mais nada. */
  silentAlone: Tally
}

/** Uma máquina que não existe no jogo: serve pra perguntar "e se esta peça não fosse o problema?". */
const HUGE = 'X64' as MachineId

function stronger(sheet: Sheet, design: Design, which: (id: string, kind: PieceKind) => boolean): Design {
  const { MACHINES } = sheet.game
  MACHINES[HUGE] ??= { id: HUGE, family: 'general', vcpu: 64, gb: 512, cost: 0 }
  const boost = sheet.advanced ? { machine: HUGE } : { size: 64 as Size }
  return { ...design, nodes: design.nodes.map((n) => (sheet.hasPower(n.kind) && which(n.id, n.kind) ? { ...n, ...boost } : n)) }
}

export function reportCheck(sheet: Sheet, failing: Tried[], limit: number): ReportCheck {
  const { game } = sheet
  const balances = sheet.choices.find((c) => c.id === 'balance')?.options ?? []
  // Muito acima do orçamento ninguém está mais olhando o laudo: está cortando custo.
  const sample = sampled(failing.filter(({ result }) => result.cost <= sheet.budget * 1.3), limit)
  const accusations = new Map<PieceKind, Accusation>()
  const out: ReportCheck = { sample: sample.length, accusations: [], deadEnds: tally(), noRoom: tally(), noWaste: tally(), silent: tally(), silentAlone: tally() }
  for (const { build, result } of sample) {
    const design = sheet.toDesign(build)
    const run = game.runTest(design, sheet.level)
    // Compara sempre com a mesma peça caindo: senão a troca mudaria também o acidente.
    const victim = sheet.victimOf(design, run)
    const level: GameLevel = victim ? sheet.aimedAt(victim) : sheet.level
    const base = sheet.read(run, design)
    const again = (next: Design) => sheet.read(game.runTest(next, level), next)
    const shown = result.shown.map(({ cause }) => cause)

    for (const cause of shown) {
      const node = design.nodes[weakPiece(sheet, design, cause)]
      if (cause.job || !BLAMES.includes(cause.reason) || !sheet.hasPower(node.kind)) continue
      const entry = accusations.get(node.kind) ?? { kind: node.kind, accused: 0, innocent: 0, culprits: {}, example: null }
      accusations.set(node.kind, entry)
      entry.accused++
      const bad = cause.reason === 'late' || cause.reason === 'old' ? (r: Result) => counted(r, cause.reason) : lost
      if (cause.spare !== undefined) {
        const splits = balances.map((balance) => ({ ...design, nodes: design.nodes.map((n) => (n.kind === 'lb' ? { ...n, balance } : n)) }) as Design)
        note(out.noRoom, !splits.some((next) => bad(again(next)) < bad(base)), build)
      }
      if (cause.waste) note(out.noWaste, !adviceFor(sheet, build, cause).flat().some((next) => bad(again(sheet.toDesign(next))) < bad(base)), build)
      if (bad(again(stronger(sheet, design, (id) => id === node.id))) < bad(base)) continue
      entry.innocent++
      entry.example ??= { build, cause }
      const kinds = [...new Set(design.nodes.map((n) => n.kind))].filter((kind) => sheet.hasPower(kind) && kind !== node.kind)
      const helps = kinds.map((kind) => ({ kind, left: bad(again(stronger(sheet, design, (_, k) => k === kind))) })).sort((a, b) => a.left - b.left)[0]
      const culprit = helps && helps.left < bad(base) ? helps.kind : 'nenhuma'
      entry.culprits[culprit] = (entry.culprits[culprit] ?? 0) + 1
    }

    const ways = shown.flatMap((cause) => adviceFor(sheet, build, cause)).flat()
    if (shown.length && !failedOnly(result, 'budget')) {
      const helps = ways.some((next) => debt(again(sheet.toDesign(next)), false) < debt(base, false) - 1e-9)
      note(out.deadEnds, !helps, build)
    }
    // Sem nenhuma resposta não houve demora: o tempo reprova por falta de medida, e o laudo conta outra história.
    if (result.checks.some((c) => c.req.type === 'p95' && c.value > c.req.max)) {
      const quiet = !shown.some((cause) => WEAK.includes(cause.reason) || cause.reason === 'job-stuck' || cause.reason === 'queue-full')
      note(out.silent, quiet, build)
      if (failedOnly(result, 'p95')) note(out.silentAlone, quiet, build)
    }
  }
  out.accusations = [...accusations.values()].sort((a, b) => b.accused - a.accused)
  return out
}

/** Quantos pedidos se perderam. */
const lost = (r: Result): number => r.total - r.ok
/** Quantas respostas passaram do tempo, ou saíram de cópia vencida, num ensaio em que isso reprova. */
const counted = (r: Result, reason: Cause['reason']): number => r.causes.reduce((sum, c) => sum + (c.reason === reason ? c.count : 0), 0)

export const failedOnly = (result: Result, type: Requirement['type']): boolean => failed(result, type) && result.checks.filter((c) => !c.pass).length === 1

// ───────────── a prancha inteira ─────────────

/** O que dá pra medir depressa: serve pra comparar as pranchas de uma trilha. */
export interface Basics {
  chute: Difficulty
  laudo: Difficulty
  /** A folha como ela abre já passa? E com o servidor e o banco que todo mundo põe primeiro? */
  opens: { untouched: boolean; first: boolean; firstBuild: Build }
  /** Quantas montagens cabem no orçamento e quantas passam: todas (modo básico) ou um sorteio (avançado). */
  space: { complete: boolean; checked: number; passed: number }
  /** A aprovada que pede menos decisões. */
  shortest: { tried: Tried; decisions: string[] } | null
}

export interface Measures extends Basics {
  /** Quantas aprovadas diferentes apareceram. */
  found: number
  best: Tried[]
  reference: Tried
  /** Quantas aprovadas chegam perto da melhor: 1 ponto no avançado, medalha de ouro no básico. */
  tiedAtTop: number
  medals: { gold: number; silver: number; bronze: number }
  requirements: { req: Requirement; fails: number; alone: number }[]
  failing: number
  needed: Without[]
  used: ReturnType<typeof whatTheyUse>
  victims: Victims | null
  calm: Tally | null
  luck: Luck
  report: ReportCheck
  /** Entrevista: o que as aprovadas da etapa anterior fazem aqui. */
  previous: { id: string; reference: boolean; checked: number; passed: number } | null
}

export interface Effort {
  games: number
  climb: number
  needed: number
  draws: number
  victims: number
  sample: number
}

export const FULL: Effort = { games: 150, climb: 4000, needed: 500, draws: 24, victims: 1500, sample: 200 }

export function basics(sheet: Sheet, { games, climb: tests }: Pick<Effort, 'games' | 'climb'>): Basics {
  const laudo = difficulty(sheet, 'laudo', games)
  const chute = difficulty(sheet, 'chute', games)
  // A referência entra na conta: com ela, a procura sempre tem de onde partir.
  sheet.test(sheet.fromDesign(sheet.game.solve(sheet.level)))
  const checked = sheet.advanced ? drawBuilds(sheet, 400) : everyBuild(sheet)
  const space = { complete: !sheet.advanced, checked: checked.length, passed: checked.filter((build) => sheet.test(build).result.passed).length }
  if (sheet.advanced) climb(sheet, { tests })
  const first = firstBuild(sheet)
  const shortest = sheet
    .byWorth(sheet.passing())
    .map((tried) => ({ tried, decisions: sheet.decisions(tried.build) }))
    .sort((a, b) => a.decisions.length - b.decisions.length)[0]
  return {
    chute,
    laudo,
    opens: { untouched: sheet.test(sheet.start).result.passed, first: sheet.test(first).result.passed, firstBuild: first },
    space,
    shortest: shortest ?? null,
  }
}

export function measure(sheet: Sheet, effort: Effort = FULL): Measures {
  const { game, level } = sheet
  const quick = basics(sheet, effort)
  const needed = whatIsNeeded(sheet, sheet.advanced ? effort.needed : 0)
  const best = sheet.byWorth(sheet.passing())
  const failing = [...sheet.seen.values()].filter(({ result }) => !result.passed && !failed(result, 'budget'))
  const count = (medal: Result['medal']) => best.filter((t) => t.result.medal === medal).length

  return {
    ...quick,
    found: best.length,
    best: best.slice(0, 5),
    reference: sheet.test(sheet.fromDesign(game.solve(level))),
    tiedAtTop: best.filter((t) => (sheet.advanced ? t.result.points! >= best[0].result.points! - 1 : t.result.medal === 'gold')).length,
    medals: { gold: count('gold'), silver: count('silver'), bronze: count('bronze') },
    requirements: level.requirements.flatMap((req, i) =>
      req.type === 'budget'
        ? []
        : [
            {
              req,
              fails: failing.filter(({ result }) => !result.checks[i].pass).length,
              alone: failing.filter(({ result }) => !result.checks[i].pass && result.checks.filter((c) => !c.pass).length === 1).length,
            },
          ],
    ),
    failing: failing.length,
    needed,
    used: whatTheyUse(sheet, quick.laudo.endings),
    victims: whoFalls(sheet, quick.laudo.endings, effort.victims),
    calm: withoutAccident(sheet, failing, effort.sample),
    luck: luck(sheet, effort.draws, Math.floor(effort.sample / 4)),
    report: reportCheck(sheet, quick.laudo.failures, effort.sample),
    previous: stageBefore(sheet),
  }
}

/** A pergunta de seguimento tem que quebrar o desenho anterior: senão não há o que responder. */
function stageBefore(sheet: Sheet): Measures['previous'] {
  const { game, level } = sheet
  if (level.kind !== 'case' || level.number === 1) return null
  const before = new Sheet(game, game.trackOf(level)[level.number - 2])
  const approved = everyBuild(before).filter((build) => before.test(build).result.passed)
  return {
    id: before.level.id,
    reference: sheet.test(before.fromDesign(game.solve(before.level))).result.passed,
    checked: approved.length,
    passed: approved.filter((build) => sheet.test(build).result.passed).length,
  }
}

/** De que as reprovadas de uma prancha reprovam: quantas em cada classe de causa, e em quantas o laudo aponta peça que não ajudou. */
export interface CauseMix {
  of: number
  classes: Record<CauseClass, number>
  useless: number
}

/**
 * As reprovadas que quem lê o laudo acha no caminho, pela classe da primeira linha do laudo.
 * Serve pra ver o que cada prancha ensina a diagnosticar, e que causa nenhuma prancha cobre.
 */
export function causeMix(sheet: Sheet, games: number): CauseMix {
  const { failures } = difficulty(sheet, 'laudo', games)
  const classes = Object.fromEntries(CAUSE_CLASSES.map((c) => [c, 0])) as Record<CauseClass, number>
  let useless = 0
  for (const { result } of failures) {
    if (result.root) classes[result.root]++
    if (result.useless.length) useless++
  }
  return { of: failures.length, classes, useless }
}
