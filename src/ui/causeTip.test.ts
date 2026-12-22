import { describe, expect, it } from 'vitest'
import { runTest } from '../engine/evaluate.ts'
import type { Cause, Design } from '../engine/types.ts'
import { levelById } from '../game/levels.ts'
import { scopeOf } from '../game/scope.ts'
import { solve } from '../game/solutions.ts'
import { en } from '../i18n/en.ts'
import { pt } from '../i18n/pt.ts'
import { tell } from './causeTip.ts'

/** A solução de "Saiu o resultado" com o aplicativo tentando na hora: o banco lota de tentativa repetida. */
const level = levelById('resultado')
const solved = solve(level)
const design: Design = { ...solved, nodes: solved.nodes.map((n) => (n.kind === 'client' ? { ...n, retry: 'now' as const } : n)) }
const SERVER = design.nodes.findIndex((n) => n.kind === 'server')
const TWIN = design.nodes.findLastIndex((n) => n.kind === 'server')
const DB = design.nodes.findIndex((n) => n.kind === 'db')
const scope = scopeOf(level, design)
const texts = (causes: Cause[], t = pt) => tell(t, causes, design, scope)

describe('duas causas da mesma peça, na mesma dica', () => {
  const waste = { kind: 'again' as const, count: 252, of: 357 }
  const silent: Cause = { reason: 'no-answer', node: DB, count: 77, job: false, after: 3000, tries: 4, waste }
  const full: Cause = { reason: 'memory', node: DB, count: 6, job: false, waste }

  it('conta a repetição e o conselho uma vez só', () => {
    const [first, second] = texts([silent, full])
    expect(first.why).toContain('252 eram tentativas repetidas')
    expect(first.fix).toContain('o aplicativo precisa insistir menos')
    expect(second).toEqual({
      why: 'O Banco tem 4 GB de memória, e cada pedido ocupa um pedaço dela enquanto está lá dentro, esperando ou sendo atendido. Quando o próximo não cabe, é recusado na hora.',
      fix: 'A saída é a mesma de cima.',
      note: '',
    })
    expect(texts([silent, full], en)[1].fix).toBe('The way out is the same as above.')
  })

  it('sozinha, cada uma conta tudo', () => {
    const [alone] = texts([full])
    expect(alone.why).toContain('252 eram tentativas repetidas')
    expect(alone.fix).toContain('o aplicativo precisa insistir menos')
  })

  it('o vizinho com folga também aparece uma vez só', () => {
    const [first, second] = texts([
      { reason: 'timeout', node: SERVER, count: 9, job: false, spare: TWIN },
      { reason: 'memory', node: SERVER, count: 4, job: false, spare: TWIN },
    ])
    expect(first.why).toContain('tinha núcleo livre')
    expect(second.why).not.toContain('núcleo livre')
    expect(second.fix).toBe('A saída é a mesma de cima.')
  })

  it('com conselhos diferentes, cada causa fica com o seu', () => {
    const causes = (['memory', 'down'] as const).map((reason): Cause => ({ reason, node: SERVER, count: 9, job: false }))
    expect(texts(causes).map(({ fix }) => fix)).toEqual(causes.map((cause) => pt.advise(cause, design, scope).fix))
  })

  it('vale pro que o ensaio de verdade devolve', () => {
    const causes = runTest(design, level).verdict.causes.filter((c) => c.node === DB)
    expect(causes.length).toBeGreaterThan(1)
    const all = texts(causes.slice(0, 2))
      .map(({ why, fix }) => `${why} ${fix}`)
      .join(' ')
    expect(all.match(/tentativas repetidas/g)).toHaveLength(1)
    expect(all.match(/insistir menos/g)).toHaveLength(1)
  })
})
