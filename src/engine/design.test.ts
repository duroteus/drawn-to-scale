import { describe, expect, it } from 'vitest'
import { PIECE, SHEET, canSplice, covers, dropSpot, freeSpot, spliceInto } from './design.ts'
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
    // Fica perto de onde foi pedido, e num lugar que não precisa mais de conserto: pedido de novo, é o mesmo.
    expect(Math.hypot(spot.x - 260, spot.y - 240)).toBeLessThanOrEqual(100)
    expect(freeSpot(diagonal, spot.x, spot.y)).toEqual(spot)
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

describe('lugar vago mais perto', () => {
  const server = (n: number, x: number, y: number) => ({ id: `server-${n}`, kind: 'server' as const, tag: '', x, y })
  /** Dois servidores, um embaixo do outro. */
  const stack: Design = { nodes: [server(1, 440, 260), server(2, 440, 380)], wires: [] }

  it('peça nova solta em cima de duas fica ao lado delas, e não do outro lado da folha', () => {
    // Antes ia parar em y = 40: a procura andava de 120 em 120 e pulava os lugares vagos ao lado.
    expect(freeSpot(stack, 447, 277, { near: true })).toEqual({ x: 560, y: 280 })
  })

  it('solta meio em cima de outra, anda só o que falta pra sair de cima', () => {
    // Encostava na vizinha da esquerda, sem folga nenhuma: vai uma casa pra direita.
    expect(freeSpot({ nodes: [server(1, 440, 260)], wires: [] }, 540, 260, { near: true })).toEqual({ x: 560, y: 260 })
  })

  it('do clique, as peças iguais formam uma coluna antes de ir pro lado', () => {
    let design: Design = { nodes: [], wires: [] }
    const spots: { x: number; y: number }[] = []
    for (let n = 1; n <= 6; n++) {
      const spot = freeSpot(design, 480, 240)
      spots.push(spot)
      design = { nodes: [...design.nodes, server(n, spot.x, spot.y)], wires: [] }
    }
    expect(spots.slice(0, 5)).toEqual([{ x: 480, y: 240 }, { x: 480, y: 360 }, { x: 480, y: 120 }, { x: 480, y: 480 }, { x: 480, y: 0 }])
    expect(spots[5]).toEqual({ x: 600, y: 240 })
  })

  it('peça que muda de lugar não cobre outra: vai pro lado mais perto, com a folga de uma peça nova', () => {
    expect(freeSpot(stack, 440, 260, { moving: 'server-2' })).toEqual({ x: 440, y: 380 })
    expect(freeSpot(stack, 430, 250, { moving: 'server-2' })).toEqual({ x: 440, y: 380 })
    expect(freeSpot(stack, 520, 262, { moving: 'server-2' })).toEqual({ x: 560, y: 260 })
  })

  it('posta encostada na vizinha de propósito, fica onde foi posta', () => {
    expect(freeSpot(stack, 440, 360, { moving: 'server-2' })).toEqual({ x: 440, y: 360 })
    expect(freeSpot(stack, 560, 260, { moving: 'server-2' })).toEqual({ x: 560, y: 260 })
    expect(freeSpot(stack, 320, 262, { moving: 'server-2' })).toEqual({ x: 320, y: 260 })
  })

  it('ela mesma não é obstáculo, e pode cruzar fio', () => {
    expect(freeSpot(stack, 440, 380, { moving: 'server-2' })).toEqual({ x: 440, y: 380 })
    const wired: Design = { nodes: [piece('client', 40, 300), piece('db', 920, 300), server(1, 480, 60)], wires: [wire('client-1', 'db-1')] }
    expect(freeSpot(wired, 480, 300, { moving: 'server-1' })).toEqual({ x: 480, y: 300 })
    expect(freeSpot(wired, 480, 300)).not.toEqual({ x: 480, y: 300 })
  })

  it('o lugar achado está sempre na malha, dentro da folha e sem cobrir ninguém', () => {
    let design: Design = { nodes: [], wires: [] }
    for (let n = 1; n <= 30; n++) {
      const spot = freeSpot(design, 1090, 570, { near: true })
      expect(spot.x % SHEET.grid === 0 && spot.y % SHEET.grid === 0, `peça ${n}`).toBe(true)
      expect(spot.x >= 0 && spot.x <= SHEET.w - PIECE.w && spot.y >= 0 && spot.y <= SHEET.h - PIECE.h, `peça ${n}`).toBe(true)
      expect(covers(design, spot.x, spot.y), `peça ${n}`).toBe(false)
      design = { nodes: [...design.nodes, server(n, spot.x, spot.y)], wires: [] }
    }
  })

  it('peça nova solta com o cursor: no lugar vago mais perto, ou onde foi solta quando entra num fio', () => {
    expect(dropSpot(stack, 447, 277)).toEqual(freeSpot(stack, 447, 277, { near: true }))
    expect(dropSpot(stack, 447, 277)).toEqual({ x: 560, y: 280 })
    // Em cima do fio dos usuários pro servidor, entrando nele: fica ali mesmo, na malha.
    expect(dropSpot(line, 263, 297, true)).toEqual({ x: 260, y: 300 })
    expect(dropSpot(line, 263, 297)).not.toEqual({ x: 260, y: 300 })
    // Fora da folha, vem pra borda mais perto.
    expect(dropSpot({ nodes: [], wires: [] }, 600, -60)).toEqual({ x: 600, y: 0 })
    expect(dropSpot({ nodes: [], wires: [] }, 5000, 5000, true)).toEqual({ x: SHEET.w - PIECE.w, y: SHEET.h - PIECE.h })
  })

  it('folha lotada: fica onde foi pedido', () => {
    const nodes = []
    for (let x = 0; x <= SHEET.w - PIECE.w; x += 100) for (let y = 0; y <= SHEET.h - PIECE.h; y += 80) nodes.push(server(nodes.length, x, y))
    expect(freeSpot({ nodes, wires: [] }, 333, 222, { near: true })).toEqual({ x: 340, y: 220 })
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
