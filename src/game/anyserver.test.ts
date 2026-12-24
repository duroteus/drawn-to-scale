import { describe, expect, it, vi } from 'vitest'
import { runTest } from '../engine/evaluate.ts'
import type { Balance, MachineId } from '../engine/types.ts'
import { backToDrawing, game, reveal, runSheet, shownRun, shownVerdict, watchCase } from '../state/game.ts'
import { clock } from '../state/clock.ts'
import { ADVANCED, SHEETS } from './levels.ts'
import type { AdvancedLevel } from './levels.ts'
import { pointsOf } from './points.ts'
import { Draft, solve } from './solutions.ts'

/**
 * Quando caía sempre o servidor mais ocupado, dava pra saber de antemão qual era e deixar
 * uma máquina fraca só pra cair. Agora o ensaio derruba cada um, e vale o pior.
 */

vi.stubGlobal('requestAnimationFrame', () => 0)
vi.stubGlobal('cancelAnimationFrame', () => {})

/** As pranchas em que qualquer servidor pode falhar. */
const ANY_SERVER = ['embarque', 'matricula', 'ultimo-dia', 'deploy', 'fechamento']

const sheet = (id: string): AdvancedLevel => ADVANCED.find((l) => l.id === id)!

function farm(level: AdvancedLevel, balance: Balance, servers: MachineId[], database: MachineId = 'G1') {
  const d = new Draft(level)
  const lb = d.add('lb', 260, 300)
  const db = d.add('db', 920, 300)
  if (database !== 'G1') d.machine(db, database)
  if (balance !== 'round') d.balance(lb, balance)
  d.wire('client-1', lb)
  servers.forEach((machine, i) => {
    const s = d.add('server', 480, 20 + i * 90)
    if (machine !== 'G1') d.machine(s, machine)
    d.wire(lb, s).wire(s, db)
  })
  return d.design
}

/** Um forte esquecido no meio: só reprova se cair um dos grandes. */
const sacrifice = farm(sheet('ultimo-dia'), 'round', ['G1', 'C4', 'C4'])

describe('qualquer servidor pode cair', () => {
  it('vale nas pranchas avançadas em que um servidor falha, e só nelas', () => {
    const each = SHEETS.filter((l) => l.events.some((e) => 'pick' in e.target && e.target.pick === 'each')).map((l) => l.id)
    expect(each).toEqual(ANY_SERVER)
  })

  it('roda um ensaio pra cada servidor, e cada um atinge o seu', () => {
    for (const id of ANY_SERVER) {
      const level = sheet(id)
      const design = solve(level)
      const { cases } = runTest(design, level)
      const servers = design.nodes.flatMap((n, i) => (n.kind === 'server' ? [i] : []))
      expect(cases!.all.map((c) => c.node)).toEqual(servers)
      for (const c of cases!.all) {
        const hit = c.run.events.find((e) => e.code === 'crash' || e.code === 'fault')
        expect(hit && 'node' in hit && hit.node).toBe(c.node)
      }
    }
  })

  it('a máquina fraca posta só pra cair não passa mais: o resultado é o de um servidor grande caindo', () => {
    const level = sheet('ultimo-dia')
    const res = runTest(sacrifice, level)
    expect(res.cases!.all.map((c) => c.verdict.passed)).toEqual([true, false, false])
    expect(res.verdict.passed).toBe(false)
    expect(res.cases!.worst).toBeGreaterThan(0)
    expect(pointsOf(level, res.verdict)).toBeNull()
  })

  it('a nota é a menor entre os ensaios', () => {
    for (const id of ANY_SERVER) {
      const level = sheet(id)
      const res = runTest(solve(level), level)
      const all = res.cases!.all.map((c) => pointsOf(level, c.verdict)!.total)
      expect(pointsOf(level, res.verdict)!.total).toBe(Math.min(...all))
    }
  })

  it('reprovado só pela demora, o pior é o ensaio mais lento, e não o que perdeu um pedido a mais', () => {
    const level = sheet('matricula')
    const d = new Draft(level)
    const lb = d.add('lb', 260, 300)
    const db = d.add('db', 920, 300)
    d.machine(d.add('server', 700, 60), 'C4').machine(d.add('server', 700, 480), 'C4').wire('client-1', lb)
    for (const s of d.ids('server')) d.wire(lb, s).wire(s, db)
    const { cases, verdict } = runTest(d.design, level)
    const time = (v: typeof verdict) => v.checks.find((c) => c.req.type === 'p95')!
    expect(verdict.checks.filter((c) => !c.pass)).toEqual([time(verdict)])
    expect(time(verdict).value).toBe(Math.max(...cases!.all.map((c) => time(c.verdict).value)))
    expect(cases!.all.some((c) => c.verdict.ok < verdict.ok)).toBe(true)
  })

  it('sem servidor na folha, roda uma vez e reprova', () => {
    const level = sheet('embarque')
    const res = runTest(level.preset, level)
    expect(res.cases).toBeUndefined()
    expect(res.verdict.passed).toBe(false)
  })

  it('servidores sem banco nenhum, em que tudo falha, também dão um laudo', () => {
    const level = sheet('embarque')
    const d = new Draft(level)
    const lb = d.add('lb', 260, 300)
    d.wire('client-1', lb).wire(lb, d.add('server', 480, 100)).wire(lb, d.add('server', 480, 300))
    const res = runTest(d.design, level)
    expect(res.verdict.passed).toBe(false)
    expect(res.cases!.all).toHaveLength(2)
  })
})

describe('assistir aos outros ensaios', () => {
  const open = () => {
    game.set((s) => ({ ...s, levelId: 'ultimo-dia', mode: 'edit', designs: { ...s.designs, 'ultimo-dia': sacrifice }, watching: null }))
    runSheet()
  }

  it('só depois do laudo, e sem mudar o resultado nem contar outra revisão', () => {
    open()
    watchCase(0)
    expect(game.get().watching).toBeNull()

    reveal()
    const { result, revisions } = game.get()
    expect(result!.verdict.passed).toBe(false)
    watchCase(0)
    const s = game.get()
    expect(shownVerdict(s)!.passed).toBe(true)
    expect(shownRun(s)).toBe(result!.cases!.all[0].run)
    expect(clock.t).toBe(0)
    reveal()
    expect(game.get().result!.verdict.passed).toBe(false)
    expect(game.get().revisions).toBe(revisions)
    expect(game.get().progress['ultimo-dia']?.passed).toBe(false)
  })

  it('de volta ao desenho, as anotações são as do pior caso', () => {
    open()
    reveal()
    watchCase(0)
    backToDrawing()
    expect(game.get().watching).toBeNull()
    expect(shownVerdict(game.get())).toBe(game.get().result!.verdict)
  })
})
