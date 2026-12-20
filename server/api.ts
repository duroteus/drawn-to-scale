import { SHEETS, levelById } from '../src/game/levels.ts'
import { compareScores, levelVersion, scoreDesign } from '../src/game/score.ts'
import type { Score } from '../src/game/score.ts'
import { groupGallery } from '../src/online/stats.ts'
import type { SolutionRow } from '../src/online/stats.ts'
import { profileOf, whoIs } from './auth.ts'
import { db } from './db.ts'
import { donate, donationStatus } from './donate.ts'

/**
 * A API do jogo. Quatro rotas, todas por aqui (api/*.js só repassa pra `handle`):
 *
 * - POST /api/submit: recebe um desenho aprovado, roda o ensaio de novo e guarda a
 *   melhor solução de cada jogador em cada prancha;
 * - GET /api/level?id=…: a distribuição de custos da prancha e, pra quem já resolveu,
 *   a galeria com os desenhos dos outros;
 * - GET e PUT /api/save: o progresso de quem entrou;
 * - POST e GET /api/donate: o apoio pelo cartão (server/donate.ts).
 *
 * O custo e o resultado nunca vêm de fora: o servidor recebe só o desenho e calcula com
 * o mesmo motor do jogo. Como o ensaio é determinístico, não tem como inventar.
 */

/** O maior desenho aceito, em bytes de JSON: o maior desenho de verdade tem uns 6 KB. */
const MAX_DESIGN = 50_000
/** O maior progresso aceito (o banco também confere). */
const MAX_SAVE = 300_000
/** O pedido de apoio é só moeda, valor e idioma. */
const MAX_DONATION = 500
/** Quantos envios cada pessoa pode fazer por minuto. Jogando, ninguém chega perto. */
const PER_MINUTE = 10
/** Quantas soluções a galeria busca por prancha (depois de juntar as iguais, sobram menos). */
const GALLERY = 200

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export async function handle(req: Request): Promise<Response> {
  const path = new URL(req.url).pathname.replace(/\/+$/, '')
  try {
    if (path === '/api/submit') return req.method === 'POST' ? await submit(req) : json({ error: 'method' }, 405)
    if (path === '/api/level') return req.method === 'GET' ? await level(req) : json({ error: 'method' }, 405)
    if (path === '/api/save') {
      if (req.method === 'GET') return await readSave(req)
      if (req.method === 'PUT') return await writeSave(req)
      return json({ error: 'method' }, 405)
    }
    if (path === '/api/donate') {
      if (req.method === 'GET') return await donationStatus(req)
      if (req.method === 'POST') return await donate(req, await bodyOf(req, MAX_DONATION))
      return json({ error: 'method' }, 405)
    }
    return json({ error: 'not-found' }, 404)
  } catch (err) {
    if (err instanceof BodyError) return json({ error: err.code }, err.status)
    console.error(err)
    return json({ error: 'server' }, 500)
  }
}

/** Lê o corpo do pedido com um limite de tamanho. */
async function bodyOf(req: Request, max: number): Promise<unknown> {
  const raw = await req.text()
  if (raw.length > max) throw new BodyError('too-big', 413)
  try {
    return JSON.parse(raw)
  } catch {
    throw new BodyError('json', 400)
  }
}

class BodyError extends Error {
  code: string
  status: number
  constructor(code: string, status: number) {
    super(code)
    this.code = code
    this.status = status
  }
}

async function submit(req: Request): Promise<Response> {
  const userId = await whoIs(req)
  if (!userId) return json({ error: 'auth' }, 401)
  const pool = db()

  // Limite de frequência: conta os envios do último minuto e registra este.
  const recent = await pool.query<{ n: number }>("select count(*)::int as n from submissions where user_id = $1 and at > now() - interval '1 minute'", [userId])
  if (recent.rows[0].n >= PER_MINUTE) return json({ error: 'too-many' }, 429)
  await pool.query('insert into submissions (user_id) values ($1)', [userId])
  // O registro só serve pro último minuto: o que for de antes de uma hora atrás sai.
  await pool.query("delete from submissions where user_id = $1 and at < now() - interval '1 hour'", [userId])

  let body: { levelId?: unknown; design?: unknown }
  try {
    body = (await bodyOf(req, MAX_DESIGN)) as typeof body
  } catch (err) {
    if (err instanceof BodyError) return json({ error: err.code }, err.status)
    throw err
  }
  if (typeof body?.levelId !== 'string') return json({ error: 'level' }, 400)

  const score = scoreDesign(body.levelId, body.design)
  if (!score) return json({ error: 'invalid' }, 422)
  // Reprovado não entra na galeria, mas o resultado volta pro jogo mostrar.
  if (!score.passed) return json({ saved: false, score })

  const old = await pool.query<{ level_version: string; passed: boolean; cost: number; success: number; p95: number | null; pieces: number; wires: number; fingerprint: string }>(
    'select level_version, passed, cost, success, p95, pieces, wires, fingerprint from scores where user_id = $1 and level_id = $2',
    [userId, score.levelId],
  )
  const kept = old.rows[0]
  // Só troca se a nova for melhor que a guardada. Guardada de outra versão da prancha não
  // vale mais: a nova entra no lugar.
  if (kept && kept.level_version === score.version && compareScores({ ...kept, levelId: score.levelId, version: kept.level_version } as Score, score) <= 0) {
    return json({ saved: false, score })
  }

  const profile = await profileOf(userId)
  await pool.query(
    `insert into profiles (id, name, avatar_url, updated_at) values ($1, $2, $3, now())
     on conflict (id) do update set name = excluded.name, avatar_url = excluded.avatar_url, updated_at = now()`,
    [userId, profile.name, profile.avatar_url],
  )
  await pool.query(
    `insert into scores (user_id, level_id, level_version, passed, cost, success, p95, pieces, wires, fingerprint, design, submitted_at)
     values ($1, $2, $3, true, $4, $5, $6, $7, $8, $9, $10, now())
     on conflict (user_id, level_id) do update set
       level_version = excluded.level_version, passed = true, cost = excluded.cost, success = excluded.success,
       p95 = excluded.p95, pieces = excluded.pieces, wires = excluded.wires, fingerprint = excluded.fingerprint,
       design = excluded.design, submitted_at = now()`,
    [userId, score.levelId, score.version, score.cost, score.success, score.p95, score.pieces, score.wires, score.fingerprint, JSON.stringify(body.design)],
  )
  return json({ saved: true, score })
}

async function level(req: Request): Promise<Response> {
  const id = new URL(req.url).searchParams.get('id') ?? ''
  if (!SHEETS.some((l) => l.id === id)) return json({ error: 'level' }, 400)
  const version = levelVersion(levelById(id))
  const userId = await whoIs(req)
  const pool = db()

  const costs = await pool.query<{ cost: number; players: number }>(
    'select cost, count(*)::int as players from scores where level_id = $1 and level_version = $2 and passed group by cost order by cost',
    [id, version],
  )
  let mine: number | null = null
  if (userId) {
    const found = await pool.query<{ cost: number }>('select cost from scores where user_id = $1 and level_id = $2 and level_version = $3 and passed', [userId, id, version])
    mine = found.rows[0]?.cost ?? null
  }
  // Os desenhos só saem pra quem já resolveu esta prancha.
  let gallery = null
  if (userId && mine !== null) {
    const rows = await pool.query<SolutionRow>(
      `select s.user_id, s.cost, s.p95, s.fingerprint, s.design, p.name, p.avatar_url
       from scores s join profiles p on p.id = s.user_id
       where s.level_id = $1 and s.level_version = $2 and s.passed
       order by s.cost, s.p95 nulls last, s.submitted_at
       limit ${GALLERY}`,
      [id, version],
    )
    gallery = groupGallery(rows.rows, userId)
  }
  return json({ costs: costs.rows, mine, gallery })
}

async function readSave(req: Request): Promise<Response> {
  const userId = await whoIs(req)
  if (!userId) return json({ error: 'auth' }, 401)
  const res = await db().query<{ data: unknown }>('select data from saves where user_id = $1', [userId])
  return json({ data: res.rows[0]?.data ?? null })
}

async function writeSave(req: Request): Promise<Response> {
  const userId = await whoIs(req)
  if (!userId) return json({ error: 'auth' }, 401)
  let data: unknown
  try {
    data = await bodyOf(req, MAX_SAVE)
  } catch (err) {
    if (err instanceof BodyError) return json({ error: err.code }, err.status)
    throw err
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return json({ error: 'save' }, 400)
  await db().query(
    `insert into saves (user_id, data, updated_at) values ($1, $2, now())
     on conflict (user_id) do update set data = excluded.data, updated_at = now()`,
    [userId, JSON.stringify(data)],
  )
  return json({ ok: true })
}
