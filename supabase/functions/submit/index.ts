// A única porta de entrada da galeria de soluções.
//
// O navegador manda só o desenho e a prancha. O custo não vem de fora: a função roda o
// ensaio de novo, com o mesmo motor do jogo (empacotado em _shared/score.js pelo
// `npm run build:score`), e grava o que ela mesma calculou. Como o ensaio é
// determinístico, não tem como mandar um resultado inventado.
import { withSupabase } from '@supabase/server'
import { compareScores, scoreDesign } from '../_shared/score.js'

/** O maior desenho aceito, em bytes de JSON: o maior desenho de verdade tem uns 6 KB. */
const MAX_DESIGN = 50_000

/** Quantos envios cada pessoa pode fazer por minuto. Jogando, ninguém chega perto. */
const PER_MINUTE = 10

interface Score {
  levelId: string
  version: string
  passed: boolean
  cost: number
  success: number
  p95: number | null
  pieces: number
  wires: number
  fingerprint: string
}

/** O nome e a foto que o GitHub ou o Google mandaram. Só pra mostrar na galeria. */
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

    const db = ctx.supabaseAdmin

    // Limite de frequência: conta os envios do último minuto e registra este.
    const since = new Date(Date.now() - 60_000).toISOString()
    const recent = await db.from('submissions').select('at', { count: 'exact', head: true }).eq('user_id', userId).gte('at', since)
    if (recent.error) return Response.json({ error: 'db' }, { status: 500 })
    if ((recent.count ?? 0) >= PER_MINUTE) return Response.json({ error: 'too-many' }, { status: 429 })
    const logged = await db.from('submissions').insert({ user_id: userId })
    if (logged.error) return Response.json({ error: 'db' }, { status: 500 })
    // O registro só serve pro último minuto: o que for de antes de uma hora atrás sai.
    await db.from('submissions').delete().eq('user_id', userId).lt('at', new Date(Date.now() - 3_600_000).toISOString())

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
    // Reprovado não entra na galeria, mas o resultado volta pro jogo mostrar.
    if (!score.passed) return Response.json({ saved: false, score })

    const { data: old, error: readError } = await db
      .from('scores')
      .select('level_id, level_version, passed, cost, success, p95, pieces, wires, fingerprint')
      .eq('user_id', userId)
      .eq('level_id', score.levelId)
      .maybeSingle()
    if (readError) return Response.json({ error: 'db' }, { status: 500 })
    // Só troca se a nova for melhor que a guardada. Guardada de outra versão da prancha
    // não vale mais: a nova entra no lugar.
    if (old && old.level_version === score.version && compareScores({ ...old, levelId: old.level_id }, score) <= 0) {
      return Response.json({ saved: false, score })
    }

    const meta = (ctx.jwtClaims?.user_metadata ?? {}) as Record<string, unknown>
    const profile = await db.from('profiles').upsert({ id: userId, ...identity(meta, ctx.userClaims?.email), updated_at: new Date().toISOString() })
    if (profile.error) return Response.json({ error: 'db' }, { status: 500 })

    const saved = await db.from('scores').upsert({
      user_id: userId,
      level_id: score.levelId,
      level_version: score.version,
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
