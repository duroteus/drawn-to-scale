import { describe, expect, it } from 'vitest'
import type { PieceKind, PieceNode } from '../engine/types.ts'
import { center, looseWire, wireShape } from './geometry.ts'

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
