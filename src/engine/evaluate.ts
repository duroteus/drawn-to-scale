import { specOf } from './pieces.ts'
import { simulate } from './simulate.ts'
import type { Cause, Check, CrashCase, Design, Level, ReqKind, ReqRec, Requirement, SimResult, SimRun, Verdict } from './types.ts'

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
  if (req.type === 'success' || req.type === 'jobs') return value >= req.min
  return value <= req.max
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

  const pool = run.reqs.filter((r) => matches(r, req.kinds)).sort((a, b) => a.t1 - b.t1)

  if (req.type === 'success') {
    let i = 0
    let ok = 0
    for (let f = 0; f < frames.count; f++) {
      const t = f * frames.dt
      while (i < pool.length && pool[i].t1 <= t) {
        if (pool[i].ok) ok++
        i++
      }
      series[f] = i ? ok / i : NaN
    }
    const total = pool.length
    const value = total ? pool.filter((r) => r.ok).length / total : 1
    return { req, value, pass: value >= req.min, series }
  }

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

function causes(run: SimRun): Cause[] {
  const map = new Map<string, Cause>()
  const add = (reason: Cause['reason'], node: number, job: boolean) => {
    const key = `${reason}:${node}:${job}`
    const c = map.get(key)
    if (c) c.count++
    else map.set(key, { reason, node, count: 1, job })
  }
  for (const r of run.reqs) {
    // Pedido de robô que deu erro não é perda: é o que se quer.
    if (r.bot) continue
    if (!r.ok && r.reason) add(r.reason, r.at ?? r.where, false)
    else if (r.ok && r.jobFail) add(r.jobFail, r.jobAt ?? r.where, true)
  }
  return [...map.values()].sort((a, b) => b.count - a.count)
}

export function evaluate(run: SimRun, design: Design, level: Level): Verdict {
  const cost = costOf(design, level)
  const checks = level.requirements.map((r) => check(r, run, cost))
  return {
    passed: checks.every((c) => c.pass),
    checks,
    causes: causes(run),
    total: run.reqs.filter((r) => !r.bot).length,
    ok: run.reqs.filter((r) => r.ok && !r.bot).length,
    cost,
  }
}

/** O tempo de resposta medido. Sem nenhum pedido atendido não há tempo: é o pior de todos. */
function slowness(verdict: Verdict): number {
  const value = verdict.checks.find((c) => c.req.type === 'p95')?.value ?? 0
  return Number.isNaN(value) ? Infinity : value
}

/**
 * Qual de dois ensaios do mesmo desenho foi pior: o que descumpriu mais requisitos. Entre
 * dois que passaram, o mais lento, que é o de nota menor (o custo é o mesmo). Entre dois
 * reprovados, o que perdeu mais pedidos.
 */
function isWorse(a: Verdict, b: Verdict): boolean {
  const broken = (v: Verdict) => v.checks.filter((c) => !c.pass).length
  if (broken(a) !== broken(b)) return broken(a) > broken(b)
  const [slow, lost] = [slowness(a) - slowness(b), b.ok - a.ok]
  // Infinito menos infinito não é número: os dois sem resposta nenhuma empatam no tempo.
  return (a.passed ? slow || lost : lost || slow) > 0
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
