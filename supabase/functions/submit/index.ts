// A única porta de entrada do placar.
//
// O navegador manda só o desenho e a prancha. A nota não vem de fora: a função roda o
// ensaio de novo, com o mesmo motor do jogo (empacotado em _shared/score.js pelo
// `npm run build:score`), e grava o que ela mesma calculou. Como o ensaio é
// determinístico, não tem como mandar um placar inventado.
import { withSupabase } from '@supabase/server'
import { compareScores, scoreDesign } from '../_shared/score.js'

/** O maior desenho aceito, em bytes de JSON: o maior desenho de verdade tem uns 6 KB. */
const MAX_DESIGN = 50_000

interface Score {
  levelId: string
  passed: boolean
  cost: number
  success: number
  p95: number | null
  pieces: number
  wires: number
  fingerprint: string
}

/** O nome e a foto que o GitHub ou o Google mandaram. Só pra mostrar no placar. */
function identity(meta: Record<string, unknown>, email: string | undefined): { name: string; avatar_url: string | null } {
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  const name = text(meta.full_name) ?? text(meta.name) ?? text(meta.user_name) ?? text(email?.split('@')[0]) ?? 'Anônimo'
  const avatar = text(meta.avatar_url) ?? text(meta.picture)
  return { name: name.slice(0, 60), avatar_url: avatar && avatar.length <= 500 && avatar.startsWith('https://') ? avatar : null }
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return Response.json({ error: 'method' }, { status: 405 })
    const userId = ctx.userClaims?.id
    if (!userId) return Response.json({ error: 'auth' }, { status: 401 })

    const raw = await req.text()
    if (raw.length > MAX_DESIGN) return Response.json({ error: 'too-big' }, { status: 413 })
    let body: { levelId?: unknown; design?: unknown }
    try {
      body = JSON.parse(raw)
    } catch {
      return Response.json({ error: 'json' }, { status: 400 })
    }
    if (typeof body.levelId !== 'string') return Response.json({ error: 'level' }, { status: 400 })

    const score = scoreDesign(body.levelId, body.design) as Score | null
    if (!score) return Response.json({ error: 'invalid' }, { status: 422 })
    // Reprovado não entra no placar, mas a nota volta pro jogo mostrar.
    if (!score.passed) return Response.json({ saved: false, score })

    const db = ctx.supabaseAdmin
    const { data: old, error: readError } = await db
      .from('scores')
      .select('level_id, passed, cost, success, p95, pieces, wires, fingerprint')
      .eq('user_id', userId)
      .eq('level_id', score.levelId)
      .maybeSingle()
    if (readError) return Response.json({ error: 'db' }, { status: 500 })
    // Só troca se a nova for melhor que a guardada.
    if (old && compareScores({ ...old, levelId: old.level_id }, score) <= 0) {
      return Response.json({ saved: false, score })
    }

    const meta = (ctx.jwtClaims?.user_metadata ?? {}) as Record<string, unknown>
    const profile = await db.from('profiles').upsert({ id: userId, ...identity(meta, ctx.userClaims?.email), updated_at: new Date().toISOString() })
    if (profile.error) return Response.json({ error: 'db' }, { status: 500 })

    const saved = await db.from('scores').upsert({
      user_id: userId,
      level_id: score.levelId,
      passed: true,
      cost: score.cost,
      success: score.success,
      p95: score.p95,
      pieces: score.pieces,
      wires: score.wires,
      fingerprint: score.fingerprint,
      submitted_at: new Date().toISOString(),
    })
    if (saved.error) return Response.json({ error: 'db' }, { status: 500 })
    const design = await db.from('solutions').upsert({ user_id: userId, level_id: score.levelId, design: body.design })
    if (design.error) return Response.json({ error: 'db' }, { status: 500 })

    return Response.json({ saved: true, score })
  }),
}
