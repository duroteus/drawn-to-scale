import { describe, expect, it } from 'vitest'
import { freeSpot } from './design.ts'
import type { Design, PieceKind } from './types.ts'

const piece = (kind: PieceKind, x: number, y: number) => ({ id: `${kind}-1`, kind, tag: '', x, y })
const wire = (from: string, to: string) => ({ id: `${from}>${to}`, from, to })

/** A segunda prancha: usuários, servidor e banco na mesma linha, já ligados. */
const line: Design = {
  nodes: [piece('client', 40, 300), piece('server', 480, 300), piece('db', 920, 300)],
  wires: [wire('client-1', 'server-1'), wire('server-1', 'db-1')],
}

describe('lugar de uma peça nova', () => {
  it('lugar vazio, longe de peça e de fio: fica onde foi pedido', () => {
    expect(freeSpot(line, 260, 100)).toEqual({ x: 260, y: 100 })
  })

  it('em cima de um fio: desce o mínimo pra sair dele (peça em cima de fio parece ligada)', () => {
    // O lugar de costume do balanceador é bem no meio do fio dos usuários pro servidor.
    expect(freeSpot(line, 260, 300)).toEqual({ x: 260, y: 360 })
  })

  it('sem fio no caminho, o mesmo lugar serve', () => {
    expect(freeSpot({ ...line, wires: [] }, 260, 300)).toEqual({ x: 260, y: 300 })
  })

  it('fio na diagonal também conta', () => {
    const diagonal: Design = { nodes: [piece('client', 40, 100), piece('server', 480, 400)], wires: [wire('client-1', 'server-1')] }
    const spot = freeSpot(diagonal, 260, 240)
    expect(spot).not.toEqual({ x: 260, y: 240 })
    expect(spot.x).toBe(260)
  })

  it('em cima de outra peça: vai pro lado, como sempre', () => {
    const spot = freeSpot({ ...line, wires: [] }, 480, 300)
    expect(Math.abs(spot.x - 480) >= 124 || Math.abs(spot.y - 300) >= 104).toBe(true)
  })

  it('o lugar achado nunca fica em cima de um fio quando há espaço na folha', () => {
    for (const x of [100, 260, 400, 700, 800]) {
      const spot = freeSpot(line, x, 300)
      // O fio corre em y = 334: a peça fica toda acima ou toda abaixo dele, com folga.
      expect(spot.y - 14 > 334 || spot.y + 104 < 334 || spot.x + 116 < 100 || spot.x + 4 > 980).toBe(true)
    }
  })
})
