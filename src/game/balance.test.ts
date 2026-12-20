import { describe, expect, it } from 'vitest'
import { setMachine } from '../engine/design.ts'
import { runTest } from '../engine/evaluate.ts'
import { balanceOf } from '../engine/pieces.ts'
import type { Balance, MachineId } from '../engine/types.ts'
import { ADVANCED } from './levels.ts'
import type { AdvancedLevel } from './levels.ts'
import { pointsOf } from './points.ts'
import { scoreDesign } from './score.ts'
import { Draft, solve } from './solutions.ts'

/**
 * As três pranchas do algoritmo do balanceador. Cada uma promete que um jeito errado de
 * distribuir os pedidos quebra e que o certo resolve. Se um rebalanceio desfizer isso,
 * a prancha deixa de ensinar o que diz.
 */

const sheet = (id: string): AdvancedLevel => ADVANCED.find((l) => l.id === id)!

interface Outcome {
  passed: boolean
  failed: string[]
  cost: number
  points: number
  success: number
  time: number
}

function outcome(level: AdvancedLevel, d: Draft): Outcome & { events: string[] } {
  const run = runTest(d.design, level)
  const points = pointsOf(level, run.verdict)
  return {
    passed: run.verdict.passed,
    failed: run.verdict.checks.filter((c) => !c.pass).map((c) => c.req.type),
    cost: run.verdict.cost,
    points: points?.total ?? 0,
    success: run.verdict.ok / run.verdict.total,
    time: Math.round(run.verdict.checks.find((c) => c.req.type === 'p95')?.value ?? 0),
    events: run.events.map((e) => e.code),
  }
}

/** Balanceador com o algoritmo dado, `n` servidores iguais e o banco. */
function farm(level: AdvancedLevel, balance: Balance, n: number, server: MachineId, database: MachineId) {
  const d = new Draft(level)
  const lb = d.ids('lb')[0] ?? d.add('lb', 260, 300)
  const db = d.add('db', 920, 300)
  if (database !== 'G1') d.machine(db, database)
  if (balanceOf(d.design.nodes.find((x) => x.id === lb)!) !== balance) d.balance(lb, balance)
  d.wire('client-1', lb)
  for (let i = 0; i < n; i++) {
    const s = d.add('server', 480, 20 + i * 90)
    if (server !== 'G1') d.machine(s, server)
    d.wire(lb, s).wire(s, db)
  }
  return outcome(level, d)
}

describe('dia de matrícula: máquinas de tamanhos diferentes', () => {
  const level = sheet('matricula')

  /** As três máquinas da prefeitura atrás do balanceador, com servidores a mais se pedido. */
  function city(balance: Balance, extra: MachineId[] = [], database: MachineId = 'C2') {
    const d = new Draft(level)
    const lb = d.add('lb', 260, 300)
    const db = d.add('db', 920, 300)
    if (database !== 'G1') d.machine(db, database)
    if (balance !== 'round') d.balance(lb, balance)
    d.wire('client-1', lb)
    extra.forEach((machine, i) => {
      const s = d.add('server', 700, 60 + i * 180)
      if (machine !== 'G1') d.machine(s, machine)
    })
    for (const s of d.ids('server')) d.wire(lb, s).wire(s, db)
    return outcome(level, d)
  }

  it('as máquinas da prefeitura são uma grande e duas pequenas, e não trocam', () => {
    const owned = level.preset.nodes.filter((n) => n.kind === 'server')
    expect(owned.map((n) => n.machine)).toEqual(['C8', 'C2', 'C2'])
    expect(owned.every((n) => n.locked && n.fixed)).toBe(true)
    expect(setMachine(level.preset, owned[1].id, 'C8')).toBe(level.preset)
  })

  it('o servidor não aceita um desenho com a máquina trocada por fora', () => {
    const good = solve(level)
    expect(scoreDesign(level.id, good)?.passed).toBe(true)
    const forged = { ...good, nodes: good.nodes.map((n) => (n.id === 'server-2' ? { ...n, machine: 'C8' } : n)) }
    expect(scoreDesign(level.id, forged)).toBeNull()
  })

  it('no rodízio simples, as pequenas afogam e a grande sobra', () => {
    const simple = city('round')
    expect(simple.passed).toBe(false)
    expect(simple.failed).toEqual(expect.arrayContaining(['success', 'p95']))
  })

  it('o ponderado resolve sem comprar nada', () => {
    const weighted = city('weighted')
    expect(weighted.passed).toBe(true)
    expect(weighted.success).toBe(1)
  })

  it('o menos conexões não sabe o tamanho das máquinas: sozinho, fica lento demais', () => {
    expect(city('least').failed).toEqual(['p95'])
  })

  it('comprar mais um servidor salva o rodízio simples, mas custa nota', () => {
    const weighted = city('weighted')
    const bought = city('round', ['C2'])
    expect(bought.passed).toBe(true)
    expect(bought.cost).toBeGreaterThan(weighted.cost)
    expect(bought.points).toBeLessThan(weighted.points - 3)
  })

  it('a referência é o ponderado, e um banco menor ainda rende mais', () => {
    const reference = outcome(level, Object.assign(new Draft(level), { design: solve(level) }))
    expect(reference.points).toBe(city('weighted').points)
    expect(city('weighted', [], 'G1').points).toBeGreaterThan(reference.points)
  })
})

describe('último dia: pedidos leves e pesados misturados', () => {
  const level = sheet('ultimo-dia')
  const least = farm(level, 'least', 5, 'C2', 'C2')
  const round = farm(level, 'round', 5, 'C2', 'C2')

  it('balanceador novo começa em rodízio simples', () => {
    const d = new Draft(level)
    const lb = d.add('lb', 260, 300)
    expect(balanceOf(d.design.nodes.find((n) => n.id === lb)!)).toBe('round')
  })

  it('com máquinas pequenas, o rodízio deixa as simulações esperando atrás das declarações', () => {
    expect(round.failed).toEqual(['p95'])
    expect(farm(level, 'weighted', 5, 'C2', 'C2').failed).toEqual(['p95'])
  })

  it('o menos conexões, com as mesmas máquinas, passa', () => {
    expect(least.passed).toBe(true)
    expect(least.time).toBeLessThan(round.time - 500)
  })

  it('a referência é essa: cinco máquinas pequenas no menos conexões', () => {
    const reference = scoreDesign(level.id, solve(level))
    expect(reference?.passed).toBe(true)
    expect(reference?.points).toBe(least.points)
  })

  it('com quatro, a queda leva núcleo demais', () => {
    expect(farm(level, 'least', 4, 'C2', 'C2').passed).toBe(false)
  })

  it('um servidor sozinho não sobrevive à queda, por maior que seja', () => {
    const d = new Draft(level)
    const s = d.add('server', 480, 300)
    const db = d.add('db', 920, 300)
    d.machine(s, 'C8').machine(db, 'C2').wire('client-1', s).wire(s, db)
    expect(outcome(level, d).failed).toContain('success')
  })

  it('o rodízio só passa com máquinas maiores, e a folga delas custa mais', () => {
    const pooled = farm(level, 'round', 3, 'C4', 'C2')
    expect(pooled.passed).toBe(true)
    expect(pooled.cost).toBeGreaterThan(least.cost)
    expect(pooled.points).toBeLessThan(least.points - 3)
  })

  it('um banco menor ainda rende mais que a referência', () => {
    expect(farm(level, 'least', 5, 'C2', 'G1').points).toBeGreaterThan(least.points)
  })
})

describe('deploy de sexta: o servidor que erra rápido', () => {
  const level = sheet('deploy')

  it('a prancha já vem com o balanceador em menos conexões', () => {
    const lb = level.preset.nodes.find((n) => n.kind === 'lb')
    expect(lb?.balance).toBe('least')
    expect(level.events).toEqual([expect.objectContaining({ type: 'fault' })])
  })

  it('no menos conexões nenhuma fazenda passa: o defeito atrai pedidos demais', () => {
    for (const machine of ['C2', 'C4'] as MachineId[]) {
      for (const n of [4, 5, 6]) {
        const r = farm(level, 'least', n, machine, 'C2')
        expect(r.failed, `${n} x ${machine}`).toContain('success')
      }
    }
  })

  it('e a narração diz por quê', () => {
    expect(farm(level, 'least', 5, 'C2', 'C2').events).toContain('lured')
    expect(farm(level, 'round', 5, 'C2', 'C2').events).not.toContain('lured')
  })

  it('no rodízio o estrago é a fatia de um servidor: com 4 reprova, com 5 passa', () => {
    const four = farm(level, 'round', 4, 'C4', 'C2')
    const five = farm(level, 'round', 5, 'C2', 'C2')
    expect(four.failed).toEqual(['success'])
    expect(five.passed).toBe(true)
    expect(five.success).toBeGreaterThan(four.success)
  })

  it('o mesmo desenho perde bem mais pedidos no menos conexões que no rodízio', () => {
    const round = farm(level, 'round', 5, 'C2', 'C2')
    const least = farm(level, 'least', 5, 'C2', 'C2')
    expect(1 - least.success).toBeGreaterThan((1 - round.success) * 1.5)
  })

  it('com seis servidores a fatia é menor e as buscas esperam menos: a nota sobe', () => {
    const five = farm(level, 'round', 5, 'C2', 'C2')
    const six = farm(level, 'round', 6, 'C2', 'C2')
    expect(six.passed).toBe(true)
    expect(six.time).toBeLessThan(five.time)
    expect(six.points).toBeGreaterThan(five.points)
  })

  it('a referência passa, e a família de computação rende mais que ela', () => {
    const reference = scoreDesign(level.id, solve(level))
    expect(reference?.passed).toBe(true)
    expect(farm(level, 'round', 6, 'C2', 'C2').points).toBeGreaterThan(reference?.points ?? 0)
  })
})
