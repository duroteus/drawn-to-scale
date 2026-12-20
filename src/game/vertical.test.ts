import { describe, expect, it } from 'vitest'
import { pt } from '../i18n/pt.ts'
import { en } from '../i18n/en.ts'
import { scoreDesign } from './score.ts'
import { SHEETS } from './levels.ts'
import { Draft } from './solutions.ts'
import type { Size } from '../engine/types.ts'

/**
 * Algumas lições falam de balanceador, mas a prancha também passa só crescendo a
 * máquina. Pra essas, a lição tem a frase `vertical`, que o laudo mostra quando o
 * desenho aprovado não tem balanceador. Este teste prova que esse caminho existe: se a
 * prancha mudar e ele sumir, a frase vira texto morto.
 */
const WITH_NOTE = SHEETS.filter((l) => pt.levels[l.id].lesson.vertical)

/** O desenho mais simples sem balanceador: usuários, um servidor do tamanho dado e o banco. */
function single(levelId: string, size: Size) {
  const level = SHEETS.find((l) => l.id === levelId)!
  const d = new Draft(level)
  const server = d.ids('server')[0] ?? d.add('server', 480, 300)
  const db = d.ids('db')[0] ?? d.add('db', 920, 300)
  d.wire('client-1', server).wire(server, db)
  if (size !== 1) d.resize(server, size)
  return d.design
}

describe('a frase de escala vertical nas lições', () => {
  it('existe nas duas línguas pras mesmas pranchas', () => {
    expect(WITH_NOTE.map((l) => l.id).sort()).toEqual(SHEETS.filter((l) => en.levels[l.id].lesson.vertical).map((l) => l.id).sort())
    expect(WITH_NOTE.length).toBeGreaterThan(0)
  })

  for (const level of WITH_NOTE) {
    it(`${level.id}: passa sem balanceador, com uma máquina maior`, () => {
      const passes = ([1, 2, 4] as Size[]).filter((size) => scoreDesign(level.id, single(level.id, size))?.passed)
      expect(passes.length, 'nenhum tamanho passou sem balanceador').toBeGreaterThan(0)
    })
  }
})
