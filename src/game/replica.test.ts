import { describe, expect, it } from 'vitest'
import { runTest } from '../engine/evaluate.ts'
import { MACHINES, MACHINE_IDS, machineCost } from '../engine/pieces.ts'
import type { MachineId } from '../engine/types.ts'
import { ADVANCED } from './levels.ts'
import { pointsOf } from './points.ts'
import { scoreDesign } from './score.ts'
import { Draft, solve } from './solutions.ts'

/**
 * A promessa de "Cadê minha encomenda": o banco não dá conta, a máquina seguinte custa mais
 * que o orçamento, e a réplica resolve por menos. Mas ela só divide a leitura, na proporção
 * dos núcleos, e a gravação fica inteira no principal. Então o tamanho de cada uma importa:
 * as mesmas máquinas trocadas de lugar reprovam, e a réplica menor do catálogo também. Se um
 * rebalanceio desfizer isso, as dicas e a lição passam a dizer o que o ensaio não mostra.
 */
const level = ADVANCED.find((l) => l.id === 'rastreio')!
const budget = level.requirements.flatMap((r) => (r.type === 'budget' ? [r.max] : []))[0]

/** Servidores iguais (com balanceador só se houver mais de um), o banco e as réplicas, tudo ligado. */
function build(database: MachineId, replicas: MachineId[] = [], servers: MachineId[] = ['C2']) {
  const d = new Draft(level)
  const db = d.add('db', 920, 200)
  if (database !== 'G1') d.machine(db, database)
  const lb = servers.length > 1 ? d.add('lb', 260, 300) : null
  if (lb) d.wire('client-1', lb)
  const copies = replicas.map((machine, i) => {
    const r = d.add('replica', 920, 380 + i * 110)
    if (machine !== 'G1') d.machine(r, machine)
    d.wire(db, r)
    return r
  })
  servers.forEach((machine, i) => {
    const s = d.add('server', 480, 200 + i * 160)
    if (machine !== 'G1') d.machine(s, machine)
    d.wire(lb ?? 'client-1', s).wire(s, db)
    for (const r of copies) d.wire(s, r)
  })
  const run = runTest(d.design, level)
  const { verdict } = run
  const kindAt = (node: number) => d.design.nodes[node].kind
  return {
    passed: verdict.passed,
    failed: verdict.checks.filter((c) => !c.pass).map((c) => c.req.type),
    cost: verdict.cost,
    points: pointsOf(level, verdict)?.total ?? 0,
    time: Math.round(verdict.checks.find((c) => c.req.type === 'p95')!.value),
    /** O que o laudo conta, na ordem: o motivo e o tipo da peça. */
    causes: verdict.causes.map((c) => `${c.reason}:${kindAt(c.node)}`),
    /** Quantos pedidos cada banco recebeu, o principal primeiro. */
    received: d.design.nodes.flatMap((n, i) => (n.kind === 'db' || n.kind === 'replica' ? [run.stats[i].received] : [])),
    reads: run.reqs.filter((r) => r.kind === 'read').length,
    writes: run.reqs.filter((r) => r.kind === 'write').length,
  }
}

/** Quanto custa uma montagem, sem rodar: um servidor C2, o banco e as réplicas. */
const costOf = (database: MachineId, replicas: MachineId[]) =>
  machineCost('server', 'C2') + machineCost('db', database) + replicas.reduce((sum, m) => sum + machineCost('replica', m), 0)

describe('cadê minha encomenda: réplica ou banco maior', () => {
  it('o banco de 4 núcleos sozinho não dá conta, e o de 8 cumpre tudo menos o custo', () => {
    for (const four of ['C4', 'G4', 'M4'] as const) expect(build(four).failed, four).toEqual(['success', 'p95'])
    const eight = build('C8')
    expect(eight.failed).toEqual(['budget'])
    expect(machineCost('db', 'C8')).toBeGreaterThan(budget)
  })

  it('sem réplica, nenhuma compra que cabe no orçamento passa', { timeout: 60_000 }, () => {
    let checked = 0
    for (const servers of [1, 2]) {
      for (const server of MACHINE_IDS) {
        for (const database of MACHINE_IDS) {
          const res = build(database, [], Array.from({ length: servers }, () => server))
          if (res.failed.includes('budget')) continue
          checked++
          expect(res.passed, `${servers} x ${server}, banco ${database}`).toBe(false)
        }
      }
    }
    expect(checked).toBeGreaterThan(50)
  })

  it('banco de 4 com réplica de 2 passa, e as mesmas duas trocadas custam igual e reprovam', () => {
    const [right, swapped] = [build('C4', ['C2']), build('C2', ['C4'])]
    expect(right.passed).toBe(true)
    expect(swapped.cost).toBe(right.cost)
    expect(swapped.failed).toEqual(['p95'])
    expect(swapped.time).toBeGreaterThan(right.time * 2)
  })

  it('a leitura se divide pelos núcleos, e a gravação fica toda no principal', () => {
    // O rodízio começa pelo principal: a divisão erra, no máximo, um pedido.
    const near = (got: number, want: number) => expect(Math.abs(got - want)).toBeLessThanOrEqual(1)
    const roomy = build('C4', ['C2'])
    near(roomy.received[1], roomy.reads / 3)
    near(roomy.received[0], roomy.writes + (roomy.reads * 2) / 3)
    const small = build('C4', ['G1'])
    near(small.received[1], small.reads / 5)
    const swapped = build('C2', ['C4'])
    near(swapped.received[0], swapped.writes + swapped.reads / 3)
  })

  it('a réplica de 1 núcleo deixa leitura demais no principal: reprova pelo tempo, e a culpa é do banco', () => {
    const tiny = build('C4', ['G1'])
    expect(tiny.failed).toEqual(['p95'])
    expect(tiny.causes[0]).toBe('late:db')
    // Duas de 1 núcleo dividem como uma de 2, e custam mais que ela.
    const [pair, one] = [build('C4', ['G1', 'G1']), build('C4', ['C2'])]
    expect(pair.passed).toBe(true)
    expect(pair.cost).toBeGreaterThan(one.cost)
    expect(pair.points).toBeLessThan(one.points)
  })

  it('juntar réplicas não alivia a gravação: três bancos de 2 núcleos reprovam', () => {
    const three = build('C2', ['C2', 'C2'])
    expect(three.cost).toBeLessThan(build('C4', ['C2']).cost)
    expect(three.failed).toEqual(['p95'])
  })

  it('com um banco principal de menos de 4 núcleos, nenhuma réplica que cabe no orçamento salva', { timeout: 120_000 }, () => {
    const small = MACHINE_IDS.filter((id) => MACHINES[id].vcpu < 4)
    let checked = 0
    for (const database of small) {
      for (let a = 0; a < MACHINE_IDS.length; a++) {
        for (let b = a; b <= MACHINE_IDS.length; b++) {
          const replicas = b === MACHINE_IDS.length ? [MACHINE_IDS[a]] : [MACHINE_IDS[a], MACHINE_IDS[b]]
          if (costOf(database, replicas) > budget) continue
          checked++
          expect(build(database, replicas).passed, `banco ${database}, réplicas ${replicas.join(' + ')}`).toBe(false)
        }
      }
    }
    expect(checked).toBeGreaterThan(40)
  })

  it('quem reprova, reprova pela espera, e o laudo aponta o banco: nenhuma máquina fica sem memória', () => {
    const failing = [build('C4'), build('C4', ['G1']), build('C2', ['C4']), build('C2', ['C2', 'C2']), build('G1'), build('C2')]
    for (const res of failing) {
      expect(res.passed).toBe(false)
      expect(res.causes[0]).toMatch(/^(late|timeout):db$/)
      expect(res.causes.filter((c) => c.startsWith('memory'))).toEqual([])
    }
    // Com o banco certo e o servidor pequeno, aí sim é o servidor.
    expect(build('C4', ['C2'], ['G1']).causes[0]).toMatch(/^(late|timeout):server$/)
  })

  it('a referência passa, e o servidor da família de computação rende mais que ela', () => {
    const reference = scoreDesign(level.id, solve(level))
    expect(reference?.passed).toBe(true)
    const [general, compute] = [build('C4', ['C2'], ['G2']), build('C4', ['C2'])]
    expect(general.points).toBe(reference?.points)
    expect(compute.cost).toBeLessThan(general.cost)
    expect(compute.points).toBeGreaterThan(general.points)
  })
})
