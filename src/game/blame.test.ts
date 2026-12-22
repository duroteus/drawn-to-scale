import { describe, expect, it } from 'vitest'
import { runTest } from '../engine/evaluate.ts'
import type { Design, Level } from '../engine/types.ts'
import { levelById } from './levels.ts'
import { Draft } from './solutions.ts'

/**
 * Quando o usuário desiste, o laudo acusa a peça que mais segurou o pedido. Antes acusava a
 * peça em que ele estava naquele instante, e um banco folgado levava a culpa da fila do servidor.
 */

/** Os tipos das peças acusadas de fazer gente desistir, e a maior fila que se formou no banco. */
function blame(design: Design, level: Level) {
  const res = runTest(design, level)
  return {
    kinds: res.verdict.causes.filter((c) => c.reason === 'timeout').map((c) => design.nodes[c.node].kind),
    waitingAtDb: res.stats[design.nodes.findIndex((n) => n.kind === 'db')].peakQueue,
  }
}

describe('de quem é a culpa quando o usuário desiste', () => {
  it('é da peça em que o pedido mais esperou, não do banco folgado em que ele acabou de chegar', () => {
    // As notas fiscais são feitas no próprio servidor: a espera toda é lá.
    const level = levelById('nota-fiscal')
    const d = new Draft(level)
    const server = d.add('server', 480, 300)
    const db = d.add('db', 920, 300)
    const cache = d.add('cache', 700, 100)
    d.resize(server, 2).wire('client-1', server).wire(server, db).wire(server, cache)
    expect(blame(d.design, level)).toEqual({ kinds: ['server'], waitingAtDb: 0 })
  })

  it('e continua sendo do banco quando é nele que a fila se forma', () => {
    // Sem cache, todas as consultas vão pro banco: 8 GB seguram a fila, mas 2 núcleos não dão conta.
    const level = levelById('embarque')
    const d = new Draft(level)
    const lb = d.add('lb', 260, 300)
    const db = d.add('db', 920, 300)
    d.machine(db, 'M2').wire('client-1', lb)
    for (const y of [150, 450]) {
      const server = d.add('server', 480, y)
      d.machine(server, 'G4').wire(lb, server).wire(server, db)
    }
    const { kinds, waitingAtDb } = blame(d.design, level)
    expect(waitingAtDb).toBeGreaterThan(0)
    expect(kinds[0]).toBe('db')
  })
})
