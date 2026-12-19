import { describe, expect, it } from 'vitest'
import type { Design } from '../engine/types.ts'
import { levelById } from '../game/levels.ts'
import { SAVE_REV, isFresh, mergeSaves, staleStart } from './merge.ts'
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

describe('prancha do modo avançado', () => {
  it('ao juntar, fica a aprovação de maior nota, e não a mais barata', () => {
    const local = save({
      progress: { laboratorio: { passed: true, bestCost: 520, bestPoints: 40.7, best: drawn('barata') } },
      revisions: { laboratorio: [{}] },
    })
    const remote = save({
      progress: { laboratorio: { passed: true, bestCost: 630, bestPoints: 46.2, best: drawn('rapida') } },
      revisions: { laboratorio: [{}] },
    })
    const merged = mergeSaves(local, remote)
    expect(merged.progress.laboratorio).toEqual({ passed: true, bestCost: 630, bestPoints: 46.2, best: drawn('rapida') })
  })
})

describe('prancha redesenhada', () => {
  const level = levelById('pane-as-seis')
  /** O começo da prancha como era antes: os dois servidores no tamanho P. */
  const old: Design = { nodes: level.preset.nodes.map(({ size: _size, ...n }) => n), wires: level.preset.wires }

  it('troca o começo antigo, guardado antes da mudança, pelo começo novo', () => {
    expect(staleStart(1, level.id, old, level.preset)).toBe(true)
    // Só ter arrastado as peças não conta como trabalho feito.
    const moved = { ...old, nodes: old.nodes.map((n) => ({ ...n, x: n.x + 40 })) }
    expect(staleStart(1, level.id, moved, level.preset)).toBe(true)
  })

  it('deixa o desenho em que o jogador já tinha acrescentado ou ligado alguma coisa', () => {
    const added = { ...old, nodes: [...old.nodes, { id: 'server-3', kind: 'server' as const, tag: 'C', x: 0, y: 0 }] }
    expect(staleStart(1, level.id, added, level.preset)).toBe(false)
    const unwired = { ...old, wires: old.wires.slice(1) }
    expect(staleStart(1, level.id, unwired, level.preset)).toBe(false)
  })

  it('não mexe em quem guardou depois da mudança, nem nas pranchas que não mudaram', () => {
    // Diminuir o servidor grande é o primeiro passo da solução: não pode voltar atrás sozinho.
    expect(staleStart(SAVE_REV, level.id, old, level.preset)).toBe(false)
    const other = levelById('no-ar')
    expect(staleStart(1, other.id, other.preset, other.preset)).toBe(false)
  })
})
