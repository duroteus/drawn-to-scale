import { describe, expect, it } from 'vitest'
import type { Design } from '../engine/types.ts'
import { barsOf, groupGallery, shareOf } from './stats.ts'

describe('distribuição de custos', () => {
  const costs = [
    { cost: 420, players: 3, best: 0.97 },
    { cost: 440, players: 5, best: 1 },
    { cost: 520, players: 2, best: 1 },
  ]

  it('com poucos custos diferentes, uma barra por custo, marcando a de quem joga', () => {
    expect(barsOf(costs, 440)).toEqual([
      { from: 420, to: 420, players: 3, best: 0.97, mine: false },
      { from: 440, to: 440, players: 5, best: 1, mine: true },
      { from: 520, to: 520, players: 2, best: 1, mine: false },
    ])
  })

  it('com muitos, faixas iguais que somam todo mundo', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ cost: 300 + i * 10, players: 1, best: i === 1 ? 1 : 0.97 }))
    const bars = barsOf(many, 590)
    expect(bars).toHaveLength(12)
    // A faixa fica com a maior fração de pedidos atendidos entre os custos dela.
    expect(bars[0].best).toBe(1)
    expect(bars[1].best).toBe(0.97)
    expect(bars.reduce((a, b) => a + b.players, 0)).toBe(30)
    expect(bars.filter((b) => b.mine)).toHaveLength(1)
    expect(bars.at(-1)!.mine).toBe(true)
  })

  it('a fatia conta quem gastou igual ou menos', () => {
    expect(shareOf(costs, 420)).toBe(30)
    expect(shareOf(costs, 440)).toBe(80)
    expect(shareOf(costs, 520)).toBe(100)
  })
})

describe('galeria', () => {
  const design = { nodes: [], wires: [] } as Design
  const row = (user: string, cost: number, fingerprint: string) => ({
    user_id: user,
    cost,
    success: 1,
    p95: 100,
    fingerprint,
    design,
    name: user,
    avatar_url: null,
  })

  it('junta desenhos iguais, do mais barato pro mais caro, e marca o de quem joga', () => {
    const gallery = groupGallery([row('ana', 420, 'x'), row('bia', 420, 'x'), row('eu', 440, 'y'), row('caio', 400, 'z')], 'eu')
    expect(gallery.map((g) => [g.fingerprint, g.cost, g.authors.length, g.mine])).toEqual([
      ['z', 400, 1, false],
      ['x', 420, 2, false],
      ['y', 440, 1, true],
    ])
  })
})
