import { describe, expect, it } from 'vitest'
import { PIECE, SHEET } from '../engine/design.ts'
import { KIND_ORDER } from './catalog.ts'
import { WIDTHS, homeOf, presetOf, rearrange } from './layout.ts'
import { SHEETS } from './levels.ts'

const overlap = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.abs(a.x - b.x) < PIECE.w && Math.abs(a.y - b.y) < PIECE.h

describe.each(['narrow', 'medium'] as const)('arranjo %s', (layout) => {
  it('põe o que já vem em cada prancha dentro da faixa, sem peça em cima de peça', () => {
    for (const level of SHEETS) {
      const { nodes } = presetOf(level, layout)
      for (const node of nodes) {
        expect(node.x, `${level.id} ${node.id}`).toBeGreaterThanOrEqual(0)
        expect(node.x + PIECE.w, `${level.id} ${node.id}`).toBeLessThanOrEqual(WIDTHS[layout])
        expect(node.x % SHEET.grid, `${level.id} ${node.id}`).toBe(0)
      }
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          expect(overlap(nodes[i], nodes[j]), `${level.id} ${nodes[i].id} × ${nodes[j].id}`).toBe(false)
        }
      }
    }
  })

  it('não mexe nas ligações nem na altura das peças', () => {
    for (const level of SHEETS) {
      const narrow = presetOf(level, layout)
      expect(narrow.wires).toEqual(level.preset.wires)
      expect(narrow.nodes.map((n) => [n.id, n.y])).toEqual(level.preset.nodes.map((n) => [n.id, n.y]))
    }
  })

  it('deixa o lugar de pousar de cada peça dentro da faixa e da folha', () => {
    for (const level of SHEETS) {
      for (const kind of KIND_ORDER) {
        if (kind !== 'client' && !(level.inventory[kind] ?? 0)) continue
        const home = homeOf(kind, level, layout)
        expect(home.x + PIECE.w, `${level.id} ${kind}`).toBeLessThanOrEqual(WIDTHS[layout])
        expect(home.y + PIECE.h, `${level.id} ${kind}`).toBeLessThanOrEqual(SHEET.h)
        expect([home.x % SHEET.grid, home.y % SHEET.grid], `${level.id} ${kind}`).toEqual([0, 0])
      }
    }
  })

  it('espalha por igual as colunas de cada prancha', () => {
    for (const level of SHEETS) {
      const kinds = KIND_ORDER.filter((k) => k === 'client' || (level.inventory[k] ?? 0) > 0 || level.preset.nodes.some((n) => n.kind === k))
      const xs = [...new Set(kinds.map((k) => homeOf(k, level, layout).x))].sort((a, b) => a - b)
      const gaps = xs.slice(1).map((x, i) => x - xs[i])
      // Uma coluna pode estar vazia nesta prancha (sem balanceador, por exemplo): o vão é múltiplo do passo.
      const step = Math.min(...gaps)
      expect(step, level.id).toBeGreaterThanOrEqual(PIECE.w)
      for (const gap of gaps) expect(gap % step, `${level.id} ${xs.join(',')}`).toBe(0)
    }
  })
})

it('devolve a folha larga intacta', () => {
  for (const level of SHEETS) expect(presetOf(level, 'wide')).toEqual(level.preset)
})

describe.each(['narrow', 'medium'] as const)('rearrange %s', (layout) => {
  const level = SHEETS.find((l) => l.preset.nodes.length > 2)!

  it('troca o arranjo de uma prancha em que ninguém mexeu, nos dois sentidos', () => {
    const narrow = rearrange(structuredClone(level.preset), level, layout)
    expect(narrow).toEqual(presetOf(level, layout))
    expect(rearrange(narrow, level, 'wide')).toEqual(level.preset)
  })

  it('deixa como está o desenho em que o jogador já mexeu', () => {
    const moved = structuredClone(level.preset)
    moved.nodes[1].y += 20
    expect(rearrange(moved, level, layout)).toBe(moved)

    const wired = structuredClone(level.preset)
    wired.wires.pop()
    expect(rearrange(wired, level, layout)).toBe(wired)
  })

  it('não troca nada quando o arranjo já é o da tela', () => {
    const original = presetOf(level, layout)
    expect(rearrange(original, level, layout)).toBe(original)
  })

  it('troca entre celular e tablet sem passar pela folha larga', () => {
    const other = layout === 'narrow' ? 'medium' : 'narrow'
    const original = presetOf(level, layout)
    expect(rearrange(original, level, other)).toEqual(presetOf(level, other))
  })
})
