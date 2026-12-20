import { describe, expect, it } from 'vitest'
import { rankMedal, standingOf } from './rank.ts'

describe('a medalha pela posição', () => {
  it('o primeiro lugar sempre leva ouro, mesmo sozinho', () => {
    for (const total of [1, 2, 3, 9, 10, 500]) expect(rankMedal(1, total), String(total)).toBe('gold')
  })

  it('com pouca gente: um ouro, e a prata só aparece a partir de três', () => {
    expect(rankMedal(2, 2)).toBe('bronze')
    expect([1, 2, 3].map((p) => rankMedal(p, 3))).toEqual(['gold', 'silver', 'bronze'])
    expect([1, 2, 3, 4, 5, 6].map((p) => rankMedal(p, 6))).toEqual(['gold', 'silver', 'silver', 'bronze', 'bronze', 'bronze'])
  })

  it('com muita gente: 10% de ouro, até 35% de prata, o resto bronze', () => {
    const medals = Array.from({ length: 100 }, (_, i) => rankMedal(i + 1, 100))
    expect(medals.filter((m) => m === 'gold')).toHaveLength(10)
    expect(medals.filter((m) => m === 'silver')).toHaveLength(25)
    expect(medals.filter((m) => m === 'bronze')).toHaveLength(65)
  })
})

describe('a posição de uma nota', () => {
  const notes = [
    { points: 90, players: 1 },
    { points: 82.5, players: 2 },
    { points: 60, players: 3 },
    { points: 41, players: 4 },
  ]

  it('conta quem está na frente; empate divide a posição', () => {
    expect(standingOf(notes, 90)).toEqual({ position: 1, total: 10, medal: 'gold' })
    expect(standingOf(notes, 82.5)).toEqual({ position: 2, total: 10, medal: 'silver' })
    expect(standingOf(notes, 60)).toEqual({ position: 4, total: 10, medal: 'silver' })
    expect(standingOf(notes, 41)).toEqual({ position: 7, total: 10, medal: 'bronze' })
  })

  it('dois empatados na maior nota levam ouro os dois', () => {
    expect(standingOf([{ points: 70, players: 2 }, { points: 50, players: 1 }], 70).medal).toBe('gold')
  })

  it('a medalha cai quando alguém manda coisa melhor', () => {
    expect(standingOf([{ points: 70, players: 1 }, { points: 50, players: 1 }], 70).medal).toBe('gold')
    expect(standingOf([{ points: 88, players: 1 }, { points: 70, players: 1 }, { points: 50, players: 1 }], 70).medal).toBe('silver')
  })
})
