import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { previewOf } from '../../scripts/previews.ts'
import { SHEETS, levelById } from './levels.ts'
import { ADDRESSED, levelAt, pathOf } from './paths.ts'

describe('o endereço de cada prancha', () => {
  it('cada folha volta do próprio endereço; as etapas voltam na primeira', () => {
    for (const level of SHEETS) {
      const back = levelAt(pathOf(level))
      expect(back).toBe(level.kind === 'case' ? levelById(`${level.case}-1`) : level)
    }
    expect(new Set(ADDRESSED.map(pathOf)).size).toBe(ADDRESSED.length)
    expect(new Set(SHEETS.map(pathOf)).size).toBe(ADDRESSED.length)
  })

  it('barra no fim, endereço errado e página inicial', () => {
    expect(levelAt('/p/embarque/')).toBe(levelById('embarque'))
    expect(levelAt('/p/nao-existe')).toBe('unknown')
    expect(levelAt('/p/encurtador-2')).toBe('unknown')
    expect(levelAt('/')).toBeNull()
  })

  it('a prévia do link fala da prancha', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
    for (const level of ADDRESSED) {
      const page = previewOf(html, level)
      expect(page).toContain(`content="https://www.drawntoscale.dev${pathOf(level)}"`)
      expect(page).not.toContain('content="Drawn to Scale: um jogo de system design"')
    }
    expect(previewOf(html, levelById('embarque'))).toContain('Portão de embarque: um desafio do Drawn to Scale')
  })
})
