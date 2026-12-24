import { tooOld, tooSlow } from '../../src/engine/evaluate.ts'
import type { ChoiceId, Design, PieceKind, Requirement, ScenarioEvent, SimResult, Size, Stream } from '../../src/engine/types.ts'
import type { GameLevel } from '../../src/game/levels.ts'
import type { Medal } from '../../src/game/medals.ts'
import { placeOf, requestsOf } from './game.ts'
import type { Game, Texts } from './game.ts'
import { CAP } from './players.ts'
import type { Difficulty } from './players.ts'
import type { Moment, StatementCheck, StatementRow } from './enunciado.ts'
import type { LaudoCheck } from './laudo.ts'
import type { Basics, CauseMix, Measures, Tally } from './probes.ts'
import { CAUSE_CLASSES, SHOWN, Sheet } from './sheet.ts'
import type { Build, CauseClass, Result, Tried } from './sheet.ts'

/**
 * O que o programa escreve. Só conta o que mediu: nenhuma linha daqui diz se um número é bom
 * ou ruim, porque quem decide isso é quem lê.
 */

const percent = (part: number, whole = 1): string => {
  if (!whole) return '0%'
  const value = (100 * part) / whole
  return `${value > 0 && value < 1 ? '<1' : value > 99 && value < 100 ? '>99' : Math.round(value)}%`
}
const ratio = ({ count, of }: Pick<Tally, 'count' | 'of'>): string => `${count} de ${of}${of ? ` (${percent(count, of)})` : ''}`
const pad = (text: string, width: number): string => text.padEnd(width)
const indent = (lines: string[], by = '  '): string[] => lines.map((line) => (line ? by + line : line))
const LETTER: Record<Size, string> = { 1: 'P', 2: 'M', 4: 'G' }
const MEDAL: Record<Medal, string> = { gold: 'ouro', silver: 'prata', bronze: 'bronze' }

export function heading(game: Game, level: GameLevel, extra = ''): string {
  return `═══ ${level.id} · "${game.pt.levels[level.id].title}" · ${placeOf(game, level)}${extra} ═══`
}

// ───────────── um resultado numa linha ─────────────

function measured(game: Game, req: Requirement, value: number): string {
  const { format } = game.pt
  const of = req.type === 'success' || req.type === 'p95' ? (req.kinds?.length ? ` de ${req.kinds.join('+')}` : '') : ''
  if (Number.isNaN(value)) return `${req.type}${of} sem medida`
  switch (req.type) {
    case 'success':
      return `${format.rate(value)}${of} atendidos`
    case 'fresh':
      return `${format.rate(value)} em dia`
    case 'jobs':
      return `${format.rate(value)} das tarefas prontas`
    case 'partner':
      return `${format.rate(value)} das gravações com caminho pro parceiro`
    case 'p95':
      return `${format.seconds(Math.round(value / 10) * 10)}${of}`
    case 'budget':
      return format.money(value)
  }
}

function numbers(sheet: Sheet, result: Result): string {
  const { game } = sheet
  const out = [game.pt.format.money(result.cost)]
  for (const { req, value } of result.checks) if (req.type !== 'budget') out.push(measured(game, req, value))
  if (result.points !== null) out.push(`nota ${game.pt.format.number(result.points)}`)
  if (result.medal) out.push(MEDAL[result.medal])
  return out.join(' · ')
}

/** "lb(least) server(C4) db(C2)  →  R$ 970 · 97,2% atendidos · 1,83 s · nota 33,2" */
const row = (sheet: Sheet, { build, result }: Tried): string => `${sheet.say(build)}  →  ${numbers(sheet, result)}`

/** O que se compara entre duas aprovadas: a nota no modo avançado; no básico, a medalha e o custo. */
function worth(sheet: Sheet, tried: Tried | null): string {
  if (!tried) return 'nada passa'
  const { format } = sheet.game.pt
  const { points, medal, cost } = tried.result
  if (points !== null) return `nota ${format.number(points)}`
  return `${medal ? `${MEDAL[medal]}, ` : ''}${format.money(cost)}`
}

// ───────────── medir ─────────────

function player(name: string, d: Difficulty, blind: boolean): string {
  const pace = d.median === null ? `mais da metade não aprova em ${CAP} ensaios` : `a partida do meio aprova no ensaio ${d.median}`
  return `${pad(name, 20)}${percent(d.rate)} das partidas aprovam; ${pace}${blind ? `; sem pista em ${percent(d.clueless)} dos ensaios` : ''}`
}

export function basicsLines(sheet: Sheet, m: Basics): string[] {
  const yes = (passed: boolean) => (passed ? 'passa' : 'reprova')
  return [
    'DIFICULDADE',
    ...indent([
      player('quem lê o laudo', m.laudo, true),
      player('quem chuta', m.chute, false),
      `${pad('ao abrir', 20)}a folha como vem ${yes(m.opens.untouched)}; a primeira montagem ${yes(m.opens.first)}: ${sheet.say(m.opens.firstBuild)}`,
      `${pad('no orçamento', 20)}${m.space.passed} de ${m.space.checked} montagens ${m.space.complete ? 'possíveis' : 'sorteadas'} passam (${percent(m.space.passed, m.space.checked)})`,
      ...(m.shortest
        ? [`${pad('menos decisões', 20)}${m.shortest.decisions.length}: ${m.shortest.decisions.join(', ')}`, `${pad('', 20)}${row(sheet, m.shortest.tried)}`]
        : [`${pad('menos decisões', 20)}nenhuma montagem aprovada`]),
    ]),
  ]
}

function example(sheet: Sheet, { example: build }: Tally): string[] {
  return build ? [`  ex.: ${sheet.say(build)}`] : []
}

/** Quem é atingido, pela regra da prancha. */
function targetOf(sheet: Sheet, { target }: ScenarioEvent): string {
  const { game, level } = sheet
  if ('id' in target) {
    const piece = level.preset.nodes.find((n) => n.id === target.id)
    return piece ? game.pt.pieceName(piece) : target.id
  }
  const name = game.pt.pieces[target.kind].name.toLowerCase()
  if (sheet.single(target.kind)) return `o ${name}`
  switch (target.pick) {
    case 'each':
      return `cada ${name}, um por ensaio, e vale o pior caso`
    case 'busiest':
      return `o ${name} que mais recebeu pedidos até ali (no empate, o primeiro)`
    case 'first':
      return `o primeiro ${name}`
  }
}

const HAPPENS: Record<ScenarioEvent['type'], string> = { crash: 'cai', fault: 'passa a responder tudo com erro, na hora', slow: 'fica lento' }

function accident(sheet: Sheet, event: ScenarioEvent): string {
  const { number } = sheet.game.pt.format
  const back = event.recoverAfter === undefined ? 'e não volta' : `e volta ao normal ${number(event.recoverAfter)} s depois`
  return `aos ${number(event.at)} s, ${targetOf(sheet, event)}: ${event.factor ? `fica ${number(event.factor)} vezes mais lento` : HAPPENS[event.type]} ${back}`
}

function victims(sheet: Sheet, m: Measures): string[] {
  const v = m.victims
  if (!v) return ['QUEM CAI', '  nada cai nem falha nesta prancha']
  const out = sheet.level.events.map((e) => accident(sheet, e))
  if (m.calm) out.push(`das reprovadas que cabem no orçamento, ${ratio(m.calm)} passariam sem o acidente`)
  if (v.rule === 'busiest' || v.rule === 'first') {
    out.push(
      `das aprovadas achadas, ${ratio({ count: v.lucky, of: v.checked })} só passam porque foi essa a peça atingida: com outra do mesmo tipo, reprovam`,
      `das partidas aprovadas de quem lê o laudo, ${ratio({ count: v.endings.lucky, of: v.endings.checked })} terminam numa dessas`,
    )
    if (v.bestLucky) out.push(`a melhor que depende de quem cai:    ${row(sheet, v.bestLucky)}`)
    if (v.bestFirm) out.push(`a melhor que aguenta qualquer uma:  ${row(sheet, v.bestFirm)}`)
  }
  return ['QUEM CAI', ...indent(out)]
}

function report(sheet: Sheet, m: Measures): string[] {
  const { game, level } = sheet
  const r = m.report
  if (!r.sample) return ['LAUDO', '  quem lê o laudo aprovou sem reprovar nenhuma vez: não há laudo pra conferir']
  const name = (kind: PieceKind) => game.pt.pieces[kind].name.toLowerCase()
  const out: string[] = []
  for (const { kind, accused, innocent, culprits, example: ex } of r.accusations) {
    out.push(`${name(kind)}: acusado de faltar força ${accused} vezes; em ${ratio({ count: innocent, of: accused })}, 16 vezes mais forte, a perda ou a demora não diminui`)
    if (!innocent || !ex) continue
    const list = Object.entries(culprits).sort((a, b) => b[1] - a[1])
    out.push(`  nessas, diminui quando a mais forte é: ${list.map(([k, n]) => `${k === 'nenhuma' ? 'nenhuma peça' : name(k as PieceKind)} ${n}`).join(', ')}`)
    out.push(`  ex.: ${sheet.say(ex.build)}  →  "${game.pt.cause(ex.cause, sheet.toDesign(ex.build), requestsOf(game.pt, level))}"`)
  }
  out.push(`nenhum conselho mostrado melhora o resultado em ${ratio(r.deadEnds)}`, ...example(sheet, r.deadEnds))
  if (r.noRoom.of) out.push(`diz que um vizinho tinha núcleo livre, e nenhum outro algoritmo diminui a perda ou a demora em ${ratio(r.noRoom)}`, ...example(sheet, r.noRoom))
  if (r.noWaste.of) out.push(`diz que muito do que chega é repetição, e o que ele manda fazer contra isso não diminui a perda ou a demora em ${ratio(r.noWaste)}`, ...example(sheet, r.noWaste))
  if (level.requirements.some((req) => req.type === 'p95')) {
    out.push(`reprovou no tempo de resposta e o laudo não fala de espera nem de peça cheia em ${ratio(r.silent)}`, ...example(sheet, r.silent))
    out.push(`  das que só reprovaram no tempo, em ${ratio(r.silentAlone)}`, ...example(sheet, r.silentAlone))
  }
  return [`LAUDO (reprovadas que quem lê o laudo achou no caminho: ${r.sample})`, ...indent(out)]
}

export function measureLines(sheet: Sheet, m: Measures): string[] {
  const { game, level } = sheet
  const req = requestsOf(game.pt, level)
  const top = m.best[0] ?? null
  const near = sheet.advanced ? `a até 1 ponto da melhor: ${m.tiedAtTop}` : `ouro: ${m.medals.gold}, prata: ${m.medals.silver}, bronze: ${m.medals.bronze}`
  const widest = Math.max(...m.needed.map((n) => n.label.length)) + 2
  const share = <T extends string>(list: [T, number][], name: (item: T) => string) => list.map(([item, value]) => `${name(item)} ${percent(value)}`).join(', ')
  return [
    `Pede: ${level.requirements.map((r) => game.pt.requirement.label(r, req)).join(' · ')}`,
    '',
    ...basicsLines(sheet, m),
    '',
    `MELHORES (aprovadas achadas: ${m.found}; ${near})`,
    ...indent([...m.best.map((t) => row(sheet, t)), `referência do jogo: ${row(sheet, m.reference)}`]),
    '',
    `O QUE FAZ FALTA (a melhor de todas: ${worth(sheet, top)}; a melhor abrindo mão de cada coisa:)`,
    ...indent(m.needed.map(({ label, best }) => (best ? `${pad(label, widest)}${pad(worth(sheet, best), 18)}${sheet.say(best.build)}` : `${pad(label, widest)}nada passa`))),
    ...(m.laudo.endings.length
      ? indent([
          `as aprovadas de quem lê o laudo usam: ${share(m.used.kinds, (kind) => kind)}`,
          ...m.used.choices.map(({ kind, options }) => `  ${kind}: ${share(options, (option) => option)}`),
        ])
      : []),
    '',
    `O QUE REPROVA (reprovadas que cabem no orçamento: ${m.failing})`,
    ...indent(m.requirements.map((r) => `${pad(game.pt.requirement.label(r.req, req), 48)}${percent(r.fails, m.failing)} não cumprem; ${percent(r.alone, m.failing)} reprovam só nisso`)),
    '',
    ...victims(sheet, m),
    '',
    `SORTE (o mesmo movimento por segundo, com os pedidos chegando em outros instantes: ${m.luck.draws} sorteios)`,
    ...indent([
      `a referência do jogo passa em ${m.luck.reference}; as 5 melhores, em ${m.luck.top.map((t) => t.passes).join(', ') || '—'}`,
      `das aprovadas, ${ratio({ count: m.luck.passed.flipped, of: m.luck.passed.checked })} reprovariam na maioria dos sorteios`,
      `das reprovadas por um triz num requisito só, ${ratio({ count: m.luck.failed.flipped, of: m.luck.failed.checked })} passariam na maioria`,
      `das aprovadas com máquinas diferentes, ${ratio({ count: m.luck.order.flipped, of: m.luck.order.checked })} reprovam com as mesmas peças postas em outra ordem`,
    ]),
    '',
    ...report(sheet, m),
    ...(m.previous
      ? [
          '',
          `ETAPA ANTERIOR (${m.previous.id})`,
          `  das aprovadas de lá, ${ratio({ count: m.previous.passed, of: m.previous.checked })} passam aqui sem mudar nada; a referência de lá ${m.previous.reference ? 'passa' : 'reprova'}`,
        ]
      : []),
  ]
}

// ───────────── curva ─────────────

/** Uma linha da tabela da trilha. */
export interface CurveRow {
  id: string
  place: string
  basics: Pick<Basics, 'chute' | 'laudo' | 'space'>
  decisions: number | null
}

export function curveLines(rows: CurveRow[]): string[] {
  const head = [pad('prancha', 19), pad('lugar', 40), pad('ensaios', 9), pad('aprova', 8), pad('sem pista', 11), pad('chute', 7), pad('passam', 8), 'decisões'].join('')
  return [
    head,
    ...rows.map(({ id, place, basics: { laudo, chute, space }, decisions }) =>
      [
        pad(id, 19),
        pad(place, 40),
        pad(laudo.median === null ? `>${CAP}` : String(laudo.median), 9),
        pad(percent(laudo.rate), 8),
        pad(percent(laudo.clueless), 11),
        pad(percent(chute.rate), 7),
        pad(percent(space.passed, space.checked), 8),
        decisions === null ? '—' : String(decisions),
      ].join(''),
    ),
    '',
    'ensaios, aprova, sem pista: de quem lê o laudo (quantos ensaios até aprovar na partida do meio, quantas partidas aprovam, em quantos ensaios faltou pista)',
    'chute: quantas partidas aprovam mudando peças ao acaso · passam: das montagens dentro do orçamento (todas no modo básico, 400 sorteadas no avançado)',
    'decisões: quantas a aprovada mais curta pede · etapa de entrevista começa da referência da etapa anterior',
  ]
}

// ───────────── causas ─────────────

/** Uma linha da tabela de causas. */
export interface CauseRow {
  id: string
  place: string
  mix: CauseMix
}

const CAUSE_HEADS: Record<CauseClass, string> = {
  fio: 'fio',
  queda: 'queda',
  corte: 'corte',
  'espera-banco': 'esp.banco',
  'espera-parceiro': 'esp.parc.',
  'forca-servidor': 'servidor',
  'forca-dados': 'dados',
  'forca-outra': 'outra',
}

export function causeLines(rows: CauseRow[]): string[] {
  const cell = (count: number, of: number) => pad(count === 0 ? '·' : percent(count, of), 11)
  const head = [pad('prancha', 19), pad('reprovadas', 12), ...CAUSE_CLASSES.map((c) => pad(CAUSE_HEADS[c], 11)), 'sobra'].join('')
  const covered = (c: CauseClass) => rows.filter((r) => r.mix.classes[c] > 0).length
  return [
    head,
    ...rows.map(({ id, mix }) => [pad(id, 19), pad(String(mix.of), 12), ...CAUSE_CLASSES.map((c) => cell(mix.classes[c], mix.of)), mix.useless === 0 ? '·' : percent(mix.useless, mix.of)].join('')),
    [pad('em quantas pranchas', 31), ...CAUSE_CLASSES.map((c) => pad(String(covered(c)), 11)), String(rows.filter((r) => r.mix.useless > 0).length)].join(''),
    '',
    'reprovadas: as montagens reprovadas que quem lê o laudo achou no caminho · cada coluna: em quantas delas a primeira linha do laudo é dessa causa (o que falta pra 100% reprovou sem perder pedido)',
    'fio: falta uma ligação · queda: uma peça caiu ou deu defeito e ninguém assumiu · corte: limitador ou disjuntor cortando de propósito',
    'esp.banco, esp.parc.: a peça lotou esperando o banco (ou a réplica) cheio, ou o serviço de fora lento · servidor, dados, outra: faltou força na própria peça',
    'sobra: em quantas o laudo aponta uma peça que recebeu pedidos e não ajudou (limitador que não cortou, cache que não acerta, disjuntor parado, réplica que não fez falta)',
  ]
}

// ───────────── laudos ─────────────

/** A conferência do laudo de uma prancha, pra tabela que junta todas. */
export interface LaudoRow {
  id: string
  check: LaudoCheck
}

/** As medidas que viram coluna na tabela, com o nome curto de cada uma. Em todas, menos é melhor. */
const LAUDO_COLUMNS: [head: string, pick: (c: LaudoCheck) => Tally][] = [
  ['culpa', (c) => c.blame],
  ['conselho', (c) => c.lines],
  ['estoura', (c) => c.pricey],
  ['1ª linha', (c) => c.first],
  ['sem saída', (c) => c.deadEnds],
  ['só custo', (c) => c.budgetOnly],
  ['escondido', (c) => c.hidden],
  ['número', (c) => c.counts],
  ['sobra', (c) => c.useless],
]

const LAUDO_NOTES = [
  'Em toda coluna, menos é melhor. "—": não houve caso pra conferir.',
  'culpa: acusou uma peça de faltar força e, com ela 16 vezes mais forte, nada mudou · conselho: linha em que nenhuma saída sugerida melhora o ensaio',
  'estoura: a saída melhora, mas tira do orçamento uma montagem que cabia · 1ª linha: a primeira linha não melhora nada e uma das seguintes melhora',
  'sem saída: nenhuma saída de nenhuma linha melhora · só custo: reprovou só no custo e o laudo não aponta nenhuma peça que não ajudou',
  'escondido: as linhas mostradas somam menos da metade do que se perdeu · número: a linha diz "recusou N" e a peça mostra pelo menos o dobro',
  'sobra: a peça apontada como sobra faz falta (sem ela o ensaio piora)',
]

export function laudoLines(sheet: Sheet, c: LaudoCheck): string[] {
  if (!c.sample) return ['CONFERÊNCIA DO LAUDO', '  quem lê o laudo aprovou sem reprovar nenhuma vez: não há laudo pra conferir']
  const line = (text: string, t: Tally) => [`${text}: ${t.of ? ratio(t) : 'não houve caso'}`, ...(t.count ? example(sheet, t) : [])]
  const out = [
    '1. Culpa a peça certa?',
    ...indent(line('acusou uma peça de faltar força e, 16 vezes mais forte, nada mudou', c.blame)),
    '2. O conselho funciona?',
    ...indent([
      ...line('linhas em que nenhuma saída sugerida melhora o ensaio', c.lines),
      ...line('saídas sugeridas, uma a uma, que não melhoram', c.ways),
      ...line('saídas que melhoram e tiram do orçamento uma montagem que cabia', c.pricey),
    ]),
    '3. A primeira linha é a que importa?',
    ...indent(line('a primeira linha não melhora nada e uma das seguintes melhora', c.first)),
    '4. Deixa sem saída?',
    ...indent([
      ...line('nenhuma saída de nenhuma linha melhora', c.deadEnds),
      ...line('nenhuma linha sugere algo que dê pra fazer na prancha', c.noClue),
      ...line('reprovou só no custo e o laudo não aponta nenhuma peça que não ajudou', c.budgetOnly),
    ]),
    '5. Os números batem?',
    ...indent([...line('as linhas mostradas somam menos da metade do que se perdeu', c.hidden), ...line('a linha diz "recusou N" e a peça, na folha, mostra pelo menos o dobro', c.counts)]),
    ...line('A peça apontada como sobra faz falta (sem ela o ensaio piora)', c.useless),
    'Pra ler no lugar do jogador, do começo, do meio e do fim do caminho:',
    ...indent(c.toRead.map((build) => sheet.say(build))),
  ]
  return [`CONFERÊNCIA DO LAUDO (reprovadas conferidas: ${c.sample})`, ...indent(out)]
}

export function laudoTable(rows: LaudoRow[]): string[] {
  const cell = (t: Tally) => pad(t.of ? percent(t.count, t.of) : '—', 11)
  // Somando todas: é o número que se compara com a régua.
  const total = LAUDO_COLUMNS.map(([, pick]) => rows.reduce((sum, r) => ({ count: sum.count + pick(r.check).count, of: sum.of + pick(r.check).of, example: null }), { count: 0, of: 0, example: null } as Tally))
  return [
    [pad('prancha', 19), pad('reprovadas', 12), ...LAUDO_COLUMNS.map(([head]) => pad(head, 11))].join('').trimEnd(),
    ...rows.map(({ id, check }) => [pad(id, 19), pad(String(check.sample), 12), ...LAUDO_COLUMNS.map(([, pick]) => cell(pick(check)))].join('').trimEnd()),
    [pad('todas juntas', 19), pad(String(rows.reduce((sum, r) => sum + r.check.sample, 0)), 12), ...total.map(cell)].join('').trimEnd(),
    '',
    ...LAUDO_NOTES,
  ]
}

// ───────────── ensaiar ─────────────

export interface Rehearsal {
  build: Build
  design: Design
  run: SimResult
  /** Em quantos dos sorteios de tráfego passa, quando pedido. */
  luck: { passes: number; draws: number } | null
}

export function rehearsalLines(sheet: Sheet, texts: Texts, { build, design, run, luck }: Rehearsal): string[] {
  const { game, level } = sheet
  const requests = requestsOf(texts, level)
  const scope = game.scopeOf(level, design)
  const { verdict } = run
  const result = sheet.read(run, design)
  const lost = verdict.total - verdict.ok
  const out = [`${sheet.say(build)}  →  ${numbers(sheet, result)}`, '', verdict.passed ? 'APROVADO' : 'REPROVADO']
  for (const { req, value, pass } of verdict.checks) out.push(`  ${pass ? '✓' : '✗'} ${pad(texts.requirement.label(req, requests), 48)}${texts.requirement.value(req.type, value)}`)
  if (luck) out.push(`  com outros sorteios de tráfego: passa em ${luck.passes} de ${luck.draws}`)

  if (run.cases) {
    out.push('', 'UM ENSAIO PRA CADA PEÇA QUE PODE SER ATINGIDA (o que vem abaixo é o pior)')
    run.cases.all.forEach((c, i) => {
      const values = c.verdict.checks.filter(({ req }) => req.type !== 'budget').map(({ req, value }) => texts.requirement.value(req.type, value))
      out.push(`  ${c.verdict.passed ? '✓' : '✗'} ${pad(texts.pieceName(design.nodes[c.node]), 16)}${values.join(' · ')}${i === run.cases!.worst ? '  ← pior' : ''}`)
    })
  }

  out.push('', 'O LAUDO, COMO O JOGADOR LÊ (as linhas de dentro abrem ao passar o cursor)')
  const [slow, old] = [tooSlow(verdict), tooOld(verdict)]
  const besides = `${slow && texts.report.slow ? ` ${texts.report.slow(slow)}` : ''}${old && texts.report.old ? ` ${texts.report.old(slow ? 'failed' : old)}` : ''}`
  if (!verdict.causes.length || slow === 'none' || old === 'none') {
    out.push(`  ${texts.report.allServed(verdict.total)}${besides}`)
    const over = game.overBudgetOnly(verdict)
    if (over) out.push(`  ${texts.report.overBudget(texts.format.money(over.cost), texts.format.money(over.max))}`)
  } else {
    const tolerated = verdict.passed ? ` ${(run.cases && texts.report.toleratedCase) || texts.report.tolerated}` : ''
    out.push(`  ${lost > 0 ? texts.report.lost(lost, verdict.total) : texts.report.unfinished}${tolerated}${besides}`)
  }
  // Causas iguais em peças iguais ocupam uma linha só, como na tela.
  const groups = game.grouped(verdict.causes, design)
  groups.slice(0, SHOWN).forEach(({ cause, members }, i) => {
    // A segunda e a terceira linha são a dica que abre ao passar o cursor na primeira.
    const { fix, note } = texts.advise(cause, design, scope)
    const same = members.length > 1 && texts.same ? ` ${texts.same(members.slice(1).map((c) => ({ piece: design.nodes[c.node], count: c.count })))}` : ''
    out.push(`  ${i + 1}. ${texts.cause(cause, design, requests)}${same}`, `     ${texts.explain(cause, design, scope)}`)
    if (fix || note) out.push(`     ${[fix, note].filter(Boolean).join(' ')}`)
  })
  if (groups.length > SHOWN) out.push(`  (mais ${groups.length - SHOWN} causas que a tela não mostra)`)
  const useless = game.unhelpful(run, design, level)
  const idle = useless.flatMap((u) => (u.why === 'idle' ? [design.nodes[u.node]] : []))
  if (idle.length) out.push(`  ${texts.idle(idle)}`)
  for (const u of useless) if (u.why !== 'idle' && texts.unhelpful) out.push(`  ${texts.unhelpful(u, design)}`)
  const gold = game.goldOf(level.id)
  if (result.medal && gold) {
    const goal = texts.medals.goal(gold.success === undefined ? null : texts.format.rate(gold.success), texts.format.money(gold.cost))
    out.push(`  ${texts.medals.name[result.medal]}. ${texts.medals.note(result.medal, goal)}`)
  }

  out.push('', 'O DIÁRIO DO ENSAIO')
  const words = { phases: texts.levels[level.id].phases, requests }
  for (const event of run.events) out.push(`  ${pad(texts.format.clockTime(event.t), 9)}${texts.event(event, design, words)}`)

  out.push('', 'AS PEÇAS')
  design.nodes.forEach((node, i) => {
    const s = run.stats[i]
    if (node.kind === 'client') {
      if (s.again) out.push(`  ${pad(node.id, 12)}${pad(texts.pieceName(node), 20)}o aplicativo mandou de novo ${s.again} vezes`)
      return
    }
    const parts = [`recebeu ${s.received}`, `respondeu ${s.done}`]
    if (s.again) parts.push(`${s.again} eram tentativas repetidas`)
    if (s.same) parts.push(`${s.same} pediam o que outro já buscava`)
    if (s.old) parts.push(`${s.old} respostas de cópia vencida`)
    if (s.rejected) parts.push(`recusou ${s.rejected}`)
    if (s.lost) parts.push(`perdeu ${s.lost} na queda`)
    if (s.hits + s.misses) parts.push(`acertou ${percent(s.hits, s.hits + s.misses)}`)
    if (s.peakQueue) parts.push(`fila de até ${s.peakQueue}`)
    if (sheet.advanced && sheet.hasPower(node.kind)) parts.push(`memória até ${texts.format.number(s.peakMem / 1000)} de ${game.machineOf(node).gb} GB`)
    const power = sheet.hasPower(node.kind) ? ` ${sheet.advanced ? game.machineOf(node).id : LETTER[game.sizeOf(node)]}` : ''
    out.push(`  ${pad(node.id, 12)}${pad(texts.pieceName(node) + power, 20)}${parts.join(', ')}`)
  })
  return out
}

// ───────────── ver ─────────────

/** "0 s: 3/s · 9 s: 12/s": entre um ponto e outro, sobe ou desce por igual. */
function streamLine(game: Game, texts: Texts, level: GameLevel, s: Stream): string {
  const { number } = game.pt.format
  const words = requestsOf(texts, level)[s.kind]
  const extra = [
    s.burst ? `chegam de ${s.burst} em ${s.burst}` : '',
    s.keys ? `${s.keys.count} itens diferentes, ${s.keys.skew ? `com poucos levando a maior parte (Zipf ${number(s.keys.skew)})` : 'todos com a mesma chance'}` : '',
    s.bot ? 'de um robô: fora dos requisitos' : '',
  ].filter(Boolean)
  return `${pad(`${s.kind} (${words.many})`, 26)}${s.rate.map(([t, r]) => `${number(t)} s: ${number(r)}/s`).join(' · ')}${extra.length ? `; ${extra.join('; ')}` : ''}`
}

function priceOf(sheet: Sheet, kind: PieceKind): string {
  const { game } = sheet
  const { money } = game.pt.format
  if (!sheet.hasPower(kind)) return money(game.SPECS[kind].cost)
  if (!sheet.advanced) return game.SIZES.map((size) => `${LETTER[size]} ${money(game.costAt(kind, size))}`).join(' · ')
  const costs = game.MACHINE_IDS.map((id) => game.machineCost(kind, id))
  return `de ${money(Math.min(...costs))} a ${money(Math.max(...costs))}, conforme a máquina`
}

/** Toda prancha do modo avançado tem esta escolha? Então ela é regra do jogo, e não da prancha. */
const isRule = (game: Game, id: ChoiceId): boolean => game.SHEETS.every((l) => !l.packets || game.CHOICES[id].open(l))

/** O que o jogador lê sobre uma escolha que não é de máquina. À esquerda, como ela se escreve numa montagem. */
function choiceLines(game: Game, texts: Texts, id: ChoiceId, on: string, level?: GameLevel): string[] {
  const { pick, names, does, note, facts } = texts[id]
  const { kind, options } = game.CHOICES[id]
  return [`${on} ${kind}, "${pick}":`, ...indent([...(level ? (facts?.(level) ?? []) : []), ...options.map((o) => `${pad(o, 10)}${names[o]}. ${does[o]}`), note])]
}

type ReadingWords = Record<'title' | 'ask' | 'story' | 'scenario' | 'phases' | 'needs' | 'score' | 'choice' | 'hints' | 'lesson' | 'vertical' | 'sums', string>

const READING: Record<'pt' | 'en', ReadingWords> = {
  pt: {
    title: 'Título',
    ask: 'Pedido',
    story: 'História',
    sums: 'Contas da entrevista (opcionais)',
    scenario: 'O ensaio',
    phases: 'Fases',
    needs: 'O projeto precisa de',
    score: 'Nota',
    choice: 'Escolha no',
    hints: 'Dicas (só quando ele pede)',
    lesson: 'Lição (só depois de aprovar)',
    vertical: 'Se aprovou sem balanceador',
  },
  en: {
    title: 'Title',
    ask: 'Ask',
    story: 'Story',
    sums: 'Interview estimates (optional)',
    scenario: 'The test',
    phases: 'Phases',
    needs: 'The design needs',
    score: 'Score',
    choice: 'Choice on',
    hints: 'Hints (only when asked for)',
    lesson: 'Lesson (only after passing)',
    vertical: 'If it passed without a load balancer',
  },
}

/** O que o jogador lê numa prancha. `opening`: só o que está na tela antes do primeiro ensaio, sem dicas nem lição. */
function reading(sheet: Sheet, texts: Texts, words: ReadingWords, opening = false): string[] {
  const { level, game } = sheet
  const text = texts.levels[level.id]
  const requests = requestsOf(texts, level)
  const out = [`${words.title}: ${text.title}`, `${words.ask}: ${text.ask}`, `${words.story}:`, ...indent(text.story)]
  if (level.kind === 'case' && level.number === 1) {
    const { given, estimates } = texts.cases[level.case]
    out.push(`${words.sums}: ${given.map((pair) => pair.join(' ')).join('; ')}`)
    for (const { id, answer } of game.ESTIMATES[level.case]) {
      const e = estimates[id]
      out.push(`  - ${e.question} [${e.unit}] = ${texts.format.number(answer)}`, `    ${e.how}`, `    ${e.explain}`)
    }
  }
  out.push(`${words.scenario}: ${text.scenario}`, `${words.phases}: ${level.phases.map((p, i) => `${p.from}–${p.to} s "${text.phases[i]}"`).join(' · ')}`)
  out.push(`${words.needs}: ${level.requirements.map((r) => texts.requirement.label(r, requests)).join(' · ')}`)
  if (level.kind === 'advanced') {
    const limits = game.limitsOf(level)
    if (limits) out.push(`${words.score}: ${texts.score.brief(level.weights.time, level.weights.cost, texts.format.seconds(limits.time), texts.format.money(limits.cost))}`)
  }
  for (const { id } of sheet.choices) if (!isRule(game, id)) out.push(...choiceLines(game, texts, id, words.choice, level))
  if (opening) return out
  out.push(`${words.hints}:`, ...text.hints.map((hint, i) => `  ${i + 1}. ${hint}`))
  out.push(`${words.lesson}: ${text.lesson.title}`, `  ${text.lesson.body}`)
  if (text.lesson.vertical) out.push(`  ${words.vertical}: ${text.lesson.vertical}`)
  return out
}

/** Os números de um texto, escritos do mesmo jeito nos dois idiomas: "R$ 1.500" e "$1,500" viram 1500. */
export function numbersIn(text: string, locale: 'pt' | 'en'): string[] {
  const [thousand, decimal] = locale === 'pt' ? ['.', ','] : [',', '.']
  return (text.match(/\d+(?:[.,]\d+)*/g) ?? [])
    .map((raw) => {
      const grouped = new RegExp(`^\\d{1,3}(\\${thousand}\\d{3})+(\\${decimal}\\d+)?$`).test(raw)
      return String(Number((grouped ? raw.replaceAll(thousand, '') : raw).replace(decimal, '.')))
    })
    .sort()
}

/** Os trechos em que um idioma cita um número que o outro não cita. */
function mismatched(game: Game, level: GameLevel): string[] {
  const [pt, en] = [game.pt.levels[level.id], game.en.levels[level.id]]
  const parts: [string, string, string][] = [
    ['pedido', pt.ask, en.ask],
    ['história', pt.story.join(' '), en.story.join(' ')],
    ['ensaio', pt.scenario, en.scenario],
    ['fases', pt.phases.join(' '), en.phases.join(' ')],
    ...pt.hints.map((hint, i): [string, string, string] => [`dica ${i + 1}`, hint, en.hints[i] ?? '']),
    ['lição', `${pt.lesson.body} ${pt.lesson.vertical ?? ''}`, `${en.lesson.body} ${en.lesson.vertical ?? ''}`],
  ]
  return parts.flatMap(([name, a, b]) => {
    const [x, y] = [numbersIn(a, 'pt').join(' '), numbersIn(b, 'en').join(' ')]
    return x === y ? [] : [`${name}: português [${x || 'nenhum'}] · inglês [${y || 'nenhum'}]`]
  })
}

/** O que já está na folha e o que a lista de peças oferece, com o preço: o jogador vê isso antes de montar. */
function paletteLines(sheet: Sheet): string[] {
  const { level } = sheet
  const pieces = Object.entries(level.inventory).map(([kind, n]) => `${pad(`${n} ${kind}`, 14)}${priceOf(sheet, kind as PieceKind)}`)
  return [
    `Já vem na folha: ${sheet.say(sheet.start) || 'só os usuários'}${sheet.start.some((p) => p.locked) ? ` (não trocam de máquina: ${sheet.say(sheet.start.filter((p) => p.locked))})` : ''}`,
    `Dá pra acrescentar${sheet.advanced || level.resize ? '' : ' (sem escolher tamanho)'}:`,
    ...indent(pieces.length ? pieces : ['nada']),
  ]
}

/** No modo avançado, quanto pesa cada pedido. O jogo mostra isto numa tabela ao lado da história ("Os pacotes"). */
function packetLines(sheet: Sheet): string[] {
  const { level, game } = sheet
  const mb = game.pt.format.number
  if (!level.packets) return []
  return [`Cada pedido: ${Object.entries(level.packets).map(([kind, p]) => `${kind} ${mb(p.mb)} MB, ocupando ${mb(p.mem)} MB de memória${p.scan ? ` (o banco lê ${mb(p.scan)} MB)` : ''}`).join(' · ')}`]
}

/** Tudo o que o jogador lê numa prancha, nos dois idiomas, e o que os dados dela dizem. */
export function sheetLines(sheet: Sheet): string[] {
  const { game, level } = sheet
  const run = game.runTest(game.solve(level), level)
  const sent = new Map<string, number>()
  for (const r of run.reqs) sent.set(r.bot ? 'robô' : r.kind, (sent.get(r.bot ? 'robô' : r.kind) ?? 0) + 1)
  const odd = mismatched(game, level)
  return [
    'O QUE O JOGADOR LÊ (português)',
    ...indent(reading(sheet, game.pt, READING.pt)),
    '',
    'WHAT THE PLAYER READS (English)',
    ...indent(reading(sheet, game.en, READING.en)),
    '',
    'O QUE OS DADOS DIZEM',
    ...indent([
      `Movimento durante ${level.duration} s, e mais ${level.drain} s pra terminar o que ficou:`,
      ...indent(Object.values(level.traffic).flat().map((s) => streamLine(game, game.pt, level, s))),
      `No total: ${[...sent].map(([kind, n]) => `${n} ${kind}`).join(', ')}`,
      ...packetLines(sheet),
      `Acidente: ${level.events.length ? level.events.map((e) => accident(sheet, e)).join('; ') : 'nenhum'}`,
      ...paletteLines(sheet),
    ]),
    '',
    'NÚMEROS QUE SÓ UM DOS IDIOMAS CITA',
    ...indent(odd.length ? odd : ['nenhum']),
  ]
}

// ───────────── enunciado ─────────────

/**
 * Só o que está na tela quando a prancha abre, antes do primeiro ensaio. As dicas, a lição e os
 * dados ficam de fora de propósito: é pra quem confere ler como o jogador lê.
 */
export function openingLines(sheet: Sheet, locale: 'pt' | 'en'): string[] {
  const texts = sheet.game[locale]
  const sums = sheet.level.kind === 'case' && sheet.level.number === 1
  const [packets, about] = [sheet.level.packets, texts.machines.packets]
  return [
    'ANTES DO PRIMEIRO ENSAIO (o que está na tela quando a prancha abre)',
    ...indent(reading(sheet, texts, READING[locale], true)),
    ...(sums ? ['  Em cada conta: a segunda linha é a ajuda de antes da resposta, e a terceira só aparece depois dela.'] : []),
    ...(packets ? ['', 'A TABELA "OS PACOTES", QUE FICA AO LADO DA HISTÓRIA', ...indent([...packetLines(sheet), ...(about ? [[about.note, ...(Object.values(packets).some((p) => p.scan) ? [about.scan] : [])].join(' ')] : [])])] : []),
    '',
    'AS PEÇAS QUE ELE TEM',
    ...indent(paletteLines(sheet)),
    '',
    'As dicas e a lição não estão aqui: quem mostra é o "ver".',
  ]
}

const MOMENT: Record<Moment, string> = { opening: 'ao abrir', sums: 'se fizer as contas', asked: 'só se pedir', passed: 'depois de aprovar' }
const listed = (items: string[]): string => items.join(', ') || '—'

/** O que cada trecho do texto cita da montagem de referência. */
export function statementLines(sheet: Sheet, c: StatementCheck): string[] {
  const out = (kinds: PieceKind[]) => kinds.filter((kind) => !c.toAdd.includes(kind) && !c.there.includes(kind))
  const rows = c.passages.map((p) => [p.name, MOMENT[p.moment], listed(p.cited.pieces.filter((kind) => c.toAdd.includes(kind))), listed(out(p.cited.pieces)), listed(p.cited.sizes.map((s) => `"${s}"`))])
  const heads = ['trecho', 'o jogador lê', 'peças a pôr', 'peças de fora', 'tamanhos, quantidades e preços']
  const widths = heads.map((head, i) => Math.max(head.length, ...rows.map((r) => r[i].length)) + 2)
  const line = (cells: string[]) => cells.map((cell, i) => pad(cell, widths[i])).join('').trimEnd()
  const odd = c.passages.flatMap((p) => (['pt', 'en'] as const).flatMap((locale) => (p.onlyIn[locale].length ? [`${p.name}: só o ${locale === 'pt' ? 'português' : 'inglês'} cita ${p.onlyIn[locale].join(', ')}`] : [])))
  return [
    'A MONTAGEM DE REFERÊNCIA (a do jogo; o "medir" acha as outras que passam)',
    `  ${row(sheet, c.reference)}`,
    `  ${c.previous ? 'Contando desde a folha em branco' : 'Partindo da folha como ela abre'}: ${listed(c.decisions)}`,
    c.previous ? `  O jogador chega com o desenho da etapa anterior (${c.previous}). Peças a pôr nesta: ${listed(c.toAdd)} · já tem: ${listed(c.there)}` : `  Peças a pôr: ${listed(c.toAdd)} · já vêm na folha: ${listed(c.there)}`,
    '',
    'O QUE CADA TRECHO CITA (busca por palavras, nos dois idiomas)',
    ...indent([line(heads), ...rows.map(line)]),
    '',
    'FRASES DE ANTES DO PRIMEIRO ENSAIO QUE CITAM PEÇA A PÔR, PEÇA DE FORA, TAMANHO OU PREÇO',
    ...indent(c.sentences.length ? c.sentences.map((s) => `[${s.passage}] "${s.text}"  →  ${[...s.pieces, ...s.sizes.map((x) => `"${x}"`)].join(', ')}`) : ['nenhuma']),
    '  (fora servidor e banco, que estão em quase toda história, e as peças que já vêm na folha)',
    '',
    'SÓ UM DOS IDIOMAS CITA',
    ...indent(odd.length ? odd : ['nenhum']),
  ]
}

const STATEMENT_NOTES = [
  'decisões           quantas mudanças separam a folha como ela abre (numa entrevista, em branco) da montagem de referência',
  'a pôr              as peças que a referência tem a mais que a folha (numa entrevista, que a etapa anterior), fora servidor e banco',
  'o texto já cita    dessas, as que o pedido, a história ou a descrição do ensaio citam pelo nome',
  'de fora            peças que esse mesmo texto cita e a referência não usa',
  'tamanhos e preços  núcleos, quantidades de peça, máquinas e preços (fora o orçamento) nesse mesmo texto',
  'sem dica           dessas peças a pôr, as que nenhuma dica cita',
]

/** Uma linha por prancha: onde vale a pena ler primeiro. É busca por palavras: quem julga é quem lê a frase. */
export function statementTable(rows: StatementRow[]): string[] {
  const cells = rows.map((r) => [r.id, String(r.decisions), listed(r.toAdd), listed(r.told), listed(r.outside), r.sizes.length ? `${r.sizes.length}: ${r.sizes.slice(0, 3).map((s) => `"${s}"`).join(', ')}${r.sizes.length > 3 ? '…' : ''}` : '—', listed(r.unhinted)])
  const heads = ['prancha', 'decisões', 'a pôr', 'o texto já cita', 'de fora', 'tamanhos e preços', 'sem dica']
  const widths = heads.map((head, i) => Math.max(head.length, ...cells.map((r) => r[i].length)) + 2)
  const line = (list: string[]) => list.map((cell, i) => pad(cell, widths[i])).join('').trimEnd()
  return ['TODAS JUNTAS (o texto de antes do primeiro ensaio: pedido, história e descrição do ensaio)', ...indent([line(heads), ...cells.map(line)]), '', ...indent(STATEMENT_NOTES)]
}

// ───────────── regras ─────────────

/** O que vale em todas as pranchas: as peças, os preços, os algoritmos e os tempos do mundo. */
export function rulesLines(game: Game): string[] {
  const { pt, SPECS, MACHINES, SPEED } = game
  const { money, seconds, number } = pt.format
  const kinds = (Object.keys(SPECS) as PieceKind[]).filter((kind) => kind !== 'client')
  const T = game.TIMING
  return [
    'PEÇAS (o nome da esquerda é o que se escreve nas montagens)',
    ...indent(kinds.flatMap((kind) => [`${pad(kind, 10)}${pt.pieces[kind].name}, ${money(SPECS[kind].cost)}. ${pt.pieces[kind].does}`, ...indent(pt.pieces[kind].facts(SPECS[kind]), '            ')])),
    '',
    'QUEM CHAMA QUEM',
    ...indent((Object.keys(game.CAN_CALL) as PieceKind[]).filter((k) => game.CAN_CALL[k].length).map((k) => `${pad(k, 10)}→ ${game.CAN_CALL[k].join(', ')}`)),
    '  Os usuários só conhecem um endereço: sai um fio só deles.',
    '',
    'MODO BÁSICO: TAMANHOS (vagas ao mesmo tempo e preço)',
    ...indent(game.SIZABLE.map((kind) => `${pad(kind, 10)}${game.SIZES.map((size) => `${LETTER[size]}: ${SPECS[kind].slots * size} vagas, ${money(game.costAt(kind, size))}`).join(' · ')}`)),
    '  Medalha: ouro é o custo mínimo conhecido atendendo a meta da folha; prata, até 20% acima dele; bronze, passou.',
    '',
    'MODO AVANÇADO: MÁQUINAS (núcleos, memória e preço por mês)',
    `  ${Object.values(MACHINES).map((m) => `${m.id} ${m.vcpu}n ${m.gb}GB ${money(m.cost)}`).join(' · ')}`,
    `  ${pt.machines.sheet.managed}`,
    `  Um núcleo dá conta de: ${(Object.keys(SPEED) as (keyof typeof SPEED)[]).map((key) => `${pt.machines.sheet.speed[key].toLowerCase()}, ${number(SPEED[key])} MB/s`).join(' · ')}`,
    ...indent(pt.machines.sheet.rules),
    ...indent((Object.keys(game.CHOICES) as ChoiceId[]).filter((id) => isRule(game, id)).flatMap((id) => choiceLines(game, pt, id, 'Escolha no'))),
    '  Nota: tempo e custo valem de 0 (no limite da prancha) a 100 (em zero), com o peso que a prancha der a cada um.',
    '',
    'TEMPOS',
    `  O usuário desiste depois de ${seconds(T.patience)}. Os vizinhos levam ${seconds(T.detect)} pra perceber que uma peça caiu. A réplica assume o banco ${seconds(T.failover)} depois da queda.`,
  ]
}
