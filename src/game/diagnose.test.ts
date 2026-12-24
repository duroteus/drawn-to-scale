import { describe, expect, it } from 'vitest'
import { grouped, runTest, unhelpful } from '../engine/evaluate.ts'
import type { Cause, Design, Load } from '../engine/types.ts'
import { pt } from '../i18n/pt.ts'
import { SHEETS, levelById } from './levels.ts'
import { scopeOf } from './scope.ts'
import { Draft, feed, skeleton, solve, store } from './solutions.ts'

/**
 * O laudo por causa, nas pranchas de verdade: quando um servidor lota porque o banco está
 * cheio, o laudo aponta o banco, e o conselho escolhe a saída pelo que mais chegava nele.
 * Cada caso aqui é uma montagem em que o conselho antigo mandava comprar a peça errada.
 */

const USERS = 'client-1'

function attempt(id: string, build: (d: Draft) => void) {
  const level = levelById(id)
  const draft = new Draft(level)
  build(draft)
  const design: Design = draft.design
  const res = runTest(design, level)
  const { causes } = res.verdict
  const kindOf = (c: Cause) => design.nodes[c.node].kind
  return {
    causes,
    /** As linhas do laudo: causas iguais em peças iguais, juntas. */
    lines: grouped(causes, design).map((g) => ({ ...g, pieces: g.members.map((c) => design.nodes[c.node].id) })),
    /** As peças que não ajudaram, como "limiter-1:no-cut". */
    useless: unhelpful(res, design, level).map((u) => `${design.nodes[u.node].id}:${u.why}`),
    /** As causas em servidor, que é quem o laudo antigo acusava. */
    servers: causes.filter((c) => kindOf(c) === 'server'),
    db: design.nodes.findIndex((n) => n.kind === 'db'),
    fix: (c: Cause) => pt.advise(c, design, scopeOf(level, design)).fix,
  }
}

/** O tipo de pedido que mais chegava na peça de trás. */
const most = (c: Cause): Load | undefined => c.load?.parts[0].kind

describe('laudo por causa: o servidor que lota esperando o banco', () => {
  it('feed 1 sem réplica: o banco está cheio de leitura nova, e a saída é a réplica', () => {
    const { servers, db, fix } = attempt('feed-1', (d) => feed(d, 1, { replicas: 0 }))
    expect(servers.length).toBeGreaterThan(0)
    for (const c of servers) {
      expect(c.behind).toBe(db)
      expect(most(c)).toBe('unique')
      expect(fix(c)).toContain('uma réplica divide as leituras com o banco principal')
      // Cada pessoa lê a própria linha do tempo: cache não acerta, e mais servidor só enche mais o banco.
      expect(fix(c)).not.toMatch(/um cache|mais servidores/)
    }
  })

  it('robô na porta sem limitador: o que enche o banco é o robô, e a saída é o limitador', () => {
    const { causes, servers, db, fix } = attempt('robo-na-porta', (d) => skeleton(d, 4))
    const held = servers.filter((c) => c.behind === db)
    expect(held.length).toBeGreaterThan(0)
    // O banco também recusa por conta própria, e o conselho dele é o mesmo.
    for (const c of [...held, ...causes.filter((c) => c.node === db)]) {
      expect(most(c)).toBe('bot')
      expect(fix(c)).toContain('um limitador corta o excesso de pedidos de um mesmo endereço')
      expect(fix(c)).not.toContain('máquina maior')
    }
  })

  it('robô na porta com limitador e sem cache: sobra a leitura repetida, e a saída é o cache', () => {
    const { servers, db, fix } = attempt('robo-na-porta', (d) => {
      const { lb } = skeleton(d, 3)
      const limiter = d.add('limiter', 140, 460)
      d.wire(USERS, limiter).wire(limiter, lb)
    })
    const held = servers.filter((c) => c.behind === db)
    expect(held.length).toBeGreaterThan(0)
    for (const c of held) {
      expect(most(c)).toBe('repeat')
      expect(fix(c)).toContain('um cache guarda a resposta')
    }
  })

  it('parceiro travado sem disjuntor: as vagas ficam presas no parceiro, e a saída é o disjuntor', () => {
    const direct = (count: number) => (d: Draft) => {
      const { servers } = skeleton(d, count)
      const cache = d.add('cache', 700, 20)
      for (const s of servers) d.wire(s, cache).wire(s, 'partner-1')
    }
    const { causes, servers, fix } = attempt('parceiro-travou', direct(4))
    const partner = causes.find((c) => c.reason === 'timeout')!.node
    const held = servers.filter((c) => c.behind === partner)
    // A maior parte dos servidores só recusa enquanto o parceiro está lento.
    expect(held.length).toBeGreaterThanOrEqual(2)
    for (const c of held) {
      expect(c.load).toBeUndefined()
      expect(fix(c)).toContain('Um disjuntor entre o servidor e ele desiste cedo')
      expect(fix(c)).not.toContain('mais servidores')
    }
    // Com dois servidores eles já recusam antes de o parceiro travar: aí falta servidor mesmo.
    const refused = attempt('parceiro-travou', direct(2)).servers.filter((c) => c.reason === 'overload')
    expect(refused.length).toBe(2)
    for (const c of refused) expect(c.behind).toBeUndefined()
  })

  it('loja 2 com quatro servidores: o banco só enche em picos, e mais um servidor ainda é a saída', () => {
    // A referência tem cinco servidores e nenhuma réplica: acusar o banco aqui mandava comprar
    // uma réplica, que estoura o orçamento.
    const { servers, fix } = attempt('loja-2', (d) => store(d, 2, { servers: 4 }))
    expect(servers.length).toBeGreaterThan(0)
    for (const c of servers) expect(c.behind).toBeUndefined()
    expect(fix(servers[0])).toContain('mais servidores atrás de um balanceador')
    expect(fix(servers[0])).not.toContain('réplica')
  })
})

describe('laudo por causa: peças iguais numa linha só', () => {
  it('feed 1 sem réplica: os três servidores presos no banco viram uma linha, com a soma na frente', () => {
    const { lines, causes } = attempt('feed-1', (d) => feed(d, 1, { replicas: 0 }))
    expect(lines).toHaveLength(1)
    expect(lines[0].pieces.sort()).toEqual(['server-1', 'server-2', 'server-3'])
    expect(lines[0].total).toBe(causes.reduce((sum, c) => sum + c.count, 0))
    // Quem representa o grupo é a peça que perdeu mais.
    expect(lines[0].cause.count).toBe(Math.max(...causes.map((c) => c.count)))
  })

  it('causas diferentes continuam em linhas separadas: o servidor preso no banco não se junta com o que só lotou', () => {
    // Feed 3 com o desenho da etapa 2: quatro servidores presos esperando a réplica, um que só lotou.
    const { lines } = attempt('feed-3', (d) => feed(d, 2))
    const refused = lines.filter((g) => g.cause.reason === 'overload' && g.pieces[0].startsWith('server'))
    expect(refused.map((g) => [g.cause.behind !== undefined, g.pieces.length])).toEqual([
      [true, 4],
      [false, 1],
    ])
    // Juntos, os quatro perderam mais que a réplica sozinha: a linha deles vem primeiro.
    expect(lines[0]).toBe(refused[0])
  })
})

describe('laudo por causa: a peça que está na folha e não ajudou', () => {
  it('nenhuma referência tem peça sobrando', () => {
    for (const level of SHEETS) {
      const design = solve(level)
      expect(unhelpful(runTest(design, level), design, level), level.id).toEqual([])
    }
  })

  it('loja 2 com limitador: não há robô nessa etapa, e ele deixa passar tudo', () => {
    expect(attempt('loja-2', (d) => store(d, 2, { limiter: true })).useless).toEqual(['limiter-1:no-cut'])
  })

  it('loja 2 com disjuntor: o parceiro não trava nessa etapa, e ele não abre', () => {
    expect(attempt('loja-2', (d) => store(d, 2, { breaker: true })).useless).toEqual(['breaker-1:never-open'])
  })

  it('loja 2 com réplica: refeito sem ela, o ensaio atende o mesmo', () => {
    expect(attempt('loja-2', (d) => store(d, 2, { replica: true })).useless).toEqual(['replica-1:spare'])
  })

  it('feed 1 com cache: cada pessoa lê a própria linha do tempo, e ele quase não acerta', () => {
    expect(attempt('feed-1', (d) => feed(d, 1, { cache: true })).useless).toEqual(['cache-1:no-hit'])
  })

  it('feed 1: a réplica da referência faz falta, e uma segunda não', () => {
    expect(attempt('feed-1', (d) => feed(d, 1)).useless).toEqual([])
    expect(attempt('feed-1', (d) => feed(d, 1, { replicas: 2 })).useless).toEqual(['replica-2:spare'])
  })

  it('feed 3: numa prancha em que o banco cai, a réplica nunca é dada como sobra', () => {
    expect(attempt('feed-3', (d) => feed(d, 3)).useless).toEqual([])
  })
})
