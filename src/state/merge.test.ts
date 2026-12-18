import { describe, expect, it } from 'vitest'
import type { Design } from '../engine/types.ts'
import { isFresh, mergeSaves } from './merge.ts'
import type { Saved } from './merge.ts'

const blank: Design = { nodes: [], wires: [] }
const drawn = (tag: string): Design => ({ nodes: [{ id: tag, kind: 'server', tag: 'A', x: 0, y: 0 }], wires: [] })

const save = (over: Partial<Saved> = {}): Saved => ({
  levelId: 'no-ar',
  designs: { 'no-ar': blank, 'maquina-maior': blank },
  progress: {},
  revisions: {},
  hints: {},
  estimates: {},
  unlockAll: false,
  speed: 1,
  ...over,
})

const isBlank = (_key: string, d: Design) => d.nodes.length === 0

describe('juntar o progresso do aparelho com o da conta', () => {
  it('aparelho novo fica com o da conta inteiro', () => {
    const remote = save({ levelId: 'maquina-maior', progress: { 'no-ar': { passed: true, bestCost: 300 } }, revisions: { 'no-ar': [{}] } })
    expect(isFresh(save())).toBe(true)
    expect(mergeSaves(save(), remote, isBlank)).toEqual(remote)
  })

  it('conta vazia fica com o do aparelho', () => {
    const local = save({ progress: { 'no-ar': { passed: true, bestCost: 300 } } })
    expect(mergeSaves(local, save(), isBlank)).toEqual(local)
  })

  it('nenhuma aprovação se perde e fica a mais barata de cada prancha', () => {
    const local = save({
      progress: { 'no-ar': { passed: true, bestCost: 520, best: drawn('caro') }, cardapio: { passed: false } },
      hints: { 'no-ar': 1 },
    })
    const remote = save({
      progress: { 'no-ar': { passed: true, bestCost: 300, best: drawn('barato') }, 'maquina-maior': { passed: true, bestCost: 420 } },
      hints: { 'no-ar': 2, cardapio: 1 },
    })
    const merged = mergeSaves(local, remote, isBlank)
    expect(merged.progress['no-ar']).toEqual({ passed: true, bestCost: 300, best: drawn('barato') })
    expect(merged.progress['maquina-maior']).toEqual({ passed: true, bestCost: 420 })
    expect(merged.progress.cardapio).toEqual({ passed: false })
    expect(merged.hints).toEqual({ 'no-ar': 2, cardapio: 1 })
  })

  it('o desenho daqui fica, a não ser que ainda esteja em branco', () => {
    const local = save({ progress: { 'no-ar': { passed: true } }, designs: { 'no-ar': drawn('aqui'), 'maquina-maior': blank } })
    const remote = save({ progress: { 'no-ar': { passed: true } }, designs: { 'no-ar': drawn('lá'), 'maquina-maior': drawn('lá') } })
    const merged = mergeSaves(local, remote, isBlank)
    expect(merged.designs['no-ar']).toEqual(drawn('aqui'))
    expect(merged.designs['maquina-maior']).toEqual(drawn('lá'))
  })
})
