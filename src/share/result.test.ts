import { describe, expect, it } from 'vitest'
import { levelById } from '../game/levels.ts'
import { medalIn, readResult, resultPath } from './result.ts'
import type { SharedResult } from './result.ts'

const read = (path: string) => {
  const url = new URL(path, 'https://www.drawntoscale.dev')
  return readResult(url.pathname.replace('/r/', ''), url.searchParams)
}

describe('o link do resultado', () => {
  const feed: SharedResult = { level: levelById('feed-3'), locale: 'pt', cost: 1490, success: 0.9671, revision: 1, points: null }

  it('vai e volta sem perder nada que a imagem mostra', () => {
    const path = resultPath(feed)
    expect(path).toBe('/r/feed-3?l=pt&c=1490&s=967&v=1')
    expect(read(path)).toEqual({ ...feed, success: 0.967 })
  })

  it('não leva o desenho, só a prancha e os números', () => {
    expect(resultPath(feed)).not.toMatch(/server|wire|node/)
  })

  it('no modo avançado leva a nota, e só lá', () => {
    const lab: SharedResult = { level: levelById('laboratorio'), locale: 'en', cost: 580, success: 1, revision: 3, points: 34.4 }
    expect(read(resultPath(lab))).toEqual(lab)
    expect(read('/r/laboratorio?l=en&c=580&s=1000&v=3')).toBeNull()
    expect(read('/r/feed-3?l=pt&c=1490&s=967&v=1&n=344')).toBeNull()
  })

  it('recusa o que não pode ter acontecido', () => {
    for (const bad of [
      '/r/nao-existe?l=pt&c=10&s=1000&v=1',
      '/r/feed-3?l=es&c=1490&s=967&v=1',
      // Acima do teto de custo da prancha (R$ 1.490).
      '/r/feed-3?l=pt&c=1491&s=967&v=1',
      '/r/feed-3?l=pt&c=1490&s=1001&v=1',
      '/r/feed-3?l=pt&c=1490&s=967&v=0',
      '/r/feed-3?l=pt&c=-5&s=967&v=1',
      '/r/feed-3?l=pt&c=1e3&s=967&v=1',
      '/r/feed-3?l=pt&s=967&v=1',
    ]) {
      expect(read(bad), bad).toBeNull()
    }
  })

  it('a medalha sai da mesma conta do laudo, e não do link', () => {
    expect(medalIn({ ...feed, success: 1 })).toBe('gold')
    expect(medalIn({ ...feed, level: levelById('laboratorio'), points: 34.4 })).toBeNull()
  })
})
