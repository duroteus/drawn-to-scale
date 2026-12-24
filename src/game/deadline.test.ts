import { describe, expect, it } from 'vitest'
import { runTest } from '../engine/evaluate.ts'
import { MACHINES, SPECS, SPEED, machineCost } from '../engine/pieces.ts'
import { arrivals } from '../engine/simulate.ts'
import type { Balance, MachineId } from '../engine/types.ts'
import { ADVANCED } from './levels.ts'
import { pointsOf } from './points.ts'
import { Draft, solve } from './solutions.ts'

/**
 * A promessa do Caminhão das seis: a fila separa dois ritmos. Na frente dela o servidor é do
 * tamanho do pico, porque quem manda a lista espera a resposta. Atrás dela os workers são do
 * tamanho do prazo (o trabalho todo, dividido pelo tempo que há), e o banco só vê o que eles
 * terminam. Os números das dicas e da lição saem daqui: se um rebalanceio mexer neles, a
 * prancha passa a ensinar uma conta que não fecha.
 */
describe('caminhão das seis: na frente o pico, atrás o prazo', () => {
  const level = ADVANCED.find((l) => l.id === 'rotas')!
  const packet = level.packets.job!
  const budget = level.requirements.flatMap((r) => (r.type === 'budget' ? [r.max] : []))[0]
  /** Quando os caminhões saem: o fim do ensaio, em segundos. */
  const leave = level.duration + level.drain
  /** O maior movimento do ensaio, em rotas por segundo. */
  const peak = Math.max(...level.traffic['client-1'].flatMap((s) => s.rate.map(([, rate]) => rate)))

  interface Options {
    /** Com dois servidores, como o balanceador divide. */
    balance?: Balance
    /** Tira a fila do caminho: o servidor calcula a rota ele mesmo e grava no banco. */
    noQueue?: boolean
  }

  /** O servidor e o banco que já vêm na folha (e mais um servidor, com balanceador, se forem dois) e os workers. */
  function shape(servers: MachineId[], database: MachineId, workers: MachineId[], { balance, noQueue }: Options = {}) {
    const d = new Draft(level)
    // O banco da folha já vem numa máquina de 2 núcleos.
    const db = 'db-1'
    if (database !== 'C2') d.machine(db, database)
    // O servidor da folha já vem numa máquina de 2 núcleos.
    if (servers[0] !== 'C2') d.machine('server-1', servers[0])
    if (servers.length > 1) {
      const lb = d.add('lb', 260, 300)
      const second = d.add('server', 480, 480)
      if (servers[1] !== 'G1') d.machine(second, servers[1])
      if (balance) d.balance(lb, balance)
      d.unwire('client-1', 'server-1').wire('client-1', lb).wire(lb, 'server-1').wire(lb, second).wire(second, 'queue-1')
    }
    if (noQueue) d.unwire('server-1', 'queue-1').wire('server-1', db)
    workers.forEach((machine, i) => {
      const w = d.add('worker', 920, 240 + i * 120)
      if (machine !== 'G1') d.machine(w, machine)
      d.wire('queue-1', w).wire(w, db)
    })
    const run = runTest(d.design, level)
    const { verdict } = run
    const points = pointsOf(level, verdict)
    const ready = run.reqs.filter((r) => r.jobDone != null)
    const first = verdict.causes[0]
    return {
      passed: verdict.passed,
      failed: verdict.checks.filter((c) => !c.pass).map((c) => c.req.type),
      cost: verdict.cost,
      points: points?.total ?? 0,
      /** O tempo da resposta "recebido", em ms. */
      time: Math.round(verdict.checks.find((c) => c.req.type === 'p95')?.value ?? 0),
      ready: ready.length,
      /** Quando a última rota ficou pronta, em segundos. */
      last: Math.max(0, ...ready.map((r) => r.jobDone! / 1000)),
      /** Quanto a rota que mais esperou levou pra ficar pronta, em segundos. */
      wait: Math.max(0, ...ready.map((r) => (r.jobDone! - r.t0) / 1000)),
      /** Quantos pedidos cada peça recusou, somando todas. */
      refused: run.stats.reduce((sum, s) => sum + s.rejected, 0),
      cause: first ? { reason: first.reason, at: d.design.nodes[first.node].kind } : null,
    }
  }

  const reference = shape(['C4'], 'C2', ['C2', 'C2'])
  const best = shape(['C4'], 'G1', ['C2', 'C2'])

  it('a referência é a conta das dicas, e é a mesma dos testes das pranchas', () => {
    const { verdict } = runTest(solve(level), level)
    expect(verdict.passed).toBe(true)
    expect(verdict.cost).toBe(reference.cost)
    expect(pointsOf(level, verdict)?.total).toBe(reference.points)
  })

  it('a fila já vem ligada e o banco já vem na folha, e como vem reprova: falta quem tire as rotas dela', () => {
    const { verdict } = runTest(level.preset, level)
    expect(level.preset.nodes.map((n) => n.kind)).toEqual(['client', 'server', 'queue', 'db'])
    expect(level.preset.wires.map((w) => w.id)).toEqual(['client-1>server-1', 'server-1>queue-1'])
    expect(verdict.passed).toBe(false)
    // O servidor de 2 núcleos atende todo mundo, devagar: ninguém desiste, e as 51 rotas entram na conta.
    expect(level.preset.nodes[1].machine).toBe('C2')
    expect(verdict.ok).toBe(verdict.total)
    // E o banco vem com um núcleo a mais do que precisa: encolher é a conta que rende nota.
    expect(level.preset.nodes[3].machine).toBe('C2')
    expect(verdict.causes[0].count).toBe(51)
    expect(verdict.causes[0].reason).toBe('job-stuck')
    expect(level.preset.nodes[verdict.causes[0].node].kind).toBe('queue')
  })

  it('os números das dicas são os do ensaio: 51 rotas de 2 MB, dos 4 s aos 36 s', () => {
    const routes = arrivals(level)
    const rush = level.phases[1]
    expect(routes.length).toBe(51)
    expect(packet.mb).toBe(2)
    expect(rush.from).toBe(4)
    expect(leave).toBe(36)
    expect(SPEED.job).toBe(1)
    // A conta que a dica manda fazer: 102 MB em 32 s dão 3,2 MB por segundo. Arredondando pra cima, 4 núcleos.
    expect(Math.ceil((routes.length * packet.mb) / (leave - rush.from) / SPEED.job)).toBe(4)
  })

  it('pela conta do pico seriam 30 núcleos de worker, e as três maiores máquinas não somam isso', () => {
    const biggest = Math.max(...Object.values(MACHINES).map((m) => m.vcpu))
    expect((peak * packet.mb) / SPEED.job).toBe(30)
    expect(level.inventory.worker! * biggest).toBeLessThan(30)
    // E só as três, sem mais nada na folha, já passam do orçamento.
    expect(3 * machineCost('worker', 'C8')).toBeGreaterThan(budget)
  })

  it('pela conta do prazo são 4 núcleos: com 3 não termina, com 4 termina, em qualquer combinação', () => {
    for (const workers of [['C2', 'G1'], ['G2', 'G1'], ['G1', 'G1', 'G1']] as MachineId[][]) {
      const three = shape(['C4'], 'G1', workers)
      expect(three.failed, workers.join('+')).toEqual(['jobs'])
      expect(three.ready, workers.join('+')).toBeLessThan(47)
      expect(three.cause, workers.join('+')).toEqual({ reason: 'job-stuck', at: 'worker' })
    }
    for (const workers of [['C2', 'C2'], ['C4'], ['G4'], ['C2', 'G1', 'G1']] as MachineId[][]) {
      expect(shape(['C4'], 'G1', workers).passed, workers.join('+')).toBe(true)
    }
  })

  it('o servidor é do tamanho do pico: com 2 núcleos a espera cresce e a resposta passa do limite', () => {
    expect((peak * packet.mb) / SPEED.handle).toBe(3)
    // A memória não entra nesta conta: a família da máquina não muda nada.
    for (const server of ['C2', 'G2', 'M2'] as MachineId[]) {
      const small = shape([server], 'G1', ['C2', 'C2'])
      expect(small.failed, server).toEqual(['p95'])
      expect(small.cause, server).toEqual({ reason: 'late', at: 'server' })
      expect(small.refused, server).toBe(0)
    }
    for (const server of ['C4', 'G4'] as MachineId[]) expect(shape([server], 'G1', ['C2', 'C2']).passed, server).toBe(true)
    // Com 8 núcleos a resposta não sai antes: quem tinha 4 já não esperava. Só passa do orçamento.
    const lavish = shape(['C8'], 'G1', ['C2', 'C2'])
    expect(lavish.failed).toEqual(['budget'])
    expect(lavish.time).toBe(best.time)
  })

  it('dois servidores menores, pelo mesmo preço, respondem mais devagar: o balanceador é um fio a mais', () => {
    const split = shape(['C2', 'G1'], 'G1', ['C2', 'C2'], { balance: 'weighted' })
    expect(split.passed).toBe(true)
    expect(split.cost).toBe(best.cost)
    expect(split.time).toBeGreaterThan(best.time + 300)
    expect(split.points).toBeLessThan(best.points - 3)
    // Com dois servidores que dão conta, a diferença é só o balanceador: 0,4 s a mais em cada resposta.
    expect(shape(['C2', 'C2'], 'G1', ['C2', 'C2']).time - best.time).toBe(400)
    expect(level.events).toEqual([])
    // E no rodízio simples o menor recebe metade do pico, que não cabe num núcleo.
    expect(shape(['C2', 'G1'], 'G1', ['C2', 'C2']).failed).toEqual(['p95'])
  })

  it('a fila separa os dois ritmos: a resposta sai no mesmo tempo com poucos workers ou com muitos', () => {
    const many = shape(['C4'], 'C2', ['C2', 'C2', 'C2'])
    expect(many.passed).toBe(true)
    expect(many.time).toBe(best.time)
    // Com mais workers a rota fica pronta antes, mas ninguém estava esperando por ela:
    // o que muda é a conta, que bate no orçamento.
    expect(many.wait).toBeLessThan(best.wait - 5)
    expect(many.cost).toBe(budget)
    expect(many.points).toBeLessThan(reference.points - 10)
  })

  it('com 4 núcleos, a última rota fica pronta uns 25 s depois de chegar', () => {
    for (const { wait } of [best, reference]) {
      expect(wait).toBeGreaterThan(24)
      expect(wait).toBeLessThan(26)
    }
  })

  it('a fila guarda tudo o que se acumula: chegam 51 rotas, e nela cabem 80', () => {
    expect(SPECS.queue.cap).toBe(80)
    expect(arrivals(level).length).toBeLessThan(SPECS.queue.cap)
  })

  it('o banco só vê o que os workers terminam: com 4 núcleos o menor dá conta, e é a melhor nota', () => {
    expect(best.passed).toBe(true)
    expect(best.refused).toBe(0)
    expect(best.cost).toBeLessThan(reference.cost)
    expect(best.points).toBeGreaterThan(reference.points + 5)
    // O banco maior não deixa nada pronto antes: quem dita o ritmo são os 4 núcleos de worker.
    expect(reference.last).toBeGreaterThan(best.last - 1)
  })

  it('worker demais não adianta: com o menor banco, do sexto núcleo em diante eles só esperam, e 5 terminam junto com 8', () => {
    expect((SPEED.write / packet.mb) * MACHINES.G1.vcpu).toBe(2)
    const [five, six, eight] = ([['C2', 'C2', 'G1'], ['C2', 'C2', 'C2'], ['C4', 'C2', 'C2']] as MachineId[][]).map((workers) => shape(['C4'], 'G1', workers))
    // Nada se perde nem é recusado: o banco só grava no ritmo dele.
    for (const fleet of [five, six]) {
      expect(fleet.passed).toBe(true)
      expect(fleet.refused).toBe(0)
      expect(fleet.points).toBeLessThan(best.points - 5)
    }
    expect(eight.failed).toEqual(['budget'])
    expect(eight.refused).toBe(0)
    // O quinto núcleo ainda adianta: 4 entregam um pouco menos do que o menor banco grava.
    expect(five.last).toBeLessThan(best.last - 2)
    // Do sexto em diante, nada: 5, 6 e 8 terminam na mesma hora.
    expect(six.last).toBe(five.last)
    expect(eight.last).toBe(five.last)
    // Com um banco de 2 núcleos os mesmos 6 terminam bem antes: era o banco que segurava.
    expect(shape(['C4'], 'C2', ['C2', 'C2', 'C2']).last).toBeLessThan(six.last - 5)
  })

  it('a melhor nota é a das três contas juntas: tirar um pedaço de qualquer uma reprova', () => {
    expect(best.cost).toBe(460)
    for (const cheaper of [shape(['M2'], 'G1', ['C2', 'C2']), shape(['G2'], 'G1', ['C2', 'C2']), shape(['C4'], 'G1', ['C2', 'G1'])]) {
      expect(cheaper.cost).toBeLessThan(best.cost)
      expect(cheaper.passed).toBe(false)
    }
    // E o que se põe a mais só custa: servidor maior, dois servidores, mais workers.
    for (const more of [shape(['G4'], 'G1', ['C2', 'C2']), shape(['C2', 'C2'], 'G1', ['C2', 'C2']), shape(['C4'], 'G1', ['C2', 'C2', 'C2'])]) {
      expect(more.passed).toBe(true)
      expect(more.points).toBeLessThan(best.points)
    }
  })

  it('sem a fila no caminho, nem a maior máquina dá conta: o servidor calcula a rota com quem mandou esperando', () => {
    for (const server of ['C4', 'C8'] as MachineId[]) {
      for (const database of ['G1', 'C8'] as MachineId[]) {
        const direct = shape([server], database, [], { noQueue: true })
        expect(direct.failed, `${server} e banco ${database}`).toContain('success')
        expect(direct.failed, `${server} e banco ${database}`).toContain('p95')
      }
    }
  })
})
