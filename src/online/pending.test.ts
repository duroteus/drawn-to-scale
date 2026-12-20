import { describe, expect, it } from 'vitest'
import type { Design } from '../engine/types.ts'
import { LEVELS, levelById } from '../game/levels.ts'
import { solve } from '../game/solutions.ts'
import { AT_ONCE, markOf, pendingOf } from './pending.ts'

/**
 * O que o jogo leva pra galeria quando alguém entra. Antes, ele mandava a melhor solução
 * de toda folha aprovada a cada visita: com mais folhas aprovadas que o limite de envios
 * por minuto do servidor, abrir o jogo já esgotava o limite.
 */

const best = (id: string): [string, Design] => [id, solve(levelById(id))]
const ids = (list: { levelId: string }[]): string[] => list.map((p) => p.levelId)

describe('o que falta levar pra galeria', () => {
  it('manda a solução aprovada que ainda não foi', () => {
    const { send, drop } = pendingOf([best('no-ar')], {})
    expect(ids(send)).toEqual(['no-ar'])
    expect(drop).toEqual([])
    expect(send[0].mark).toBe(markOf('no-ar', solve(levelById('no-ar'))))
  })

  it('não manda de novo o que já foi', () => {
    const [id, design] = best('no-ar')
    const done = { [id]: markOf(id, design)! }
    expect(pendingOf([[id, design]], done)).toEqual({ send: [], drop: [] })
  })

  it('volta a mandar quando o jogador acha outra solução pra mesma folha', () => {
    const [id, design] = best('maquina-maior')
    const other: Design = { ...design, nodes: design.nodes.map((n) => (n.kind === 'server' ? { ...n, size: 4 as const } : n)) }
    expect(markOf(id, other)).not.toBe(markOf(id, design))
    const done = { [id]: markOf(id, other)! }
    expect(ids(pendingOf([[id, design]], done).send)).toEqual([id])
  })

  it('o que foi mandado numa versão antiga da folha não conta: a marca leva a versão', () => {
    const [id, design] = best('no-ar')
    const fingerprint = markOf(id, design)!.split(':').slice(1).join(':')
    const done = { [id]: `versao-antiga:${fingerprint}` }
    expect(ids(pendingOf([[id, design]], done).send)).toEqual([id])
  })

  it('desenho de uma versão antiga da folha não vai: o servidor ia recusar', () => {
    // O cardápio já veio com balanceador, servidores e banco desenhados. Hoje começa em branco,
    // então um desenho guardado daquela época marca como "da prancha" peças que ela não traz mais.
    const level = levelById('cardapio')
    const old = solve(level)
    const stale: Design = { ...old, nodes: old.nodes.map((n) => ({ ...n, fixed: true })) }
    const { send, drop } = pendingOf([['cardapio', stale]], {})
    expect(send).toEqual([])
    expect(ids(drop)).toEqual(['cardapio'])
  })

  it('desenho que não passa mais na folha também não vai', () => {
    const level = levelById('pane-as-seis')
    const { send, drop } = pendingOf([[level.id, level.preset]], {})
    expect(send).toEqual([])
    expect(ids(drop)).toEqual([level.id])
  })

  it('o que não vai fica resolvido: depois de anotado, não é olhado de novo', () => {
    const level = levelById('pane-as-seis')
    const first = pendingOf([[level.id, level.preset]], {})
    const done = Object.fromEntries(first.drop.map((p) => [p.levelId, p.mark]))
    expect(pendingOf([[level.id, level.preset]], done)).toEqual({ send: [], drop: [] })
  })

  it('folha que não existe mais é ignorada', () => {
    expect(markOf('prancha-que-saiu', solve(levelById('no-ar')))).toBeNull()
    expect(pendingOf([['prancha-que-saiu', solve(levelById('no-ar'))]], {})).toEqual({ send: [], drop: [] })
  })

  it('vão poucas por visita, e as outras na seguinte, até acabar', () => {
    const all = LEVELS.map((l) => best(l.id))
    expect(all.length).toBeGreaterThan(AT_ONCE)
    const done: Record<string, string> = {}
    const visits: string[][] = []
    for (let visit = 0; visit < 10; visit++) {
      const { send } = pendingOf(all, done)
      if (!send.length) break
      expect(send.length).toBeLessThanOrEqual(AT_ONCE)
      visits.push(ids(send))
      for (const p of send) done[p.levelId] = p.mark
    }
    expect(visits.flat().sort()).toEqual(LEVELS.map((l) => l.id).sort())
    expect(visits.length).toBe(Math.ceil(LEVELS.length / AT_ONCE))
    // Com tudo mandado, abrir o jogo não manda mais nada.
    expect(pendingOf(all, done)).toEqual({ send: [], drop: [] })
  })
})
