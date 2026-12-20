import { describe, expect, it } from 'vitest'
import { runTest } from '../engine/evaluate.ts'
import type { Check, MachineId, Verdict } from '../engine/types.ts'
import { ADVANCED } from './levels.ts'
import type { AdvancedLevel } from './levels.ts'
import { limitsOf, partPoints, pointsOf } from './points.ts'
import { Draft, solve } from './solutions.ts'

/** Uma prancha de mentira, só com o que a nota olha: os limites e os pesos. */
function sheet(time: number, cost: number): AdvancedLevel {
  return {
    ...ADVANCED[0],
    requirements: [
      { type: 'success', min: 0.99 },
      { type: 'p95', max: 800 },
      { type: 'budget', max: 2000 },
    ],
    weights: { time, cost },
  }
}

/** Um laudo aprovado com este tempo de resposta e este custo. */
function approved(p95: number, cost: number, passed = true): Verdict {
  const check = (req: Check['req'], value: number): Check => ({ req, value, pass: true, series: new Float32Array(0) })
  return {
    passed,
    cost,
    ok: 100,
    total: 100,
    causes: [],
    checks: [check({ type: 'success', min: 0.99 }, 1), check({ type: 'p95', max: 800 }, p95), check({ type: 'budget', max: 2000 }, cost)],
  } as Verdict
}

describe('pontos de cada parte', () => {
  it('vale 0 no limite, 50 na metade dele e 100 em zero', () => {
    expect(partPoints(800, 800)).toBe(0)
    expect(partPoints(400, 800)).toBe(50)
    expect(partPoints(0, 800)).toBe(100)
  })

  it('não passa de 100 nem fica abaixo de 0', () => {
    expect(partPoints(1200, 800)).toBe(0)
    expect(partPoints(-10, 800)).toBe(100)
  })

  it('fica com uma casa decimal, que é o que o jogador vê', () => {
    expect(partPoints(1528, 2000)).toBe(23.6)
  })
})

describe('nota', () => {
  // Duas soluções: A é rápida e cara (400 ms, R$ 1.500), B é lenta e barata (600 ms, R$ 800).
  const A = approved(400, 1500)
  const B = approved(600, 800)

  it('com o tempo pesando mais, ganha a solução rápida', () => {
    const aviation = sheet(0.7, 0.3)
    expect(pointsOf(aviation, A)?.total).toBe(42.5)
    expect(pointsOf(aviation, B)?.total).toBe(35.5)
  })

  it('com o custo pesando mais, as mesmas duas trocam de ordem', () => {
    const batch = sheet(0.3, 0.7)
    expect(pointsOf(batch, A)?.total).toBe(32.5)
    expect(pointsOf(batch, B)?.total).toBe(49.5)
  })

  it('mostra as duas partes, com o que foi medido e o limite de cada uma', () => {
    const points = pointsOf(sheet(0.7, 0.3), A)!
    expect(points.time).toEqual({ points: 50, value: 400, limit: 800, weight: 0.7 })
    expect(points.cost).toEqual({ points: 25, value: 1500, limit: 2000, weight: 0.3 })
  })

  it('arredonda meio pra cima, como quem faz a conta na mão', () => {
    // 23,5 × 30% + 48 × 70% = 7,05 + 33,6 = 40,65
    const level: AdvancedLevel = { ...sheet(0.3, 0.7), requirements: [{ type: 'p95', max: 2000 }, { type: 'budget', max: 1000 }] }
    expect(pointsOf(level, approved(1530, 520))?.total).toBe(40.7)
  })

  it('reprovado não tem nota', () => {
    expect(pointsOf(sheet(0.5, 0.5), approved(400, 1500, false))).toBeNull()
  })
})

describe('as pranchas do modo avançado', () => {
  for (const level of ADVANCED) {
    it(`${level.id}: tem os dois limites da nota, e os pesos somam 1`, () => {
      expect(limitsOf(level)).not.toBeNull()
      expect(level.weights.time + level.weights.cost).toBeCloseTo(1)
      expect(level.weights.time).toBeGreaterThan(0)
      expect(level.weights.cost).toBeGreaterThan(0)
    })

    it(`${level.id}: a solução de referência tem nota, e ela sai dos números do laudo`, () => {
      const { verdict } = runTest(solve(level), level)
      const points = pointsOf(level, verdict)!
      expect(points.total).toBeGreaterThan(0)
      expect(points.total).toBeLessThanOrEqual(100)
      expect(points.cost.value).toBe(verdict.cost)
      // O tempo usado é o que a tela mostra, em centésimos de segundo: dá pra refazer a conta.
      expect(points.time.value % 10).toBe(0)
      expect(points.time.points).toBe(Math.round(1000 * (1 - points.time.value / points.time.limit)) / 10)
      expect(points.total).toBeCloseTo(points.time.points * level.weights.time + points.cost.points * level.weights.cost, 0)
    })
  }
})

/**
 * A promessa do Portão de embarque: lá o tempo pesa mais, então economizar como no
 * laboratório passa mas tira nota baixa, e pagar por núcleos rende até a rajada caber
 * inteira. Se um rebalanceio quebrar isso, a prancha deixa de ensinar o que diz.
 */
describe('portão de embarque: pagar por velocidade rende, até um ponto', () => {
  const level = ADVANCED.find((l) => l.id === 'embarque')!

  /** Balanceador, `n` servidores iguais, cache (ou não) e o banco. */
  function shape(n: number, server: MachineId, cache: boolean, database: MachineId) {
    const d = new Draft(level)
    const lb = d.add('lb', 260, 300)
    const db = d.add('db', 920, 300)
    const store = cache ? d.add('cache', 700, 40) : null
    if (database !== 'G1') d.machine(db, database)
    d.wire('client-1', lb)
    for (let i = 0; i < n; i++) {
      const s = d.add('server', 480, 100 + i * 120)
      if (server !== 'G1') d.machine(s, server)
      d.wire(lb, s).wire(s, db)
      if (store) d.wire(s, store)
    }
    const { verdict } = runTest(d.design, level)
    return { passed: verdict.passed, cost: verdict.cost, points: pointsOf(level, verdict)?.total ?? 0 }
  }

  const cheap = shape(4, 'G1', true, 'G1')
  const reference = shape(3, 'G2', true, 'C2')
  const best = shape(4, 'C2', true, 'C2')
  const lavish = shape(4, 'C4', true, 'C2')

  it('o mais barato passa, mas com nota bem menor', () => {
    expect(cheap.passed).toBe(true)
    expect(cheap.cost).toBeLessThan(reference.cost)
    expect(cheap.points).toBeLessThan(reference.points - 10)
  })

  it('mais núcleos, em máquinas menores, batem a referência', () => {
    expect(best.passed).toBe(true)
    expect(best.points).toBeGreaterThan(reference.points + 3)
  })

  it('depois que a rajada cabe inteira, núcleo a mais só custa', () => {
    expect(lavish.passed).toBe(true)
    expect(lavish.cost).toBeGreaterThan(best.cost)
    expect(lavish.points).toBeLessThan(best.points)
  })

  it('sem cache, as consultas caem todas no banco: mais caro e mais lento', () => {
    const noCache = [shape(4, 'C2', false, 'C8'), shape(4, 'C2', false, 'C4'), shape(4, 'C2', false, 'C2')]
    for (const r of noCache) expect(r.passed ? r.points : 0).toBeLessThan(reference.points)
  })

  it('um servidor só não sobrevive à queda', () => {
    const d = new Draft(level)
    const s = d.add('server', 480, 300)
    const db = d.add('db', 920, 300)
    d.machine(s, 'C8').machine(db, 'C2').wire('client-1', s).wire(s, db)
    expect(runTest(d.design, level).verdict.passed).toBe(false)
  })
})
