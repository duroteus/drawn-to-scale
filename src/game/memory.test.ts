import { describe, expect, it } from 'vitest'
import { rootOf, runTest, unhelpful } from '../engine/evaluate.ts'
import { MACHINES, MACHINE_IDS } from '../engine/pieces.ts'
import type { Balance, Cause, Design, MachineId } from '../engine/types.ts'
import { en } from '../i18n/en.ts'
import { pt } from '../i18n/pt.ts'
import { ADVANCED, levelById } from './levels.ts'
import type { AdvancedLevel } from './levels.ts'
import { pointsOf } from './points.ts'
import { scopeOf } from './scope.ts'
import { scoreDesign } from './score.ts'
import { Draft, solve } from './solutions.ts'

/**
 * A prancha da memória, e o que o laudo diz quando a memória de uma máquina enche.
 *
 * A prancha promete que o gargalo é a memória e não o núcleo. E o laudo de memória cheia
 * dizia sempre as mesmas três saídas (mais memória, mais núcleos, mais servidores), mesmo
 * quando os núcleos estavam parados e os pedidos só esperavam o banco. Se um rebalanceio
 * desfizer qualquer uma das duas coisas, os testes daqui acusam.
 */

const sheet = (id: string): AdvancedLevel => ADVANCED.find((l) => l.id === id)!
const close = sheet('fechamento')

/** Balanceador, servidores nas máquinas dadas e o banco, com todos os fios. */
function farm(level: AdvancedLevel, servers: MachineId[], database: MachineId, balance: Balance = 'round'): Design {
  const d = new Draft(level)
  const lb = d.add('lb', 260, 300)
  const db = d.add('db', 920, 300)
  if (database !== 'G1') d.machine(db, database)
  if (balance !== 'round') d.balance(lb, balance)
  d.wire('client-1', lb)
  servers.forEach((machine, i) => {
    const s = d.add('server', 480, 40 + i * 130)
    if (machine !== 'G1') d.machine(s, machine)
    d.wire(lb, s).wire(s, db)
  })
  return d.design
}

function rehearse(level: AdvancedLevel, design: Design) {
  const run = runTest(design, level)
  const { verdict } = run
  const scope = scopeOf(level, design)
  const kindOf = (c: Cause) => design.nodes[c.node].kind
  return {
    run,
    verdict,
    passed: verdict.passed,
    failed: verdict.checks.filter((c) => !c.pass).map((c) => c.req.type),
    success: verdict.ok / verdict.total,
    points: pointsOf(level, verdict)?.total ?? 0,
    /** As causas de memória cheia numa peça deste tipo. */
    full: (kind: 'server' | 'db') => verdict.causes.filter((c) => c.reason === 'memory' && kindOf(c) === kind),
    db: design.nodes.findIndex((n) => n.kind === 'db'),
    says: (c: Cause) => ({
      line: pt.cause(c, design, pt.requests),
      why: pt.explain(c, design, scope),
      fix: pt.advise(c, design, scope).fix,
      root: rootOf(c, design),
    }),
    inEnglish: (c: Cause) => ({ line: en.cause(c, design, en.requests), why: en.explain(c, design, scope), fix: en.advise(c, design, scope).fix }),
  }
}

/** A prancha da memória com dois servidores iguais e o banco. */
const office = (server: MachineId, database: MachineId, n = 2) => rehearse(close, farm(close, Array<MachineId>(n).fill(server), database))

describe('fechamento do mês: a memória enche com os núcleos parados', () => {
  it('com 4 GB o servidor recusa, e o dobro de núcleos com a mesma memória dá exatamente no mesmo', () => {
    const [two, four] = [office('G2', 'G4'), office('C4', 'G4')]
    expect(two.failed).toEqual(['success'])
    expect(two.full('server').length).toBeGreaterThan(0)
    expect(four.verdict.ok).toBe(two.verdict.ok)
    expect(four.run.stats.map((s) => s.rejected)).toEqual(two.run.stats.map((s) => s.rejected))
  })

  it('os núcleos do servidor ficam quase parados: nem meio núcleo ocupado, em média, no pico', () => {
    const { run } = office('C4', 'G4')
    const { frames } = run
    const design = farm(close, ['C4', 'C4'], 'G4')
    const alive = design.nodes.findIndex((n, i) => n.kind === 'server' && run.stats[i].received > 0)
    let busy = 0
    for (let f = 100; f < 240; f++) busy += frames.busy[f * frames.n + alive]
    expect(busy / 140).toBeLessThan(0.5)
    expect(run.stats[alive].rejected).toBeGreaterThan(0)
  })

  it('subir na família de computação até os 8 GB atende todo mundo, mas não cabe no orçamento', () => {
    const big = office('C8', 'G4')
    expect(big.failed).toEqual(['budget'])
    expect(big.success).toBe(1)
  })

  it('com 8 GB nos servidores, quem enche é o banco de 4 GB', () => {
    const run = office('M2', 'C4')
    expect(run.failed).toEqual(['success'])
    expect(run.full('server')).toEqual([])
    expect(run.full('db')).toHaveLength(1)
  })

  it('e o banco precisa das duas coisas: com 8 GB e 2 núcleos, não monta os relatórios a tempo', () => {
    expect(office('M2', 'M2').failed).toEqual(['success', 'p95'])
    expect(office('M2', 'G4').passed).toBe(true)
  })

  it('a conta é sem um servidor: um só não atende ninguém, e três de 4 GB não seguram o que dois de 8 seguram', () => {
    expect(office('M2', 'G4', 1).success).toBe(0)
    expect(office('G2', 'G4', 3).failed).toEqual(['success'])
  })

  it('a queda não leva nenhum pedido: o servidor cai antes de chegar o primeiro', () => {
    const { run, verdict } = office('G4', 'G4')
    expect(run.cases!.all).toHaveLength(2)
    for (const c of run.cases!.all) {
      expect(c.run.stats[c.node].received + c.run.stats[c.node].lost).toBe(0)
      expect(c.verdict.causes).toEqual([])
    }
    expect(verdict.ok).toBe(verdict.total)
  })

  it('toda recusa por memória é um pedido perdido: sem fila nem worker, ninguém refaz de graça', () => {
    expect([close.inventory.queue ?? 0, close.inventory.worker ?? 0]).toEqual([0, 0])
    for (const run of [office('G2', 'G4'), office('M2', 'C4'), office('M2', 'G2')]) {
      const refused = run.run.stats.reduce((sum, s) => sum + s.rejected, 0)
      expect(refused).toBeGreaterThan(0)
      // O que as peças recusaram é o que os usuários perderam, e o laudo conta tudo.
      expect(run.verdict.total - run.verdict.ok).toBe(refused)
      expect(run.verdict.causes.reduce((sum, c) => sum + c.count, 0)).toBe(refused)
    }
  })

  it('só passa quem tem 8 GB em cada servidor e, no banco, 8 GB e 4 núcleos', { timeout: 60_000 }, () => {
    const passing: [MachineId, MachineId][] = []
    for (const server of MACHINE_IDS) {
      for (const database of MACHINE_IDS) if (office(server, database).passed) passing.push([server, database])
    }
    expect(passing.length).toBeGreaterThan(0)
    for (const [server, database] of passing) {
      expect(MACHINES[server].gb, server).toBeGreaterThanOrEqual(8)
      expect(MACHINES[database].gb, database).toBeGreaterThanOrEqual(8)
      expect(MACHINES[database].vcpu, database).toBeGreaterThanOrEqual(4)
    }
    // Nenhuma máquina de computação entra: a que tem a memória custa mais do que o orçamento deixa.
    expect(passing.some(([server]) => MACHINES[server].family === 'compute')).toBe(false)
  })

  it('a referência passa, e a família de memória rende mais que ela', () => {
    const reference = scoreDesign(close.id, solve(close))
    expect(reference?.passed).toBe(true)
    const memory = office('M2', 'G4')
    expect(memory.passed).toBe(true)
    expect(memory.points).toBeGreaterThan(reference?.points ?? 100)
  })
})

describe('memória cheia: o laudo diz por que encheu', () => {
  it('servidor que só espera o banco: encheu sem fila por núcleo, e o conselho não manda comprar núcleo', () => {
    const run = office('G2', 'G4')
    const [c] = run.full('server')
    expect(c.cores).toBe('free')
    expect(c.behind).toBeUndefined()
    const { line, why, fix, root } = run.says(c)
    expect(root).toBe('capacity')
    // A peça mostra 3,2 de 4 GB: a memória não estava "toda ocupada", o relatório de 1 GB é que não cabia.
    expect(line).toMatch(/^O Servidor [AB] recusou 19 pedidos: eles não cabiam na memória\.$/)
    expect(run.run.stats.some((st) => st.rejected === 19 && st.peakMem < 4000)).toBe(true)
    expect(run.inEnglish(c).line).toMatch(/^Server [AB] refused 19 requests: they did not fit in its memory\.$/)
    expect(why).toContain('quase ninguém esperava a vez num núcleo')
    expect(fix).toBe(
      'Pra evitar, o servidor precisa de mais memória, e não de mais núcleos: um tamanho acima, ou uma máquina de outra família com os mesmos núcleos e mais memória. Mais servidores dividindo os pedidos com ele, atrás de um balanceador, também ajudam.',
    )
    expect(run.inEnglish(c).fix).toBe(
      'To avoid it, the server needs more memory, not more cores: one size up, or a machine from another family with the same cores and more memory. More servers sharing the requests with it behind a load balancer help too.',
    )
    expect(run.inEnglish(c).why).toContain('hardly anyone was waiting for a core')
  })

  it('o conselho só cita o que o catálogo tem pra aquela máquina, e o que a prancha ainda deixa pôr', () => {
    // Relatórios com o dobro da memória, pra encher até as máquinas grandes.
    const heavy = { ...close, packets: { ...close.packets, read: { ...close.packets.read!, mem: 2000 } } }
    const fixOf = (servers: MachineId[]) => {
      const run = rehearse(heavy, farm(heavy, servers, 'M8'))
      const [c] = run.full('server')
      expect(c.cores, servers.join('+')).toBe('free')
      return run.says(c).fix
    }
    // Já na família de memória não há outra com os mesmos núcleos e mais memória: só subir.
    expect(fixOf(['M2', 'M2'])).toBe(
      'Pra evitar, o servidor precisa de mais memória, e não de mais núcleos: um tamanho acima. Mais servidores dividindo os pedidos com ele, atrás de um balanceador, também ajudam.',
    )
    // Na maior da computação não há tamanho acima: só trocar de família.
    expect(fixOf(['C8', 'C8'])).toContain('e não de mais núcleos: uma máquina de outra família com os mesmos núcleos e mais memória. Mais servidores')
    // Com os três servidores da prancha na folha, "mais servidores" deixa de ser saída.
    expect(fixOf(['M2', 'M2', 'M2'])).toBe('Pra evitar, o servidor precisa de mais memória, e não de mais núcleos: um tamanho acima.')
  })

  it('banco cheio de relatórios em atendimento: mais memória, e não mais núcleos', () => {
    const run = office('M2', 'C4')
    const [c] = run.full('db')
    expect(c.cores).toBe('free')
    const { why, fix } = run.says(c)
    expect(why).toContain('os pedidos que enchiam a memória já estavam sendo atendidos.')
    expect(fix).toBe('Pra evitar, o banco precisa de mais memória, e não de mais núcleos: um tamanho acima, ou uma máquina de outra família com os mesmos núcleos e mais memória.')
    expect(run.inEnglish(c).fix).toBe('To avoid it, the database needs more memory, not more cores: one size up, or a machine from another family with the same cores and more memory.')
    // Seguindo ao pé da letra: os mesmos 4 núcleos com mais memória passam, na geral e na de memória.
    expect(office('M2', 'G4').passed).toBe(true)
    expect(office('M2', 'M4').passed).toBe(true)
  })

  it('banco pequeno nas duas coisas: sem fila, porque nem cabe quem espere, e o laudo manda comprar núcleo', () => {
    // Com 2 GB cabem dois relatórios, um em cada núcleo: o terceiro é recusado sem ninguém na fila.
    const run = office('M2', 'C2')
    const [c] = run.full('db')
    expect(c.cores).toBe('short')
    const { why, fix } = run.says(c)
    expect(why).toContain('chegava mais trabalho do que os núcleos do Banco dão conta')
    expect(fix).toBe('Pra evitar, o banco precisa de mais núcleos, pra que os pedidos saiam antes de a memória encher: uma máquina maior traz as duas coisas. Só mais memória troca a recusa por espera.')
    expect(run.inEnglish(c).fix).toBe('To avoid it, the database needs more cores, so that requests leave before memory fills up: a bigger machine brings both. More memory alone trades the refusals for waiting.')
    expect(run.inEnglish(c).why).toContain('more work was arriving than the cores of the Database can handle')
    // E é verdade: com os mesmos 2 núcleos e 8 GB, as recusas caem e a espera estoura o tempo.
    const more = office('M2', 'M2')
    expect(more.failed).toEqual(['success', 'p95'])
    expect(more.verdict.ok).toBeGreaterThan(run.verdict.ok)
    // Com 4 núcleos e os mesmos 2 GB não há máquina: a de 4 núcleos e 4 GB já recusa bem menos.
    expect(office('M2', 'C4').verdict.ok).toBeGreaterThan(more.verdict.ok)
  })

  it('banco com fila por núcleo: a saída é núcleo, e a família de memória só troca recusa por demora', () => {
    const run = office('M2', 'G2')
    const [c] = run.full('db')
    expect(c.cores).toBe('short')
    expect(run.says(c).fix).toContain('precisa de mais núcleos')
    expect(run.says(c).fix).not.toContain('família Memória')
    const time = (r: ReturnType<typeof office>) => r.verdict.checks.find((x) => x.req.type === 'p95')!
    // Do G2 pro M2, com os mesmos 2 núcleos: o tempo, que passava, reprova.
    expect([time(run).pass, time(office('M2', 'M2')).pass]).toEqual([true, false])
    expect(office('M2', 'G4').passed).toBe(true)
  })

  it('servidor cheio de pedidos esperando um banco sem núcleo livre: a culpa é do banco', () => {
    const run = office('M2', 'M2')
    const [c] = run.full('server')
    expect(c.behind).toBe(run.db)
    const { line, why, fix, root } = run.says(c)
    expect(root).toBe('waiting')
    expect(line).toMatch(/^O Servidor [AB] recusou \d+ pedidos: a memória estava tomada por pedidos esperando o Banco\.$/)
    expect(why).toContain('o Banco estava com todos os núcleos ocupados e com fila')
    expect(why).not.toContain('quase ninguém esperava')
    expect(fix).toBe('Pra evitar, dá pra aliviar o banco: uma máquina maior tem mais núcleos. Se as recusas continuarem depois disso, é a memória do Servidor B que é pouca pro que chega.')
    const english = run.inEnglish(c)
    expect(english.fix).toBe('To avoid it, take load off the database: a bigger machine has more cores. If the refusals go on after that, it is the memory of Server B that is too small for what arrives.')
    expect(english.line).toMatch(/^Server [AB] refused \d+ requests: its memory was taken by requests waiting for the Database\.$/)
    expect(english.why).toContain('the Database had every core busy and a line waiting')
    // Seguindo o conselho (o banco com 4 núcleos e a mesma memória não existe: o de 4 e 16 GB), passa.
    expect(office('M2', 'M4').passed).toBe(true)
  })

  it('servidor que afoga por falta de núcleo: o conselho continua oferecendo núcleo', () => {
    // Dia de matrícula no rodízio simples: a máquina pequena recebe o mesmo que a grande.
    const level = sheet('matricula')
    const d = new Draft(level)
    const lb = d.add('lb', 260, 300)
    const db = d.add('db', 920, 300)
    d.machine(db, 'C2').wire('client-1', lb)
    for (const s of d.ids('server')) d.wire(lb, s).wire(s, db)
    const run = rehearse(level, d.design)
    const full = run.full('server')
    expect(full.length).toBeGreaterThan(0)
    // Cada pequeno recebe 5 fichas por segundo, que pedem 3 núcleos, e tem 2. No servidor valem as duas saídas.
    for (const c of full) {
      expect(c.cores).toBeUndefined()
      expect(run.says(c).why).not.toContain('quase ninguém esperava')
    }
  })

  it('no placar, com um só buscando a cópia: quem espera no cache enche o servidor, e núcleo não é a saída', () => {
    const level = sheet('placar')
    const d = new Draft(level)
    const server = d.add('server', 480, 300)
    const db = d.add('db', 920, 300)
    const cache = d.add('cache', 700, 60)
    d.machine(server, 'C4').machine(db, 'C4').choose(cache, 'refill', 'one')
    d.wire('client-1', server).wire(server, db).wire(server, cache)
    const run = rehearse(level, d.design)
    const [c] = run.full('server')
    expect(c.cores).toBe('free')
    expect(run.says(c).fix).toContain('precisa de mais memória, e não de mais núcleos')
  })

  /** O placar com um servidor, o cache em "um busca, os outros esperam" (ou na escolha dada) e o banco. */
  function scoreboard(server: MachineId, database: MachineId, refill: 'all' | 'one' | 'stale' = 'one') {
    const level = sheet('placar')
    const d = new Draft(level)
    const s = d.add('server', 480, 300)
    const db = d.add('db', 920, 300)
    const cache = d.add('cache', 700, 60)
    d.machine(s, server).machine(db, database)
    // Todo cache novo começa com todos buscando.
    if (refill !== 'all') d.choose(cache, 'refill', refill)
    d.wire('client-1', s).wire(s, db).wire(s, cache)
    const at = (kind: 'server' | 'cache') => d.design.nodes.findIndex((n) => n.kind === kind)
    const tried = rehearse(level, d.design)
    // O máximo de memória que o servidor chegou a usar, em GB, com uma casa: é o que a peça mostra.
    return { ...tried, cache: at('cache'), memory: Math.round(tried.run.stats[at('server')].peakMem / 100) / 10 }
  }

  it('no placar, quem espera a cópia enche o servidor com qualquer banco: o laudo não manda aumentar o banco', () => {
    // O que o servidor precisa segurar não muda com o banco: 7,2 GB com 2, 4 ou 8 núcleos.
    const roomy = (['C2', 'C4', 'C8'] as const).map((database) => scoreboard('M4', database))
    expect(roomy.map((r) => r.memory)).toEqual([7.2, 7.2, 7.2])
    expect(roomy.every((r) => r.full('server').length === 0)).toBe(true)
    // Com 4 GB ele recusa, e trocar só o banco não aprova: 91,7%, 92,6% e 92,6%.
    const small = (['C2', 'C4', 'C8'] as const).map((database) => scoreboard('C4', database))
    expect(small.map((r) => r.passed)).toEqual([false, false, false])
    expect(small.map((r) => Math.round(r.success * 1000) / 10)).toEqual([91.7, 92.6, 92.6])
    // Era aqui que o laudo dizia "esperando o Banco" e mandava comprar um banco maior.
    const run = small[0]
    const [c] = run.full('server')
    expect(c.behind).toBeUndefined()
    expect(c.copyAt).toBe(run.cache)
    expect(c.cores).toBe('free')
    const said = run.says(c)
    expect(said.line).toBe('O Servidor A recusou 36 pedidos: a memória estava tomada por pedidos esperando a cópia nova do Cache.')
    expect(said.why).toContain('esperavam a cópia nova que um deles foi buscar no banco. Enquanto ela não chega, cada um continua ocupando a memória do Servidor A.')
    expect(said.fix).toBe(
      'Pra evitar, o servidor precisa de mais memória, e não de mais núcleos: um tamanho acima, ou uma máquina de outra família com os mesmos núcleos e mais memória. Mais servidores dividindo os pedidos com ele, atrás de um balanceador, também ajudam. Ou clique no cache e escolha "Um busca, os outros recebem a antiga": aí ninguém espera, e o que se paga é resposta vencida.',
    )
    expect(said.fix).toContain(`"${pt.refill.names.stale}"`)
    expect(said.root).toBe('capacity')
    const english = run.inEnglish(c)
    expect(english.line).toBe('Server A refused 36 requests: its memory was taken by requests waiting for the new copy from the Cache.')
    expect(english.fix).toContain(`Or click the cache and choose "${en.refill.names.stale}": then nobody waits, and what you pay with is expired answers.`)
  })

  it('no placar, cada saída que o laudo da espera pela cópia oferece funciona como ele diz', () => {
    // Mais memória: um tamanho acima, ou outra família com os mesmos núcleos.
    expect(scoreboard('C8', 'C2').passed).toBe(true)
    expect(scoreboard('G4', 'C2').passed).toBe(true)
    // Recebendo a antiga ninguém espera: o servidor de 4 GB atende tudo, e a conta vai pro placar vencido.
    const stale = scoreboard('C4', 'C2', 'stale')
    expect(stale.success).toBe(1)
    expect(stale.full('server')).toEqual([])
    expect(stale.failed).toEqual(['fresh'])
    // Com todos buscando não há espera pela cópia: aí quem segura é mesmo o banco.
    const all = scoreboard('C4', 'C8', 'all')
    const [c] = all.full('server')
    expect(c.copyAt).toBeUndefined()
    expect(c.behind).toBe(all.db)
  })

  it('no placar, as contas das dicas 1 e 2 são as do ensaio', () => {
    const hints = [pt, en].map((t) => t.levels.placar.hints)
    // Dica 1: 5 por segundo vezes 1,5 s dá 7 ou 8, isso com o banco entregando no tempo. Com os
    // núcleos ocupados a pilha atrás da mesma tela cresce: 13 com 8 núcleos, 17 com 4, 25 com 2.
    const pile = (database: MachineId): number => {
      const event = scoreboard('G4', database, 'all').run.events.find((e) => e.code === 'refill')
      return event?.code === 'refill' ? event.others + 1 : 0
    }
    expect((['C8', 'C4', 'C2'] as const).map(pile)).toEqual([13, 17, 25])
    expect(hints[0][0]).toContain('são 7 ou 8 montando a mesma coisa ao mesmo tempo, isso se o banco entregar em 1,5 s. Com os núcleos ocupados ele demora mais, e a pilha cresce.')
    expect(hints[1][0]).toContain('that is 7 or 8 building the same thing at the same time, and only if the database delivers in 1.5 s. With its cores busy it takes longer, and the pile grows.')
    // Dica 2: o servidor chega a 7,2 GB. A conta antiga dizia "uns 6 GB", e com 6 GB não passa
    // folgado: um servidor de 4 GB e um de 2 GB reprovam.
    expect(scoreboard('M4', 'C2').memory).toBe(7.2)
    expect(hints[0][1]).toContain('São 15 pedidos por segundo, e a espera passa de 2 s: o servidor chega a uns 7 GB.')
    expect(hints[1][1]).toContain('That is 15 requests per second, and the wait runs past 2 s: the server gets to around 7 GB.')
    // 15 pedidos por segundo, de 200 MB, parados 2 s, dariam 6 GB: o que se mede é mais.
    expect(scoreboard('M4', 'C2').memory).toBeGreaterThan(15 * 0.2 * 2)
  })

  it('quando faltam as duas coisas por instantes, valem as duas saídas, e quem já é da família de memória não é mandado pra ela', () => {
    const design = farm(close, ['M4', 'M4'], 'M2')
    const scope = scopeOf(close, design)
    // A causa sem nada sobre os núcleos: é a de uma rajada, em que núcleo e memória faltam juntos.
    const burst: Cause = { reason: 'memory', node: design.nodes.findIndex((n) => n.kind === 'db'), count: 3, job: false }
    expect(pt.advise(burst, design, scope).fix).toBe('Pra evitar, o banco precisa de mais memória (uma máquina maior) ou de menos espera lá dentro: mais núcleos atendem mais rápido.')
    expect(en.advise(burst, design, scope).fix).toBe('To avoid it, the database needs more memory (a bigger machine) or a shorter wait inside it: more cores answer faster.')
    const general = farm(close, ['M4', 'M4'], 'G2')
    expect(pt.advise(burst, general, scopeOf(close, general)).fix).toContain('mais memória (uma máquina maior, ou da família Memória)')
  })

  it('no modo básico não há memória pra encher: nada disso aparece', () => {
    const level = levelById('cardapio')
    const run = runTest(level.preset, level)
    expect(run.verdict.causes.every((c) => c.cores === undefined)).toBe(true)
  })
})

describe('o servidor que caiu sem nada dentro', () => {
  it('sozinho na folha, todo pedido vai pra ele: o laudo não diz que a perda não tem conserto', () => {
    const d = new Draft(close)
    const server = d.add('server', 480, 300)
    const db = d.add('db', 920, 300)
    d.wire('client-1', server).wire(server, db)
    const run = rehearse(close, d.design)
    const [c] = run.verdict.causes
    expect([c.reason, c.count, c.stranded]).toEqual(['down', run.verdict.total, true])
    const { why, fix } = run.says(c)
    expect(why).toBe('O Servidor A caiu. Enquanto esteve fora do ar, quem manda os pedidos não tinha outro servidor pra onde mandar: eles continuaram indo pro Servidor A, e se perderam.')
    expect(fix).toBe('Pra evitar, ponha mais servidores atrás de um balanceador: quando um cai, o balanceador percebe e manda os pedidos pros outros.')
    expect(fix).not.toContain('Não dá pra zerar')
    const english = run.inEnglish(c)
    expect(english.why).toBe('Server A went down. While it was out, whoever sends the requests had no other server to send them to: they kept going to Server A, and were lost.')
    expect(english.fix).toBe('To avoid it, put more servers behind a load balancer: when one goes down, the load balancer notices and sends the requests to the others.')
    // Seguindo o conselho, a perda da queda vai a zero.
    expect(office('G4', 'G4').verdict.causes.filter((x) => x.reason === 'down')).toEqual([])
  })

  it('caindo no meio do movimento, leva o que estava dentro: aí a perda continua sem conserto', () => {
    const level = sheet('embarque')
    const run = rehearse(level, farm(level, ['C4', 'C4', 'C4'], 'C4'))
    const down = run.verdict.causes.filter((c) => c.reason === 'down')
    expect(down.length).toBeGreaterThan(0)
    for (const c of down) {
      expect(c.stranded).toBeUndefined()
      expect(run.says(c).fix).toMatch(/^Não dá pra zerar/)
    }
  })
})

describe('a peça que caiu antes do primeiro pedido', () => {
  it('não é dada como solta: ela não recebeu nada porque estava fora do ar', () => {
    const design = solve(close)
    const run = runTest(design, close)
    const down = run.cases!.all[run.cases!.worst].node
    expect(run.stats[down].received).toBe(0)
    expect(unhelpful(run, design, close)).toEqual([])
  })

  it('a que está sem fio continua sendo: essa não recebe nada com queda ou sem', () => {
    const d = new Draft(close)
    const lb = d.add('lb', 260, 300)
    const db = d.add('db', 920, 300)
    d.machine(db, 'G4').wire('client-1', lb)
    for (const y of [180, 420]) {
      const s = d.add('server', 480, y)
      d.machine(s, 'G4').wire(lb, s).wire(s, db)
    }
    const loose = d.add('server', 700, 60)
    const run = runTest(d.design, close)
    const at = d.design.nodes.findIndex((n) => n.id === loose)
    expect(unhelpful(run, d.design, close)).toEqual([{ node: at, why: 'idle' }])
  })
})
