import { describe, expect, it } from 'vitest'
import { levelById } from '../game/levels.ts'
import { fingerprint } from '../game/score.ts'
import { restore, setChoice, setMachine } from './design.ts'
import { balanceOf } from './pieces.ts'
import { simulate } from './simulate.ts'
import type { Balance, Design, Level, MachineId, PieceNode, ScenarioEvent, SimRun, Stream } from './types.ts'

/**
 * O algoritmo do balanceador, no modo avançado: rodízio simples, rodízio ponderado e
 * menos conexões. E o servidor com defeito, que responde erro na hora sem sair do ar:
 * é o ponto fraco do menos conexões.
 */

const USERS: PieceNode = { id: 'client-1', kind: 'client', tag: '', x: 0, y: 0, fixed: true }

/** Usuários → balanceador → um servidor em cada máquina dada → banco. */
function farm(machines: MachineId[], balance?: Balance): Design {
  const servers = machines.map((machine, i): PieceNode => ({ id: `server-${i + 1}`, kind: 'server', tag: '', x: 0, y: 0, machine }))
  const lb: PieceNode = { id: 'lb-1', kind: 'lb', tag: '', x: 0, y: 0, ...(balance ? { balance } : {}) }
  const db: PieceNode = { id: 'db-1', kind: 'db', tag: '', x: 0, y: 0, machine: 'C8' }
  const pairs: [string, string][] = [['client-1', 'lb-1'], ...servers.flatMap((s): [string, string][] => [['lb-1', s.id], [s.id, 'db-1']])]
  return { nodes: [USERS, lb, ...servers, db], wires: pairs.map(([from, to]) => ({ id: `${from}>${to}`, from, to })) }
}

function sheet(traffic: Stream[], events: ScenarioEvent[] = []): Level {
  return {
    id: 'teste',
    number: 1,
    seed: 5,
    duration: 20,
    drain: 10,
    traffic: { 'client-1': traffic },
    events,
    phases: [],
    requirements: [],
    inventory: { lb: 1, server: 6, db: 1 },
    packets: { read: { mb: 1, mem: 50 }, static: { mb: 0.5, mem: 80 }, job: { mb: 2, mem: 400 } },
    preset: { nodes: [USERS], wires: [] },
  }
}

/** Quantos pedidos cada servidor recebeu, na ordem do desenho. */
function received(run: SimRun, design: Design): number[] {
  return design.nodes.flatMap((n, i) => (n.kind === 'server' ? [run.stats[i].received] : []))
}

const LIGHT: Stream[] = [{ kind: 'read', rate: [[0, 12]] }]
/** Leves e pesados misturados: 8 leves e 1,5 pesado por segundo. */
const MIXED: Stream[] = [
  { kind: 'static', rate: [[0, 8]] },
  { kind: 'job', rate: [[0, 1.5]] },
]
/** Metade dos pedidos é demorada: perto deles, o erro na hora parece folga. */
const SLOW: Stream[] = [
  { kind: 'static', rate: [[0, 3]] },
  { kind: 'job', rate: [[0, 3]] },
]

describe('algoritmo do balanceador', () => {
  it('balanceador novo começa em rodízio simples', () => {
    expect(balanceOf({})).toBe('round')
  })

  it('rodízio simples: um pedido pra cada servidor, do tamanho que for', () => {
    const design = farm(['C8', 'C2', 'C2'], 'round')
    const [big, a, b] = received(simulate(design, sheet(LIGHT)), design)
    expect(Math.abs(big - a)).toBeLessThanOrEqual(1)
    expect(Math.abs(a - b)).toBeLessThanOrEqual(1)
  })

  it('sem escolha nenhuma, vale o rodízio simples', () => {
    const chosen = farm(['C8', 'C2', 'C2'], 'round')
    const untouched = farm(['C8', 'C2', 'C2'])
    expect(received(simulate(untouched, sheet(LIGHT)), untouched)).toEqual(received(simulate(chosen, sheet(LIGHT)), chosen))
  })

  it('rodízio ponderado: cada servidor recebe em proporção aos núcleos', () => {
    const design = farm(['C8', 'C2', 'C2'], 'weighted')
    const [big, a, b] = received(simulate(design, sheet(LIGHT)), design)
    const total = big + a + b
    // 8 núcleos de 12: dois terços. Os dois pequenos, um sexto cada.
    expect(big / total).toBeCloseTo(8 / 12, 1)
    expect(a / total).toBeCloseTo(2 / 12, 1)
    expect(b / total).toBeCloseTo(2 / 12, 1)
  })

  it('menos conexões: desvia do servidor que está preso em pedidos demorados', () => {
    // Pedidos pesados (2 MB tratados ali mesmo: mais de 2 s de núcleo) no meio de leves, em máquinas de 2 núcleos.
    const p95 = (balance: Balance): number => {
      const design = farm(['C2', 'C2', 'C2', 'C2'], balance)
      const times = simulate(design, sheet(MIXED))
        .reqs.filter((r) => r.ok && r.kind === 'static')
        .map((r) => r.t1 - r.t0)
        .sort((a, b) => a - b)
      return times[Math.ceil(times.length * 0.95) - 1]
    }
    // No rodízio o leve cai atrás de dois pesados e espera; no menos conexões ele vai pro servidor livre.
    expect(p95('least')).toBeLessThan(p95('round') - 500)
  })

  it('com máquinas iguais, o ponderado é o próprio rodízio simples', () => {
    const round = farm(['C2', 'C2', 'C2'], 'round')
    const weighted = farm(['C2', 'C2', 'C2'], 'weighted')
    expect(received(simulate(weighted, sheet(LIGHT)), weighted)).toEqual(received(simulate(round, sheet(LIGHT)), round))
  })

  it('no modo básico a escolha não existe: vale o rodízio pelo tamanho', () => {
    const basic: Level = { ...sheet(LIGHT), packets: undefined, resize: true }
    const withSizes = (balance?: Balance): Design => {
      const d = farm(['G1', 'G1'], balance)
      return { ...d, nodes: d.nodes.map((n) => (n.id === 'server-1' ? { id: n.id, kind: n.kind, tag: '', x: 0, y: 0, size: 2 as const } : n)) }
    }
    const a = withSizes('round')
    const b = withSizes('least')
    expect(received(simulate(a, basic), a)).toEqual(received(simulate(b, basic), b))
    const [medium, small] = received(simulate(a, basic), a)
    expect(medium).toBeGreaterThan(small * 1.8)
  })
})

describe('servidor com defeito', () => {
  const FAULT: ScenarioEvent[] = [{ at: 8, type: 'fault', target: { id: 'server-1' }, recoverAfter: 6 }]
  const failed = (run: SimRun) => run.reqs.filter((r) => !r.ok)

  it('responde erro na hora, só enquanto dura o defeito', () => {
    const design = farm(['C2', 'C2', 'C2', 'C2'], 'round')
    const run = simulate(design, sheet(LIGHT, FAULT))
    const lost = failed(run)
    expect(lost.length).toBeGreaterThan(10)
    expect(new Set(lost.map((r) => r.reason))).toEqual(new Set(['fault']))
    // Chegaram no servidor entre 8 s e 14 s, e o erro voltou sem esperar nada.
    for (const r of lost) {
      expect(r.t0).toBeGreaterThan(7000)
      expect(r.t0).toBeLessThan(14_000)
      expect(r.t1 - r.t0).toBeLessThan(1100)
    }
  })

  it('ninguém percebe: o balanceador continua mandando a parte dele', () => {
    const design = farm(['C2', 'C2', 'C2', 'C2'], 'round')
    const run = simulate(design, sheet(LIGHT, FAULT))
    expect(run.events.some((e) => e.code === 'detected')).toBe(false)
    expect(run.events.map((e) => e.code)).toEqual(expect.arrayContaining(['fault', 'fixed']))
    const [broken, ...others] = received(run, design)
    for (const n of others) expect(Math.abs(broken - n)).toBeLessThanOrEqual(1)
  })

  it('no rodízio o estrago fica num servidor: um quarto dos pedidos daquele trecho', () => {
    const design = farm(['C2', 'C2', 'C2', 'C2'], 'round')
    const run = simulate(design, sheet(LIGHT, FAULT))
    const during = run.reqs.filter((r) => r.t0 >= 8000 && r.t0 < 13_500)
    const share = during.filter((r) => !r.ok).length / during.length
    expect(share).toBeGreaterThan(0.2)
    expect(share).toBeLessThan(0.3)
  })

  it('no menos conexões, quem erra rápido parece o mais livre e atrai bem mais que a parte dele', () => {
    const lost = (balance: Balance): number => {
      const design = farm(['C2', 'C2', 'C2', 'C2', 'C2'], balance)
      return failed(simulate(design, sheet(SLOW, FAULT))).filter((r) => r.reason === 'fault').length
    }
    // Com 5 servidores a parte de cada um é um quinto. O menos conexões manda bem mais que isso.
    expect(lost('least')).toBeGreaterThan(lost('round') * 1.5)
  })

  it('e a narração avisa que o balanceador está sendo atraído', () => {
    const least = farm(['C2', 'C2', 'C2', 'C2', 'C2'], 'least')
    const round = farm(['C2', 'C2', 'C2', 'C2', 'C2'], 'round')
    expect(simulate(least, sheet(SLOW, FAULT)).events.some((e) => e.code === 'lured')).toBe(true)
    expect(simulate(round, sheet(SLOW, FAULT)).events.some((e) => e.code === 'lured')).toBe(false)
  })

  it('com um servidor só não tem atração: ele já recebia tudo', () => {
    const alone = simulate(farm(['C2'], 'least'), sheet(SLOW, FAULT))
    expect(alone.events.some((e) => e.code === 'fault')).toBe(true)
    expect(alone.events.some((e) => e.code === 'lured')).toBe(false)
  })

  it('marca os quadros do defeito à parte de fora do ar', () => {
    const design = farm(['C2', 'C2'], 'round')
    const run = simulate(design, sheet(LIGHT, FAULT))
    const at = (seconds: number) => run.frames.up[Math.round((seconds * 1000) / run.frames.dt) * run.frames.n + 2]
    expect(at(5)).toBe(1)
    expect(at(10)).toBe(2)
    expect(at(16)).toBe(1)
  })
})

describe('o algoritmo no desenho', () => {
  const advanced = levelById('embarque')
  const basic = levelById('pane-as-seis')
  const lbOf = (design: Design) => design.nodes.find((n) => n.kind === 'lb')

  /** A prancha com um balanceador a mais, se ela ainda não tem. */
  function withLb(level: Level): Design {
    const preset = structuredClone(level.preset)
    if (lbOf(preset)) return preset
    return { nodes: [...preset.nodes, { id: 'lb-1', kind: 'lb', tag: '', x: 260, y: 300 }], wires: preset.wires }
  }

  it('só o balanceador tem algoritmo, e o rodízio simples não fica escrito', () => {
    const design = withLb(advanced)
    const least = setChoice(design, 'lb-1', 'balance', 'least')
    expect(lbOf(least)?.balance).toBe('least')
    expect(lbOf(setChoice(least, 'lb-1', 'balance', 'round'))).not.toHaveProperty('balance')
    expect(setChoice(design, 'client-1', 'balance', 'least')).toBe(design)
    expect(setChoice(design, 'lb-1', 'balance', 'aleatorio' as Balance)).toBe(design)
  })

  it('o desenho guardado mantém o algoritmo, e recusa um que não existe', () => {
    const least = setChoice(withLb(advanced), 'lb-1', 'balance', 'least')
    expect(lbOf(restore(least, advanced))?.balance).toBe('least')
    const broken = { ...least, nodes: least.nodes.map((n) => (n.kind === 'lb' ? { ...n, balance: 'aleatorio' } : n)) }
    expect(restore(broken, advanced)).toEqual(advanced.preset)
  })

  it('prancha do modo básico não aceita algoritmo', () => {
    const design = withLb(basic)
    const forged = { ...design, nodes: design.nodes.map((n) => (n.kind === 'lb' ? { ...n, balance: 'least' } : n)) }
    expect(restore(forged, basic)).toEqual(basic.preset)
  })

  it('duas soluções que só mudam no algoritmo são soluções diferentes', () => {
    const design = withLb(advanced)
    expect(fingerprint(setChoice(design, 'lb-1', 'balance', 'least'))).not.toBe(fingerprint(design))
    expect(fingerprint(setChoice(design, 'lb-1', 'balance', 'weighted'))).not.toBe(fingerprint(setChoice(design, 'lb-1', 'balance', 'least')))
  })

  it('máquina travada pela prancha não troca, nem no desenho guardado', () => {
    const level: Level = {
      ...advanced,
      preset: { nodes: [...advanced.preset.nodes, { id: 'server-1', kind: 'server', tag: 'A', x: 480, y: 300, machine: 'C8', fixed: true, locked: true }], wires: [] },
    }
    expect(setMachine(level.preset, 'server-1', 'G1')).toBe(level.preset)
    const kept = restore(level.preset, level)
    expect(kept.nodes.find((n) => n.id === 'server-1')).toMatchObject({ machine: 'C8', locked: true })
    const forged = { ...level.preset, nodes: level.preset.nodes.map((n) => (n.id === 'server-1' ? { ...n, machine: 'M8' } : n)) }
    expect(restore(forged, level)).toEqual(level.preset)
  })
})
