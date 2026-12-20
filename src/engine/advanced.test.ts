import { describe, expect, it } from 'vitest'
import { levelById } from '../game/levels.ts'
import { restore, setMachine } from './design.ts'
import { costOf } from './evaluate.ts'
import { MACHINES, MACHINE_IDS, SPEED, TIMING, cpuMs, machineCost, specOf } from './pieces.ts'
import { arrivals, simulate } from './simulate.ts'
import type { Design, Level, MachineId, Packet, PieceKind, PieceNode, ReqKind, SimRun } from './types.ts'

/**
 * O modo avançado: máquinas do catálogo, com CPU e memória. Os testes daqui são as
 * contas que o jogador faz na mão: se a conta diz que cabe, o ensaio tem que passar,
 * e se diz que não cabe, tem que quebrar do jeito previsto.
 */

function node(kind: PieceKind, n: number, machine?: MachineId): PieceNode {
  return { id: `${kind}-${n}`, kind, tag: '', x: 0, y: 0, ...(machine ? { machine } : {}) }
}

function design(nodes: PieceNode[], wires: [string, string][]): Design {
  return { nodes, wires: wires.map(([from, to]) => ({ id: `${from}>${to}`, from, to })) }
}

const USERS: PieceNode = { ...node('client', 1), fixed: true }

/** Uma prancha só com um tipo de pedido, num ritmo constante. */
function sheet(kind: ReqKind, perSecond: number, packet: Packet, seconds = 20): Level {
  return {
    id: 'teste',
    number: 1,
    seed: 11,
    duration: seconds,
    drain: 20,
    traffic: { 'client-1': [{ kind, rate: [[0, perSecond], [seconds, perSecond]] }] },
    events: [],
    phases: [{ from: 0, to: seconds, tone: 'calm' }],
    requirements: [{ type: 'success', min: 0.99 }],
    inventory: { lb: 1, server: 4, cache: 1, db: 1, replica: 1, queue: 1, worker: 2 },
    packets: { [kind]: packet },
    preset: design([USERS], []),
  }
}

/** Usuários → servidor → banco, cada um na máquina dada. */
function simple(server: MachineId, db: MachineId): Design {
  return design([USERS, node('server', 1, server), node('db', 1, db)], [['client-1', 'server-1'], ['server-1', 'db-1']])
}

const success = (run: SimRun): number => run.reqs.filter((r) => r.ok).length / run.reqs.length
const reasons = (run: SimRun): Set<string | undefined> => new Set(run.reqs.filter((r) => !r.ok).map((r) => r.reason))

describe('catálogo de máquinas', () => {
  it('cobra mais que o dobro por uma máquina com o dobro de núcleos, dentro de cada família', () => {
    for (const family of ['general', 'compute', 'memory'] as const) {
      const list = MACHINE_IDS.map((id) => MACHINES[id]).filter((m) => m.family === family)
      for (let i = 1; i < list.length; i++) {
        expect(list[i].vcpu, list[i].id).toBe(list[i - 1].vcpu * 2)
        expect(list[i].gb, list[i].id).toBe(list[i - 1].gb * 2)
        expect(list[i].cost, list[i].id).toBeGreaterThanOrEqual(list[i - 1].cost * 2)
      }
    }
  })

  it('dá menos memória por núcleo na família de computação e mais na de memória, e cobra por isso', () => {
    expect(MACHINES.C4.gb).toBeLessThan(MACHINES.G4.gb)
    expect(MACHINES.M4.gb).toBeGreaterThan(MACHINES.G4.gb)
    expect(MACHINES.C4.cost).toBeLessThan(MACHINES.G4.cost)
    expect(MACHINES.M4.cost).toBeGreaterThan(MACHINES.G4.cost)
  })

  it('cobra o dobro pela mesma máquina num banco ou numa réplica', () => {
    expect(machineCost('server', 'G2')).toBe(100)
    expect(machineCost('worker', 'G2')).toBe(100)
    expect(machineCost('db', 'G2')).toBe(200)
    expect(machineCost('replica', 'G2')).toBe(200)
  })

  it('soma o custo do desenho pelas máquinas, e deixa o que não é máquina no preço fixo', () => {
    const level = sheet('read', 1, { mb: 1, mem: 100 })
    const d = design([USERS, node('lb', 1), node('server', 1, 'C4'), node('server', 2), node('db', 1, 'G2')], [])
    // balanceador 40 + C4 170 + G1 50 (a máquina de toda peça nova) + banco G2 200
    expect(costOf(d, level)).toBe(460)
  })

  it('faz o tempo de CPU sair da conta tamanho ÷ velocidade', () => {
    expect(cpuMs(2, SPEED.handle)).toBe(200)
    expect(cpuMs(2, SPEED.read)).toBe(250)
    expect(cpuMs(2, SPEED.write)).toBe(500)
    expect(cpuMs(2, SPEED.job)).toBe(2000)
  })

  it('faz caber no cache tantas respostas quantas a memória comporta', () => {
    const packets = { read: { mb: 2, mem: 100 } }
    expect(specOf({ kind: 'cache', machine: 'M2' }, packets).cap).toBe(4000)
    expect(specOf({ kind: 'cache' }, packets).cap).toBe(1000)
  })
})

describe('CPU', () => {
  // 8 leituras/s de 2 MB são 16 MB/s. Um servidor dá 10 MB/s por vCPU: precisa de 2 núcleos.
  const level = sheet('read', 8, { mb: 2, mem: 100 })
  /**
   * O teto de pedidos atendidos por uma peça que dá conta de `perSecond`: o que ela faz
   * nos 20 s de movimento, mais o que ainda entrega antes de o último usuário desistir.
   */
  const most = (perSecond: number): number => perSecond * (level.duration + TIMING.patience / 1000)

  it('passa quando os núcleos dão conta do movimento', () => {
    expect(success(simulate(simple('C2', 'G4'), level))).toBeGreaterThanOrEqual(0.99)
  })

  it('não atende mais do que os núcleos do servidor dão conta', () => {
    // G1: 1 vCPU, 10 MB/s, ou 5 leituras/s das 8 que chegam.
    const run = simulate(simple('G1', 'G4'), level)
    expect(run.reqs.filter((r) => r.ok).length).toBeLessThanOrEqual(most(5))
    // Quem espera um núcleo fica ocupando memória: a fila cresce até a máquina não ter onde pôr mais.
    expect(reasons(run)).toEqual(new Set(['memory']))
  })

  it('não atende mais do que os núcleos do banco dão conta', () => {
    // Banco G1: 1 vCPU, 8 MB/s de leitura, ou 4 das 8 leituras/s.
    const run = simulate(simple('C4', 'G1'), level)
    expect(run.reqs.filter((r) => r.ok).length).toBeLessThanOrEqual(most(4))
    // No banco a espera é mais longa (cada leitura leva 250 ms): o usuário desiste antes.
    expect(reasons(run).has('timeout')).toBe(true)
  })

  it('não prende o núcleo do servidor enquanto ele espera o banco', () => {
    // Pacote de 0,5 MB: 50 ms de CPU por pedido, então 1 vCPU dá conta de 20/s. Só que
    // cada pedido passa uns 460 ms esperando o banco. Se a espera gastasse CPU, 1 núcleo
    // atenderia 2 por segundo, e não os 8 que chegam.
    const light = sheet('read', 8, { mb: 0.5, mem: 100 })
    const run = simulate(simple('G1', 'G4'), light)
    expect(success(run)).toBeGreaterThanOrEqual(0.99)
    run.frames.busy.forEach((busy, k) => {
      const i = k % run.frames.n
      if (i === 1) expect(busy).toBeLessThanOrEqual(MACHINES.G1.vcpu)
    })
  })

  it('no rodízio ponderado, divide o movimento entre servidores na proporção dos núcleos', () => {
    const d = design(
      [USERS, { ...node('lb', 1), balance: 'weighted' }, node('server', 1, 'G1'), node('server', 2, 'G4'), node('db', 1, 'G8')],
      [['client-1', 'lb-1'], ['lb-1', 'server-1'], ['lb-1', 'server-2'], ['server-1', 'db-1'], ['server-2', 'db-1']],
    )
    const run = simulate(d, sheet('read', 10, { mb: 1, mem: 50 }))
    const [small, big] = [run.stats[2].received, run.stats[3].received]
    // G4 tem 4 núcleos e G1 tem 1: de cada 5 pedidos, 4 vão pro maior.
    expect(big / small).toBeGreaterThan(3.6)
    expect(big / small).toBeLessThan(4.4)
  })
})

describe('memória', () => {
  // Cada leitura passa uns 0,85 s dentro do servidor (0,2 s de CPU e o resto esperando o
  // banco). A 8 por segundo são quase 7 lá dentro ao mesmo tempo; a 300 MB cada, uns 2 GB.
  const level = sheet('read', 8, { mb: 2, mem: 300 })

  it('recusa por falta de memória quando os núcleos dariam conta', () => {
    // C2 e G2 têm os mesmos 2 núcleos. A C2 tem 2 GB: cabem 6 pedidos, e chegam mais que isso.
    const run = simulate(simple('C2', 'G4'), level)
    expect(success(run)).toBeLessThan(0.99)
    expect(reasons(run)).toEqual(new Set(['memory']))
    expect(run.stats[1].peakMem).toBeLessThanOrEqual(2000)
    expect(run.stats[1].peakMem).toBeGreaterThan(1500)
  })

  it('passa com a mesma CPU e mais memória', () => {
    const run = simulate(simple('G2', 'G4'), level)
    expect(success(run)).toBeGreaterThanOrEqual(0.99)
    expect(run.stats[1].peakMem).toBeGreaterThan(2000)
    expect(run.stats[1].peakMem).toBeLessThanOrEqual(4000)
  })

  it('nunca passa da memória da máquina, em nenhuma peça', () => {
    for (const d of [simple('C2', 'G1'), simple('G1', 'G1'), simple('M2', 'C2')]) {
      const run = simulate(d, level)
      run.frames.mem.forEach((mem, k) => {
        const piece = d.nodes[k % run.frames.n]
        if (piece.kind !== 'client') expect(mem, piece.id).toBeLessThanOrEqual(MACHINES[piece.machine ?? 'G1'].gb * 1000)
      })
    }
  })

  it('enche a memória do servidor quando o banco é que está lento', () => {
    // O servidor tem núcleo de sobra (C8). Quem não dá conta é o banco G1, e os pedidos
    // que esperam por ele ficam ocupando a memória do servidor.
    const run = simulate(simple('C8', 'G1'), level)
    expect(run.stats[1].peakMem).toBeGreaterThan(run.stats[2].peakMem)
    expect(success(run)).toBeLessThan(0.7)
  })
})

describe('tarefas pesadas', () => {
  // 2 tarefas/s de 2 MB. O worker dá 1 MB/s por vCPU: cada tarefa ocupa um núcleo por 2 s,
  // então o movimento pede 4 núcleos.
  const level = sheet('job', 2, { mb: 2, mem: 400 }, 10)
  const withWorker = (worker: MachineId): Design =>
    design(
      [USERS, node('server', 1, 'G2'), node('queue', 1), node('worker', 1, worker), node('db', 1, 'G4')],
      [['client-1', 'server-1'], ['server-1', 'queue-1'], ['queue-1', 'worker-1'], ['worker-1', 'db-1']],
    )
  const done = (run: SimRun): number => run.reqs.filter((r) => r.jobDone != null).length / run.reqs.length

  it('termina todas quando o worker tem os núcleos que a conta pede', () => {
    expect(done(simulate(withWorker('G4'), level))).toBe(1)
  })

  it('deixa tarefa pra trás quando falta núcleo no worker', () => {
    // G1: uma tarefa a cada 2 s. Em 30 s de ensaio, umas 15 das 20.
    const rate = done(simulate(withWorker('G1'), level))
    expect(rate).toBeGreaterThan(0.5)
    expect(rate).toBeLessThan(0.9)
  })

  it('não pega tarefa que não cabe na memória do worker', () => {
    const heavy = sheet('job', 1, { mb: 1, mem: 3000 }, 6)
    // C2 tem 2 GB: uma tarefa de 3 GB nunca cabe. G2 tem 4 GB: cabe uma por vez.
    expect(done(simulate(withWorker('C2'), heavy))).toBe(0)
    expect(done(simulate(withWorker('G2'), heavy))).toBe(1)
  })
})

describe('desenho com máquinas', () => {
  const level = sheet('read', 1, { mb: 1, mem: 100 })

  it('troca a máquina de uma peça, e não escreve a menor', () => {
    let d = simple('G1', 'G1')
    d = setMachine(d, 'server-1', 'C4')
    expect(d.nodes[1].machine).toBe('C4')
    d = setMachine(d, 'server-1', 'G1')
    expect('machine' in d.nodes[1]).toBe(false)
    // Usuários não rodam em máquina.
    expect(setMachine(d, 'client-1', 'C4')).toBe(d)
  })

  it('guarda a máquina de cada peça numa prancha do modo avançado', () => {
    const saved = restore(JSON.parse(JSON.stringify(simple('C4', 'M2'))), level)
    expect(saved.nodes.map((n) => n.machine)).toEqual([undefined, 'C4', 'M2'])
  })

  it('recusa máquina que não existe, e máquina em peça que não roda em máquina', () => {
    const invented = simple('C4', 'G1') as { nodes: { machine?: string }[] }
    invented.nodes[1].machine = 'X9'
    expect(restore(invented, level)).toEqual(level.preset)

    const onUsers = simple('C4', 'G1')
    onUsers.nodes[0].machine = 'C4'
    expect(restore(onUsers, level)).toEqual(level.preset)
  })

  it('recusa máquina numa prancha do modo básico', () => {
    const basic = levelById('no-ar')
    const d = design(
      [structuredClone(basic.preset.nodes[0]), { ...node('server', 1), tag: 'A' }, node('db', 1)],
      [['client-1', 'server-1'], ['server-1', 'db-1']],
    )
    // O mesmo desenho vale sem máquina, e deixa de valer com ela.
    expect(restore(d, basic).nodes).toHaveLength(3)
    d.nodes[1].machine = 'C8'
    expect(restore(d, basic)).toEqual(basic.preset)
  })
})

describe('pedidos em rajada', () => {
  const base: Level = {
    id: 'rajada',
    number: 1,
    seed: 7,
    duration: 20,
    drain: 4,
    traffic: { 'client-1': [{ kind: 'read', rate: [[0, 6]] }] },
    events: [],
    phases: [],
    requirements: [],
    inventory: {},
    preset: { nodes: [], wires: [] },
  }
  const bursty: Level = { ...base, traffic: { 'client-1': [{ kind: 'read', rate: [[0, 6]], burst: 10 }] } }

  it('sem rajada, nada muda: cada pedido chega num instante só dele', () => {
    const times = arrivals(base).map((a) => a.t)
    expect(new Set(times).size).toBe(times.length)
  })

  it('com rajada, os pedidos chegam de dez em dez, no mesmo instante', () => {
    const byTime = new Map<number, number>()
    for (const a of arrivals(bursty)) byTime.set(a.t, (byTime.get(a.t) ?? 0) + 1)
    expect([...byTime.values()].every((n) => n === 10)).toBe(true)
    expect(byTime.size).toBeGreaterThan(5)
  })

  it('a média por segundo continua a mesma', () => {
    const spaced = arrivals(base).length
    const clumped = arrivals(bursty).length
    expect(Math.abs(clumped - spaced)).toBeLessThanOrEqual(10)
    expect(spaced).toBeGreaterThan(100)
  })
})
