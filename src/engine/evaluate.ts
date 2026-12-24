import { TIMING, balanceOf, chosen, insistsNow, specOf, workMs } from './pieces.ts'
import { grouped, heldBy, loadOf, unused } from './diagnose.ts'
import type { Unhelpful } from './diagnose.ts'
import { removePiece } from './design.ts'
import { simulate } from './simulate.ts'
import type { Blame, Cause, Check, CrashCase, Design, Level, PieceKind, ReqKind, ReqRec, Requirement, SimResult, SimRun, TimeLimit, Verdict } from './types.ts'

export function costOf(design: Design, level?: Pick<Level, 'packets'>): number {
  let total = 0
  for (const node of design.nodes) total += specOf(node, level?.packets).cost
  return total
}

/**
 * O projeto foi reprovado só pelo custo? Nesse caso tudo o que se mede no ensaio foi
 * cumprido, e o que há pra dizer é quanto custou e quanto podia custar.
 */
export function overBudgetOnly(verdict: Verdict): { cost: number; max: number } | null {
  if (verdict.passed) return null
  const failed = verdict.checks.filter((c) => !c.pass)
  const budget = failed.find((c) => c.req.type === 'budget')
  if (!budget || failed.length !== 1 || budget.req.type !== 'budget') return null
  return { cost: verdict.cost, max: budget.req.max }
}

/** Um valor medido cumpre o requisito? (Sem medição, não cumpre.) */
export function meets(req: Requirement, value: number): boolean {
  if (Number.isNaN(value)) return false
  return 'min' in req ? value >= req.min : value <= req.max
}

/** O pedido entra na conta de um requisito? Os do robô nunca entram: ele não é cliente. */
function matches(req: ReqRec, kinds: ReqKind[] | undefined): boolean {
  return !req.bot && (!kinds || kinds.includes(req.kind))
}

/** p95 pelo método do posto mais próximo, sobre uma lista já ordenada. */
function p95(sorted: number[]): number {
  if (!sorted.length) return NaN
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]
}

function insertSorted(list: number[], v: number): void {
  let lo = 0
  let hi = list.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (list[mid] < v) lo = mid + 1
    else hi = mid
  }
  list.splice(lo, 0, v)
}

/**
 * Mede um requisito e também a evolução dele quadro a quadro, pra interface
 * mostrar o medidor subindo ou caindo durante o ensaio.
 */
function check(req: Requirement, run: SimRun, cost: number): Check {
  const { frames } = run
  const series = new Float32Array(frames.count)

  if (req.type === 'budget') {
    series.fill(cost)
    return { req, value: cost, pass: cost <= req.max, series }
  }

  if (req.type === 'jobs') {
    // Das tarefas que o sistema aceitou, quantas ficaram prontas. Tarefa recusada
    // na entrada já pesa no requisito de pedidos atendidos, não aqui.
    const jobs = run.reqs.filter((r) => r.kind === 'job' && !r.bot)
    const accepted = jobs.filter((r) => r.ok)
    const done = accepted.filter((r) => r.jobDone != null).sort((a, b) => a.jobDone! - b.jobDone!)
    const none = jobs.length ? 0 : 1
    let i = 0
    for (let f = 0; f < frames.count; f++) {
      const t = f * frames.dt
      while (i < done.length && done[i].jobDone! <= t) i++
      series[f] = accepted.length ? i / accepted.length : none
    }
    const value = accepted.length ? done.length / accepted.length : none
    return { req, value, pass: value >= req.min, series }
  }

  if (req.type === 'success' || req.type === 'fresh' || req.type === 'partner') {
    // Das respostas, só a consulta pode sair de uma cópia. A que não veio já pesa nos pedidos atendidos.
    const fresh = req.type === 'fresh'
    // Das gravações, as que tinham por onde chegar ao serviço de fora. A que ele demorou a
    // atender, ou que o disjuntor recusou, tinha: só conta a que caiu num servidor sem o fio.
    const routed = req.type === 'partner'
    const pool = run.reqs
      .filter((r) => (req.type === 'success' ? matches(r, req.kinds) : fresh ? r.ok && matches(r, ['read']) : matches(r, ['write'])))
      .sort((a, b) => a.t1 - b.t1)
    const good = (r: ReqRec): boolean => (fresh ? !r.old : routed ? r.reason !== 'no-partner' : r.ok)
    let i = 0
    let ok = 0
    for (let f = 0; f < frames.count; f++) {
      const t = f * frames.dt
      while (i < pool.length && pool[i].t1 <= t) {
        if (good(pool[i])) ok++
        i++
      }
      series[f] = i ? ok / i : NaN
    }
    const value = pool.length ? pool.filter(good).length / pool.length : fresh ? NaN : 1
    return { req, value, pass: value >= req.min, series }
  }

  const pool = run.reqs.filter((r) => matches(r, req.kinds)).sort((a, b) => a.t1 - b.t1)

  // p95 do tempo de resposta, só dos pedidos atendidos.
  const sorted: number[] = []
  let i = 0
  for (let f = 0; f < frames.count; f++) {
    const t = f * frames.dt
    while (i < pool.length && pool[i].t1 <= t) {
      if (pool[i].ok) insertSorted(sorted, pool[i].t1 - pool[i].t0)
      i++
    }
    series[f] = p95(sorted)
  }
  const value = p95(sorted)
  return { req, value, pass: value <= req.max, series }
}

/** Foi atendido, mas depois do tempo que este requisito pede? */
function isLate(r: ReqRec, req: TimeLimit): boolean {
  return r.ok && matches(r, req.kinds) && r.t1 - r.t0 > req.max
}

/** Os pedidos foram atendidos, mas reprovaram o projeto: chegaram tarde, ou saíram de uma cópia vencida. */
const SERVED: Cause['reason'][] = ['late', 'old']

/** Os motivos em que faltou lugar pra atender: são os que uma divisão melhor também resolveria. */
const CROWDED: Cause['reason'][] = ['late', 'timeout', 'no-answer', 'memory', 'overload']

/** Que fatia do que chega numa peça cheia precisa ser repetição pra valer a pena dizer. */
const WASTE = 0.25

/**
 * De quanto do tempo de fila um vizinho precisa ter tido núcleo livre pra valer a pena dizer.
 * Medido nas pranchas avançadas: daí pra cima, dividir os pedidos de outro jeito corta a
 * demora em mais de 90% dos desenhos. Abaixo, quase nunca.
 */
const SPARE = 0.8

/**
 * O vizinho que estava com núcleo livre enquanto esta peça tinha fila, se havia um. Só no modo
 * avançado: no básico não é o jogador quem escolhe como o balanceador divide. E só quando
 * dividir de outro jeito ajuda. No rodízio ponderado não ajuda: ele já dá a cada um a parte dos
 * núcleos dele, e o que falta à máquina pequena é núcleo, porque poucos pedidos juntos já enchem
 * ela. No rodízio simples com um servidor respondendo erro, atrapalha: trocar pro menos conexões
 * manda mais pedidos justamente pra ele.
 */
function spareBeside(run: SimRun, design: Design, level: Level, node: number): number | undefined {
  if (!level.packets) return undefined
  const { nodes, wires } = design
  const faulty = run.events.some((e) => e.code === 'fault')
  const blind = new Set(nodes.flatMap((n) => (n.kind === 'lb' && balanceOf(n) !== 'weighted' && !(faulty && balanceOf(n) === 'round') ? [n.id] : [])))
  const feeds = (i: number) => wires.flatMap((w) => (w.to === nodes[i].id && blind.has(w.from) ? [w.from] : []))
  const front = feeds(node)
  const beside = nodes.flatMap((n, i) => (i !== node && feeds(i).some((lb) => front.includes(lb)) ? [{ i, slots: specOf(n, level.packets).slots, free: 0 }] : []))
  const { frames } = run
  let queued = 0
  for (let at = 0; at < frames.count * frames.n; at += frames.n) {
    if (!frames.queue[at + node]) continue
    queued++
    for (const other of beside) if (frames.up[at + other.i] === 1 && frames.busy[at + other.i] < other.slots) other.free++
  }
  const most = beside.reduce((best, other) => (other.free > best.free ? other : best), { i: -1, free: 0 })
  return most.free && most.free >= queued * SPARE ? most.i : undefined
}

/**
 * Quantos pedidos, em média, podem estar esperando núcleo numa peça que recusa por memória pra
 * ainda valer dizer que não é núcleo o que falta. Medido em umas 300 montagens de cada prancha
 * avançada: onde a memória enche de pedido parado esperando outra peça (o placar com um só
 * buscando a cópia, o fechamento do mês), a média fica abaixo de 0,25; onde enche porque os
 * núcleos não dão conta do que chega, passa de 1. No meio ficam as rajadas, em que as duas
 * coisas faltam: nelas o laudo continua oferecendo as duas saídas.
 */
const FEW_WAITING = 0.5

/**
 * Em que fatia das recusas o banco que o servidor chama precisa ter estado sem núcleo livre, e
 * com fila, pra valer dizer que era ele quem segurava. Medido nas pranchas avançadas: quando o
 * banco não dá conta, fica de 84% pra cima; quando o servidor é que é pequeno pro que precisa
 * segurar, de 66% pra baixo.
 */
const DATA_FULL = 0.8

/**
 * Por que a memória desta peça encheu. Olha o quadro seguinte a cada recusa, que já conta quem
 * chegou junto com o pedido recusado.
 *
 * `cores: 'short'`: entre a primeira e a última recusa chegou mais trabalho do que os núcleos
 * da peça dão conta. É isso que enche a memória, com fila ou sem: uma memória pequena demais
 * nem deixa a fila se formar (um banco de 2 núcleos e 2 GB recusa o terceiro relatório sem
 * ninguém esperando, e mesmo assim não daria conta com memória de sobra). Só no banco e na
 * réplica. Medido nas sete pranchas avançadas que já existiam, em 167 bancos assim: trocar
 * só a memória melhora o ensaio em 2, e trocar só os núcleos, em 107. No servidor a conta não
 * fecha tão bem (só memória melhora 42 de 261, quase tudo em rajada, que mais memória segura
 * até os núcleos darem conta): lá o laudo continua oferecendo as duas saídas.
 *
 * `cores: 'free'`: o trabalho cabia, e quase ninguém lá dentro esperava a vez num núcleo. A
 * memória estava tomada por pedidos que esperavam outra peça responder (o servidor, esperando
 * o banco) ou que estavam em atendimento (o banco, montando). Mais núcleos não esvaziam nada.
 *
 * `behind`: era um servidor nessa segunda situação, e o banco ou a réplica que ele chama
 * (posição no desenho) estava com todos os núcleos ocupados e com fila. Os pedidos só saem do
 * servidor quando o banco responde: quem precisa de conserto é o banco.
 *
 * `copyAt`: era um servidor nessa segunda situação, e o que os pedidos esperavam era a cópia
 * nova num cache (posição no desenho) em que um busca e os outros esperam. Vem no lugar de
 * `behind`: o conserto é a memória do servidor, ou trocar a escolha do cache.
 */
function memoryBlame(run: SimRun, design: Design, level: Level, node: number): Pick<Blame, 'cores' | 'behind' | 'copyAt'> {
  if (!level.packets) return {}
  const { frames } = run
  const at: number[] = []
  for (const fx of run.fx) {
    if (fx.node !== node || fx.type !== 'reject') continue
    const frame = Math.min(frames.count - 1, Math.floor(fx.t / frames.dt) + 1) * frames.n
    // Com defeito, a peça devolve erro sem olhar a memória: essa recusa não é desta conta.
    if (frames.up[frame + node] !== 2) at.push(frame)
  }
  if (!at.length) return {}
  const piece = design.nodes[node]
  if (work(run, design, level.packets, node, at.map((frame) => (frame / frames.n) * frames.dt)) > 1) return piece.kind === 'server' ? {} : { cores: 'short' }
  const waiting = at.reduce((sum, frame) => sum + frames.queue[frame + node], 0)
  if (waiting >= at.length * FEW_WAITING) return {}
  if (piece.kind !== 'server') return { cores: 'free' }
  let behind: number | undefined
  let most = 0
  // Quantos pedidos estavam dentro do banco (ou da réplica) mais cheio, somando as recusas.
  let inData = 0
  // E quantos estavam parados num cache, esperando a cópia que um deles foi buscar.
  let copyAt: number | undefined
  let parked = 0
  design.wires.forEach((w) => {
    if (w.from !== piece.id) return
    const i = design.nodes.findIndex((n) => n.id === w.to)
    const called = design.nodes[i]
    if (called.kind === 'cache' && chosen(called, 'refill') === 'one') {
      const held = at.reduce((sum, frame) => sum + frames.queue[frame + i], 0)
      const holding = at.filter((frame) => frames.queue[frame + i] > 0).length
      if (holding >= at.length * DATA_FULL && held > parked) [copyAt, parked] = [i, held]
      return
    }
    if (called.kind !== 'db' && called.kind !== 'replica') return
    const { slots } = specOf(called, level.packets)
    const full = at.filter((frame) => frames.up[frame + i] !== 0 && frames.busy[frame + i] >= slots && frames.queue[frame + i] > 0).length
    inData = Math.max(inData, at.reduce((sum, frame) => sum + frames.busy[frame + i] + frames.queue[frame + i], 0))
    if (full > most) [behind, most] = [i, full]
  })
  // Mais gente esperando a cópia do que dentro do banco: é essa espera que enche a memória, e
  // ela dura o tempo de montar a cópia. Medido no Placar da final, com "um busca, os outros
  // esperam": o servidor chega a 7,2 GB com banco de 2, de 4 ou de 8 núcleos, e nas recusas
  // havia uns 13 pedidos parados no cache contra 4 dentro do banco.
  if (copyAt !== undefined && parked > inData) return { cores: 'free', copyAt }
  return most >= at.length * DATA_FULL ? { cores: 'free', behind } : { cores: 'free' }
}

/** O intervalo mínimo, em ms, em que se mede se o trabalho que chega cabe nos núcleos. */
const WORK_SPAN = 2000

/**
 * O trabalho que chegou na peça entre a primeira e a última recusa, dividido pelo que os
 * núcleos dela dão conta nesse intervalo. Acima de 1, nem com memória de sobra ela atenderia
 * tudo: faltam núcleos também.
 */
function work(run: SimRun, design: Design, packets: NonNullable<Level['packets']>, node: number, refusals: number[]): number {
  const piece = design.nodes[node]
  let [from, to] = [Math.min(...refusals), Math.max(...refusals)]
  // Uma recusa só, ou várias no mesmo instante: olha um pouco antes e um pouco depois.
  if (to - from < WORK_SPAN) [from, to] = [(from + to - WORK_SPAN) / 2, (from + to + WORK_SPAN) / 2]
  let ms = 0
  for (const hop of run.hops) {
    if (hop.dir !== 1 || hop.shape === 'aux' || hop.t1 < from || hop.t1 > to || design.wires[hop.wire].to !== piece.id) continue
    ms += workMs(piece.kind, hop.kind, packets)
  }
  return ms / (specOf(piece, packets).slots * (to - from))
}

/**
 * Os pedidos perdidos na queda de um servidor foram todos mandados depois que dava pra saber
 * dela? Então nenhum estava lá dentro, nem a caminho: quem manda só conhecia esse servidor.
 */
function strandedAt(run: SimRun, design: Design, node: number, reqs: ReqRec[]): boolean {
  if (design.nodes[node].kind !== 'server' || !reqs.length) return false
  const falls = run.events.flatMap((e) => (e.code === 'crash' && e.node === node ? [e.t] : []))
  if (!falls.length) return false
  return reqs.every((r) => {
    const fell = falls.findLast((t) => t <= r.t0)
    return fell !== undefined && r.t0 >= fell + TIMING.detect
  })
}

/**
 * Quanto do que chegou nesta peça era repetição, se era bastante: o aplicativo mandando de novo
 * na hora, ou vários pedidos buscando a mesma coisa no banco.
 */
function wasteAt(run: SimRun, design: Design, { packets }: Level, node: number): Cause['waste'] {
  const { received, again = 0, same = 0 } = run.stats[node]
  const [kind, count] = insistsNow(design) && again >= same ? (['again', again] as const) : (['same', same] as const)
  if (!packets || !count || count < received * WASTE) return undefined
  // Sem a repetição, o que chega caberia nos núcleos dela durante o ensaio? Se nem assim, falta máquina também.
  const piece = design.nodes[node]
  let work = kind === 'same' ? -count * workMs(piece.kind, 'read', packets) : 0
  for (const hop of run.hops) {
    if (hop.dir === 1 && hop.shape !== 'aux' && !hop.again && design.wires[hop.wire].to === piece.id) work += workMs(piece.kind, hop.kind, packets)
  }
  const short = work > specOf(piece, packets).slots * run.trafficEnd
  return { kind, count, of: received, ...(short ? { short } : {}) }
}

/**
 * O que aconteceu com os pedidos, do que mais importa pro que menos importa. Quem demorou, e quem
 * recebeu cópia vencida, só entra quando reprova: fora isso, coube no que a prancha tolera.
 */
function causes(run: SimRun, design: Design, level: Level, checks: Check[]): Cause[] {
  const map = new Map<string, Cause>()
  // Os pedidos de cada causa: é olhando o que acontecia enquanto eles esperavam que se descobre quem segurou.
  const members = new Map<Cause, ReqRec[]>()
  const add = (cause: Cause, r: ReqRec) => {
    const key = `${cause.reason}:${cause.node}:${cause.job}`
    const known = map.get(key)
    if (known) known.count++
    else map.set(key, cause)
    const of = known ?? cause
    const list = members.get(of)
    if (list) list.push(r)
    else members.set(of, [r])
  }
  const limits = checks.flatMap(({ req, pass }) => (req.type === 'p95' && !pass ? [req] : []))
  const dated = checks.some(({ req, pass }) => req.type === 'fresh' && !pass)
  for (const r of run.reqs) {
    // Pedido de robô que deu erro não é perda: é o que se quer.
    if (r.bot) continue
    if (!r.ok && r.reason) add({ reason: r.reason, node: r.at ?? r.where, count: 1, job: false }, r)
    else if (r.ok && r.jobFail) add({ reason: r.jobFail, node: r.jobAt ?? r.where, count: 1, job: true }, r)
    const req = limits.find((limit) => isLate(r, limit))
    if (req) add({ reason: 'late', node: r.held, count: 1, job: false, req }, r)
    // A última peça em que o pedido chegou foi o cache que respondeu com a cópia vencida.
    if (dated && r.ok && r.old) add({ reason: 'old', node: r.where, count: 1, job: false }, r)
  }
  const all = [...map.values()].sort((a, b) => b.count - a.count)
  for (const c of all) {
    if (c.reason === 'down' && strandedAt(run, design, c.node, members.get(c) ?? [])) c.stranded = true
    if (level.retry && (c.reason === 'timeout' || c.reason === 'no-answer')) {
      // Sem nova tentativa, quem desiste é o aplicativo, na primeira. Com elas, ele insiste até a última.
      const insists = design.nodes.some((n) => n.kind === 'client' && chosen(n, 'retry') !== 'never')
      c.after = (c.reason === 'timeout' ? level.retry.patience : level.retry.answer) * 1000
      if (c.reason === 'no-answer') c.tries = insists ? level.retry.tries : 1
    }
    // Recusa numa prancha em que o aplicativo tenta de novo, com vagas contadas: o pedido só se
    // perde quando a última tentativa é recusada, e a peça recusou bem mais vezes do que isso
    // (cada tentativa conta nela). A linha do laudo precisa dizer que número é o dela. Vale pro
    // servidor e pro banco lotados e pro disjuntor, que recusa de propósito.
    if (level.retry && !level.packets && (c.reason === 'overload' || c.reason === 'breaker-open' || c.reason === 'breaker-timeout')) {
      c.tries = design.nodes.some((n) => n.kind === 'client' && chosen(n, 'retry') !== 'never') ? level.retry.tries : 1
    }
    if (!CROWDED.includes(c.reason)) continue
    const reqs = members.get(c) ?? []
    const kind = design.nodes[c.node].kind
    if (!level.packets && (kind === 'db' || kind === 'replica')) {
      // O banco lotou: o que chegava nele nessa hora é o que diz qual saída serve.
      const load = loadOf(run, c.node, reqs)
      if (load) c.load = load
    }
    // Lotou esperando outra peça: quem precisa de alívio é ela. A não ser que o que ocupa a
    // outra seja gravação: essa só o banco faz, nenhuma peça tira dele, e o que dá pra mudar
    // continua sendo esta aqui.
    const behind = heldBy(run, design, level, c.node, reqs)
    // Quem segura pode ser o serviço de fora, que não é banco: aí não há o que medir.
    const data = behind !== undefined && design.nodes[behind].kind !== 'partner'
    const load = data ? loadOf(run, behind, reqs) : undefined
    if (behind !== undefined && load?.parts[0].kind !== 'write') {
      c.behind = behind
      if (load) c.load = load
    }
    const spare = spareBeside(run, design, level, c.node)
    if (spare !== undefined) c.spare = spare
    const waste = wasteAt(run, design, level, c.node)
    if (waste) c.waste = waste
    if (c.reason === 'memory') {
      Object.assign(c, memoryBlame(run, design, level, c.node))
      // Cheio de pedidos esperando a cópia do cache: núcleo livre no vizinho não tira ninguém
      // daqui, e o conselho de redistribuir terminaria em "precisa de mais núcleos".
      if (c.copyAt !== undefined) delete c.spare
    }
  }
  // Causas iguais em peças iguais pesam juntas: três servidores que recusaram 3 pedidos cada
  // explicam mais do ensaio do que uma peça sozinha que recusou 8.
  const ranked = grouped(all, design)
    .sort((a, b) => b.total - a.total)
    .flatMap((group) => group.members)
  const late = ranked.filter((c) => SERVED.includes(c.reason))
  const lost = ranked.filter((c) => !SERVED.includes(c.reason))
  // Reprovou porque nem toda gravação tinha caminho até o serviço de fora: o servidor sem o fio
  // é a causa que explica, mesmo tendo levado menos pedidos que as outras.
  if (checks.some((c) => !c.pass && c.req.type === 'partner')) lost.sort((a, b) => Number(b.reason === 'no-partner') - Number(a.reason === 'no-partner'))
  // Só as tarefas reprovaram: o que aconteceu com elas vem antes do que se perdeu de pedido, que
  // coube. E, entre elas, primeiro o worker que ficou sem ter onde gravar: ele segura as tarefas
  // e atrasa a fila toda, então é ele que explica as que ficaram paradas.
  const failed = (type: Requirement['type']) => checks.some((c) => !c.pass && c.req.type === type)
  const rank = (c: Cause) => (!c.job ? 2 : c.reason === 'db-down' || c.reason === 'worker-no-db' ? 0 : 1)
  if (failed('jobs') && !failed('success')) lost.sort((a, b) => rank(a) - rank(b))
  // Só o tempo reprovou: a demora vem na frente, e a perda, que coube, depois. Se a perda também
  // reprova, ela continua na frente, e a demora ganha uma linha logo em seguida: costuma ser a
  // mesma peça que não dá conta.
  if (!lossFails(checks)) return [...late, ...lost]
  return [...lost.slice(0, 1), ...late.slice(0, 1), ...lost.slice(1), ...late.slice(1)]
}

export { grouped, rootOf } from './diagnose.ts'
export type { CauseGroup, Unhelpful } from './diagnose.ts'

const lossFails = (checks: Check[]): boolean => checks.some((c) => !c.pass && (c.req.type === 'success' || c.req.type === 'jobs' || c.req.type === 'partner'))

/** O que se perdeu num ensaio reprovado por outra coisa: nada, o que a prancha tolera, ou o bastante pra reprovar também. */
export type LossBeside = 'none' | 'tolerated' | 'failed'

function rejectedBy(verdict: Verdict, reason: 'late' | 'old'): LossBeside | null {
  if (!verdict.causes.some((c) => c.reason === reason)) return null
  if (lossFails(verdict.checks)) return 'failed'
  return verdict.causes.every((c) => SERVED.includes(c.reason)) ? 'none' : 'tolerated'
}

/** O projeto foi reprovado pela demora das respostas? Se foi, diz também o que houve com as perdas. */
export const tooSlow = (verdict: Verdict): LossBeside | null => rejectedBy(verdict, 'late')

/** E por entregar cópia vencida demais? */
export const tooOld = (verdict: Verdict): LossBeside | null => rejectedBy(verdict, 'old')

export function evaluate(run: SimRun, design: Design, level: Level): Verdict {
  const cost = costOf(design, level)
  const checks = level.requirements.map((r) => check(r, run, cost))
  return {
    passed: checks.every((c) => c.pass),
    checks,
    causes: causes(run, design, level, checks),
    total: run.reqs.filter((r) => !r.bot).length,
    ok: run.reqs.filter((r) => r.ok && !r.bot).length,
    cost,
  }
}

/** O tempo de resposta medido. Sem nenhum pedido atendido não há tempo: é o pior de todos. */
function timeOf(verdict: Verdict): number {
  const value = verdict.checks.find((c) => c.req.type === 'p95')?.value ?? 0
  return Number.isNaN(value) ? Infinity : value
}

/**
 * Qual de dois ensaios do mesmo desenho foi pior: o que descumpriu mais requisitos. No empate,
 * o que perdeu mais pedidos. Se a perda coube nos dois, o mais lento: entre aprovados é o de
 * nota menor (o custo é o mesmo), e entre reprovados é o que mostra melhor o que reprovou.
 */
function isWorse(a: Verdict, b: Verdict): boolean {
  const broken = (v: Verdict) => v.checks.filter((c) => !c.pass).length
  if (broken(a) !== broken(b)) return broken(a) > broken(b)
  const [slow, lost] = [timeOf(a) - timeOf(b), b.ok - a.ok]
  // Infinito menos infinito não é número: os dois sem resposta nenhuma empatam no tempo.
  return (lossFails(a.checks) || lossFails(b.checks) ? lost || slow : slow || lost) > 0
}

/**
 * Roda o ensaio e já devolve o laudo junto. Se a prancha diz que qualquer peça de um tipo
 * pode cair, roda uma vez pra cada uma e devolve o pior: o projeto passa se aguentar todas.
 */
export function runTest(design: Design, level: Level): SimResult {
  const kind = level.events.flatMap((e) => ('pick' in e.target && e.target.pick === 'each' ? [e.target.kind] : []))[0]
  const all: CrashCase[] = []
  design.nodes.forEach((piece, node) => {
    if (piece.kind !== kind) return
    const events = level.events.map((e) => ('pick' in e.target && e.target.pick === 'each' ? { ...e, target: { id: piece.id } } : e))
    const run = simulate(design, { ...level, events })
    all.push({ node, run, verdict: evaluate(run, design, level) })
  })
  if (!all.length) {
    const run = simulate(design, level)
    return { ...run, verdict: evaluate(run, design, level) }
  }
  // No empate fica o primeiro: o mesmo desenho mostra sempre o mesmo ensaio.
  let worst = 0
  all.forEach((c, i) => {
    if (isWorse(c.verdict, all[worst].verdict)) worst = i
  })
  return { ...all[worst].run, verdict: all[worst].verdict, cases: { all, worst } }
}

/**
 * Tirando a peça, o ensaio não piora: atende pelo menos os mesmos pedidos, o que passava
 * continua passando, e o que reprovava não fica mais longe de passar. No tempo de resposta,
 * que balança um pouco de um ensaio pro outro, vale uma folga pequena.
 */
function noWorse(without: Verdict, having: Verdict): boolean {
  if (without.ok < having.ok) return false
  return having.checks.every((check, i) => {
    if (check.req.type === 'budget') return true
    const now = without.checks[i]
    if (check.pass) return now.pass
    if (Number.isNaN(now.value)) return false
    if (Number.isNaN(check.value)) return true
    return 'min' in check.req ? now.value >= check.value - 1e-9 : now.value <= check.value * 1.02
  })
}

/**
 * As peças da folha que não ajudaram neste ensaio: custam e não mudam o resultado. O que o
 * próprio ensaio mostra (`unused`), mais a réplica, que precisa de prova: ela sempre recebe
 * leitura, e só refazendo o ensaio sem ela dá pra dizer que o banco daria conta sozinho.
 *
 * Refazer custa um ensaio a mais, então só acontece quando há réplica pra conferir. Fica de
 * fora a prancha em que um banco cai, falha ou fica lento (a réplica está ali pra isso) e a
 * que escolhe quem cai entre várias peças (seriam vários ensaios).
 */
export function unhelpful(result: SimResult, design: Design, level: Level): Unhelpful[] {
  const out = unused(result, design)
  const kindOf = (id: string) => design.nodes.find((n) => n.id === id)?.kind
  const data = (kind: PieceKind | undefined) => kind === 'db' || kind === 'replica'
  if (result.cases || level.events.some(({ target }) => data('kind' in target ? target.kind : kindOf(target.id)))) return out
  // A última réplica do desenho: com duas, tirar uma ainda deixa a outra dividindo as leituras.
  const node = design.nodes.findLastIndex((n) => n.kind === 'replica' && !n.fixed)
  if (node < 0 || out.some((u) => u.node === node)) return out
  const without = runTest(removePiece(design, design.nodes[node].id), level).verdict
  const having = result.verdict
  if (noWorse(without, having)) out.push({ node, why: 'spare', ok: without.ok, with: having.ok, total: having.total })
  return out
}
