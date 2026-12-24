import { describe, expect, it } from 'vitest'
import { resolveWire } from '../engine/design.ts'
import { runTest } from '../engine/evaluate.ts'
import type { Design, Level, SimResult } from '../engine/types.ts'
import { SHEETS, levelById } from './levels.ts'
import { Draft, capstone, feed, notifier, shortener, skeleton, solve, store, videoSite } from './solutions.ts'
import type { CapstoneOptions, FeedOptions, StoreOptions } from './solutions.ts'

/**
 * Estes testes são a garantia de que o jogo é justo: toda prancha reprova como vem,
 * tem uma saída dentro das peças e do orçamento, e os atalhos reprovam pelo motivo certo.
 */

const USERS = 'client-1'

function attempt(id: string, build: (d: Draft) => void): { res: SimResult; design: Design; level: Level } {
  const level = levelById(id)
  const draft = new Draft(level)
  build(draft)
  return { res: runTest(draft.design, level), design: draft.design, level }
}

function success(res: SimResult): number {
  return res.verdict.ok / res.verdict.total
}

/** Motivo de falha mais frequente e a peça onde aconteceu, como "overload@server A". */
function topCause(res: SimResult, design: Design): string {
  const c = res.verdict.causes[0]
  if (!c) return 'nenhum'
  const { kind, tag } = design.nodes[c.node]
  return `${c.reason}@${tag ? `${kind} ${tag}` : kind}`
}

describe('toda prancha e toda etapa de entrevista', () => {
  for (const level of SHEETS) {
    describe(`${level.number}. ${level.id}`, () => {
      it('reprova do jeito que vem', () => {
        expect(runTest(level.preset, level).verdict.passed).toBe(false)
      })

      it('tem uma solução que passa com as peças e o orçamento disponíveis', () => {
        const design = solve(level)
        const res = runTest(design, level)
        expect(res.verdict.checks.filter((c) => !c.pass).map((c) => c.req.type)).toEqual([])
        expect(res.verdict.passed).toBe(true)
      })

      it('só liga peças que podem se ligar', () => {
        const design = solve(level)
        for (const wire of design.wires) {
          const rest = { nodes: design.nodes, wires: design.wires.filter((x) => x.id !== wire.id) }
          const verdict = resolveWire(rest, wire.from, wire.to)
          expect(verdict.ok).toBe(true)
          if (verdict.ok) expect([verdict.from, verdict.to]).toEqual([wire.from, wire.to])
        }
      })

      it('a solução não depende de sorte no tráfego', () => {
        const design = solve(level)
        for (let seed = 1; seed <= 12; seed++) {
          expect(runTest(design, { ...level, seed }).verdict.passed, `semente ${seed}`).toBe(true)
        }
      })
    })
  }
})

/** Só o que falhou no laudo, como "success" ou "budget". */
function failed(res: SimResult): string[] {
  return res.verdict.checks.filter((c) => !c.pass).map((c) => c.req.type)
}

describe('atalhos reprovam pelo motivo certo', () => {
  it('1: servidor sem banco não tem de onde ler', () => {
    const { res, design } = attempt('no-ar', (d) => d.wire(USERS, d.add('server', 500, 310)))
    expect(success(res)).toBe(0)
    expect(topCause(res, design)).toBe('no-db@server A')
  })

  it('2: a máquina maior resolve; a maior de todas também, mas não cabe no orçamento', () => {
    expect(failed(attempt('maquina-maior', (d) => d.resize('server-1', 2)).res)).toEqual([])
    expect(failed(attempt('maquina-maior', (d) => d.resize('server-1', 4)).res)).toEqual(['budget'])
  })

  it('2: as duas escalas passam, e nesse tamanho a vertical sai mais barata', () => {
    const vertical = attempt('maquina-maior', (d) => d.resize('server-1', 2)).res
    const horizontal = attempt('maquina-maior', (d) => {
      d.design = { nodes: d.design.nodes, wires: d.design.wires.filter((w) => w.from !== USERS) }
      const lb = d.add('lb', 260, 300)
      d.add('server', 480, 140)
      d.wire(USERS, lb)
      for (const s of d.ids('server')) d.wire(lb, s).wire(s, 'db-1')
    }).res
    expect([vertical.verdict.passed, horizontal.verdict.passed]).toEqual([true, true])
    expect(vertical.verdict.cost).toBeLessThan(horizontal.verdict.cost)
  })

  it('2: aumentar o banco não adianta: o gargalo é o servidor', () => {
    const { res, design } = attempt('maquina-maior', (d) => d.resize('db-1', 2))
    expect(res.verdict.passed).toBe(false)
    expect(topCause(res, design)).toBe('overload@server A')
  })

  it('3: nem o maior servidor dá conta sozinho: o banco vira o gargalo', () => {
    const { res, design } = attempt('saiu-no-jornal', (d) => d.resize('server-1', 4))
    expect(failed(res)).toEqual(['success'])
    expect(topCause(res, design)).toBe('overload@db')
  })

  it('3: tudo na vertical aguenta, mas estoura o orçamento', () => {
    const { res } = attempt('saiu-no-jornal', (d) => d.resize('server-1', 4).resize('db-1', 2))
    expect(failed(res)).toEqual(['budget'])
  })

  it('3: com os servidores na horizontal, o gargalo passa pro banco', () => {
    const { res, design } = attempt('saiu-no-jornal', (d) => {
      const lb = d.add('lb', 260, 300)
      for (const y of [60, 180, 420]) d.add('server', 480, y)
      d.wire(USERS, lb)
      for (const s of d.ids('server')) d.wire(lb, s).wire(s, 'db-1')
    })
    expect(failed(res)).toEqual(['success'])
    expect(topCause(res, design)).toBe('overload@db')
  })

  it('3: servidores médios em vez de pequenos custam mais pela mesma capacidade', () => {
    const { res } = attempt('saiu-no-jornal', (d) => {
      const lb = d.add('lb', 260, 300)
      d.add('server', 480, 60)
      d.wire(USERS, lb)
      for (const s of d.ids('server')) d.wire(lb, s).wire(s, 'db-1').resize(s, 2)
      d.resize('db-1', 2)
    })
    expect(failed(res)).toEqual(['budget'])
  })

  it('3: balanceador com só dois servidores não dá conta do pico', () => {
    const { res, design } = attempt('saiu-no-jornal', (d) => {
      const lb = d.add('lb', 270, 310)
      d.add('server', 500, 190)
      d.wire(USERS, lb)
      for (const s of d.ids('server')) d.wire(lb, s).wire(s, 'db-1')
    })
    expect(res.verdict.passed).toBe(false)
    expect(topCause(res, design)).toMatch(/^overload@server /)
  })

  it('3: servidor novo sem banco responde erro', () => {
    const { res, design } = attempt('saiu-no-jornal', (d) => {
      const lb = d.add('lb', 270, 310)
      d.add('server', 500, 190)
      d.add('server', 500, 430)
      d.wire(USERS, lb)
      for (const s of d.ids('server')) d.wire(lb, s)
    })
    expect(res.verdict.passed).toBe(false)
    expect(topCause(res, design)).toMatch(/^no-db@server /)
  })

  it('4: do jeito que vem, a máquina grande é a que cai, e a pequena que sobra não dá conta', () => {
    const level = levelById('pane-as-seis')
    const res = runTest(level.preset, level)
    expect(failed(res)).toEqual(['success'])
    const crash = res.events.find((e) => e.code === 'crash')
    expect(crash && 'node' in crash && level.preset.nodes[crash.node].id).toBe('server-1')
    expect(topCause(res, level.preset)).toBe('overload@server B')
  })

  it('4: pôr mais um servidor sem diminuir o grande aguenta a queda, mas não cabe no orçamento', () => {
    const { res } = attempt('pane-as-seis', (d) => {
      const s = d.add('server', 480, 500)
      d.wire('lb-1', s).wire(s, 'db-1')
    })
    expect(failed(res)).toEqual(['budget'])
  })

  it('4: dois servidores médios também aguentam, e também não cabem', () => {
    expect(failed(attempt('pane-as-seis', (d) => d.resize('server-2', 2)).res)).toEqual(['budget'])
  })

  it('4: só diminuir o grande deixa dois pequenos, e cair um derruba o que sobrou', () => {
    expect(failed(attempt('pane-as-seis', (d) => d.resize('server-1', 1)).res)).toEqual(['success'])
  })

  // As pranchas 5, 6 e 7 começam só com os usuários: cada atalho abaixo é um sistema
  // inteiro montado sem a peça da vez, ou com ela posta pela metade.

  it('5: sem cache o gargalo é o banco, e mais servidores não resolvem', () => {
    // Com três, quem lota primeiro são os próprios servidores, presos esperando o banco.
    expect(failed(attempt('cardapio', (d) => void skeleton(d, 3)).res)).toContain('success')
    for (const servers of [4, 5]) {
      const { res, design } = attempt('cardapio', (d) => void skeleton(d, servers))
      expect(failed(res), `${servers} servidores`).toContain('success')
      expect(topCause(res, design), `${servers} servidores`).toBe('overload@db')
    }
  })

  it('5: sem cache, só um banco maior aguenta, e ele não cabe no orçamento', () => {
    const { res } = attempt('cardapio', (d) => {
      skeleton(d, 4)
      d.resize('db-1', 2)
    })
    expect(failed(res)).toEqual(['budget'])
  })

  it('5: cache ligado em um servidor só não basta', () => {
    const { res } = attempt('cardapio', (d) => {
      const { servers } = skeleton(d, 3)
      d.wire(servers[0], d.add('cache', 760, 60))
    })
    expect(failed(res)).not.toContain('budget')
    expect(res.verdict.passed).toBe(false)
  })

  it('5: com cache, dois servidores ainda ficam devendo', () => {
    const { res } = attempt('cardapio', (d) => {
      const { servers } = skeleton(d, 2)
      const cache = d.add('cache', 700, 20)
      for (const s of servers) d.wire(s, cache)
    })
    expect(failed(res)).toEqual(['success'])
  })

  it('6: sem fila, mais servidores atendem os pedidos, mas o cardápio fica lento na rajada', () => {
    const { res } = attempt('nota-fiscal', (d) => void skeleton(d, 4))
    expect(failed(res)).toEqual(['p95'])
  })

  it('6: sem fila, dois servidores nem atendem os pedidos', () => {
    const { res } = attempt('nota-fiscal', (d) => void skeleton(d, 2))
    expect(failed(res)).toContain('success')
  })

  /** Dois servidores com a fila ligada, e tantos workers, ligados ou não no banco. */
  const withQueue = (workers: number, toDb = true) =>
    attempt('nota-fiscal', (d) => {
      const { servers, db } = skeleton(d, 2)
      const q = d.add('queue', 740, 480)
      for (const s of servers) d.wire(s, q)
      for (let i = 0; i < workers; i++) {
        const wk = d.add('worker', 960, 360 + i * 80)
        d.wire(q, wk)
        if (toDb) d.wire(wk, db)
      }
    })

  it('6: um worker só não termina as notas a tempo', () => {
    const { res, design } = withQueue(1)
    expect(success(res)).toBe(1)
    expect(res.verdict.passed).toBe(false)
    expect(res.verdict.causes[0].job).toBe(true)
    expect(topCause(res, design)).toMatch(/^job-stuck@/)
  })

  it('6: três workers terminam as notas, mas não cabem no orçamento', () => {
    expect(failed(withQueue(3).res)).toEqual(['budget'])
  })

  it('6: worker sem banco não consegue gravar o resultado', () => {
    const { res, design } = withQueue(2, false)
    expect(res.verdict.passed).toBe(false)
    expect(topCause(res, design)).toMatch(/^worker-no-db@worker /)
  })

  it('6: fila sem worker só acumula', () => {
    const { res, design } = withQueue(0)
    expect(topCause(res, design)).toBe('job-stuck@queue')
  })

  it('6: com a fila, um servidor médio sozinho dispensa o balanceador, e sai mais barato', () => {
    const { res } = attempt('nota-fiscal', (d) => {
      const server = d.add('server', 480, 300)
      const db = d.add('db', 920, 300)
      const q = d.add('queue', 700, 480)
      d.resize(server, 2)
      d.wire(USERS, server).wire(server, db).wire(server, q)
      for (const y of [400, 500]) {
        const wk = d.add('worker', 920, y)
        d.wire(q, wk).wire(wk, db)
      }
    })
    expect(res.verdict.passed).toBe(true)
    expect(res.verdict.cost).toBe(610)
  })

  it('7: sem CDN, mais um servidor dá conta das fotos, mas não cabe no orçamento', () => {
    const { res } = attempt('foto-de-pao', (d) => void skeleton(d, 3))
    expect(failed(res)).toEqual(['budget'])
  })

  it('7: o cache cabe no orçamento, mas não serve foto: os servidores continuam lotados', () => {
    const { res, design } = attempt('foto-de-pao', (d) => {
      const { servers } = skeleton(d, 2)
      const cache = d.add('cache', 700, 60)
      for (const s of servers) d.wire(s, cache)
    })
    expect(failed(res)).toEqual(['success'])
    expect(topCause(res, design)).toMatch(/^overload@server /)
  })

  it('7: CDN e cache juntos deixam um servidor pequeno dar conta sozinho, e é o mais barato', () => {
    const { res } = attempt('foto-de-pao', (d) => {
      const cdn = d.add('cdn', 40, 140)
      const server = d.add('server', 480, 300)
      const db = d.add('db', 920, 300)
      const cache = d.add('cache', 700, 60)
      d.wire(USERS, cdn).wire(cdn, server).wire(server, db).wire(server, cache)
    })
    expect(res.verdict.passed).toBe(true)
    expect(res.verdict.cost).toBe(410)
  })

  it('7: CDN sem origem não tem de onde buscar', () => {
    const { res, design } = attempt('foto-de-pao', (d) => d.wire(USERS, d.add('cdn', 190, 160)))
    expect(success(res)).toBe(0)
    expect(topCause(res, design)).toBe('cdn-no-origin@cdn')
  })

  /** O sistema da prancha 8, com cada parte podendo faltar. */
  function bank(d: Draft, o: { servers?: number; cache?: boolean; replica?: boolean; replicates?: boolean; stranger?: number } = {}): void {
    const { servers, db } = skeleton(d, o.servers ?? 3)
    if (o.cache !== false) {
      const cache = d.add('cache', 700, 20)
      for (const s of servers) d.wire(s, cache)
    }
    if (o.replica === false) return
    const replica = d.add('replica', 920, 460)
    if (o.replicates !== false) d.wire(db, replica)
    servers.forEach((s, i) => i !== o.stranger && d.wire(s, replica))
  }

  it('8: sem réplica, a queda do banco derruba o site', () => {
    const { res, design } = attempt('banco-tropecou', (d) => bank(d, { replica: false }))
    expect(failed(res)).toEqual(['success'])
    expect(topCause(res, design)).toMatch(/^db-down@server/)
  })

  it('8: réplica sem replicação não tem os dados: o banco precisa estar ligado nela', () => {
    const { res, design } = attempt('banco-tropecou', (d) => bank(d, { replicates: false }))
    expect(failed(res)).toEqual(['success'])
    expect(topCause(res, design)).toBe('replica-empty@replica')
  })

  it('8: servidor que só conhece o principal fica sem banco depois da queda', () => {
    const { res, design } = attempt('banco-tropecou', (d) => bank(d, { stranger: 2 }))
    expect(failed(res)).toEqual(['success'])
    expect(topCause(res, design)).toBe('db-down@server C')
  })

  it('8: sem cache, os bancos não aguentam o pico', () => {
    const { res } = attempt('banco-tropecou', (d) => bank(d, { cache: false }))
    expect(failed(res)).toEqual(['success'])
  })

  it('8: dois servidores não aguentam o pico', () => {
    const { res } = attempt('banco-tropecou', (d) => bank(d, { servers: 2 }))
    expect(failed(res)).toEqual(['success'])
  })

  it('8: a máquina grande no lugar do balanceador não cabe no orçamento', () => {
    const { res } = attempt('banco-tropecou', (d) => {
      const server = d.add('server', 480, 300)
      const db = d.add('db', 920, 300)
      const cache = d.add('cache', 700, 20)
      const replica = d.add('replica', 920, 460)
      d.resize(server, 4)
      d.wire(USERS, server).wire(server, db).wire(server, cache).wire(server, replica).wire(db, replica)
    })
    expect(failed(res)).toContain('budget')
  })

  describe('11: cada peça do projeto completo faz falta', () => {
    const cases: [string, CapstoneOptions, string[]][] = [
      ['sem CDN', { cdn: false }, []],
      ['sem cache', { cache: false }, []],
      ['sem fila', { queue: false }, []],
      ['sem servidor de folga', { servers: 3 }, []],
      ['com um worker só', { workers: 1 }, []],
      // Máquina maior no lugar de uma peça que falta também não serve.
      ['sem fila, com um servidor médio', { queue: false }, ['server-1']],
      ['sem fila, com outro servidor médio', { queue: false }, ['server-2']],
      ['sem servidor de folga, com um servidor médio', { servers: 3 }, ['server-1']],
    ]
    for (const [name, options, bigger] of cases) {
      it(name, () => {
        const { res } = attempt('dia-das-maes', (d) => {
          capstone(d, options)
          for (const id of bigger) d.resize(id, 2)
        })
        expect(res.verdict.passed).toBe(false)
      })
    }
  })
})

describe('as peças do fim do sênior', () => {
  /** O sistema do pico da prancha 9: balanceador, servidores, cache e banco. O limitador entra na frente, fica solto ou não vem. */
  function lunch(d: Draft, o: { limiter?: 'front' | 'loose' | false; servers?: number; cache?: boolean } = {}): { lb: string; servers: string[]; db: string } {
    const built = skeleton(d, o.servers ?? 3)
    if (o.cache !== false) {
      const cache = d.add('cache', 700, 20)
      for (const s of built.servers) d.wire(s, cache)
    }
    if (o.limiter === false) return built
    const limiter = d.add('limiter', 140, 460)
    if (o.limiter !== 'loose') d.wire(USERS, limiter).wire(limiter, built.lb)
    return built
  }

  it('9: sem limitador, o robô ocupa os servidores e os clientes ficam sem resposta', () => {
    const { res, design } = attempt('robo-na-porta', (d) => void lunch(d, { limiter: false }))
    expect(failed(res)).toEqual(['success'])
    expect(topCause(res, design)).toMatch(/^overload@server/)
  })

  it('9: o robô não é cliente: os pedidos dele ficam fora da conta', () => {
    const { res } = attempt('robo-na-porta', (d) => void lunch(d))
    expect(res.verdict.passed).toBe(true)
    expect(res.verdict.total).toBe(res.reqs.filter((r) => !r.bot).length)
    expect(res.reqs.filter((r) => r.bot && r.reason === 'limited').length).toBeGreaterThan(150)
  })

  it('9: limitador solto na folha não corta nada', () => {
    const { res } = attempt('robo-na-porta', (d) => void lunch(d, { limiter: 'loose' }))
    expect(failed(res)).toEqual(['success'])
  })

  it('9: com o limitador, o pico dos clientes ainda pede o sistema inteiro', () => {
    expect(failed(attempt('robo-na-porta', (d) => void lunch(d, { servers: 2 })).res)).toEqual(['success'])
    expect(failed(attempt('robo-na-porta', (d) => void lunch(d, { cache: false })).res)).toEqual(['success'])
  })

  it('9: crescer pra aguentar o robô não cabe no orçamento', () => {
    const { res } = attempt('robo-na-porta', (d) => {
      const { db } = lunch(d, { limiter: false, servers: 4 })
      d.resize(db, 2)
    })
    expect(failed(res)).toContain('budget')
  })

  /** O sistema da prancha 10. Os servidores chamam o parceiro pelo disjuntor, direto, ou não chamam. */
  function shop(d: Draft, o: { pay?: 'breaker' | 'direct' | 'both' | false; servers?: number } = {}): string[] {
    const { servers } = skeleton(d, o.servers ?? 4)
    const cache = d.add('cache', 700, 20)
    for (const s of servers) d.wire(s, cache)
    const pay = o.pay ?? 'breaker'
    if (pay === 'breaker' || pay === 'both') {
      const breaker = d.add('breaker', 700, 220)
      d.wire(breaker, 'partner-1')
      if (pay === 'breaker') for (const s of servers) d.wire(s, breaker)
    }
    if (pay === 'direct' || pay === 'both') for (const s of servers) d.wire(s, 'partner-1')
    return servers
  }

  it('10: sem disjuntor, o parceiro lento prende as vagas e as consultas caem junto', () => {
    const { res, design } = attempt('parceiro-travou', (d) => void shop(d, { pay: 'direct' }))
    expect(failed(res)).toEqual(['success'])
    const reads = res.reqs.filter((r) => r.kind === 'read')
    expect(reads.filter((r) => r.ok).length / reads.length).toBeLessThan(0.97)
    expect(res.verdict.causes.map((c) => `${c.reason}@${design.nodes[c.node].kind}`)).toContain('timeout@partner')
  })

  it('10: com o disjuntor, as consultas passam todas e as compras voltam depois', () => {
    const level = levelById('parceiro-travou')
    const res = runTest(solve(level), level)
    const share = (kind: 'read' | 'write') => {
      const mine = res.reqs.filter((r) => r.kind === kind)
      return mine.filter((r) => r.ok).length / mine.length
    }
    expect(share('read')).toBeGreaterThanOrEqual(0.99)
    expect(share('write')).toBeGreaterThan(0.6)
    expect(share('write')).toBeLessThan(0.9)
    expect(res.events.map((e) => e.code)).toEqual(expect.arrayContaining(['slow', 'tripped', 'fast', 'reset']))
  })

  it('10: disjuntor ligado só no parceiro, com os servidores chamando direto, não protege nada', () => {
    const { res } = attempt('parceiro-travou', (d) => void shop(d, { pay: 'both' }))
    expect(failed(res)).toEqual(['success'])
  })

  it('10: deixar o parceiro de fora não é saída: sem ele não há compra', () => {
    const { res } = attempt('parceiro-travou', (d) => void shop(d, { pay: false }))
    expect(failed(res)).toEqual(['success'])
    expect(res.reqs.filter((r) => r.kind === 'write').every((r) => !r.ok)).toBe(true)
  })

  it('10: com o disjuntor, três servidores não aguentam o pico', () => {
    const { res } = attempt('parceiro-travou', (d) => void shop(d, { servers: 3 }))
    expect(failed(res)).toEqual(['success'])
  })

  it('10: a máquina grande no lugar do disjuntor não cabe no orçamento', () => {
    const { res } = attempt('parceiro-travou', (d) => {
      const server = d.add('server', 480, 300)
      const db = d.add('db', 920, 300)
      const cache = d.add('cache', 700, 20)
      d.resize(server, 4)
      d.wire(USERS, server).wire(server, db).wire(server, cache).wire(server, 'partner-1')
    })
    expect(failed(res)).toContain('budget')
  })
})

describe('entrevista: encurtador de links', () => {
  it('1: um servidor só não aguenta', () => {
    const { res, design } = attempt('encurtador-1', (d) => {
      const s = d.add('server', 480, 300)
      d.wire(USERS, s).wire(s, d.add('db', 920, 300))
    })
    expect(failed(res)).toEqual(['success'])
    expect(topCause(res, design)).toBe('overload@server A')
  })

  it('2: sem cache, o link viral lota os servidores, e mais máquina não cabe no orçamento', () => {
    expect(failed(attempt('encurtador-2', (d) => shortener(d, 1)).res)).toEqual(['success'])
    expect(failed(attempt('encurtador-2', (d) => (shortener(d, 1, 5), d.resize('db-1', 2))).res)).toEqual(['budget'])
  })

  it('2: o cache não dispensa servidores: com dois, lota', () => {
    expect(failed(attempt('encurtador-2', (d) => shortener(d, 2, 2)).res)).toEqual(['success'])
  })

  it('3: sem réplica, só o cache responde, e as gravações param', () => {
    const { res } = attempt('encurtador-3', (d) => shortener(d, 2))
    expect(failed(res)).toEqual(['success', 'success'])
  })

  it('3: réplica que não recebe cópia do banco não tem os dados', () => {
    const { res, design } = attempt('encurtador-3', (d) => {
      shortener(d, 2)
      const r = d.add('replica', 920, 440)
      for (const s of d.ids('server')) d.wire(s, r)
    })
    expect(res.verdict.passed).toBe(false)
    expect(topCause(res, design)).toBe('replica-empty@replica')
  })

  it('as etapas dividem o desenho: a resposta de uma etapa é o começo da próxima', () => {
    const one = solve(levelById('encurtador-1'))
    const two = solve(levelById('encurtador-2'))
    for (const node of one.nodes) expect(two.nodes.map((n) => n.id)).toContain(node.id)
  })
})

describe('entrevista: notificações', () => {
  it('1: sem fila, mandar o aviso prende o servidor e a consulta espera', () => {
    expect(failed(attempt('notificacoes-1', (d) => notifier(d, 1, { servers: 3, queue: false })).res)).toEqual(['p95'])
    expect(failed(attempt('notificacoes-1', (d) => notifier(d, 1, { servers: 4, queue: false })).res)).toContain('budget')
  })

  it('1: com fila, um worker só não dá conta dos avisos', () => {
    expect(failed(attempt('notificacoes-1', (d) => notifier(d, 1, { workers: 1 })).res)).toEqual(['jobs'])
  })

  it('2: o desenho da etapa 1 não esvazia a fila da campanha a tempo', () => {
    expect(failed(attempt('notificacoes-2', (d) => notifier(d, 1)).res)).toEqual(['jobs'])
    // Mais servidor não resolve: quem esvazia a fila é worker.
    expect(failed(attempt('notificacoes-2', (d) => notifier(d, 1, { servers: 3 })).res)).toEqual(['jobs'])
  })

  it('2: sem fila, nem seis servidores aguentam a campanha', () => {
    expect(attempt('notificacoes-2', (d) => notifier(d, 2, { servers: 6, queue: false })).res.verdict.passed).toBe(false)
  })

  it('3: os avisos do worker que caiu voltam pra fila, mas com três workers ela não esvazia', () => {
    const { res } = attempt('notificacoes-3', (d) => notifier(d, 2))
    expect(failed(res)).toEqual(['jobs'])
    // Nenhum pedido foi recusado: o que faltou foi tempo.
    expect(res.reqs.every((r) => r.ok)).toBe(true)
  })

  it('3: sem fila, a queda do worker nem importa, mas a campanha não passa', () => {
    expect(attempt('notificacoes-3', (d) => notifier(d, 3, { servers: 6, queue: false })).res.verdict.passed).toBe(false)
  })

  it('as etapas dividem o desenho: a resposta de uma etapa é o começo da próxima', () => {
    const steps = ['notificacoes-1', 'notificacoes-2', 'notificacoes-3'].map((id) => solve(levelById(id)))
    for (let i = 1; i < steps.length; i++) for (const node of steps[i - 1].nodes) expect(steps[i].nodes.map((n) => n.id)).toContain(node.id)
  })
})

describe('entrevista: upload de vídeo', () => {
  it('1: sem CDN, assistir ocupa os servidores, e mais servidor não cabe no orçamento', () => {
    expect(failed(attempt('video-1', (d) => videoSite(d, 1, { cdn: false })).res)).toContain('success')
    expect(failed(attempt('video-1', (d) => videoSite(d, 1, { cdn: false, servers: 3 })).res)).toEqual(['budget'])
  })

  it('1: sem fila, a onda de envios trava os servidores', () => {
    expect(failed(attempt('video-1', (d) => videoSite(d, 1, { queue: false, servers: 3 })).res)).toEqual(['success'])
  })

  it('1: um worker só não esvazia a onda a tempo', () => {
    expect(failed(attempt('video-1', (d) => videoSite(d, 1, { workers: 1 })).res)).toEqual(['jobs'])
  })

  it('2: sem cache, a página do vídeo viral lota os servidores, e mais um servidor estoura o orçamento', () => {
    expect(failed(attempt('video-2', (d) => videoSite(d, 1)).res)).toEqual(['success'])
    expect(failed(attempt('video-2', (d) => videoSite(d, 1, { servers: 3 })).res)).toEqual(['budget'])
  })

  it('3: com dois servidores, perder um é perder metade', () => {
    const { res, design } = attempt('video-3', (d) => videoSite(d, 2))
    expect(failed(res)).toEqual(['success'])
    expect(topCause(res, design)).toMatch(/^overload@server/)
  })

  it('3: três servidores já seguram a queda; a referência usa quatro pra não depender de sorte', () => {
    expect(attempt('video-3', (d) => videoSite(d, 3, { servers: 3 })).res.verdict.passed).toBe(true)
    expect(solve(levelById('video-3')).nodes.filter((n) => n.kind === 'server')).toHaveLength(4)
  })

  it('as etapas dividem o desenho: a resposta de uma etapa é o começo da próxima', () => {
    const steps = ['video-1', 'video-2', 'video-3'].map((id) => solve(levelById(id)))
    for (let i = 1; i < steps.length; i++) for (const node of steps[i - 1].nodes) expect(steps[i].nodes.map((n) => n.id)).toContain(node.id)
  })
})

describe('entrevista: loja em promoção', () => {
  it('1: sem CDN, as fotos ocupam os servidores, e mais um servidor não cabe no orçamento', () => {
    expect(failed(attempt('loja-1', (d) => store(d, 1, { cdn: false })).res)).toEqual(['success'])
    expect(failed(attempt('loja-1', (d) => store(d, 1, { cdn: false, servers: 4 })).res)).toEqual(['budget'])
  })

  it('1: dois servidores não dão conta do dia cheio', () => {
    expect(failed(attempt('loja-1', (d) => store(d, 1, { servers: 2 })).res)).toEqual(['success'])
  })

  it('2: o desenho da etapa 1 não aguenta a promoção', () => {
    expect(failed(attempt('loja-2', (d) => store(d, 1)).res)).toEqual(expect.arrayContaining(['success']))
  })

  it('2: sem cache, sem fila, sem CDN ou com um servidor a menos, reprova, e não é questão de sorte', () => {
    const level = levelById('loja-2')
    const without: [string, StoreOptions][] = [['cache', { cache: false }], ['fila', { queue: false }], ['CDN', { cdn: false }], ['quinto servidor', { servers: 4 }]]
    for (const [what, o] of without) {
      const draft = new Draft(level)
      store(draft, 2, o)
      for (let seed = 1; seed <= 12; seed++) expect(runTest(draft.design, { ...level, seed }).verdict.passed, `sem ${what}, semente ${seed}`).toBe(false)
      expect(runTest(draft.design, level).verdict.passed, `sem ${what}`).toBe(false)
    }
  })

  it('2: trocar o cache por mais um servidor não cabe no orçamento', () => {
    expect(failed(attempt('loja-2', (d) => store(d, 2, { cache: false, servers: 6 })).res)).toContain('budget')
  })

  it('2: um worker só não emite o lote de notas a tempo', () => {
    expect(failed(attempt('loja-2', (d) => store(d, 2, { workers: 1 })).res)).toEqual(['jobs'])
  })

  it('2: a réplica ainda não entra: é a novidade da última etapa, quando as buscas crescem', () => {
    expect(solve(levelById('loja-2')).nodes.some((n) => n.kind === 'replica')).toBe(false)
    expect(solve(levelById('loja-3')).nodes.some((n) => n.kind === 'replica')).toBe(true)
  })

  it('da etapa 2 pra 3 entram cinco peças e três tipos novos', () => {
    const [before, after] = ['loja-2', 'loja-3'].map((id) => solve(levelById(id)).nodes)
    expect(after.length - before.length).toBe(5)
    const kinds = (nodes: typeof before) => new Set(nodes.map((n) => n.kind))
    expect([...kinds(after)].filter((k) => !kinds(before).has(k)).sort()).toEqual(['breaker', 'limiter', 'replica'])
  })

  it('3: o desenho da promoção, sem as duas defesas, reprova com o robô e o parceiro lento', () => {
    expect(attempt('loja-3', (d) => store(d, 2)).res.verdict.passed).toBe(false)
  })

  it('3: sem limitador, as buscas do robô lotam os servidores', () => {
    const { res, design } = attempt('loja-3', (d) => store(d, 3, { limiter: false }))
    expect(res.verdict.passed).toBe(false)
    expect(topCause(res, design)).toMatch(/^overload@server/)
  })

  it('3: sem disjuntor, as compras presas no parceiro tiram a vaga das consultas', () => {
    const { res } = attempt('loja-3', (d) => store(d, 3, { breaker: false }))
    expect(failed(res)).toContain('success')
    expect(res.verdict.checks[0].pass).toBe(false)
  })

  it('3: a última etapa usa os doze tipos de peça, e sem qualquer um deles reprova', () => {
    const design = solve(levelById('loja-3'))
    expect(new Set(design.nodes.map((n) => n.kind)).size).toBe(12)
    const without: [string, StoreOptions][] = [
      ['CDN', { cdn: false }],
      ['limitador', { limiter: false }],
      ['disjuntor', { breaker: false }],
      ['cache', { cache: false }],
      ['réplica', { replica: false }],
      ['fila', { queue: false }],
      ['sexto servidor', { servers: 5 }],
      ['terceiro worker', { workers: 2 }],
    ]
    for (const [what, o] of without) expect(attempt('loja-3', (d) => store(d, 3, o)).res.verdict.passed, `sem ${what}`).toBe(false)
  })

  it('3: tirar uma peça não é questão de sorte: reprova em qualquer semente', () => {
    const level = levelById('loja-3')
    const without: StoreOptions[] = [{ cdn: false }, { limiter: false }, { breaker: false }, { cache: false }, { replica: false }, { queue: false }, { servers: 5 }]
    for (const o of without) {
      const draft = new Draft(level)
      store(draft, 3, o)
      for (let seed = 1; seed <= 12; seed++) expect(runTest(draft.design, { ...level, seed }).verdict.passed, `${JSON.stringify(o)} na semente ${seed}`).toBe(false)
    }
  })

  it('3: um servidor sem o fio do parceiro não dispensa o disjuntor: toda compra tem que passar pelo parceiro', () => {
    // Sem o fio, o servidor não fica preso esperando o pagamento e sobra pras consultas. Mas a
    // compra que cai nele se perde: é isso que o requisito não deixa passar, seja qual for o servidor.
    for (let n = 1; n <= 6; n++) {
      const { res, design } = attempt('loja-3', (d) => {
        store(d, 3, { breaker: false })
        d.unwire(`server-${n}`, 'partner-1')
      })
      expect(failed(res), `servidor ${n}`).toContain('partner')
      expect(res.verdict.causes[0].reason).toBe('no-partner')
      expect(design.nodes[res.verdict.causes[0].node].id).toBe(`server-${n}`)
    }
  })

  it('1: o mesmo vale desde a primeira etapa', () => {
    const { res } = attempt('loja-1', (d) => {
      store(d, 1)
      d.unwire('server-3', 'partner-1')
    })
    expect(failed(res)).toContain('partner')
  })

  it('2 e 3: um servidor fora da fila não poupa um worker: a nota que ele mesmo emite demora a responder', () => {
    // Um worker a menos que a referência de cada etapa, e um servidor emitindo as notas dele.
    for (const [id, step, servers] of [['loja-2', 2, 5], ['loja-3', 3, 6]] as const) {
      for (let n = 1; n <= servers; n++) {
        const { res } = attempt(id, (d) => {
          store(d, step, { workers: step - 1 })
          d.unwire(`server-${n}`, 'queue-1')
        })
        expect(failed(res), `${id}, servidor ${n}`).toContain('p95')
      }
    }
  })

  it('2 e 3: a nota fiscal responde rápido com a fila: a referência fica longe do limite em qualquer semente', () => {
    for (const id of ['loja-2', 'loja-3']) {
      const level = levelById(id)
      const design = solve(level)
      for (let seed = 1; seed <= 12; seed++) {
        const time = runTest(design, { ...level, seed }).verdict.checks.find((c) => c.req.type === 'p95')!
        expect(time.value, `${id}, semente ${seed}`).toBeLessThan(3300)
      }
    }
  })

  it('as etapas dividem o desenho: a resposta de uma etapa é o começo da próxima', () => {
    const steps = ['loja-1', 'loja-2', 'loja-3'].map((id) => solve(levelById(id)))
    for (let i = 1; i < steps.length; i++) for (const node of steps[i - 1].nodes) expect(steps[i].nodes.map((n) => n.id)).toContain(node.id)
  })
})

describe('entrevista: feed de rede social', () => {
  /** A fração das leituras que o cache respondeu sem ir ao banco. */
  const hitRate = (res: SimResult, design: Design): number => {
    const { hits, misses } = res.stats[design.nodes.findIndex((n) => n.kind === 'cache')]
    return hits / (hits + misses)
  }

  /** Reprova na semente da prancha e em outras doze: não é questão de sorte. */
  const neverPasses = (id: string, step: number, without: [string, FeedOptions][]) => {
    const level = levelById(id)
    for (const [what, o] of without) {
      const draft = new Draft(level)
      feed(draft, step, o)
      expect(runTest(draft.design, level).verdict.passed, what).toBe(false)
      for (let seed = 1; seed <= 12; seed++) expect(runTest(draft.design, { ...level, seed }).verdict.passed, `${what}, semente ${seed}`).toBe(false)
    }
  }

  it('1: sem réplica o banco não dá conta das leituras, com ou sem um servidor a mais', () => {
    expect(failed(attempt('feed-1', (d) => feed(d, 1, { replicas: 0 })).res)).toEqual(['success'])
    neverPasses('feed-1', 1, [['sem réplica', { replicas: 0 }], ['sem réplica, com quatro servidores', { replicas: 0, servers: 4 }], ['com dois servidores', { servers: 2 }]])
  })

  it('1: o cache não entra no lugar da réplica: cada pessoa lê a própria linha do tempo, e ele quase não acerta', () => {
    const { res, design } = attempt('feed-1', (d) => feed(d, 1, { replicas: 0, cache: true }))
    expect(failed(res)).toEqual(['success'])
    expect(hitRate(res, design)).toBeLessThan(0.15)
    // Nem gastando no cache e em mais um servidor o que a réplica custaria.
    expect(failed(attempt('feed-1', (d) => feed(d, 1, { replicas: 0, cache: true, servers: 4 })).res)).toEqual(['success'])
  })

  it('1: o orçamento deixa passar por um quarto servidor, mas o ouro é com três', () => {
    const { res } = attempt('feed-1', (d) => feed(d, 1, { servers: 4 }))
    expect(res.verdict.passed).toBe(true)
    expect(failed(attempt('feed-1', (d) => feed(d, 1, { servers: 5 })).res)).toEqual(['budget'])
  })

  it('2: o desenho da etapa 1 não aguenta a postagem famosa', () => {
    expect(failed(attempt('feed-2', (d) => feed(d, 1)).res)).toEqual(expect.arrayContaining(['success', 'p95']))
  })

  it('2: sem cache, sem fila, sem réplica, com um servidor a menos ou um worker só, reprova, e não é questão de sorte', () => {
    neverPasses('feed-2', 2, [['sem cache', { cache: false }], ['sem fila', { queue: false }], ['sem réplica', { replicas: 0 }], ['quatro servidores', { servers: 4 }], ['um worker', { workers: 1 }]])
    expect(failed(attempt('feed-2', (d) => feed(d, 2, { workers: 1 })).res)).toEqual(['jobs'])
  })

  it('2: agora o cache ajuda: a postagem famosa é a mesma pra todo mundo', () => {
    const { res, design } = attempt('feed-2', (d) => feed(d, 2))
    expect(hitRate(res, design)).toBeGreaterThan(0.2)
  })

  it('2: trocar o cache por uma segunda réplica, ou por mais um servidor, não cabe no orçamento', () => {
    expect(failed(attempt('feed-2', (d) => feed(d, 2, { cache: false, replicas: 2 })).res)).toEqual(['budget'])
    expect(failed(attempt('feed-2', (d) => feed(d, 2, { cache: false, servers: 6 })).res)).toContain('budget')
  })

  it('3: o desenho da etapa 2 reprova quando o banco cai: a réplica que assume lota, e a entrega para', () => {
    const { res, design } = attempt('feed-3', (d) => feed(d, 2))
    expect(failed(res)).toEqual(['success', 'success', 'jobs'])
    // A maior perda é dos servidores com as vagas presas esperando a réplica; logo depois vem a dela mesma.
    const [first, ...rest] = res.verdict.causes
    expect(topCause(res, design)).toMatch(/^overload@server/)
    expect(design.nodes[first.behind!].kind).toBe('replica')
    expect(rest.some((c) => c.reason === 'overload' && design.nodes[c.node].kind === 'replica')).toBe(true)
  })

  it('3: sem qualquer peça, ou sem o fio dos workers pras réplicas, reprova, e não é questão de sorte', () => {
    neverPasses('feed-3', 3, [
      ['sem cache', { cache: false }],
      ['sem fila', { queue: false }],
      ['uma réplica só', { replicas: 1 }],
      ['cinco servidores', { servers: 5 }],
      ['dois workers', { workers: 2 }],
      ['workers sem fio pras réplicas', { backup: false }],
    ])
  })

  it('3: sem a segunda réplica, a que assume o lugar do banco fica sozinha com as leituras', () => {
    const { res, design } = attempt('feed-3', (d) => feed(d, 3, { replicas: 1 }))
    expect(failed(res)).toContain('success')
    expect(topCause(res, design)).toBe('overload@replica')
  })

  it('3: cada worker precisa do fio pra réplica, e o laudo aponta o worker antes de tudo', () => {
    for (let n = 1; n <= 3; n++) {
      const { res, design } = attempt('feed-3', (d) => {
        feed(d, 3)
        d.unwire(`worker-${n}`, 'replica-1').unwire(`worker-${n}`, 'replica-2')
      })
      expect(failed(res), `worker ${n}`).toEqual(['jobs'])
      const [first] = res.verdict.causes
      expect([first.reason, first.job, design.nodes[first.node].id], `worker ${n}`).toEqual(['db-down', true, `worker-${n}`])
    }
  })

  it('3: quem assume é a primeira réplica que o banco copia: ligado só na outra, o worker não grava', () => {
    for (let n = 1; n <= 3; n++) {
      const { res } = attempt('feed-3', (d) => {
        feed(d, 3)
        d.unwire(`worker-${n}`, 'replica-1')
      })
      expect(failed(res), `worker ${n}`).toEqual(['jobs'])
    }
    // O fio pra segunda réplica não faz falta: ela só divide as leituras.
    const { res } = attempt('feed-3', (d) => {
      feed(d, 3)
      for (let n = 1; n <= 3; n++) d.unwire(`worker-${n}`, 'replica-2')
    })
    expect(res.verdict.passed).toBe(true)
  })

  it('3: todo servidor precisa da segunda réplica: sem ela, as leituras dele pesam na que assumiu', () => {
    for (let n = 1; n <= 6; n++) {
      const { res } = attempt('feed-3', (d) => {
        feed(d, 3)
        d.unwire(`server-${n}`, 'replica-2')
      })
      expect(failed(res), `servidor ${n}`).toEqual(['success'])
    }
  })

  it('2 e 3: um servidor fora da fila não poupa um worker: a entrega que ele mesmo faz demora a responder', () => {
    for (const [id, step, servers] of [['feed-2', 2, 5], ['feed-3', 3, 6]] as const) {
      for (let n = 1; n <= servers; n++) {
        const { res } = attempt(id, (d) => {
          feed(d, step, { workers: step - 1 })
          d.unwire(`server-${n}`, 'queue-1')
        })
        expect(failed(res), `${id}, servidor ${n}`).toContain('p95')
      }
    }
  })

  it('2 e 3: com a fila a entrega responde rápido: a referência fica longe do limite em qualquer semente', () => {
    for (const id of ['feed-2', 'feed-3']) {
      const level = levelById(id)
      const design = solve(level)
      for (let seed = 1; seed <= 12; seed++) {
        const time = runTest(design, { ...level, seed }).verdict.checks.find((c) => c.req.type === 'p95')!
        expect(time.value, `${id}, semente ${seed}`).toBeLessThan(3300)
      }
    }
  })

  it('da etapa 2 pra 3 entram três peças, e os workers passam a conhecer as réplicas', () => {
    const [before, after] = ['feed-2', 'feed-3'].map((id) => solve(levelById(id)))
    expect(after.nodes.length - before.nodes.length).toBe(3)
    const count = (d: Design, kind: string) => d.nodes.filter((n) => n.kind === kind).length
    expect(['server', 'replica', 'worker'].map((kind) => count(after, kind) - count(before, kind))).toEqual([1, 1, 1])
    const backups = (d: Design) => d.wires.filter((w) => w.from.startsWith('worker-') && w.to.startsWith('replica-')).length
    expect([backups(before), backups(after)]).toEqual([0, 6])
  })

  it('as etapas dividem o desenho: a resposta de uma etapa é o começo da próxima', () => {
    const steps = ['feed-1', 'feed-2', 'feed-3'].map((id) => solve(levelById(id)))
    for (let i = 1; i < steps.length; i++) for (const node of steps[i - 1].nodes) expect(steps[i].nodes.map((n) => n.id)).toContain(node.id)
  })
})

describe('o que o ensaio narra', () => {
  it('4: conta a queda e o momento em que o balanceador percebe', () => {
    const level = levelById('pane-as-seis')
    const res = runTest(solve(level), level)
    const crash = res.events.find((e) => e.code === 'crash')
    const detected = res.events.find((e) => e.code === 'detected')
    expect(crash?.t).toBe(10_000)
    expect(detected?.t).toBe(11_000)
  })

  it('5: avisa quando o cache esquenta', () => {
    const level = levelById('cardapio')
    const res = runTest(solve(level), level)
    expect(res.events.some((e) => e.code === 'cache-warm')).toBe(true)
  })

  it('6: mostra a fila enchendo e depois zerando', () => {
    const level = levelById('nota-fiscal')
    const res = runTest(solve(level), level)
    const codes = res.events.map((e) => e.code)
    expect(codes.indexOf('backlog')).toBeGreaterThan(-1)
    expect(codes.indexOf('drained')).toBeGreaterThan(codes.indexOf('backlog'))
  })

  it('8: a réplica assume depois da queda do principal', () => {
    const level = levelById('banco-tropecou')
    const res = runTest(solve(level), level)
    expect(res.events.find((e) => e.code === 'promoted')?.t).toBe(16_500)
  })
})
