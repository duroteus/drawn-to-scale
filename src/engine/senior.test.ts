import { describe, expect, it } from 'vitest'
import { levelVersions } from '../game/score.ts'
import { evaluate } from './evaluate.ts'
import { RESILIENCE, SPECS } from './pieces.ts'
import { arrivals, simulate } from './simulate.ts'
import type { Design, Level, PieceKind, PieceNode, ScenarioEvent, SimRun, Stream } from './types.ts'

/**
 * As peças do fim do nível sênior: o limitador de taxa (com o robô que ele barra), o
 * serviço de fora e o disjuntor que protege o servidor quando o serviço trava.
 */

const node = (kind: PieceKind, n = 1): PieceNode => ({ id: `${kind}-${n}`, kind, tag: '', x: 0, y: 0 })

function design(nodes: PieceNode[], wires: [string, string][]): Design {
  return { nodes, wires: wires.map(([from, to]) => ({ id: `${from}>${to}`, from, to })) }
}

function sheet(traffic: Stream[], events: ScenarioEvent[] = []): Level {
  return {
    id: 'teste',
    number: 1,
    seed: 9,
    duration: 20,
    drain: 8,
    traffic: { 'client-1': traffic },
    events,
    phases: [],
    requirements: [{ type: 'success', min: 0.98 }],
    inventory: {},
    preset: { nodes: [], wires: [] },
  }
}

const at = (d: Design, id: string): number => d.nodes.findIndex((n) => n.id === id)
const codes = (run: SimRun): string[] => run.events.map((e) => e.code)

describe('o robô', () => {
  const HUMANS: Stream = { kind: 'read', rate: [[0, 2]] }
  const BOT: Stream = { kind: 'read', rate: [[0, 10]], bot: true }
  const servers = [1, 2, 3].map((n) => node('server', n))
  const plain = design(
    [node('client'), node('lb'), ...servers, node('db')],
    [['client-1', 'lb-1'], ...servers.flatMap((s): [string, string][] => [['lb-1', s.id], [s.id, 'db-1']])],
  )
  const guarded = design(
    [node('client'), node('limiter'), node('lb'), ...servers, node('db')],
    [['client-1', 'limiter-1'], ['limiter-1', 'lb-1'], ...servers.flatMap((s): [string, string][] => [['lb-1', s.id], [s.id, 'db-1']])],
  )
  const level = sheet([HUMANS, BOT])

  it('os pedidos dele saem marcados, e os dos clientes não', () => {
    const all = arrivals(level)
    expect(all.filter((a) => a.bot).length).toBeGreaterThan(150)
    expect(all.filter((a) => !a.bot).length).toBeGreaterThan(30)
  })

  it('não é cliente: fica fora do total e dos requisitos', () => {
    const run = simulate(guarded, level)
    const verdict = evaluate(run, guarded, level)
    const humans = run.reqs.filter((r) => !r.bot)
    expect(verdict.total).toBe(humans.length)
    expect(verdict.ok).toBe(humans.length)
    expect(verdict.passed).toBe(true)
    // O que o limitador cortou não aparece como perda.
    expect(verdict.causes).toEqual([])
  })

  it('sem limitador, ele ocupa os servidores e os clientes ficam sem resposta', () => {
    const run = simulate(plain, level)
    const verdict = evaluate(run, plain, level)
    expect(verdict.passed).toBe(false)
    expect(verdict.causes[0].reason).toBe('overload')
  })

  it('o limitador deixa passar poucos pedidos dele por segundo e corta o resto ali mesmo', () => {
    const run = simulate(guarded, level)
    const bot = run.reqs.filter((r) => r.bot)
    const through = bot.filter((r) => r.reason !== 'limited')
    const cut = bot.filter((r) => r.reason === 'limited')
    // 20 s de tráfego, 2 por segundo: uns 40 passam (mais as fichas do começo).
    expect(through.length).toBeGreaterThan(SPECS.limiter.cap * 18)
    expect(through.length).toBeLessThan(SPECS.limiter.cap * 22)
    expect(cut.length).toBeGreaterThan(100)
    // Cortado na entrada: o erro volta rápido e os servidores nem veem o pedido.
    for (const r of cut) expect(r.at).toBe(at(guarded, 'limiter-1'))
    expect(run.stats[at(guarded, 'limiter-1')].rejected).toBe(cut.length)
    expect(codes(run)).toContain('limiting')
  })

  it('com a CDN na frente dele, o que ela não tem guardado passa pelo limitador até a origem', () => {
    // Os usuários só conhecem um endereço: com CDN e limitador, o caminho é CDN, limitador, balanceador.
    const fronted = design(
      [node('client'), node('cdn'), node('limiter'), node('lb'), ...servers, node('db')],
      [['client-1', 'cdn-1'], ['cdn-1', 'limiter-1'], ['limiter-1', 'lb-1'], ...servers.flatMap((s): [string, string][] => [['lb-1', s.id], [s.id, 'db-1']])],
    )
    const mixed = sheet([HUMANS, { kind: 'static', rate: [[0, 3]], keys: { count: 5, skew: 0 } }, BOT])
    const run = simulate(fronted, mixed)
    expect(run.reqs.some((r) => r.reason === 'cdn-no-origin')).toBe(false)
    expect(evaluate(run, fronted, mixed).passed).toBe(true)
    // O robô continua cortado ali, e as fotos que a CDN já tem nem chegam nele.
    expect(run.reqs.filter((r) => r.bot && r.reason === 'limited').length).toBeGreaterThan(100)
    expect(run.stats[at(fronted, 'cdn-1')].hits).toBeGreaterThan(40)
  })

  it('nenhum pedido de cliente é cortado, por mais que cheguem', () => {
    const busy = sheet([{ kind: 'read', rate: [[0, 8]] }])
    const run = simulate(guarded, busy)
    expect(run.reqs.some((r) => r.reason === 'limited')).toBe(false)
    expect(run.stats[at(guarded, 'limiter-1')].rejected).toBe(0)
  })

  it('os trechos de viagem dele vão marcados, pra animação desenhar diferente', () => {
    const run = simulate(guarded, level)
    const botIds = new Set(run.reqs.filter((r) => r.bot).map((r) => r.id))
    for (const hop of run.hops) expect(Boolean(hop.bot)).toBe(botIds.has(hop.req))
  })
})

describe('o serviço de fora e o disjuntor', () => {
  const servers = [1, 2].map((n) => node('server', n))
  const base: [string, string][] = [['client-1', 'lb-1'], ...servers.flatMap((s): [string, string][] => [['lb-1', s.id], [s.id, 'db-1']])]
  const direct = design([node('client'), node('lb'), ...servers, node('db'), node('partner')], [...base, ...servers.map((s): [string, string] => [s.id, 'partner-1'])])
  const guarded = design(
    [node('client'), node('lb'), ...servers, node('db'), node('breaker'), node('partner')],
    [...base, ...servers.map((s): [string, string] => [s.id, 'breaker-1']), ['breaker-1', 'partner-1']],
  )
  const unlinked = design([node('client'), node('lb'), ...servers, node('db'), node('partner')], base)
  const TRAFFIC: Stream[] = [
    { kind: 'read', rate: [[0, 2.5]] },
    { kind: 'write', rate: [[0, 1]] },
  ]
  const STALL: ScenarioEvent[] = [{ at: 6, type: 'slow', target: { id: 'partner-1' }, recoverAfter: 6 }]
  const share = (run: SimRun, kind: 'read' | 'write'): number => {
    const mine = run.reqs.filter((r) => r.kind === kind)
    return mine.filter((r) => r.ok).length / mine.length
  }

  it('com o serviço na prancha, a gravação passa por ele antes de ir pro banco', () => {
    const run = simulate(direct, sheet(TRAFFIC))
    expect(share(run, 'write')).toBe(1)
    const writes = run.reqs.filter((r) => r.kind === 'write').length
    expect(run.stats[at(direct, 'partner-1')].done).toBe(writes)
    // As leituras não passam por ele.
    expect(run.stats[at(direct, 'partner-1')].received).toBe(writes)
  })

  it('servidor que não está ligado no serviço não consegue gravar', () => {
    const run = simulate(unlinked, sheet(TRAFFIC))
    expect(share(run, 'write')).toBe(0)
    expect(share(run, 'read')).toBe(1)
    expect(run.reqs.find((r) => r.kind === 'write')?.reason).toBe('no-partner')
  })

  it('o requisito de toda gravação passar pelo serviço reprova quando um servidor fica sem o fio', () => {
    // Um servidor ligado e o outro não: metade das gravações cai no que não sabe cobrar e se perde ali.
    const half = design([node('client'), node('lb'), ...servers, node('db'), node('partner')], [...base, [servers[0].id, 'partner-1']])
    const level: Level = { ...sheet(TRAFFIC, STALL), requirements: [{ type: 'success', min: 0.3 }, { type: 'partner', min: 1 }] }
    const run = simulate(half, level)
    const verdict = evaluate(run, half, level)
    const [, routed] = verdict.checks
    expect(routed.value).toBeGreaterThan(0.4)
    expect(routed.value).toBeLessThan(0.6)
    expect(routed.pass).toBe(false)
    expect(verdict.passed).toBe(false)
    // É a causa que explica a reprovação, então vem na frente das outras perdas.
    expect(verdict.causes[0]).toMatchObject({ reason: 'no-partner', node: at(half, servers[1].id) })

    // Com o fio em todos (direto ou pelo disjuntor), todas têm caminho, mesmo as que o serviço
    // lento fez demorar e as que o disjuntor recusou.
    for (const drawn of [direct, guarded]) {
      const whole = evaluate(simulate(drawn, level), drawn, level).checks[1]
      expect(whole.value).toBe(1)
      expect(whole.pass).toBe(true)
    }
  })

  it('serviço lento, sem disjuntor: as vagas dos servidores enchem e as leituras caem junto', () => {
    const run = simulate(direct, sheet(TRAFFIC, STALL))
    expect(share(run, 'read')).toBeLessThan(0.95)
    expect(codes(run)).toEqual(expect.arrayContaining(['slow', 'fast']))
    expect(codes(run)).not.toContain('tripped')
  })

  it('com disjuntor, as leituras passam: a gravação falha rápido e devolve a vaga', () => {
    const run = simulate(guarded, sheet(TRAFFIC, STALL))
    expect(share(run, 'read')).toBeGreaterThanOrEqual(0.99)
    const reasons = new Set(run.reqs.filter((r) => !r.ok).map((r) => r.reason))
    expect(reasons).toEqual(new Set(['breaker-timeout', 'breaker-open']))
  })

  it('o disjuntor desiste depois da espera, abre com falhas seguidas e fecha quando o teste passa', () => {
    const run = simulate(guarded, sheet(TRAFFIC, STALL))
    const order = codes(run).filter((c) => ['slow', 'tripped', 'fast', 'reset'].includes(c))
    expect(order).toEqual(['slow', 'tripped', 'fast', 'reset'])
    const event = (code: string) => run.events.find((e) => e.code === code)!.t
    // Abre pouco depois de o serviço travar: o tempo de umas poucas esperas.
    expect(event('tripped') - event('slow')).toBeLessThan(RESILIENCE.wait * 4)
    // Quem desistiu esperou só o tempo do disjuntor, não o do serviço.
    for (const r of run.reqs.filter((x) => x.reason === 'breaker-timeout')) expect(r.t1 - r.t0).toBeLessThan(RESILIENCE.stall)
    // Aberto, recusa na hora: bem mais rápido que uma espera.
    for (const r of run.reqs.filter((x) => x.reason === 'breaker-open')) expect(r.t1 - r.t0).toBeLessThan(RESILIENCE.wait + 800)
    // Depois de fechar, as gravações voltam a passar.
    const after = run.reqs.filter((r) => r.kind === 'write' && r.t0 > event('reset'))
    expect(after.length).toBeGreaterThan(3)
    expect(after.every((r) => r.ok)).toBe(true)
  })

  it('os quadros marcam o serviço lento e o disjuntor aberto', () => {
    const run = simulate(guarded, sheet(TRAFFIC, STALL))
    const frame = (seconds: number, id: string) => Math.round((seconds * 1000) / run.frames.dt) * run.frames.n + at(guarded, id)
    expect(run.frames.up[frame(3, 'partner-1')]).toBe(1)
    expect(run.frames.up[frame(9, 'partner-1')]).toBe(3)
    expect(run.frames.aux[frame(3, 'breaker-1')]).toBe(0)
    // Uma gravação por segundo: a terceira falha seguida vem uns 4 s depois de o serviço travar.
    expect(run.frames.aux[frame(11, 'breaker-1')]).toBe(1)
    expect(run.frames.aux[frame(18, 'breaker-1')]).toBe(0)
  })

  it('com o aplicativo tentando de novo, o servidor sem o fio do serviço devolve um erro que ele não repete', () => {
    // Lotação e lentidão passam, e vale insistir. Não ter como chamar o serviço não passa.
    const retry = { answer: 3, tries: 3, pause: 1, patience: 20 }
    for (const how of ['now', 'wait'] as const) {
      const drawn = { ...unlinked, nodes: unlinked.nodes.map((n) => (n.kind === 'client' ? { ...n, retry: how } : n)) }
      const run = simulate(drawn, { ...sheet(TRAFFIC), retry })
      const writes = run.reqs.filter((r) => r.kind === 'write')
      expect(writes.length).toBeGreaterThan(5)
      expect(writes.every((r) => r.reason === 'no-partner' && r.tries === 1), how).toBe(true)
      expect(run.stats[at(drawn, 'client-1')].again ?? 0, how).toBe(0)
    }
  })

  it('disjuntor que não está ligado em serviço nenhum não deixa gravar', () => {
    const loose = design([node('client'), node('lb'), ...servers, node('db'), node('breaker'), node('partner')], [...base, ...servers.map((s): [string, string] => [s.id, 'breaker-1'])])
    const run = simulate(loose, sheet(TRAFFIC))
    expect(share(run, 'write')).toBe(0)
    expect(run.reqs.find((r) => r.kind === 'write')?.reason).toBe('no-partner')
  })
})

describe('as folhas que já estão no ar', () => {
  /**
   * A versão de cada folha publicada. Quando ela muda, a galeria daquela folha recomeça
   * pra todo mundo: acrescentar peça ou recurso novo ao motor não pode mexer nisto. Se a
   * mudança for de propósito (rebalancear uma folha), troque o número aqui.
   */
  const LIVE = {
    'no-ar': '35894c5b',
    'maquina-maior': '87213c7c',
    'saiu-no-jornal': '1dbe18fc',
    'pane-as-seis': 'bf6f5f80',
    cardapio: 'e3c764e8',
    'nota-fiscal': '3fb7367e',
    'foto-de-pao': 'f95e282c',
    'banco-tropecou': 'ea742076',
    'robo-na-porta': '17145953',
    'parceiro-travou': '2fc8fc87',
    // Passou de 9ª pra 11ª prancha: a ordem não entra na versão (PUBLISHED_AS).
    'dia-das-maes': 'bb68263f',
    'encurtador-1': 'e708fe07',
    'encurtador-2': '5fb72036',
    'encurtador-3': '42a28858',
  }

  it('não mudam de versão', () => {
    const now = levelVersions()
    for (const [id, version] of Object.entries(LIVE)) expect(now[id], id).toBe(version)
  })
})
