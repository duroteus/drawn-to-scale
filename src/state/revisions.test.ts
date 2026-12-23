import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Design } from '../engine/types.ts'
import { solveById } from '../game/solutions.ts'
import { connect, designOf, forAccount, game, isOnSheet, keepRevision, leaveRevision, openRevision, openSheet, place, reveal, reviewOf, runSheet, undo, unlockEverything } from './game.ts'
import type { Progress, Revision } from './game.ts'
import { revisionRows } from './revisions.ts'

// O relógio da reprodução usa o quadro de animação do navegador; aqui ele não precisa rodar.
vi.stubGlobal('requestAnimationFrame', () => 0)
vi.stubGlobal('cancelAnimationFrame', () => {})

const SHEET = 'embarque'
const servers = (design: Design) => design.nodes.filter((n) => n.kind === 'server').length

/** Roda o ensaio do desenho que está na folha e solta o laudo, como no fim da reprodução. */
function run(): void {
  runSheet()
  reveal()
}

/** Mais um servidor, ligado como os outros: aprova, custa mais e por isso tira nota menor. */
function addServer(): void {
  const before = designOf(game.get())
  const id = (kind: string) => before.nodes.find((n) => n.kind === kind)!.id
  place('server')
  const fresh = designOf(game.get()).nodes.find((n) => !before.nodes.some((b) => b.id === n.id))!.id
  connect(id('lb'), fresh)
  connect(fresh, id('db'))
  connect(fresh, id('cache'))
}

describe('as revisões de uma prancha', () => {
  beforeEach(() => {
    unlockEverything()
    game.set((s) => ({ ...s, levelId: 'no-ar', mode: 'edit', progress: {}, revisions: {}, past: [], future: [], reviewing: null }))
    openSheet(SHEET)
    game.set((s) => ({ ...s, designs: { ...s.designs, [SHEET]: solveById(SHEET) } }))
  })

  it('cada revisão guarda o desenho ensaiado e, no avançado, a nota', () => {
    run()
    const [first] = game.get().revisions[SHEET]
    expect(first.passed).toBe(true)
    expect(first.points).toBeGreaterThan(0)
    expect(servers(first.design!)).toBe(3)
    expect(game.get().progress[SHEET].bestRev).toBe(1)
  })

  it('a melhor aprovação continua sendo a de maior nota, com o número da revisão dela', () => {
    run()
    openSheet('no-ar')
    openSheet(SHEET)
    addServer()
    run()
    const [first, second] = game.get().revisions[SHEET]
    expect(second.passed).toBe(true)
    expect(second.points!).toBeLessThan(first.points!)
    expect(servers(second.design!)).toBe(4)
    const best = game.get().progress[SHEET]
    expect(best.bestRev).toBe(1)
    expect(best.bestPoints).toBe(first.points)
  })

  describe('abrir o desenho de uma revisão antiga', () => {
    beforeEach(() => {
      run()
      openSheet('no-ar')
      openSheet(SHEET)
      addServer()
      run()
    })

    it('põe o desenho na folha e guarda o que estava nela pra voltar', () => {
      openRevision(1)
      expect(game.get().mode).toBe('edit')
      expect(servers(designOf(game.get()))).toBe(3)
      expect(reviewOf(game.get())?.n).toBe(1)
      leaveRevision()
      expect(servers(designOf(game.get()))).toBe(4)
      expect(reviewOf(game.get())).toBeNull()
    })

    it('a melhor aprovação abre mesmo sem a revisão dela na lista', () => {
      game.set((s) => ({ ...s, revisions: { ...s.revisions, [SHEET]: s.revisions[SHEET].slice(1) } }))
      openRevision('best')
      expect(servers(designOf(game.get()))).toBe(3)
      expect(reviewOf(game.get())?.n).toBe(1)
    })

    it('continuar a partir dela deixa o desenho na folha, e o Desfazer ainda volta ao anterior', () => {
      openRevision(1)
      keepRevision()
      expect(reviewOf(game.get())).toBeNull()
      expect(servers(designOf(game.get()))).toBe(3)
      undo()
      expect(servers(designOf(game.get()))).toBe(4)
    })

    it('mexer no desenho também é continuar a partir dele', () => {
      openRevision(1)
      addServer()
      expect(reviewOf(game.get())).toBeNull()
    })

    it('abrir outra em seguida não perde o desenho original', () => {
      openRevision(1)
      const past = game.get().past.length
      openRevision(2)
      expect(game.get().past.length).toBe(past)
      openRevision(1)
      leaveRevision()
      expect(servers(designOf(game.get()))).toBe(4)
    })

    it('o desenho que já está na folha não abre nada', () => {
      const before = game.get()
      expect(isOnSheet(before, before.revisions[SHEET][1].design!)).toBe(true)
      openRevision(2)
      expect(reviewOf(game.get())).toBeNull()
      expect(game.get().past).toBe(before.past)
    })

    it('trocar de prancha no meio devolve o desenho do jogador', () => {
      openRevision(1)
      openSheet('no-ar')
      expect(servers(game.get().designs[SHEET])).toBe(4)
      expect(game.get().reviewing).toBeNull()
    })

    it('pra conta sobe a lista sem os desenhos, e o da melhor aprovação continua indo', () => {
      const s = game.get()
      const sent = forAccount({ levelId: s.levelId, designs: s.designs, progress: s.progress, revisions: s.revisions, hints: {}, estimates: {}, unlockAll: true, speed: 1 })
      expect(sent.revisions[SHEET]).toHaveLength(2)
      expect(sent.revisions[SHEET].some((r) => 'design' in (r as object))).toBe(false)
      expect((sent.revisions[SHEET][0] as { points: number }).points).toBeGreaterThan(0)
      expect(servers(sent.progress[SHEET].best!)).toBe(3)
      // O que fica no navegador não muda.
      expect(s.revisions[SHEET].every((r) => r.design)).toBe(true)
    })

    it('rodar o ensaio dela vira uma revisão nova', () => {
      openRevision(1)
      run()
      expect(game.get().reviewing).toBeNull()
      expect(game.get().revisions[SHEET].map((r) => r.n)).toEqual([1, 2, 3])
    })
  })
})

describe('as linhas da lista de revisões', () => {
  const design = { nodes: [], wires: [] } as Design
  const rev = (n: number, passed: boolean, cost: number, more: Partial<Revision> = {}): Revision => ({ n, passed, main: null, cost, ...more })

  it('marca a revisão da melhor aprovação', () => {
    const list = [rev(1, true, 500, { points: 40, design }), rev(2, true, 600, { points: 30, design })]
    const rows = revisionRows(list, { passed: true, bestCost: 500, bestPoints: 40, best: design, bestRev: 1 })
    expect(rows.map((r) => [r.n, r.best, r.open])).toEqual([[1, true, 1], [2, false, 2]])
  })

  it('a melhor aprovação mais antiga que a lista entra em primeiro, e ainda abre', () => {
    const list = [rev(6, false, 300, { design }), rev(7, true, 700, { points: 20, design })]
    const rows = revisionRows(list, { passed: true, bestCost: 500, bestPoints: 40, best: design, bestRev: 2 })
    expect(rows.map((r) => [r.n, r.best, r.open])).toEqual([[2, true, 'best'], [6, false, 6], [7, false, 7]])
    expect(rows[0].points).toBe(40)
  })

  it('sem o número guardado, vale a primeira aprovação com o mesmo resultado', () => {
    const progress: Progress = { passed: true, bestCost: 880, bestSuccess: 1, best: design }
    const rows = revisionRows([rev(1, false, 700), rev(2, true, 880), rev(3, true, 880)], progress)
    expect(rows.map((r) => r.best)).toEqual([false, true, false])
    // A revisão é de antes de o desenho ficar guardado nela: abre o da melhor aprovação, que é o mesmo.
    expect(rows[1].open).toBe('best')
  })

  it('sem número e sem como saber qual foi, ela entra numa linha própria, sem número', () => {
    // No avançado duas aprovações do mesmo custo podem ter notas diferentes, e as antigas não guardavam a nota.
    const rows = revisionRows([rev(10, true, 760), rev(11, true, 760)], { passed: true, bestCost: 760, bestPoints: 17.9, best: design })
    expect(rows.map((r) => [r.n, r.best])).toEqual([[null, true], [10, false], [11, false]])
  })

  it('prancha sem aprovação não tem melhor', () => {
    expect(revisionRows([rev(1, false, 300)], { passed: false }).some((r) => r.best)).toBe(false)
    expect(revisionRows([rev(1, false, 300)], undefined)).toHaveLength(1)
  })
})
