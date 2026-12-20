import { describe, expect, it } from 'vitest'
import { inside, placeHint, union } from './hint.ts'

const view = { width: 1000, height: 700 }
const card = { width: 300, height: 120 }
const at = (left: number, top: number) => ({ left, top, width: 150, height: 20 })

describe('onde a dica flutuante aparece', () => {
  it('fica embaixo do trecho, alinhada à esquerda dele', () => {
    expect(placeHint(at(200, 300), card, view)).toEqual({ left: 200, top: 328 })
  })

  it('fica em cima quando é o primeiro lado pedido', () => {
    expect(placeHint(at(200, 300), card, view, ['above', 'below'])).toEqual({ left: 200, top: 172 })
  })

  it('passa pro lado seguinte quando não cabe no primeiro', () => {
    // Trecho colado no rodapé: embaixo não cabe, vai pra cima.
    expect(placeHint(at(200, 640), card, view).top).toBe(512)
    // Trecho colado no topo: em cima não cabe, vai pra baixo.
    expect(placeHint(at(200, 40), card, view, ['above', 'below']).top).toBe(68)
  })

  it('dos lados, encosta no trecho e alinha ao topo dele', () => {
    // Em cima não cabe: vai pra direita.
    expect(placeHint(at(200, 40), card, view, ['above', 'right', 'left', 'below'])).toEqual({ left: 358, top: 40 })
    // Nem em cima nem à direita: vai pra esquerda.
    expect(placeHint(at(800, 40), card, view, ['above', 'right', 'left', 'below'])).toEqual({ left: 492, top: 40 })
  })

  it('não sai pela direita nem pela esquerda da janela', () => {
    expect(placeHint(at(900, 300), card, view).left).toBe(692)
    expect(placeHint(at(-40, 300), card, view).left).toBe(8)
  })

  it('numa janela onde não cabe em lado nenhum, encosta na margem sem sair da tela', () => {
    const small = { width: 320, height: 200 }
    const spot = placeHint(at(100, 90), card, small, ['above', 'right', 'left', 'below'])
    expect(spot.top).toBeGreaterThanOrEqual(8)
    expect(spot.top + card.height).toBeLessThanOrEqual(small.height - 8)
    expect(spot.left).toBeGreaterThanOrEqual(8)
    expect(spot.left + card.width).toBeLessThanOrEqual(small.width - 8)
  })

  it('numa janela mais estreita que a dica, começa na margem esquerda', () => {
    expect(placeHint(at(100, 300), card, { width: 280, height: 700 }).left).toBe(8)
  })
})

describe('a área de uma anotação', () => {
  const loop = { left: 100, top: 60, width: 110, height: 80 }
  const note = { left: 90, top: 30, width: 150, height: 20 }

  it('junta o círculo e o recado num retângulo só', () => {
    expect(union(loop, note)).toEqual({ left: 90, top: 30, width: 150, height: 110 })
    expect(union(note, loop)).toEqual(union(loop, note))
  })

  it('o cursor conta como dentro em qualquer ponto dela, inclusive no vão entre os dois', () => {
    const area = union(loop, note)
    expect(inside(area, 120, 55)).toBe(true)
    expect(inside(area, 90, 30)).toBe(true)
    expect(inside(area, 240, 140)).toBe(true)
    expect(inside(area, 241, 100)).toBe(false)
    expect(inside(area, 120, 29)).toBe(false)
  })
})
