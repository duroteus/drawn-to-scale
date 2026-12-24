import { describe, expect, it } from 'vitest'
import { PIECE } from '../engine/design.ts'
import type { Design, PieceNode } from '../engine/types.ts'
import { WIDTHS, compact } from './layout.ts'

const node = (id: string, x: number, y: number): PieceNode => ({ id, kind: 'server', tag: '', x, y })
const sheet = (...nodes: PieceNode[]): Design => ({ nodes, wires: [{ id: 'w', from: nodes[0].id, to: nodes.at(-1)!.id }] })

describe('juntar o desenho na largura do celular, só pra olhar', () => {
  it('desenho que já cabe fica igual, o mesmo objeto', () => {
    const d = sheet(node('a', 0, 300), node('b', 300, 300))
    expect(compact(d, WIDTHS.narrow)).toBe(d)
  })

  it('desenho da tela larga passa a caber: mesma ordem, mesma altura, mesmos fios', () => {
    // O Placar da final montado no computador: usuários, servidor, cache e banco.
    const d = sheet(node('client', 40, 300), node('server', 480, 300), node('cache', 700, 60), node('db', 920, 300))
    const out = compact(d, WIDTHS.narrow)
    expect(Math.max(...out.nodes.map((n) => n.x)) + PIECE.w).toBeLessThanOrEqual(WIDTHS.narrow)
    expect(out.nodes.map((n) => n.id)).toEqual(['client', 'server', 'cache', 'db'])
    const xs = out.nodes.map((n) => n.x)
    expect([...xs].sort((a, b) => a - b)).toEqual(xs)
    expect(out.nodes.map((n) => n.y)).toEqual(d.nodes.map((n) => n.y))
    expect(out.wires).toBe(d.wires)
    // O original não muda.
    expect(d.nodes[3].x).toBe(920)
  })

  it('peças na mesma coluna continuam juntas', () => {
    const d = sheet(node('lb', 260, 300), node('s1', 480, 20), node('s2', 490, 200), node('db', 920, 200))
    const out = compact(d, WIDTHS.narrow)
    expect(out.nodes[1].x).toBe(out.nodes[2].x)
  })

  it('com colunas demais, elas não ficam tão perto que as peças se cubram', () => {
    const d = sheet(...[0, 160, 320, 480, 640, 800, 960].map((x, i) => node(`n${i}`, x, 300)))
    const xs = compact(d, WIDTHS.narrow).nodes.map((n) => n.x)
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(110)
  })
})

describe('a folha junta as peças só no ensaio', async () => {
  const { vi } = await import('vitest')
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  const g = await import('../state/game.ts')

  it('no ensaio, em tela estreita, junta; no desenho e na tela larga, cada peça onde estava', () => {
    g.unlockEverything()
    g.openSheet('placar')
    g.setLayout('narrow')
    const wide = { client: 40, server: 480, db: 920 } as Record<string, number>
    g.game.set((s) => {
      const d = g.designOf(s)
      const nodes = [...d.nodes, node('server-1', 0, 300), { ...node('db-1', 0, 300), kind: 'db' as const }].map((n) => ({ ...n, x: wide[n.kind] ?? n.x }))
      return { ...s, mode: 'edit', designs: { ...s.designs, placar: { nodes, wires: [] } } }
    })
    expect(g.drawnOf(g.game.get())).toBe(g.designOf(g.game.get()))
    g.game.set((s) => ({ ...s, mode: 'play' }))
    const shown = g.drawnOf(g.game.get())
    expect(Math.max(...shown.nodes.map((n) => n.x)) + PIECE.w).toBeLessThanOrEqual(WIDTHS.narrow)
    // O desenho guardado não mudou, e a mesma leitura devolve o mesmo objeto.
    expect(g.designOf(g.game.get()).nodes.map((n) => n.x)).toEqual([40, 480, 920])
    expect(g.drawnOf(g.game.get())).toBe(shown)
    g.setLayout('wide')
    expect(g.drawnOf(g.game.get())).toBe(g.designOf(g.game.get()))
  })
})
