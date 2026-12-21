import { describe, expect, it } from 'vitest'
import { canSplice, freeSpot, spliceInto } from './design.ts'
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

describe('peça solta em cima de um fio entra no meio dele', () => {
  /** Usuários ligados no balanceador, e o balanceador num servidor; o limitador e o cache ainda soltos. */
  const sheet: Design = {
    nodes: [piece('client', 40, 300), piece('lb', 380, 300), piece('server', 600, 300), piece('db', 920, 300), piece('limiter', 200, 420), piece('cache', 700, 60)],
    wires: [wire('client-1', 'lb-1'), wire('lb-1', 'server-1'), wire('server-1', 'db-1')],
  }
  const ids = (d: Design) => d.wires.map((w) => w.id).sort()

  it('limitador no fio dos usuários pro balanceador: o fio vira usuários, limitador, balanceador', () => {
    const next = spliceInto(sheet, 'limiter-1', 'client-1>lb-1')
    expect(next && ids(next)).toEqual(['client-1>limiter-1', 'lb-1>server-1', 'limiter-1>lb-1', 'server-1>db-1'])
  })

  it('cache no fio do servidor pro banco não entra: o cache não chama o banco', () => {
    expect(spliceInto(sheet, 'cache-1', 'server-1>db-1')).toBeNull()
  })

  it('limitador não entra entre o balanceador e o servidor: quem chama o limitador são os usuários', () => {
    expect(spliceInto(sheet, 'limiter-1', 'lb-1>server-1')).toBeNull()
  })

  it('peça que já tem fio não entra em outro', () => {
    const wired = spliceInto(sheet, 'limiter-1', 'client-1>lb-1')!
    expect(spliceInto(wired, 'limiter-1', 'lb-1>server-1')).toBeNull()
  })

  it('nem no próprio fio, nem num fio que não existe', () => {
    expect(spliceInto(sheet, 'lb-1', 'client-1>lb-1')).toBeNull()
    expect(spliceInto(sheet, 'limiter-1', 'nada>nenhum')).toBeNull()
  })

  it('o desenho de antes não muda', () => {
    const before = structuredClone(sheet)
    spliceInto(sheet, 'limiter-1', 'client-1>lb-1')
    expect(sheet).toEqual(before)
  })

  it('peça que ainda está na bancada: dá pra saber antes se ela entra', () => {
    const bare: Design = { nodes: sheet.nodes.filter((n) => n.kind !== 'limiter'), wires: sheet.wires }
    expect(canSplice(bare, 'limiter', 'client-1>lb-1')).toBe(true)
    expect(canSplice(bare, 'cdn', 'client-1>lb-1')).toBe(true)
    expect(canSplice(bare, 'worker', 'client-1>lb-1')).toBe(false)
  })
})
