import { describe, expect, it } from 'vitest'
import type { PieceKind, PieceNode } from '../engine/types.ts'
import { center, looseWire, wireAt, wireShape } from './geometry.ts'

const piece = (kind: PieceKind, x: number, y: number) => ({ id: kind, kind, tag: '', x, y }) as unknown as PieceNode

describe('por onde o fio sai', () => {
  it('peças perto, lado a lado: pelos lados, sem dar a volta por baixo', () => {
    const cdn = piece('cdn', 0, 0)
    const lb = piece('lb', 100, 8)
    const s = wireShape(cdn, lb)
    expect(s.p0.x).toBeGreaterThan(center(cdn).x)
    expect(s.p3.x).toBeLessThan(center(lb).x)
    expect(s.p0.y).toBe(center(cdn).y)
    expect(s.p3.y).toBe(center(lb).y)
  })

  it('peças longe na horizontal: pelos lados', () => {
    const s = wireShape(piece('client', 0, 0), piece('server', 200, 60))
    expect(s.p0.y).toBe(34)
    expect(s.p3.y).toBe(94)
  })

  it('uma em cima da outra: por baixo e por cima', () => {
    const a = piece('server', 0, 0)
    const b = piece('db', 20, 160)
    const s = wireShape(a, b)
    expect(s.p0.x).toBe(center(a).x)
    expect(s.p3.x).toBe(center(b).x)
    expect(s.p3.y).toBeLessThan(center(b).y)
  })

  it('perto demais pra caber o fio entre as silhuetas: por cima ou por baixo', () => {
    const a = piece('lb', 0, 0)
    const b = piece('queue', 70, 40)
    const s = wireShape(a, b)
    expect(s.p0.x).toBe(center(a).x)
  })

  it('o fio provisório segue a mesma regra', () => {
    const cdn = piece('cdn', 0, 0)
    const s = looseWire(cdn, { x: center(cdn).x + 90, y: center(cdn).y + 10 })
    expect(s.p0.x).toBeGreaterThan(center(cdn).x)
  })
})

describe('qual fio está embaixo da peça na mão', () => {
  const users = piece('client', 40, 300)
  const lb = piece('lb', 380, 300)
  const server = piece('server', 600, 100)
  const design = { nodes: [users, lb, server], wires: [{ id: 'client>lb', from: 'client', to: 'lb' }, { id: 'lb>server', from: 'lb', to: 'server' }] }
  const middle = { x: (center(users).x + center(lb).x) / 2, y: center(users).y }

  it('o meio da peça em cima do traço: é esse fio', () => {
    expect(wireAt(design, middle)?.id).toBe('client>lb')
    expect(wireAt(design, { x: middle.x, y: middle.y + 12 })?.id).toBe('client>lb')
  })

  it('só encostando (a mais de 18 de distância) não conta: a mira é apertada', () => {
    expect(wireAt(design, { x: middle.x, y: middle.y + 30 })).toBeNull()
  })

  it('perto de uma das pontas a peça está em cima de outra peça, não do fio', () => {
    expect(wireAt(design, { x: center(lb).x - 50, y: center(lb).y })).toBeNull()
  })

  it('os fios da própria peça não contam', () => {
    expect(wireAt(design, middle, 'lb')).toBeNull()
  })

  it('com dois fios no alcance, vale o mais próximo', () => {
    const crossing = {
      nodes: [users, lb, piece('cdn', 40, 320), piece('server', 380, 320)],
      wires: [{ id: 'client>lb', from: 'client', to: 'lb' }, { id: 'cdn>server', from: 'cdn', to: 'server' }],
    }
    expect(wireAt(crossing, { x: middle.x, y: middle.y + 4 })?.id).toBe('client>lb')
    expect(wireAt(crossing, { x: middle.x, y: middle.y + 16 })?.id).toBe('cdn>server')
  })
})
