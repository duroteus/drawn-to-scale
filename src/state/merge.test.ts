import { describe, expect, it } from 'vitest'
import type { Design } from '../engine/types.ts'
import { levelById } from '../game/levels.ts'
import { scoreDesign } from '../game/score.ts'
import { solveById } from '../game/solutions.ts'
import { SAVE_REV, isFresh, mergeSaves, rejudge, staleStart } from './merge.ts'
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

  it('quem chegou por um link continua na prancha do link ao entrar na conta', () => {
    const remote = save({ levelId: 'maquina-maior', invited: ['deploy'], progress: { 'no-ar': { passed: true, bestCost: 300 } } })
    const merged = mergeSaves(save({ levelId: 'embarque', invited: ['embarque'] }), remote, isBlank)
    expect(merged.levelId).toBe('embarque')
    expect(merged.invited).toEqual(['embarque', 'deploy'])
    expect(merged.progress).toEqual(remote.progress)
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

  it('o número da revisão da melhor aprovação só fica quando ela é a deste aparelho', () => {
    // As revisões que ficam são as daqui: um número vindo da conta apontaria pra revisão errada.
    const mine = { passed: true, bestCost: 630, bestPoints: 46.2, best: drawn('rapida'), bestRev: 4 }
    const theirs = { passed: true, bestCost: 520, bestPoints: 40.7, best: drawn('barata'), bestRev: 9 }
    const here = mergeSaves(save({ progress: { laboratorio: mine }, revisions: { laboratorio: [{}] } }), save({ progress: { laboratorio: theirs }, revisions: { laboratorio: [{}] } }))
    expect(here.progress.laboratorio.bestRev).toBe(4)
    const there = mergeSaves(save({ progress: { laboratorio: theirs }, revisions: { laboratorio: [{}] } }), save({ progress: { laboratorio: mine }, revisions: { laboratorio: [{}] } }))
    expect(there.progress.laboratorio).toEqual({ passed: true, bestCost: 630, bestPoints: 46.2, best: drawn('rapida') })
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

describe('aprovação guardada numa prancha que virou outro exercício', () => {
  const node = (kind: 'client' | 'lb' | 'server' | 'db' | 'replica', n: number, tag = '') => ({ id: `${kind}-${n}`, kind, tag, x: 0, y: 0, fixed: true })
  const wire = (from: string, to: string) => ({ id: `${from}>${to}`, from, to })
  /** A prancha 8 como era: o sistema vinha desenhado, e a solução eram dois fios. */
  const oldBank: Design = {
    nodes: [node('client', 1), node('lb', 1), node('server', 1, 'A'), node('server', 2, 'B'), node('server', 3, 'C'), node('db', 1), node('replica', 1)],
    wires: [
      wire('client-1', 'lb-1'),
      ...['server-1', 'server-2', 'server-3'].flatMap((s) => [wire('lb-1', s), wire(s, 'db-1'), wire(s, 'replica-1')]),
      wire('db-1', 'replica-1'),
    ],
  }
  const before = { 'banco-tropecou': { passed: true, bestCost: 700, bestSuccess: 0.97, best: oldBank }, 'no-ar': { passed: true, bestCost: 300, bestSuccess: 1, best: blank } }

  it('a aprovação fica, mas o custo e a medalha da prancha antiga não valem na nova', () => {
    const after = rejudge(2, before, scoreDesign)
    expect(after['banco-tropecou']).toEqual({ passed: true })
    // As pranchas que não mudaram ficam como estavam.
    expect(after['no-ar']).toBe(before['no-ar'])
  })

  it('desenho que ainda aprova na prancha de hoje fica, com a conta de hoje', () => {
    const best = solveById('banco-tropecou')
    const now = scoreDesign('banco-tropecou', best)!
    expect(now.passed).toBe(true)
    const after = rejudge(2, { 'banco-tropecou': { passed: true, bestCost: 1, bestSuccess: 1, best } }, scoreDesign)
    expect(after['banco-tropecou']).toEqual({ passed: true, bestCost: now.cost, bestSuccess: now.success, best })
  })

  it('no avançado, a nota guardada é refeita com a regra de hoje', () => {
    const best = solveById('embarque')
    const now = scoreDesign('embarque', best)!
    const after = rejudge(3, { embarque: { passed: true, bestCost: 1, bestPoints: 99, best }, deploy: { passed: true, bestCost: 1, bestPoints: 99, best: blank } }, scoreDesign)
    expect(after.embarque).toEqual({ passed: true, bestCost: now.cost, bestPoints: now.points, best })
    // O que não aprova mais continua aprovado, sem nota.
    expect(after.deploy).toEqual({ passed: true })
  })

  it('não mexe no que foi guardado depois da mudança, nem em prancha que não foi aprovada', () => {
    expect(rejudge(SAVE_REV, before, scoreDesign)).toBe(before)
    const failed = { 'banco-tropecou': { passed: false } }
    expect(rejudge(1, failed, scoreDesign)).toBe(failed)
  })
})
