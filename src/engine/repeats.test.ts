import { describe, expect, it } from 'vitest'
import { levelById } from '../game/levels.ts'
import { fingerprint } from '../game/score.ts'
import { restore, setChoice } from './design.ts'
import { runTest, tooOld, tooSlow } from './evaluate.ts'
import { CHOICES, choiceIn } from './pieces.ts'
import { simulate } from './simulate.ts'
import type { Design, Level, MachineId, PieceNode, Refill, ReqRec, Requirement, Retry, RetryRules, ScenarioEvent, SimRun, Stream } from './types.ts'

/**
 * As duas repetições do modo avançado. O aplicativo que fica sem resposta e manda o pedido de
 * novo, e a cópia do cache que vence e faz todo mundo ir buscar a mesma coisa no banco. Nas
 * duas, o jogador escolhe quem repete.
 */

/** Usuários → servidor → banco, com um cache do lado do servidor se houver `refill`. */
function chain({ server = 'C8', db = 'C2', retry, refill }: { server?: MachineId; db?: MachineId; retry?: Retry; refill?: Refill } = {}): Design {
  const at = { tag: '', x: 0, y: 0 }
  const nodes: PieceNode[] = [
    { ...at, id: 'client-1', kind: 'client', fixed: true, ...(retry ? { retry } : {}) },
    { ...at, id: 'server-1', kind: 'server', machine: server },
    { ...at, id: 'db-1', kind: 'db', machine: db },
    ...(refill ? [{ ...at, id: 'cache-1', kind: 'cache' as const, refill }] : []),
  ]
  const wires = [['client-1', 'server-1'], ['server-1', 'db-1'], ...(refill ? [['server-1', 'cache-1']] : [])]
  return { nodes, wires: wires.map(([from, to]) => ({ id: `${from}>${to}`, from, to })) }
}
const [CLIENT, SERVER, DB, CACHE] = [0, 1, 2, 3]

const RULES: RetryRules = { answer: 2, tries: 3, pause: 1, patience: 20 }
/** O banco fica 20 vezes mais lento por 4 s: nenhuma consulta que chega nele volta nos 2 s que o aplicativo espera. */
const SLOW: ScenarioEvent[] = [{ at: 5, type: 'slow', target: { id: 'db-1' }, recoverAfter: 4, factor: 20 }]

function sheet(own: Partial<Level>): Level {
  return {
    id: 'teste',
    number: 1,
    seed: 5,
    duration: 16,
    drain: 12,
    traffic: { 'client-1': [{ kind: 'read', rate: [[0, 4]] }] },
    events: [],
    phases: [],
    requirements: [],
    inventory: { server: 1, cache: 1, db: 1 },
    packets: { read: { mb: 2, mem: 50 } },
    preset: { nodes: [chain().nodes[0]], wires: [] },
    ...own,
  }
}

/** Quando cada tentativa de um pedido saiu dos usuários. */
const departures = (run: SimRun, req: ReqRec): number[] => run.hops.filter((h) => h.req === req.id && h.shape === 'req' && h.dir === 1).map((h) => h.t0)
const lost = (run: SimRun): ReqRec[] => run.reqs.filter((r) => !r.ok)
const codes = (run: SimRun) => run.events.map((e) => e.code)

describe('o aplicativo que manda de novo', () => {
  const level = sheet({ retry: RULES, events: SLOW })
  const run = (retry: Retry, own: Partial<Level> = {}, machines: { server?: MachineId; db?: MachineId } = {}) => simulate(chain({ retry, ...machines }), { ...level, ...own })

  it('com o banco no ritmo normal, tanto faz a escolha: ninguém precisa repetir', () => {
    const calm = (retry: Retry) => run(retry, { events: [] })
    for (const retry of CHOICES.retry.options) {
      expect(calm(retry), retry).toEqual(calm('now'))
      expect(calm(retry).reqs.every((r) => r.ok && r.tries === 1), retry).toBe(true)
    }
  })

  it('na hora: a tentativa seguinte sai no instante em que a anterior estoura', () => {
    const now = run('now')
    const insisted = now.reqs.find((r) => r.tries === 3)!
    const [first, second, third] = departures(now, insisted)
    expect([second - first, third - second]).toEqual([2000, 2000])
  })

  it('com pausa: cada espera é o dobro da anterior', () => {
    const wait = run('wait')
    const insisted = wait.reqs.find((r) => r.tries === 3)!
    const [first, second, third] = departures(wait, insisted)
    // 2 s sem resposta mais 1 s de pausa, depois 2 s mais 2 s.
    expect([second - first, third - second]).toEqual([3000, 4000])
  })

  it('sem insistir: uma tentativa só, e quem pegou o banco lento fica sem resposta', () => {
    const never = run('never')
    expect(never.reqs.every((r) => r.tries === 1)).toBe(true)
    expect(never.stats[CLIENT].again).toBeUndefined()
    expect(lost(never).length).toBeGreaterThan(5)
    for (const r of lost(never)) expect([r.reason, r.t1 - r.t0]).toEqual(['no-answer', 2000])
  })

  it('a tentativa largada continua ocupando as peças até o fim', () => {
    const now = run('now')
    const [client, server, db] = now.stats
    // Tudo o que saiu dos usuários chegou no servidor e no banco, repetido ou não.
    expect(client.again).toBeGreaterThan(20)
    expect(server.received).toBe(now.reqs.length + client.again!)
    expect(db.received).toBe(server.received)
    expect([server.again, db.again]).toEqual([client.again, client.again])
    expect(db.done).toBeGreaterThan(now.reqs.length)
    // A animação desenha as repetidas de outro jeito, e sabe até quando alguém espera cada uma.
    const again = now.hops.filter((h) => h.again && h.shape === 'req' && h.dir === 1)
    expect(again.length).toBe(client.again)
    for (const hop of again) expect(hop.until).toBe(hop.t0 + 2000)
  })

  it('a resposta de uma tentativa largada não serve mais: vale a da que ainda está sendo esperada', () => {
    // Uma lentidão curta, num banco com folga: a primeira tentativa estoura, e uma das seguintes chega a tempo.
    const now = run('now', { events: [{ ...SLOW[0], recoverAfter: 1, factor: 9 }] }, { db: 'C4' })
    const saved = now.reqs.filter((r) => r.ok && r.tries! > 1)
    expect(saved.length).toBeGreaterThan(3)
    for (const r of saved) {
      const replies = now.hops.filter((h) => h.req === r.id && h.wire === 0 && h.dir === -1).map((h) => h.t1)
      // A resposta da tentativa largada também volta pela internet, só que pra ninguém.
      expect(replies.length).toBe(r.tries)
      expect(replies).toContain(r.t1)
      expect(r.t1 - departures(now, r).at(-1)!).toBeLessThanOrEqual(2000)
    }
  })

  it('insistir na hora enche o banco de repetição, e ele demora a se recuperar; com pausa, sai limpo', () => {
    const [now, wait] = [run('now', {}, { db: 'C4' }), run('wait', {}, { db: 'C4' })]
    expect(codes(now)).toEqual(expect.arrayContaining(['slow', 'resend', 'flood', 'fast']))
    // Com pausa também há repetição, mas ela não é o problema: a narração não acusa.
    expect(codes(wait)).toContain('resend')
    expect(codes(wait)).not.toContain('flood')
    expect(lost(now).length).toBeGreaterThan(lost(wait).length + 10)
    // O banco volta aos 9 s. Quem chega bem depois disso já não tinha por que falhar.
    const after = (r: SimRun) => lost(r).filter((x) => x.t0 > 11_000).length
    expect(after(now)).toBeGreaterThan(5)
    expect(after(wait)).toBe(0)
  })

  it('o usuário tem um limite: passou dele, desiste no meio de qualquer tentativa', () => {
    const short = run('now', { retry: { ...RULES, tries: 9, patience: 5 } })
    const gone = lost(short).filter((r) => r.reason === 'timeout')
    expect(gone.length).toBeGreaterThan(0)
    for (const r of gone) expect(r.t1 - r.t0).toBe(5000)
  })

  it('a pausa entre as tentativas não é culpa dos usuários: a espera longa foi no banco', () => {
    // Pausa bem mais longa que a espera: na soma do tempo, os usuários ficam na frente.
    const slow = run('wait', { retry: { ...RULES, pause: 6 } })
    expect(lost(slow).length).toBeGreaterThan(0)
    for (const r of slow.reqs.filter((x) => x.tries! > 1)) expect(r.held).toBe(DB)
  })

  it('o erro também faz ele tentar de novo, mas a narração só fala de quem ficou sem resposta', () => {
    // Sem banco ligado, o servidor devolve erro na hora.
    const cut = chain({ retry: 'now' })
    const alone = simulate({ ...cut, wires: cut.wires.slice(0, 1) }, level)
    expect(alone.reqs.every((r) => r.tries === 3 && r.reason === 'no-db')).toBe(true)
    expect(codes(alone)).not.toContain('resend')
  })

  it('quem cansa no meio da pausa, depois de uma recusa, foi vítima da recusa', () => {
    // O banco enche de memória e recusa na hora. A pausa seguinte passa do que o usuário espera.
    const full = run('wait', { packets: { read: { mb: 2, mem: 700 } }, retry: { ...RULES, pause: 5, patience: 4 } })
    const refused = lost(full).filter((r) => r.reason === 'memory')
    expect(refused.length).toBeGreaterThan(0)
    for (const r of refused) expect([r.at, r.t1 - r.t0]).toEqual([DB, 4000])
  })
})

describe('o banco lento', () => {
  const level = sheet({ events: SLOW, packets: { read: { mb: 2, mem: 50 } } })

  it('demora `factor` vezes mais, só enquanto dura', () => {
    const run = simulate(chain({ db: 'C8' }), level)
    const time = (from: number, to: number) => Math.max(...run.reqs.filter((r) => r.ok && r.t0 > from && r.t0 < to).map((r) => r.t1 - r.t0))
    // Ida e volta pela internet e pela rede de dentro, 0,2 s no servidor e 0,25 s no banco.
    expect(time(0, 3500)).toBe(1450)
    expect(lost(run).length).toBeGreaterThan(0)
    expect(time(12_000, 16_000)).toBe(1450)
  })

  it('aparece na narração, com o quanto, e nos quadros da animação', () => {
    const run = simulate(chain(), level)
    expect(run.events.find((e) => e.code === 'slow')).toMatchObject({ t: 5000, node: DB, factor: 20 })
    expect(run.events.find((e) => e.code === 'fast')).toMatchObject({ t: 9000, node: DB })
    const up = (seconds: number) => run.frames.up[Math.round((seconds * 1000) / run.frames.dt) * run.frames.n + DB]
    expect([up(4), up(7), up(10)]).toEqual([1, 3, 1])
  })
})

describe('a cópia que vence', () => {
  /** Uma tela só, que todo mundo olha. Montar leva 1 s de núcleo do banco, e a cópia vale 3 s. */
  const reads: Stream = { kind: 'read', rate: [[0, 8]], keys: { count: 1, skew: 0 } }
  const level = sheet({ traffic: { 'client-1': [reads] }, packets: { read: { mb: 1, mem: 100, scan: 8 } }, expires: 3 })
  const run = (refill: Refill, own: Partial<Level> = {}) => simulate(chain({ refill, db: 'C8' }), { ...level, ...own })
  /** Quantas buscas da mesma tela o banco chegou a fazer ao mesmo tempo. */
  const together = (r: SimRun) => {
    const trips = r.hops.filter((h) => h.wire === 1)
    const steps = trips.map((h): [number, number] => (h.dir === 1 ? [h.t1, 1] : [h.t0, -1])).sort((a, b) => a[0] - b[0] || a[1] - b[1])
    let now = 0
    return Math.max(...steps.map(([, step]) => (now += step)))
  }

  it('sem prazo na prancha, a cópia vale pra sempre e a escolha não existe', () => {
    const forever = CHOICES.refill.options.map((refill) => run(refill, { expires: undefined }))
    for (const r of forever) expect(r).toEqual(forever[0])
    expect(forever[0].stats[DB].same).toBeUndefined()
    expect(codes(forever[0])).not.toContain('refill')
  })

  it('todos buscam: cada cópia vencida manda vários atrás da mesma tela', () => {
    const all = run('all')
    expect(together(all)).toBeGreaterThan(5)
    expect(all.stats[DB].same).toBeGreaterThan(all.stats[DB].received / 2)
    expect(all.reqs.some((r) => r.old)).toBe(false)
    expect(all.events.find((e) => e.code === 'refill')).toMatchObject({ node: CACHE, how: 'all' })
  })

  it('um busca e os outros esperam: o banco monta uma vez só, e quem espera ocupa a memória do servidor', () => {
    const [one, all, stale] = [run('one'), run('all'), run('stale')]
    expect(together(one)).toBe(1)
    expect(one.stats[DB].same).toBeUndefined()
    expect(one.reqs.every((r) => r.ok && !r.old)).toBe(true)
    // Uma busca a cada 3 s de validade, mais o tempo de montar.
    expect(one.stats[DB].received).toBeLessThan(6)
    expect(one.stats[DB].received * 5).toBeLessThan(all.stats[DB].received)
    expect(one.stats[CACHE].peakQueue).toBeGreaterThan(5)
    // Depois da primeira cópia, que todo mundo espera do mesmo jeito.
    const memory = (r: SimRun) => Math.max(...r.frames.mem.filter((_, i) => i % r.frames.n === SERVER && i / r.frames.n > 40))
    expect(memory(one)).toBeGreaterThan(memory(stale) * 1.5)
  })

  it('um busca e os outros recebem a antiga: ninguém espera, e a cópia vencida fica marcada', () => {
    const stale = run('stale')
    expect(together(stale)).toBe(1)
    const old = stale.reqs.filter((r) => r.old)
    expect(old.length).toBeGreaterThan(5)
    expect(stale.stats[CACHE].old).toBe(old.length)
    // Ida e volta pela internet, 0,1 s no servidor e a ida ao cache: o banco nem entra na conta.
    for (const r of old) expect(r.t1 - r.t0).toBeLessThan(1000)
    // A primeira cópia ninguém tem: quem chega antes dela espera, em vez de receber nada.
    expect(stale.reqs.filter((r) => r.t0 < 1000).every((r) => r.ok && !r.old)).toBe(true)
    // A resposta volta marcada até os usuários, pra animação desenhar diferente.
    expect(new Set(stale.hops.filter((h) => h.old && h.wire === 0 && h.dir === -1).map((h) => h.req))).toEqual(new Set(old.map((r) => r.id)))
  })

  it('quem foi buscar caiu no caminho: o próximo da espera vai no lugar dele', () => {
    const base = chain({ refill: 'one', db: 'C8' })
    const lb: PieceNode = { id: 'lb-1', kind: 'lb', tag: '', x: 0, y: 0 }
    const twin: PieceNode = { ...base.nodes[SERVER], id: 'server-2' }
    const link = (from: string, to: string) => ({ id: `${from}>${to}`, from, to })
    const design: Design = {
      nodes: [...base.nodes, lb, twin],
      wires: [link('client-1', 'lb-1'), ...['server-1', 'server-2'].flatMap((s) => [link('lb-1', s), link(s, 'db-1'), link(s, 'cache-1')])],
    }
    // Cai uma vez e não volta, em cada momento da primeira busca: do aviso do cache até a tela chegar.
    let caught = 0
    for (let at = 500; at <= 2500; at += 50) {
      const res = simulate(design, { ...level, events: [{ at: at / 1000, type: 'crash', target: { id: 'server-1' } }] })
      caught += res.stats[SERVER].lost
      for (const r of res.reqs.filter((x) => x.t0 > at + 1500)) expect(r.ok, `cai aos ${at} ms, pedido de ${r.t0} ms`).toBe(true)
    }
    expect(caught).toBeGreaterThan(20)
  })
})

describe('o laudo das repetições', () => {
  const fresh = (min: number): Requirement => ({ type: 'fresh', min })
  const screens = sheet({
    traffic: { 'client-1': [{ kind: 'read', rate: [[0, 8]], keys: { count: 1, skew: 0 } }] },
    packets: { read: { mb: 1, mem: 100, scan: 8 } },
    expires: 3,
  })
  const insist = sheet({ retry: RULES, events: SLOW })
  const causesOf = (design: Design, level: Level) => runTest(design, level).verdict.causes

  it('telas em dia: conta as respostas, e a cópia vencida só vira causa quando reprova', () => {
    const run = (min: number) => runTest(chain({ refill: 'stale', db: 'C8' }), { ...screens, requirements: [fresh(min)] })
    const old = run(1).reqs.filter((r) => r.old).length
    const { verdict } = run(1)
    expect(verdict.checks[0]).toMatchObject({ value: 1 - old / verdict.ok, pass: false })
    expect(verdict.causes).toEqual([{ reason: 'old', node: CACHE, count: old, job: false }])
    expect([tooOld(verdict), tooSlow(verdict)]).toEqual(['none', null])
    expect(run(0.5).verdict).toMatchObject({ passed: true, causes: [] })
    // O medidor ao vivo termina no valor do laudo.
    expect(verdict.checks[0].series.at(-1)).toBeCloseTo(verdict.checks[0].value, 5)
  })

  it('sem nenhuma resposta, não há o que dizer das telas em dia: não passa', () => {
    const { verdict } = runTest({ ...chain({ refill: 'stale' }), wires: [] }, { ...screens, requirements: [fresh(0.1)] })
    expect(verdict.checks[0]).toMatchObject({ value: NaN, pass: false })
  })

  it('diz quanto se esperou, e em quantas tentativas', () => {
    const given = (retry: Retry) => causesOf(chain({ retry }), insist).find((c) => c.reason === 'no-answer')
    expect(given('now')).toMatchObject({ node: DB, after: 2000, tries: 3 })
    expect(given('never')).toMatchObject({ node: DB, after: 2000, tries: 1 })
  })

  it('aponta a repetição onde ela é boa parte do que chega, e só enquanto há o que mudar', () => {
    const waste = (retry: Retry) => causesOf(chain({ retry }), insist).find((c) => c.node === DB)?.waste
    const run = simulate(chain({ retry: 'now' }), insist)
    expect(waste('now')).toEqual({ kind: 'again', count: run.stats[DB].again, of: run.stats[DB].received })
    // Com pausa, o que ainda se repete faz parte: é o que salva quem chegou na hora ruim.
    expect(waste('wait')).toBeUndefined()
    expect(waste('never')).toBeUndefined()
  })

  it('avisa quando a peça não daria conta nem sem a repetição', () => {
    // 4 consultas de 0,25 s por segundo: um núcleo cheio. Com 6 por segundo, nem sem repetir cabe.
    const busy = { ...insist, traffic: { 'client-1': [{ kind: 'read', rate: [[0, 6]] }] } } satisfies Level
    const waste = (level: Level, db: MachineId) => causesOf(chain({ retry: 'now', db }), level).find((c) => c.node === DB)?.waste
    expect(waste(busy, 'G1')).toMatchObject({ kind: 'again', short: true })
    expect(waste(busy, 'C2')).not.toHaveProperty('short')
  })

  it('a mesma busca feita várias vezes também é repetição, com cache ou sem', () => {
    const limit: Requirement[] = [{ type: 'success', min: 1 }, { type: 'p95', max: 1500 }]
    for (const design of [chain({ refill: 'all' }), chain()]) {
      const main = causesOf(design, { ...screens, requirements: limit }).find((c) => c.node === DB)
      expect(main?.waste?.kind).toBe('same')
      expect(main!.waste!.count).toBeGreaterThan(main!.waste!.of / 2)
    }
  })
})

describe('as duas escolhas no desenho', () => {
  const [results, score] = [levelById('resultado'), levelById('placar')]
  const other = levelById('embarque')
  const users = results.preset.nodes[0].id
  const cached: Design = { ...score.preset, nodes: [...score.preset.nodes, { id: 'cache-1', kind: 'cache', tag: '', x: 700, y: 60 }] }
  const find = (design: Design, id: string) => design.nodes.find((n) => n.id === id)

  it('cada prancha abre só a escolha dela, na peça dela', () => {
    expect([choiceIn(results, 'client'), choiceIn(results, 'lb'), choiceIn(results, 'cache')]).toEqual(['retry', 'balance', undefined])
    expect([choiceIn(score, 'client'), choiceIn(score, 'lb'), choiceIn(score, 'cache')]).toEqual([undefined, 'balance', 'refill'])
  })

  it('a primeira opção é a de toda peça nova, e não fica escrita', () => {
    const wait = setChoice(results.preset, users, 'retry', 'wait')
    expect(find(wait, users)?.retry).toBe('wait')
    expect(find(setChoice(wait, users, 'retry', 'now'), users)).not.toHaveProperty('retry')
    expect(setChoice(results.preset, users, 'retry', 'now')).toBe(results.preset)
    const one = setChoice(cached, 'cache-1', 'refill', 'one')
    expect(find(one, 'cache-1')?.refill).toBe('one')
    // A escolha de uma peça não vale em outra.
    expect(setChoice(cached, 'cache-1', 'retry', 'wait')).toBe(cached)
    expect(setChoice(cached, users, 'refill', 'one')).toBe(cached)
  })

  it('o desenho guardado mantém a escolha, e recusa a que não existe ou a prancha não abre', () => {
    const wait = setChoice(results.preset, users, 'retry', 'wait')
    const one = setChoice(cached, 'cache-1', 'refill', 'one')
    expect(find(restore(wait, results), users)?.retry).toBe('wait')
    expect(find(restore(one, score), 'cache-1')?.refill).toBe('one')
    const forged = { ...wait, nodes: wait.nodes.map((n) => ({ ...n, retry: 'sempre' })) }
    expect(restore(forged, results)).toEqual(results.preset)
    expect(restore(wait, other)).toEqual(other.preset)
    expect(restore(one, other)).toEqual(other.preset)
  })

  it('duas soluções que só mudam na escolha são soluções diferentes', () => {
    const prints = CHOICES.retry.options.map((retry) => fingerprint(setChoice(results.preset, users, 'retry', retry)))
    expect(new Set(prints).size).toBe(3)
    const refills = CHOICES.refill.options.map((refill) => fingerprint(setChoice(cached, 'cache-1', 'refill', refill)))
    expect(new Set(refills).size).toBe(3)
  })
})
