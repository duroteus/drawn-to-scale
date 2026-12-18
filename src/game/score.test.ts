import { describe, expect, it } from 'vitest'
import { resizePiece } from '../engine/design.ts'
import { SHEETS, levelById } from './levels.ts'
import { compareScores, fingerprint, levelVersion, levelVersions, points, scoreDesign } from './score.ts'
import { Draft, shortener, solve } from './solutions.ts'

describe('nota de uma solução', () => {
  it('toda solução de referência passa e ganha nota', () => {
    for (const level of SHEETS) {
      const score = scoreDesign(level.id, JSON.parse(JSON.stringify(solve(level))))
      expect(score?.passed, level.id).toBe(true)
    }
  })

  it('é sempre a mesma pro mesmo desenho, e não depende das posições', () => {
    const level = levelById('saiu-no-jornal')
    const design = solve(level)
    const moved = { ...design, nodes: design.nodes.map((n) => ({ ...n, x: n.x + 40 })) }
    expect(scoreDesign(level.id, moved)).toEqual(scoreDesign(level.id, design))
  })

  it('recusa desenho que não vale pra prancha, em vez de dar nota pro desenho original', () => {
    const level = levelById('saiu-no-jornal')
    const design = solve(level)
    // Mais servidores do que o estoque deixa.
    const greedy = structuredClone(design)
    for (let i = 0; i < 5; i++) greedy.nodes.push({ id: `server-9${i}`, kind: 'server', tag: 'X', x: 0, y: 0 })
    expect(scoreDesign(level.id, greedy)).toBeNull()
    // Ligação proibida.
    const wrong = structuredClone(design)
    wrong.wires.push({ id: 'x', from: 'client-1', to: 'db-1' })
    expect(scoreDesign(level.id, wrong)).toBeNull()
    // Lixo e prancha que não existe.
    expect(scoreDesign(level.id, 'oi')).toBeNull()
    expect(scoreDesign(level.id, { nodes: 3 })).toBeNull()
    expect(scoreDesign('nao-existe', design)).toBeNull()
  })

  it('o desenho original da prancha também ganha nota (reprovada)', () => {
    const level = levelById('no-ar')
    expect(scoreDesign(level.id, level.preset)).toMatchObject({ passed: false, cost: 0 })
  })

  it('ganha quem passa gastando menos; no empate de custo, quem responde mais rápido', () => {
    // No encurtador, dois servidores já dão conta: mais barato que a solução de referência, com três.
    const level = levelById('encurtador-1')
    const two = new Draft(level)
    shortener(two, 1, 2)
    const cheap = scoreDesign(level.id, two.design)!
    const pricey = scoreDesign(level.id, solve(level))!
    const failed = scoreDesign(level.id, resizePiece(solve(level), 'db-1', 4))!
    expect([cheap.passed, pricey.passed, failed.passed]).toEqual([true, true, false])
    const order = [failed, pricey, cheap].sort(compareScores)
    expect(order.map((s) => s.cost)).toEqual([cheap.cost, pricey.cost, failed.cost])
    const faster = { ...cheap, p95: (cheap.p95 ?? 0) - 100 }
    expect([cheap, faster].sort(compareScores)[0]).toBe(faster)
  })

  it('dá pontos por passar e pela eficiência', () => {
    const level = levelById('saiu-no-jornal')
    const score = scoreDesign(level.id, solve(level))!
    expect(points(score, score.cost)).toBe(200)
    expect(points(score, score.cost / 2)).toBe(150)
    expect(points({ ...score, passed: false }, score.cost)).toBe(0)
  })

  it('o fingerprint ignora a ordem das listas', () => {
    const design = solve(levelById('saiu-no-jornal'))
    const shuffled = { nodes: [...design.nodes].reverse(), wires: [...design.wires].reverse() }
    expect(fingerprint(shuffled)).toBe(fingerprint(design))
  })
})

describe('versão da prancha', () => {
  it('é estável e diferente pra cada prancha', () => {
    const versions = levelVersions()
    expect(Object.keys(versions)).toHaveLength(SHEETS.length)
    expect(new Set(Object.values(versions)).size).toBe(SHEETS.length)
    expect(levelVersions()).toEqual(versions)
    for (const v of Object.values(versions)) expect(v).toMatch(/^[0-9a-f]{8}$/)
  })

  it('muda quando muda algo que mexe na nota, e vai junto com a nota', () => {
    const level = levelById('maquina-maior')
    const cheaper = { ...level, requirements: level.requirements.map((r) => (r.type === 'budget' ? { ...r, max: r.max - 10 } : r)) }
    expect(levelVersion(cheaper)).not.toBe(levelVersion(level))
    expect(scoreDesign(level.id, solve(level))?.version).toBe(levelVersion(level))
  })
})
