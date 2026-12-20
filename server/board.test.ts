import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { levelById } from '../src/game/levels.ts'
import { levelVersion, scoreDesign } from '../src/game/score.ts'
import { solve } from '../src/game/solutions.ts'

// O banco é de mentira: cada teste diz o que as consultas devolvem, na ordem.
const query = vi.fn()
vi.mock('./db.ts', () => ({ db: () => ({ query }) }))

const { handle } = await import('./api.ts')
const { seal } = await import('./auth.ts')

const SITE = 'https://www.drawntoscale.dev'
const LAB = 'laboratorio'

function sessionOf(id: string): string {
  const key = createHmac('sha256', 'segredo-de-teste').update('drawn-to-scale:sessao').digest()
  return `dts_session=${seal({ sub: id, exp: Math.floor(Date.now() / 1000) + 60 }, key)}`
}

beforeEach(() => {
  vi.stubEnv('GITHUB_CLIENT_ID', 'cliente')
  vi.stubEnv('GITHUB_CLIENT_SECRET', 'segredo-de-teste')
  query.mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('a classificação do modo avançado', () => {
  it('devolve as notas em pontos, as melhores com nome e a marca de referência, sem desenho nenhum', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ points: 612, players: 1 }, { points: 407, players: 2 }] })
      .mockResolvedValueOnce({
        rows: [
          { user_id: 'gh:1', points: 612, cost: 480, p95: 1210, name: 'Ana', avatar_url: null },
          { user_id: 'gh:2', points: 407, cost: 640, p95: 1530, name: 'Bia', avatar_url: 'https://a/2' },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ points: 407 }] })
    const res = await handle(new Request(`${SITE}/api/level?id=${LAB}`, { headers: { cookie: sessionOf('gh:2') } }))
    const data = (await res.json()) as { costs: unknown[]; gallery: unknown; board: { notes: unknown; top: Record<string, unknown>[]; mine: number; reference: number } }
    expect(res.status).toBe(200)
    expect(data.costs).toEqual([])
    expect(data.gallery).toBeNull()
    expect(data.board.notes).toEqual([{ points: 61.2, players: 1 }, { points: 40.7, players: 2 }])
    expect(data.board.top).toEqual([
      { name: 'Ana', avatar: null, points: 61.2, cost: 480, p95: 1210, mine: false },
      { name: 'Bia', avatar: 'https://a/2', points: 40.7, cost: 640, p95: 1530, mine: true },
    ])
    expect(data.board.mine).toBe(40.7)
    // A referência é a nota da solução do próprio jogo, calculada pelo servidor.
    expect(data.board.reference).toBe(scoreDesign(LAB, solve(levelById(LAB)))?.points)
    expect(data.board.reference).toBeGreaterThan(0)
    expect(JSON.stringify(data)).not.toContain('nodes')
    // Só consulta notas da versão atual da prancha.
    expect(query.mock.calls[0][1]).toEqual([LAB, levelVersion(levelById(LAB))])
  })

  it('visitante vê as notas, sem a dele', async () => {
    query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] })
    const data = (await (await handle(new Request(`${SITE}/api/level?id=${LAB}`))).json()) as { board: { mine: number | null; top: unknown[] } }
    expect(data.board.mine).toBeNull()
    expect(data.board.top).toEqual([])
    expect(query).toHaveBeenCalledTimes(2)
  })
})

describe('guardar a nota', () => {
  it('grava a nota em décimos junto com a solução', async () => {
    const design = solve(levelById(LAB))
    const score = scoreDesign(LAB, design)!
    query.mockResolvedValue({ rows: [{ n: 0 }] })
    query
      .mockResolvedValueOnce({ rows: [{ n: 0 }] }) // envios no último minuto
      .mockResolvedValueOnce({ rows: [] }) // registra o envio
      .mockResolvedValueOnce({ rows: [] }) // limpa os antigos
      .mockResolvedValueOnce({ rows: [] }) // não tinha solução guardada
    const res = await handle(
      new Request(`${SITE}/api/submit`, { method: 'POST', headers: { cookie: sessionOf('gh:9'), origin: SITE }, body: JSON.stringify({ levelId: LAB, design }) }),
    )
    expect(await res.json()).toMatchObject({ saved: true, score: { points: score.points } })
    const insert = query.mock.calls.find((c) => String(c[0]).includes('insert into scores'))!
    expect(insert[1].at(-1)).toBe(Math.round(score.points! * 10))
  })

  it('não troca uma nota guardada por outra menor', async () => {
    const design = solve(levelById(LAB))
    const score = scoreDesign(LAB, design)!
    query
      .mockResolvedValueOnce({ rows: [{ n: 0 }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ level_version: score.version, passed: true, cost: 1, success: 1, p95: 1, pieces: 1, wires: 1, fingerprint: 'x', points: Math.round(score.points! * 10) + 50 }],
      })
    const res = await handle(
      new Request(`${SITE}/api/submit`, { method: 'POST', headers: { cookie: sessionOf('gh:9'), origin: SITE }, body: JSON.stringify({ levelId: LAB, design }) }),
    )
    expect(await res.json()).toMatchObject({ saved: false })
    expect(query.mock.calls.some((c) => String(c[0]).includes('insert into scores'))).toBe(false)
  })
})

describe('o perfil', () => {
  it('pede login', async () => {
    expect((await handle(new Request(`${SITE}/api/profile`))).status).toBe(401)
    expect(query).not.toHaveBeenCalled()
  })

  it('lista as soluções da conta, com a posição das notas e marcando as de prancha que mudou', async () => {
    const version = levelVersion(levelById(LAB))
    query
      .mockResolvedValueOnce({
        rows: [
          { level_id: LAB, level_version: version, cost: 640, points: 407 },
          { level_id: 'no-ar', level_version: levelVersion(levelById('no-ar')), cost: 300, points: null },
          { level_id: 'cardapio', level_version: 'versao-antiga', cost: 720, points: null },
          { level_id: 'prancha-que-nao-existe-mais', level_version: 'x', cost: 1, points: null },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ total: 14, ahead: 1 }] })
    const res = await handle(new Request(`${SITE}/api/profile`, { headers: { cookie: sessionOf('gh:2') } }))
    expect(await res.json()).toEqual({
      entries: [
        { levelId: LAB, cost: 640, points: 40.7, stale: false, position: 2, total: 14 },
        { levelId: 'no-ar', cost: 300, points: null, stale: false, position: null, total: null },
        { levelId: 'cardapio', cost: 720, points: null, stale: true, position: null, total: null },
      ],
    })
    expect(query.mock.calls[1][1]).toEqual([LAB, version, 407])
  })
})
