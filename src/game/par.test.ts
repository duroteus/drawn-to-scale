import { expect, test } from 'vitest'
import { restore } from '../engine/design.ts'
import { SIZABLE, SIZE_COSTS, SPECS } from '../engine/pieces.ts'
import type { Design, PieceKind, PieceNode, Size } from '../engine/types.ts'
import { SHEETS } from './levels.ts'
import { scoreDesign } from './score.ts'
import { PAR } from './medals.ts'

const SIZES: Size[] = [1, 2, 4]
const ORDER: PieceKind[] = ['client', 'cdn', 'limiter', 'lb', 'server', 'cache', 'db', 'replica', 'queue', 'worker', 'breaker', 'partner']

/** Multiconjuntos de tamanhos pra n peças iguais (ordem não importa). */
function multisets(n: number, opts: Size[]): Size[][] {
  if (n === 0) return [[]]
  const out: Size[][] = []
  const rec = (start: number, acc: Size[]) => {
    if (acc.length === n) return void out.push([...acc])
    for (let i = start; i < opts.length; i++) rec(i, [...acc, opts[i]])
  }
  rec(0, [])
  return out
}

function cost(kind: PieceKind, size: Size): number {
  return SIZABLE.includes(kind as never) ? SIZE_COSTS[kind as 'server'][SIZES.indexOf(size)] : SPECS[kind].cost
}

/**
 * Liga tudo o que dá, em camadas: cliente → CDN → limitador → balanceador → servidores → o
 * resto. O serviço de fora é chamado pelo disjuntor, quando há um.
 */
function wire(nodes: PieceNode[]): Design {
  const of = (k: PieceKind) => nodes.filter((n) => n.kind === k)
  const wires: { id: string; from: string; to: string }[] = []
  const add = (a: PieceNode, b: PieceNode) => wires.push({ id: `${a.id}>${b.id}`, from: a.id, to: b.id })
  const servers = of('server')
  const front = of('lb').length ? of('lb') : servers
  const limiter = of('limiter')[0]
  for (const c of of('client')) {
    if (of('cdn').length) for (const x of of('cdn')) add(c, x)
    else if (limiter) add(c, limiter)
    else for (const x of front) add(c, x)
  }
  for (const x of of('cdn')) {
    if (limiter) add(x, limiter)
    else for (const y of front) add(x, y)
  }
  if (limiter) for (const y of front) add(limiter, y)
  const guard = of('breaker')[0]
  for (const s of servers) {
    if (guard) add(s, guard)
    else for (const x of of('partner')) add(s, x)
  }
  if (guard) for (const x of of('partner')) add(guard, x)
  for (const l of of('lb')) for (const s of servers) add(l, s)
  for (const s of servers) for (const k of ['cache', 'db', 'replica', 'queue'] as PieceKind[]) for (const y of of(k)) add(s, y)
  for (const d of of('db')) for (const r of of('replica')) add(d, r)
  for (const q of of('queue')) for (const w of of('worker')) add(q, w)
  for (const w of of('worker')) for (const d of of('db')) add(w, d)
  return { nodes, wires }
}

/**
 * Refaz a busca do custo mínimo de cada folha: todas as combinações de peças e tamanhos
 * dentro do orçamento, ligadas do jeito mais completo que as regras deixam, da mais
 * barata pra mais cara, até a primeira que passa no ensaio.
 */
test('o custo mínimo de cada folha bate com PAR', () => {
  const found: Record<string, number | null> = {}
  // As pranchas do modo avançado não têm custo mínimo fixo: lá a régua são as soluções enviadas.
  for (const level of SHEETS.filter((l) => l.kind !== 'advanced')) {
    const preset = level.preset.nodes
    const inv = level.inventory
    // Escolhas por tipo: quantas peças a mais e os tamanhos de todas (presentes + novas).
    type Choice = { add: number; sizes: Size[] }
    const perKind: Record<string, Choice[]> = {}
    for (const kind of ORDER) {
      const have = preset.filter((n) => n.kind === kind).length
      const max = inv[kind] ?? 0
      const opts: Choice[] = []
      for (let add = 0; add <= max; add++) {
        const n = have + add
        const sizable = level.resize && SIZABLE.includes(kind as never)
        for (const sizes of sizable ? multisets(n, SIZES) : [Array(n).fill(1) as Size[]]) opts.push({ add, sizes })
      }
      perKind[kind] = opts
    }
    // Produto cartesiano, com custo.
    let combos: { pick: Record<string, Choice>; cost: number }[] = [{ pick: {}, cost: 0 }]
    for (const kind of ORDER) {
      const next: typeof combos = []
      for (const c of combos) for (const o of perKind[kind]) next.push({ pick: { ...c.pick, [kind]: o }, cost: c.cost + o.sizes.reduce((a, s) => a + cost(kind, s), 0) })
      combos = next
    }
    const budget = level.requirements.find((r) => r.type === 'budget')?.max ?? Infinity
    combos = combos.filter((c) => c.cost <= budget).sort((a, b) => a.cost - b.cost)
    let best: number | null = null
    for (const c of combos) {
      if (best !== null) break
      const nodes: PieceNode[] = []
      let x = 40
      for (const kind of ORDER) {
        const ch = c.pick[kind]
        const existing = preset.filter((n) => n.kind === kind)
        const all = [...existing.map((n) => ({ ...n }))]
        for (let i = 0; i < ch.add; i++) {
          const k = existing.length + i
          all.push({ id: `${kind}-${k + 1}`, kind, tag: kind === 'server' || kind === 'worker' ? String.fromCharCode(65 + k) : '', x: 0, y: 0 })
        }
        // Tamanhos: os maiores primeiro nas primeiras peças.
        const sizes = [...ch.sizes].sort((a, b) => b - a)
        all.forEach((n, i) => {
          n.x = Math.min(x, 960)
          n.y = 20 + i * 110
          if (sizes[i] && sizes[i] !== 1) n.size = sizes[i]
          else delete n.size
        })
        nodes.push(...all)
        x += 120
      }
      const s = scoreDesign(level.id, restore(wire(nodes), level))
      if (s?.passed) best = s.cost
    }
    found[level.id] = best
  }
  expect(found).toEqual(PAR)
}, 60_000)
