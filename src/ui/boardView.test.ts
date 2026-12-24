import { describe, expect, it } from 'vitest'
import { SHEET } from '../engine/design.ts'
import { WIDTHS } from '../game/layout.ts'
import { fitSheet, gridLines } from './boardView.ts'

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

describe('malha do palco', () => {
  it.each([
    [1070, 647],
    [946, 517],
    [1358, 747],
    [1550, 827],
    [368, 344],
  ])('em %i × %i, as linhas são as casas da folha e cobrem o palco inteiro', (width, height) => {
    const fit = fitSheet(width, height)
    const step = 20 * fit.k
    const { columns, rows } = gridLines(fit)
    for (const [lines, offset, size] of [[columns, fit.tx, fit.w], [rows, fit.ty, fit.h]] as const) {
      // Cada linha cai numa casa inteira da folha: é onde uma peça encaixa.
      for (const line of lines) {
        const cell = (line.at - offset) / step
        expect(Math.abs(cell - Math.round(cell))).toBeLessThan(0.001)
        // Uma linha forte a cada cinco casas, contando da borda da folha.
        expect(line.major).toBe(Math.round(cell) % 5 === 0)
      }
      // Da primeira à última não falta nenhuma, e elas vão de uma borda do palco à outra.
      expect(lines.length).toBe(Math.round((lines[lines.length - 1].at - lines[0].at) / step) + 1)
      expect(lines[0].at).toBeGreaterThanOrEqual(0)
      expect(lines[0].at).toBeLessThan(step)
      expect(lines[lines.length - 1].at).toBeLessThan(size)
      expect(lines[lines.length - 1].at).toBeGreaterThanOrEqual(size - step - 0.001)
    }
    // As bordas da folha são linhas fortes.
    for (const edge of [0, SHEET.w]) expect(columns.some((line) => line.major && Math.abs(line.at - (fit.tx + edge * fit.k)) < 0.001)).toBe(true)
  })
})
