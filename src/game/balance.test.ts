import { describe, expect, it } from 'vitest'
import { setMachine } from '../engine/design.ts'
import { runTest } from '../engine/evaluate.ts'
import { CHOICES, MACHINE_IDS, balanceOf } from '../engine/pieces.ts'
import type { Balance, MachineId, Refill, Retry } from '../engine/types.ts'
import { ADVANCED } from './levels.ts'
import type { AdvancedLevel } from './levels.ts'
import { pointsOf } from './points.ts'
import { scoreDesign } from './score.ts'
import { Draft, solve } from './solutions.ts'

/**
 * As pranchas avançadas em que uma escolha decide, além das máquinas: o algoritmo do
 * balanceador, o que o aplicativo faz sem resposta, quem busca a cópia que venceu. Cada uma
 * promete que um jeito quebra e que outro resolve. Se um rebalanceio desfizer isso, a
 * prancha deixa de ensinar o que diz.
 */

const sheet = (id: string): AdvancedLevel => ADVANCED.find((l) => l.id === id)!

interface Outcome {
  passed: boolean
  /** Onde qualquer servidor pode cair: se aguentou a queda de cada um, na ordem do desenho. */
  survives: boolean[]
  failed: string[]
  cost: number
  points: number
  success: number
  time: number
}

function outcome(level: AdvancedLevel, d: Draft): Outcome & { events: string[] } {
  const run = runTest(d.design, level)
  const points = pointsOf(level, run.verdict)
  return {
    passed: run.verdict.passed,
    survives: run.cases?.all.map((c) => c.verdict.passed) ?? [],
    failed: run.verdict.checks.filter((c) => !c.pass).map((c) => c.req.type),
    cost: run.verdict.cost,
    points: points?.total ?? 0,
    success: run.verdict.ok / run.verdict.total,
    time: Math.round(run.verdict.checks.find((c) => c.req.type === 'p95')?.value ?? 0),
    events: run.events.map((e) => e.code),
  }
}

/** Balanceador com o algoritmo dado, `n` servidores iguais e o banco. */
function farm(level: AdvancedLevel, balance: Balance, n: number, server: MachineId, database: MachineId) {
  const d = new Draft(level)
  const lb = d.ids('lb')[0] ?? d.add('lb', 260, 300)
  const db = d.add('db', 920, 300)
  if (database !== 'G1') d.machine(db, database)
  if (balanceOf(d.design.nodes.find((x) => x.id === lb)!) !== balance) d.balance(lb, balance)
  d.wire('client-1', lb)
  for (let i = 0; i < n; i++) {
    const s = d.add('server', 480, 20 + i * 90)
    if (server !== 'G1') d.machine(s, server)
    d.wire(lb, s).wire(s, db)
  }
  return outcome(level, d)
}

describe('dia de matrícula: máquinas de tamanhos diferentes, e a maior pode cair', () => {
  const level = sheet('matricula')

  /** As máquinas da prefeitura (`use`, na ordem da folha) atrás do balanceador, mais as compradas. */
  function city(balance: Balance, extra: MachineId[] = [], { database = 'C2', use = [0, 1, 2] }: { database?: MachineId; use?: number[] } = {}) {
    const d = new Draft(level)
    const lb = d.add('lb', 260, 300)
    const db = d.add('db', 920, 300)
    if (database !== 'G1') d.machine(db, database)
    if (balance !== 'round') d.balance(lb, balance)
    d.wire('client-1', lb)
    const servers = d.ids('server').filter((_, i) => use.includes(i))
    extra.forEach((machine, i) => {
      const s = d.add('server', 700, 60 + i * 180)
      if (machine !== 'G1') d.machine(s, machine)
      servers.push(s)
    })
    for (const s of servers) d.wire(lb, s).wire(s, db)
    return outcome(level, d)
  }

  it('as máquinas da prefeitura são uma grande e duas pequenas, e não trocam', () => {
    const owned = level.preset.nodes.filter((n) => n.kind === 'server')
    expect(owned.map((n) => n.machine)).toEqual(['C8', 'C2', 'C2'])
    expect(owned.every((n) => n.locked && n.fixed)).toBe(true)
    expect(setMachine(level.preset, owned[1].id, 'C8')).toBe(level.preset)
  })

  it('o servidor não aceita um desenho com a máquina trocada por fora', () => {
    const good = solve(level)
    expect(scoreDesign(level.id, good)?.passed).toBe(true)
    const forged = { ...good, nodes: good.nodes.map((n) => (n.id === 'server-2' ? { ...n, machine: 'C8' } : n)) }
    expect(scoreDesign(level.id, forged)).toBeNull()
  })

  it('no rodízio simples, as pequenas afogam e a grande sobra', () => {
    const simple = city('round')
    expect(simple.passed).toBe(false)
    expect(simple.failed).toEqual(expect.arrayContaining(['success', 'p95']))
  })

  it('sem comprar nada, nenhum algoritmo aguenta a queda da grande', () => {
    for (const balance of CHOICES.balance.options) expect(city(balance).passed, balance).toBe(false)
    // No ponderado é só ela: as pequenas podem cair.
    expect(city('weighted').survives).toEqual([false, true, true])
  })

  it('só comprar não salva o rodízio: com um servidor fora, a parte de cada um não cabe nas pequenas', () => {
    for (const extra of [['C2', 'C2'], ['C4', 'C2'], ['C4', 'C4'], ['C8', 'C8']] as MachineId[][]) {
      expect(city('round', extra).failed, extra.join('+')).toEqual(['p95'])
    }
  })

  it('com o ponderado, a compra precisa cobrir a falta da grande: uma C4 não cobre, uma C8 ou duas menores cobrem', () => {
    expect(city('weighted', ['C4']).failed).toEqual(['p95'])
    expect(city('weighted', ['C4']).survives).toEqual([false, true, true, true])
    expect(city('weighted', ['C8']).passed).toBe(true)
    expect(city('weighted', ['C4', 'C2']).passed).toBe(true)
  })

  it('o menos conexões não sabe o tamanho das máquinas: com a mesma compra, responde mais devagar e rende bem menos', () => {
    const weighted = city('weighted', ['C4', 'C2'])
    const least = city('least', ['C4', 'C2'])
    expect(least.time).toBeGreaterThan(weighted.time + 400)
    expect(least.points).toBeLessThan(weighted.points - 8)
  })

  it('ligar só a grande e esquecer as pequenas não é mais atalho: precisa comprar duas do tamanho dela', () => {
    expect(city('round', [], { use: [0] }).passed).toBe(false)
    expect(city('round', ['C4', 'C4'], { use: [0] }).passed).toBe(false)
    const bought = city('round', ['C8', 'C8'], { use: [0] })
    expect(bought.passed).toBe(true)
    expect(bought.points).toBeLessThan(city('weighted', ['C4', 'C2']).points - 15)
  })

  it('a referência passa, e um banco menor rende mais que ela', () => {
    const reference = scoreDesign(level.id, solve(level))
    expect(reference?.passed).toBe(true)
    expect(city('weighted', ['C4', 'C2'], { database: 'G1' }).points).toBeGreaterThan(reference?.points ?? 100)
  })
})

describe('último dia: pedidos leves e pesados misturados', () => {
  const level = sheet('ultimo-dia')
  const least = farm(level, 'least', 5, 'C2', 'C2')
  const round = farm(level, 'round', 5, 'C2', 'C2')

  it('balanceador novo começa em rodízio simples', () => {
    const d = new Draft(level)
    const lb = d.add('lb', 260, 300)
    expect(balanceOf(d.design.nodes.find((n) => n.id === lb)!)).toBe('round')
  })

  it('com máquinas pequenas, o rodízio deixa as simulações esperando atrás das declarações', () => {
    expect(round.failed).toEqual(['p95'])
    expect(farm(level, 'weighted', 5, 'C2', 'C2').failed).toEqual(['p95'])
  })

  it('o menos conexões, com as mesmas máquinas, passa', () => {
    expect(least.passed).toBe(true)
    expect(least.time).toBeLessThan(round.time - 500)
  })

  it('a referência é essa: cinco máquinas pequenas no menos conexões', () => {
    const reference = scoreDesign(level.id, solve(level))
    expect(reference?.passed).toBe(true)
    expect(reference?.points).toBe(least.points)
  })

  it('com quatro, a queda leva núcleo demais', () => {
    expect(farm(level, 'least', 4, 'C2', 'C2').passed).toBe(false)
  })

  it('um servidor sozinho não sobrevive à queda, por maior que seja', () => {
    const d = new Draft(level)
    const s = d.add('server', 480, 300)
    const db = d.add('db', 920, 300)
    d.machine(s, 'C8').machine(db, 'C2').wire('client-1', s).wire(s, db)
    expect(outcome(level, d).failed).toContain('success')
  })

  it('o rodízio só passa com máquinas maiores, e a folga delas custa mais', () => {
    const pooled = farm(level, 'round', 3, 'C4', 'C2')
    expect(pooled.passed).toBe(true)
    expect(pooled.cost).toBeGreaterThan(least.cost)
    expect(pooled.points).toBeLessThan(least.points - 3)
  })

  it('um banco menor ainda rende mais que a referência', () => {
    expect(farm(level, 'least', 5, 'C2', 'G1').points).toBeGreaterThan(least.points)
  })
})

describe('deploy de sexta: o servidor que erra rápido', () => {
  const level = sheet('deploy')

  it('a prancha já vem com o balanceador em menos conexões', () => {
    const lb = level.preset.nodes.find((n) => n.kind === 'lb')
    expect(lb?.balance).toBe('least')
    expect(level.events).toEqual([expect.objectContaining({ type: 'fault' })])
  })

  it('no menos conexões nenhuma fazenda passa: o defeito atrai pedidos demais', () => {
    for (const machine of ['C2', 'C4'] as MachineId[]) {
      for (const n of [4, 5, 6]) {
        const r = farm(level, 'least', n, machine, 'C2')
        expect(r.failed, `${n} x ${machine}`).toContain('success')
      }
    }
  })

  it('e a narração diz por quê', () => {
    expect(farm(level, 'least', 5, 'C2', 'C2').events).toContain('lured')
    expect(farm(level, 'round', 5, 'C2', 'C2').events).not.toContain('lured')
  })

  it('no rodízio o estrago é a fatia de um servidor: com 4 reprova pelos erros, com 5 eles cabem', () => {
    const four = farm(level, 'round', 4, 'C4', 'C2')
    const five = farm(level, 'round', 5, 'C2', 'C2')
    expect(four.failed).toEqual(['success'])
    // Com 5 pequenos, o que falta é tempo, e por pouco. Máquina maior resolve.
    expect(five.failed).toEqual(['p95'])
    expect(farm(level, 'round', 5, 'C4', 'C2').passed).toBe(true)
    expect(five.success).toBeGreaterThan(four.success)
  })

  it('o mesmo desenho perde bem mais pedidos no menos conexões que no rodízio', () => {
    const round = farm(level, 'round', 5, 'C2', 'C2')
    const least = farm(level, 'least', 5, 'C2', 'C2')
    expect(1 - least.success).toBeGreaterThan((1 - round.success) * 1.5)
  })

  it('com seis servidores a fatia é menor e as buscas esperam menos: a nota sobe', () => {
    const five = farm(level, 'round', 5, 'C2', 'C2')
    const six = farm(level, 'round', 6, 'C2', 'C2')
    expect(six.passed).toBe(true)
    expect(six.time).toBeLessThan(five.time)
    expect(six.points).toBeGreaterThan(five.points)
  })

  it('a referência passa, e a família de computação rende mais que ela', () => {
    const reference = scoreDesign(level.id, solve(level))
    expect(reference?.passed).toBe(true)
    expect(farm(level, 'round', 6, 'C2', 'C2').points).toBeGreaterThan(reference?.points ?? 0)
  })
})

/** `n` servidores iguais e o banco, com balanceador só quando há o que dividir. */
function plain(level: AdvancedLevel, n: number, server: MachineId, database: MachineId): { d: Draft; servers: string[] } {
  const d = new Draft(level)
  const db = d.add('db', 920, 300)
  if (database !== 'G1') d.machine(db, database)
  const lb = n > 1 ? d.add('lb', 260, 300) : null
  if (lb) d.wire('client-1', lb)
  const servers = Array.from({ length: n }, (_, i) => {
    const s = d.add('server', 480, 20 + i * 90)
    if (server !== 'G1') d.machine(s, server)
    d.wire(lb ?? 'client-1', s).wire(s, db)
    return s
  })
  return { d, servers }
}

/** Toda fazenda de máquinas iguais que cabe no orçamento, com qualquer banco: as que passam. */
function passing(level: AdvancedLevel, build: (n: number, server: MachineId, database: MachineId) => Outcome): { checked: number; databases: Set<MachineId> } {
  const out = { checked: 0, databases: new Set<MachineId>() }
  for (let n = 1; n <= level.inventory.server!; n++) {
    for (const server of MACHINE_IDS) {
      for (const database of MACHINE_IDS) {
        const res = build(n, server, database)
        if (res.failed.includes('budget')) continue
        out.checked++
        if (res.passed) out.databases.add(database)
      }
    }
  }
  return out
}

describe('saiu o resultado: o banco lento e o aplicativo que tenta de novo', () => {
  const level = sheet('resultado')
  const city = (retry: Retry, n: number, server: MachineId, database: MachineId) => {
    const { d } = plain(level, n, server, database)
    if (retry !== 'now') d.choose('client-1', 'retry', retry)
    return outcome(level, d)
  }

  it('insistir na hora e não insistir não passam com nenhuma compra que cabe no orçamento', { timeout: 60_000 }, () => {
    for (const retry of ['now', 'never'] as const) {
      const { checked, databases } = passing(level, (...farm) => city(retry, ...farm))
      expect(checked).toBeGreaterThan(100)
      expect([...databases], retry).toEqual([])
    }
  })

  it('esperar entre as tentativas também pede a compra certa: só passa com um banco de 4 núcleos', { timeout: 60_000 }, () => {
    const { databases } = passing(level, (...farm) => city('wait', ...farm))
    expect([...databases].sort()).toEqual(['C4', 'G4'])
    expect(city('wait', 2, 'C4', 'C2').failed).toEqual(['success'])
  })

  it('com as mesmas máquinas, só a escolha muda: na hora perde mais que não insistir, e com pausa ninguém se perde', () => {
    const [now, never, wait] = (['now', 'never', 'wait'] as const).map((retry) => city(retry, 2, 'C4', 'C4'))
    expect([now.failed, never.failed, wait.failed]).toEqual([['success'], ['success'], []])
    expect(now.success).toBeLessThan(never.success - 0.1)
    expect(wait.success).toBe(1)
  })

  it('e a narração diz por quê: a repetição só toma conta do banco quando não há pausa', () => {
    const told = (retry: Retry) => city(retry, 2, 'C4', 'C4').events.filter((code) => code === 'resend' || code === 'flood')
    expect(told('now')).toEqual(['resend', 'flood'])
    expect(told('wait')).toEqual(['resend'])
    expect(told('never')).toEqual([])
  })

  it('a referência passa, e três servidores menores rendem mais que ela', () => {
    const reference = scoreDesign(level.id, solve(level))
    expect(reference?.passed).toBe(true)
    expect(city('wait', 3, 'C2', 'C4').points).toBeGreaterThan(reference?.points ?? 100)
  })
})

describe('placar da final: a cópia do cache que vence com todo mundo olhando', () => {
  const level = sheet('placar')
  const city = (refill: Refill | null, n: number, server: MachineId, database: MachineId) => {
    const { d, servers } = plain(level, n, server, database)
    if (refill) {
      const cache = d.add('cache', 700, 60)
      if (refill !== 'all') d.choose(cache, 'refill', refill)
      for (const s of servers) d.wire(s, cache)
    }
    return outcome(level, d)
  }

  it('sem cache, ou com todos indo buscar, não passa com nenhuma compra que cabe no orçamento', { timeout: 60_000 }, () => {
    for (const refill of [null, 'all'] as const) {
      const { checked, databases } = passing(level, (...farm) => city(refill, ...farm))
      expect(checked).toBeGreaterThan(70)
      expect([...databases], String(refill)).toEqual([])
    }
  })

  it('cada saída pede uma compra diferente: uma cobra memória do servidor, a outra um banco mais rápido', () => {
    expect(city('one', 1, 'G4', 'C2').passed).toBe(true)
    expect(city('stale', 1, 'G4', 'C2').failed).toEqual(['fresh'])
    expect(city('stale', 1, 'C4', 'C4').passed).toBe(true)
    expect(city('one', 1, 'C4', 'C4').failed).toEqual(['success'])
  })

  it('a cópia antiga responde mais rápido, e nem por isso ganha: as duas saídas rendem parecido', () => {
    const [one, stale] = [city('one', 1, 'M2', 'C2'), city('stale', 1, 'C4', 'C4')]
    expect(stale.time).toBeLessThan(one.time - 1000)
    expect(Math.abs(stale.points - one.points)).toBeLessThan(3)
  })

  it('a referência passa, e a família de memória rende mais que ela', () => {
    const reference = scoreDesign(level.id, solve(level))
    expect(reference?.passed).toBe(true)
    expect(city('one', 1, 'M2', 'C2').points).toBeGreaterThan(reference?.points ?? 100)
  })
})
