import { describe, expect, it } from 'vitest'
import { SHEETS, levelById } from '../game/levels.ts'
import { Draft, skeleton, solve } from '../game/solutions.ts'
import { addPiece, addWire, canAdd, nextTag, removePiece, resizePiece, resolveWire, restore, stepSize } from './design.ts'
import { costOf, runTest } from './evaluate.ts'
import { SIZES, SIZE_COSTS, SPECS, costAt, specOf } from './pieces.ts'
import { arrivals, rateAt, simulate } from './simulate.ts'
import type { Design } from './types.ts'

describe('tráfego', () => {
  it('interpola a taxa entre os pontos', () => {
    const points: [number, number][] = [[0, 2], [5, 2], [11, 8]]
    expect(rateAt(points, 0)).toBe(2)
    expect(rateAt(points, 8)).toBe(5)
    expect(rateAt(points, 30)).toBe(8)
  })

  it('gera a quantidade esperada de pedidos e não depende do desenho', () => {
    const level = levelById('no-ar')
    const list = arrivals(level)
    // 2 por segundo durante 15 s, com intervalos irregulares.
    expect(list.length).toBeGreaterThanOrEqual(28)
    expect(list.length).toBeLessThanOrEqual(32)
    expect(arrivals(level)).toEqual(list)
  })
})

describe('simulação', () => {
  it('dá sempre o mesmo resultado pro mesmo desenho', () => {
    const level = levelById('dia-das-maes')
    const design = solve(level)
    const a = simulate(design, level)
    const b = simulate(design, level)
    expect(b.hops).toEqual(a.hops)
    expect(b.reqs).toEqual(a.reqs)
    expect(b.events).toEqual(a.events)
  })

  for (const level of SHEETS) {
    it(`${level.id}: registro coerente`, () => {
      for (const design of [level.preset, solve(level)]) {
        const run = simulate(design, level)
        // Todo pedido tem um desfecho, depois de ter sido feito.
        for (const r of run.reqs) {
          expect(r.t1).toBeGreaterThanOrEqual(r.t0)
          expect(r.ok || r.reason != null).toBe(true)
        }
        // Os trechos estão em ordem de partida e passam por fios que existem.
        let last = 0
        for (const h of run.hops) {
          expect(h.t0).toBeGreaterThanOrEqual(last)
          expect(h.t1).toBeGreaterThan(h.t0)
          expect(h.wire).toBeLessThan(design.wires.length)
          expect(h.t1 - h.t0).toBeLessThanOrEqual(run.maxHop)
          last = h.t0
        }
        expect(run.frames.busy.length).toBe(run.frames.count * design.nodes.length)
        expect((run.frames.count - 1) * run.frames.dt).toBeLessThanOrEqual(run.end)
        // Nenhuma peça passa do próprio limite de vagas (que cresce com o tamanho da máquina,
        // ou com os núcleos dela nas pranchas do modo avançado).
        run.frames.busy.forEach((busy, k) => {
          const node = design.nodes[k % design.nodes.length]
          expect(busy).toBeLessThanOrEqual(specOf(node, level.packets).slots)
        })
      }
    })
  }

  it('avisa o começo de cada fase do roteiro, pelo número dela', () => {
    for (const level of SHEETS) {
      const phases = simulate(level.preset, level).events.filter((e) => e.code === 'phase')
      expect(phases.map((e) => e.index), level.id).toEqual(level.phases.map((_, i) => i))
      expect(phases.map((e) => e.t), level.id).toEqual(level.phases.map((p) => p.from * 1000))
    }
  })

  it('toda chamada recebe exatamente uma resposta', () => {
    for (const id of ['saiu-no-jornal', 'pane-as-seis', 'cardapio', 'foto-de-pao', 'banco-tropecou']) {
      const level = levelById(id)
      const run = simulate(solve(level), level)
      const sent = run.hops.filter((h) => h.shape === 'req' || h.shape === 'sub').length
      const answered = run.hops.filter((h) => h.shape === 'ok' || h.shape === 'err' || h.shape === 'miss').length
      expect(answered, id).toBe(sent)
    }
  })

  it('usuário que espera demais desiste, e isso conta como falha', () => {
    // Dois servidores sem fila, na rajada de notas: quem espera uma vaga cansa de esperar.
    const level = levelById('nota-fiscal')
    const draft = new Draft(level)
    skeleton(draft, 2)
    const res = runTest(draft.design, level)
    const timeouts = res.reqs.filter((r) => r.reason === 'timeout')
    expect(timeouts.length).toBeGreaterThan(0)
    for (const r of timeouts) expect(r.t1 - r.t0).toBe(6000)
  })

  it('o balanceador para de mandar pedidos pro servidor que caiu', () => {
    const level = levelById('pane-as-seis')
    const design = solve(level)
    const run = simulate(design, level)
    const dead = run.events.find((e) => e.code === 'crash')
    expect(dead && 'node' in dead).toBe(true)
    if (!dead || !('node' in dead)) return
    const wire = design.wires.findIndex((x) => x.to === design.nodes[dead.node].id)
    const late = run.hops.filter((h) => h.wire === wire && h.dir === 1 && h.t0 > 11_000)
    expect(late).toEqual([])
    const during = run.hops.filter((h) => h.wire === wire && h.dir === 1 && h.t0 > 10_000 && h.t0 <= 11_000)
    expect(during.length).toBeGreaterThan(0)
  })

  it('com cache, a maioria das consultas nem chega ao banco', () => {
    const level = levelById('cardapio')
    const design = solve(level)
    const run = simulate(design, level)
    const cache = run.stats[design.nodes.findIndex((n) => n.kind === 'cache')]
    const db = run.stats[design.nodes.findIndex((n) => n.kind === 'db')]
    expect(cache.hits / (cache.hits + cache.misses)).toBeGreaterThan(0.7)
    expect(db.received).toBe(cache.misses)
  })
})

describe('tamanho de máquina', () => {
  it('cada degrau dobra as vagas e a sala de espera', () => {
    for (const kind of ['server', 'db', 'replica'] as const) {
      for (const size of SIZES) {
        const spec = specOf({ kind, size })
        expect(spec.slots, `${kind} ${size}`).toBe(SPECS[kind].slots * size)
        expect(spec.queue, `${kind} ${size}`).toBe(SPECS[kind].queue * size)
        // O resto (tempo de cada pedido) é o mesmo: máquina maior atende mais ao mesmo tempo, não mais rápido.
        expect(spec.work).toBe(SPECS[kind].work)
        expect(spec.readMs).toBe(SPECS[kind].readMs)
      }
    }
    // Peça sem tamanho não muda, nem se o dado disser que mudou.
    expect(specOf({ kind: 'lb', size: 4 })).toBe(SPECS.lb)
    expect(specOf({ kind: 'server' })).toBe(SPECS.server)
  })

  it('o preço sobe mais rápido que as vagas', () => {
    for (const [kind, costs] of Object.entries(SIZE_COSTS)) {
      expect(costs[0], kind).toBe(SPECS[kind as 'server'].cost)
      // A média custa mais que duas pequenas, e a grande mais que duas médias.
      expect(costs[1], kind).toBeGreaterThan(2 * costs[0])
      expect(costs[2], kind).toBeGreaterThan(2 * costs[1])
    }
    expect(costAt('server', 2)).toBe(220)
    expect(costAt('lb', 4)).toBe(SPECS.lb.cost)
  })

  it('o custo do desenho acompanha o tamanho', () => {
    const level = levelById('maquina-maior')
    expect(costOf(level.preset)).toBe(300)
    expect(costOf(resizePiece(level.preset, 'server-1', 2))).toBe(420)
    expect(costOf(resizePiece(level.preset, 'db-1', 4))).toBe(1100)
  })

  it('só servidor, banco e réplica mudam de tamanho', () => {
    const d = structuredClone(levelById('saiu-no-jornal').preset)
    expect(resizePiece(d, 'client-1', 2)).toBe(d)
    expect(resizePiece(d, 'server-1', 1)).toBe(d)
    expect(resizePiece(d, 'nada', 2)).toBe(d)
    const big = resizePiece(d, 'server-1', 4)
    expect(big.nodes.find((n) => n.id === 'server-1')?.size).toBe(4)
    // Voltar ao pequeno apaga o tamanho: o desenho fica igual ao original.
    expect(resizePiece(big, 'server-1', 1)).toEqual(d)
    expect([stepSize(1, 1), stepSize(2, 1), stepSize(4, 1), stepSize(1, -1), stepSize(4, -1)]).toEqual([2, 4, undefined, undefined, 2])
  })

  it('o balanceador manda pra cada servidor na proporção do tamanho dele', () => {
    const level = levelById('saiu-no-jornal')
    const d = new Draft({ ...level, requirements: [] })
    const lb = d.add('lb', 260, 300)
    const b = d.add('server', 480, 100)
    d.wire('client-1', lb).wire(lb, 'server-1').wire(lb, b).wire(b, 'db-1')
    d.resize('server-1', 2).resize('db-1', 4)
    const run = simulate(d.design, d.level)
    const got = (id: string) => run.stats[d.design.nodes.findIndex((n) => n.id === id)].received
    // A média recebe o dobro da pequena.
    expect(got('server-1') / got(b)).toBeCloseTo(2, 1)
  })

  it('com todas do mesmo tamanho, o rodízio é o de sempre: uma vez cada', () => {
    const level = levelById('saiu-no-jornal')
    const design = solve(level)
    const run = simulate(design, level)
    const servers = design.nodes.flatMap((n, i) => (n.kind === 'server' ? [run.stats[i].received] : []))
    expect(servers).toHaveLength(4)
    expect(Math.max(...servers) - Math.min(...servers)).toBeLessThanOrEqual(1)
  })
})

describe('regras de ligação', () => {
  const level = levelById('dia-das-maes')
  const base = (): Design => structuredClone(level.preset)
  const unwired = (): Design => ({ nodes: base().nodes, wires: [] })

  it('acerta o sentido do fio não importa de onde o jogador arrasta', () => {
    const d = unwired()
    const forward = resolveWire(d, 'server-1', 'client-1')
    expect(forward).toMatchObject({ ok: true, from: 'client-1', to: 'server-1' })
    const { design } = addPiece(d, 'cache', 700, 100)
    expect(resolveWire(design, 'cache-1', 'server-1')).toMatchObject({ ok: true, from: 'server-1', to: 'cache-1' })
  })

  it('diz por que duas peças não se ligam, em código (a frase é de cada idioma)', () => {
    expect(resolveWire(base(), 'client-1', 'db-1')).toEqual({ ok: false, why: { code: 'pair', a: 'client', b: 'db' } })
    expect(resolveWire(base(), 'db-1', 'db-1')).toEqual({ ok: false, why: { code: 'self' } })
    expect(resolveWire(base(), 'db-1', 'nada')).toEqual({ ok: false, why: { code: 'missing' } })
    expect(resolveWire(base(), 'db-1', 'server-1')).toEqual({ ok: false, why: { code: 'duplicate' } })
  })

  it('réplica copia de um banco só, e worker puxa de uma fila só', () => {
    const lots = { ...level, inventory: { db: 2, replica: 1, queue: 2, worker: 1 } }
    let d = unwired()
    for (const kind of ['db', 'replica', 'queue', 'queue', 'worker'] as const) {
      expect(canAdd(d, lots, kind)).toBe(true)
      d = addPiece(d, kind, 100, 100).design
    }
    d = addWire(d, 'db-1', 'replica-1').design
    expect(resolveWire(d, 'db-2', 'replica-1')).toEqual({ ok: false, why: { code: 'replica-fed' } })
    d = addWire(d, 'queue-1', 'worker-1').design
    expect(resolveWire(d, 'queue-2', 'worker-1')).toEqual({ ok: false, why: { code: 'worker-fed' } })
  })

  it('os usuários só têm um fio: ligar em outra peça troca de lugar', () => {
    let d = addWire(unwired(), 'client-1', 'server-1').design
    d = addPiece(d, 'lb', 300, 300).design
    const { design, verdict } = addWire(d, 'client-1', 'lb-1')
    expect(verdict.ok && verdict.replaces).toBe('client-1>server-1')
    expect(verdict.ok && verdict.movedFrom).toBe('server-1')
    expect(design.wires.filter((x) => x.from === 'client-1').map((x) => x.to)).toEqual(['lb-1'])
  })

  it('não repete ligação', () => {
    expect(resolveWire(base(), 'server-1', 'db-1').ok).toBe(false)
  })

  it('marca as peças em sequência e reaproveita a marca que ficou livre', () => {
    let d = base()
    expect(nextTag(d, 'server')).toBe('B')
    d = addPiece(d, 'server', 500, 100).design
    d = addPiece(d, 'server', 500, 500).design
    expect(d.nodes.filter((n) => n.kind === 'server').map((n) => n.tag)).toEqual(['A', 'B', 'C'])
    d = removePiece(d, 'server-2')
    expect(nextTag(d, 'server')).toBe('B')
    // As outras peças ficam sem marca, e ganham número só a partir da segunda.
    expect(nextTag(d, 'cache')).toBe('')
    expect(nextTag(d, 'db')).toBe('2')
  })

  it('peça que veio na prancha não sai, e o estoque limita as novas', () => {
    let d = base()
    expect(removePiece(d, 'server-1')).toBe(d)
    for (let i = 0; i < 3; i++) d = addPiece(d, 'server', 500, 40 + i * 80).design
    expect(canAdd(d, level, 'server')).toBe(false)
    expect(canAdd(d, level, 'replica')).toBe(false)
    expect(canAdd(d, level, 'cache')).toBe(true)
  })
})

describe('desenho guardado no navegador', () => {
  const level = levelById('saiu-no-jornal')

  it('aceita de volta um desenho válido', () => {
    const design = solve(level)
    expect(restore(JSON.parse(JSON.stringify(design)), level)).toEqual(design)
  })

  it('volta pro desenho da prancha quando o dado não presta', () => {
    const preset = level.preset
    expect(restore(null, level)).toEqual(preset)
    expect(restore({ nodes: 'x' }, level)).toEqual(preset)
    // Faltando uma peça que vem na prancha.
    expect(restore({ nodes: preset.nodes.slice(1), wires: [] }, level)).toEqual(preset)
    // Mais peças do que o estoque permite.
    const greedy = structuredClone(solve(level))
    for (let i = 0; i < 4; i++) greedy.nodes.push({ id: `server-9${i}`, kind: 'server', tag: 'X', x: 0, y: 0 })
    expect(restore(greedy, level)).toEqual(preset)
    // Fio entre peças que não se ligam.
    const wrong = structuredClone(preset)
    wrong.wires.push({ id: 'x', from: 'client-1', to: 'db-1' })
    expect(restore(wrong, level)).toEqual(preset)
    // Tipo de peça que não existe, mesmo com nome de coisa que todo objeto tem.
    for (const kind of ['tijolo', 'toString', 'constructor']) {
      expect(restore({ nodes: [...preset.nodes, { id: 'x-1', kind, tag: '', x: 0, y: 0 }], wires: [] }, level)).toEqual(preset)
    }
    // Marca que não é letra nem número.
    expect(restore({ nodes: [...preset.nodes, { id: 'server-2', kind: 'server', tag: '<b>', x: 0, y: 0 }], wires: [] }, level)).toEqual(preset)
  })

  it('converte o desenho guardado antes de o jogo ter idiomas, quando a peça levava o nome escrito', () => {
    // Antes dos idiomas também não havia tamanho de máquina: o banco volta pro pequeno.
    const design = resizePiece(solve(level), 'db-1', 1)
    const tags = Object.fromEntries(design.nodes.map((n) => [n.id, n.tag]))
    expect(Object.values(tags).sort()).toEqual(['', '', '', 'A', 'B', 'C', 'D'])
    const label: Record<string, string> = { client: 'Usuários', lb: 'Balanceador', server: 'Servidor', db: 'Banco' }
    const old = {
      nodes: design.nodes.map(({ tag, ...n }) => ({ ...n, name: tag ? `${label[n.kind]} ${tag}` : label[n.kind] })),
      wires: design.wires,
    }
    expect(restore(JSON.parse(JSON.stringify(old)), level)).toEqual(design)
  })

  it('guarda o tamanho das máquinas, e recusa tamanho que não existe ou que a prancha não deixa', () => {
    const design = solve(level)
    expect(design.nodes.find((n) => n.id === 'db-1')?.size).toBe(2)
    expect(restore(JSON.parse(JSON.stringify(design)), level)).toEqual(design)
    const withSize = (id: string, size: unknown) => ({
      nodes: design.nodes.map((n) => (n.id === id ? { ...n, size } : n)),
      wires: design.wires,
    })
    for (const size of [3, 8, 0, '2', null]) expect(restore(withSize('server-1', size), level), String(size)).toEqual(level.preset)
    // Balanceador não tem tamanho.
    expect(restore(withSize('lb-1', 2), level)).toEqual(level.preset)
    // Na primeira prancha ainda não dá pra trocar o tamanho.
    const first = levelById('no-ar')
    const early = { nodes: [...first.preset.nodes, { id: 'server-1', kind: 'server', tag: 'A', x: 480, y: 300, size: 2 }], wires: [] }
    expect(restore(early, first)).toEqual(first.preset)
    // Tamanho 1 escrito por extenso é o mesmo que não escrever.
    const small = restore(withSize('server-1', 1), level)
    expect(small).toEqual(design)
    expect('size' in small.nodes.find((n) => n.id === 'server-1')!).toBe(false)
  })

  it('a marca das peças que vieram na prancha é sempre a da prancha', () => {
    const tampered = structuredClone(level.preset)
    tampered.nodes.find((n) => n.id === 'server-1')!.tag = 'Z'
    expect(restore(tampered, level)).toEqual(level.preset)
  })
})
