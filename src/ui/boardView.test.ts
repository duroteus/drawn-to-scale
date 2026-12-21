import { describe, expect, it } from 'vitest'
import { SHEET } from '../engine/design.ts'
import { WIDTHS } from '../game/layout.ts'
import { fitSheet } from './boardView.ts'

describe('encaixe do desenho', () => {
  // Área útil depois das margens, das notas e das ferramentas.
  it.each([
    [298, 316, 'narrow'],
    [338, 316, 'narrow'],
    [368, 344, 'narrow'],
    [618, 390, 'medium'],
    [714, 412, 'medium'],
    [786, 478, 'wide'],
    [1070, 544, 'wide'],
  ] as const)('centraliza as colunas iniciais em %i × %i', (width, height, layout) => {
    const fit = fitSheet(width, height)
    expect(fit.layout).toBe(layout)
    expect(fit.tx * 2 + WIDTHS[layout] * fit.k).toBeCloseTo(width)
    expect(fit.tx + SHEET.w * fit.k).toBeLessThanOrEqual(fit.w)
    expect(fit.ty + SHEET.h * fit.k).toBeLessThanOrEqual(height)
    expect(fit.scroll).toBe(layout !== 'wide')
  })

  it('trocar a altura dos controles muda o zoom sem trocar as colunas', () => {
    for (const width of [298, 338, 368, 557, 558, 618, 742, 743, 1100]) {
      const short = fitSheet(width, 240)
      expect(short.layout).toBe(fitSheet(width, 800).layout)
      expect(short.scroll).toBe(true)
      expect(short.k).toBeGreaterThanOrEqual(0.52)
      expect(short.ty + SHEET.h * short.k).toBeLessThanOrEqual(short.h)
    }
  })
})
