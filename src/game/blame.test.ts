import { describe, expect, it } from 'vitest'
import { runTest, tooSlow } from '../engine/evaluate.ts'
import { DEFAULT_MACHINE } from '../engine/pieces.ts'
import type { Balance, Cause, Delay, Design, Level, MachineId, Size } from '../engine/types.ts'
import { SHEETS, levelById } from './levels.ts'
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

/** O portão de embarque sem cache nenhum: todas as consultas vão pro banco. */
function gate(servers: MachineId[], database: MachineId): Draft {
  const d = new Draft(levelById('embarque'))
  const lb = d.add('lb', 260, 300)
  const db = d.add('db', 920, 300)
  d.machine(db, database).wire('client-1', lb)
  servers.forEach((machine, i) => {
    const server = d.add('server', 480, 40 + i * 130)
    d.machine(server, machine).wire(lb, server).wire(server, db)
  })
  return d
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
    // 8 GB seguram a fila, mas 2 núcleos não dão conta.
    const { design, level } = gate(['G4', 'G4'], 'M2')
    const { kinds, waitingAtDb } = blame(design, level)
    expect(waitingAtDb).toBeGreaterThan(0)
    expect(kinds[0]).toBe('db')
  })
})

describe('onde o tempo foi gasto', () => {
  const slow = (causes: Cause[]): Delay[] => causes.filter((c) => c.reason === 'late')

  /** As notificações com servidores dos tamanhos dados atrás de um balanceador, sem fila nem cache. */
  function alerts(...sizes: Size[]): Draft {
    const d = new Draft(levelById('notificacoes-1'))
    const lb = d.add('lb', 260, 300)
    const db = d.add('db', 920, 300)
    d.wire('client-1', lb)
    sizes.forEach((size, i) => {
      const server = d.add('server', 480, 60 + i * 200)
      if (size > 1) d.resize(server, size)
      d.wire(lb, server).wire(server, db)
    })
    return d
  }

  /** A matrícula com as três máquinas da prefeitura e mais estas. */
  function enrollment(balance: Balance, ...bought: MachineId[]): Draft {
    const d = new Draft(levelById('matricula'))
    const lb = d.add('lb', 260, 300)
    const db = d.add('db', 920, 300)
    if (balance !== 'round') d.balance(lb, balance)
    d.wire('client-1', lb)
    bought.forEach((machine, i) => {
      const server = d.add('server', 700, 60 + i * 300)
      if (machine !== DEFAULT_MACHINE) d.machine(server, machine)
    })
    for (const server of d.ids('server')) d.wire(lb, server).wire(server, db)
    return d
  }

  it('conta cada resposta que passou do tempo, na peça que mais segurou ela', () => {
    const { design, level } = alerts(2, 1)
    const res = runTest(design, level)
    const late = res.reqs.filter((r) => r.ok && r.kind === 'read' && r.t1 - r.t0 > 2500)
    expect(late.length).toBeGreaterThan(0)
    // Nada se perdeu: o laudo dizia só isso, e o projeto reprovava sem explicação.
    expect(res.verdict.ok).toBe(res.verdict.total)
    expect(tooSlow(res.verdict)).toBe('none')
    expect(slow(res.verdict.causes).reduce((sum, c) => sum + c.count, 0)).toBe(late.length)
    for (const c of res.verdict.causes) {
      expect(design.nodes[c.node].kind).toBe('server')
      expect(c.count).toBe(late.filter((r) => r.held === c.node).length)
    }
  })

  it('acusa o banco quando a espera é nele, antes da perda que a prancha tolera', () => {
    const { design, level } = gate(['G8', 'M4', 'G4', 'G2'], 'M4')
    const { verdict } = runTest(design, level)
    expect(verdict.causes.map((c) => [c.reason, design.nodes[c.node].kind])).toEqual([
      ['late', 'db'],
      ['down', 'server'],
    ])
    expect(tooSlow(verdict)).toBe('tolerated')
  })

  it('se a perda também reprova, ela vem primeiro, e a demora logo depois', () => {
    const level = levelById('nota-fiscal')
    const d = new Draft(level)
    const server = d.add('server', 480, 300)
    const db = d.add('db', 920, 300)
    d.resize(server, 2).wire('client-1', server).wire(server, db)
    const { verdict } = runTest(d.design, level)
    expect(verdict.causes.map((c) => c.reason)).toEqual(['overload', 'late', 'timeout'])
    expect(tooSlow(verdict)).toBe('failed')
  })

  it('não fala de demora no projeto aprovado, mesmo com umas respostas acima do tempo', () => {
    const { design, level } = enrollment('least', 'M4', 'C2')
    const { verdict, reqs } = runTest(design, level)
    expect(verdict.passed).toBe(true)
    // São os 5% que o requisito deixa passar.
    expect(reqs.filter((r) => r.ok && r.t1 - r.t0 > 2500).length).toBeGreaterThan(0)
    expect(slow(verdict.causes)).toEqual([])
    expect(tooSlow(verdict)).toBeNull()
  })

  it('nem quando ninguém foi atendido: aí o que falta é resposta', () => {
    for (const level of SHEETS.filter((l) => l.requirements.some((r) => r.type === 'p95'))) {
      // Sem fio nenhum: a prancha que já vem ligada atende alguém do jeito que abre.
      const { verdict } = runTest({ ...level.preset, wires: [] }, level)
      expect(verdict.ok, level.id).toBe(0)
      expect(verdict.checks.find((c) => c.req.type === 'p95')!.pass, level.id).toBe(false)
      expect(tooSlow(verdict), level.id).toBeNull()
    }
  })

  it('no rodízio simples, diz qual vizinho tinha núcleo livre enquanto a máquina pequena afogava', () => {
    const { design, level } = enrollment('round', 'C8')
    const { verdict } = runTest(design, level)
    const crowded = verdict.causes.filter((c) => c.reason === 'late' || c.reason === 'memory')
    expect(crowded.length).toBeGreaterThan(1)
    for (const c of crowded) {
      expect(design.nodes[c.node].machine).toBe('C2')
      expect(design.nodes[c.spare!].machine).toBe('C8')
    }
    // A queda leva o que estava dentro: ali a folga do vizinho não muda nada.
    expect(verdict.causes.find((c) => c.reason === 'down')!.spare).toBeUndefined()
  })

  it('não aponta vizinho nenhum quando estão todos cheios: aí falta máquina', () => {
    const { design, level } = enrollment('round')
    const { causes } = runTest(design, level).verdict
    expect(slow(causes).length).toBeGreaterThan(0)
    expect(causes.filter((c) => c.spare !== undefined)).toEqual([])
  })

  it('nem no rodízio ponderado, que já divide pelos núcleos: o que falta à máquina pequena é núcleo', () => {
    const farm = (balance: Balance) => {
      const d = new Draft(levelById('ultimo-dia'))
      const lb = d.add('lb', 260, 300)
      const db = d.add('db', 920, 300)
      d.balance(lb, balance).wire('client-1', lb)
      for (const [i, machine] of (['C8', 'M4', 'M2', 'G1', 'G1', 'G1'] as MachineId[]).entries()) {
        const server = d.add('server', 480, 20 + i * 90)
        if (machine !== DEFAULT_MACHINE) d.machine(server, machine)
        d.wire(lb, server).wire(server, db)
      }
      return slow(runTest(d.design, d.level).verdict.causes)
    }
    expect(farm('least').every((c) => c.spare !== undefined)).toBe(true)
    const weighted = farm('weighted')
    expect(weighted.length).toBeGreaterThan(0)
    expect(weighted.every((c) => c.spare === undefined)).toBe(true)
  })

  it('nem no rodízio simples com um servidor respondendo erro: a outra divisão manda mais pedidos pra ele', () => {
    const verdict = (balance: Balance) => {
      const d = new Draft(levelById('deploy'))
      // A prancha já vem com o balanceador em menos conexões.
      const [lb] = d.ids('lb')
      if (balance !== 'least') d.balance(lb, balance)
      const db = d.add('db', 920, 300)
      d.machine(db, 'C2').wire('client-1', lb)
      for (let i = 0; i < 5; i++) {
        const server = d.add('server', 480, 20 + i * 110)
        d.machine(server, 'C2').wire(lb, server).wire(server, db)
      }
      return runTest(d.design, d.level).verdict
    }
    const round = verdict('round')
    expect(slow(round.causes).length).toBeGreaterThan(0)
    expect(slow(round.causes).every((c) => c.spare === undefined)).toBe(true)
    // Quem trocasse de algoritmo perderia bem mais pedidos.
    expect(verdict('least').ok).toBeLessThan(round.ok - 5)
  })

  it('no modo básico não fala em dividir de outro jeito: lá não dá pra escolher', () => {
    const { design, level } = alerts(2, 1)
    expect(runTest(design, level).verdict.causes.every((c) => c.spare === undefined)).toBe(true)
  })
})
