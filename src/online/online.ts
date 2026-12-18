import type { SupabaseClient } from '@supabase/supabase-js'
import type { Design } from '../engine/types.ts'
import { createStore } from '../state/store.ts'

/**
 * O lado online do jogo: entrar com GitHub ou Google e o placar. É opcional de ponta a
 * ponta. Sem as chaves do Supabase no build (VITE_SUPABASE_URL e
 * VITE_SUPABASE_PUBLISHABLE_KEY), nada daqui aparece e o jogo funciona como antes. Sem
 * entrar, também: só não vai pro placar.
 *
 * O navegador nunca manda nota. Manda o desenho, e a função `submit` roda o ensaio de
 * novo pra calcular a nota (supabase/functions/submit).
 */

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** O placar existe neste build? */
export const ONLINE = Boolean(URL && KEY)

export type Provider = 'github' | 'google'

export interface Player {
  id: string
  name: string
  avatar: string | null
}

/** Uma linha do placar de uma prancha. */
export interface BoardRow {
  userId: string
  name: string
  avatar: string | null
  cost: number
  p95: number | null
  position: number
}

/** Uma linha do ranking geral. */
export interface RankRow {
  userId: string
  name: string
  avatar: string | null
  solved: number
  points: number
  position: number
}

/** O que aconteceu com a última solução mandada pro placar. */
export type Sent =
  | { levelId: string; state: 'sending' }
  | { levelId: string; state: 'saved' | 'kept'; cost: number }
  | { levelId: string; state: 'failed' }

export interface OnlineState {
  player: Player | null
  /** Placar por prancha: as primeiras linhas e a linha de quem está jogando. */
  boards: Record<string, { top: BoardRow[]; mine: BoardRow | null; total: number }>
  ranking: RankRow[] | null
  sent: Sent | null
}

export const online = createStore<OnlineState>({ player: null, boards: {}, ranking: null, sent: null })

// ───────────── cliente ─────────────

let client: Promise<SupabaseClient> | null = null

/** O cliente do Supabase, carregado só quando o placar existe (fica fora do pacote principal). */
function supabase(): Promise<SupabaseClient> | null {
  if (!ONLINE) return null
  client ??= import('@supabase/supabase-js').then(({ createClient }) => {
    const c = createClient(URL!, KEY!)
    c.auth.onAuthStateChange((_event, session) => {
      const user = session?.user
      const meta = (user?.user_metadata ?? {}) as Record<string, unknown>
      const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
      const player = user
        ? {
            id: user.id,
            name: text(meta.full_name) ?? text(meta.name) ?? text(meta.user_name) ?? user.email?.split('@')[0] ?? '',
            avatar: text(meta.avatar_url) ?? text(meta.picture),
          }
        : null
      const was = online.get().player
      online.set((s) => ({ ...s, player }))
      if (player && was?.id !== player.id) whenSignedIn?.()
    })
    return c
  })
  return client
}

/** Quem quer saber quando alguém entra (o estado do jogo manda as soluções que já tinha). */
let whenSignedIn: (() => void) | null = null
export function onSignIn(fn: () => void): void {
  whenSignedIn = fn
}

/** Começa a sessão (lê o login que voltou do GitHub ou do Google, se for o caso). */
export function startOnline(): void {
  void supabase()
}

export async function signIn(provider: Provider): Promise<void> {
  const c = await supabase()
  if (!c) return
  // Volta pra mesma página, sem o `?lang=` e sem fragmento: é o endereço que fica na lista de permitidos.
  await c.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + location.pathname } })
}

export async function signOut(): Promise<void> {
  const c = await supabase()
  if (!c) return
  await c.auth.signOut()
  online.set((s) => ({ ...s, player: null, sent: null }))
}

// ───────────── placar ─────────────

const TOP = 5

interface RankingRecord {
  user_id: string
  name: string
  avatar_url: string | null
  cost: number
  p95: number | null
  position: number
}

const row = (r: RankingRecord): BoardRow => ({
  userId: r.user_id,
  name: r.name,
  avatar: r.avatar_url,
  cost: r.cost,
  p95: r.p95,
  position: r.position,
})

/** Carrega o placar de uma prancha: as primeiras posições e a de quem está jogando. */
export async function loadBoard(levelId: string): Promise<void> {
  const c = await supabase()
  if (!c) return
  const fields = 'user_id, name, avatar_url, cost, p95, position'
  const top = await c.from('level_ranking').select(fields, { count: 'exact' }).eq('level_id', levelId).order('position').limit(TOP)
  if (top.error) return
  const me = online.get().player
  let mine: BoardRow | null = null
  if (me) {
    const found = await c.from('level_ranking').select(fields).eq('level_id', levelId).eq('user_id', me.id).maybeSingle()
    if (!found.error && found.data) mine = row(found.data as RankingRecord)
  }
  online.set((s) => ({
    ...s,
    boards: { ...s.boards, [levelId]: { top: (top.data as RankingRecord[]).map(row), mine, total: top.count ?? 0 } },
  }))
}

/** Carrega o ranking geral (os dez primeiros). */
export async function loadRanking(): Promise<void> {
  const c = await supabase()
  if (!c) return
  const res = await c.from('player_ranking').select('user_id, name, avatar_url, solved, points, position').order('position').limit(10)
  if (res.error) return
  const ranking = (res.data as (Omit<RankingRecord, 'cost' | 'p95'> & { solved: number; points: number })[]).map((r) => ({
    userId: r.user_id,
    name: r.name,
    avatar: r.avatar_url,
    solved: r.solved,
    points: r.points,
    position: r.position,
  }))
  online.set((s) => ({ ...s, ranking }))
}

/**
 * Manda uma solução aprovada pro placar. Só vale pra quem entrou; quem joga como
 * visitante segue sem placar. A função devolve a nota que ela mesma calculou.
 */
export async function submit(levelId: string, design: Design, quiet = false): Promise<void> {
  const c = await supabase()
  if (!c || !online.get().player) return
  if (!quiet) online.set((s) => ({ ...s, sent: { levelId, state: 'sending' } }))
  const { data, error } = await c.functions.invoke('submit', { body: { levelId, design } })
  if (!quiet) {
    const sent: Sent = error || !data?.score ? { levelId, state: 'failed' } : { levelId, state: data.saved ? 'saved' : 'kept', cost: data.score.cost }
    online.set((s) => ({ ...s, sent }))
  }
  await loadBoard(levelId)
}
