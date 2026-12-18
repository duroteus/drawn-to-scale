import type { SupabaseClient } from '@supabase/supabase-js'
import type { Design } from '../engine/types.ts'
import { levelById } from '../game/levels.ts'
import { levelVersion } from '../game/score.ts'
import { createStore } from '../state/store.ts'

/**
 * O lado online do jogo: entrar com GitHub ou Google, a galeria de soluções e o
 * progresso guardado na conta. É opcional de ponta a ponta. Sem as chaves do Supabase
 * no build (VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY), nada daqui aparece e o
 * jogo funciona igual. Sem entrar, também: só não vê a galeria.
 *
 * Não há ranking. Quem resolve uma prancha vê quanto custaram as soluções dos outros e
 * como elas foram desenhadas. Copiar não tira nada de ninguém, então não há o que
 * trapacear.
 *
 * O navegador nunca manda custo nem resultado: manda o desenho, e a função `submit`
 * roda o ensaio de novo pra calcular (supabase/functions/submit).
 */

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** A parte online existe neste build? */
export const ONLINE = Boolean(URL && KEY)

export type Provider = 'github' | 'google'

export interface Player {
  id: string
  name: string
  avatar: string | null
}

/** Quem desenhou uma solução da galeria. */
export interface Author {
  name: string
  avatar: string | null
}

/** Um desenho da galeria. Desenhos iguais (as mesmas peças e ligações) viram um só. */
export interface GalleryEntry {
  fingerprint: string
  cost: number
  p95: number | null
  authors: Author[]
  design: Design | null
  mine: boolean
}

/** O que a parte online sabe de uma prancha, na versão atual dela. */
export interface LevelOnline {
  /** Quantas pessoas resolveram com cada custo, do mais barato pro mais caro. */
  costs: { cost: number; players: number }[]
  /** O custo da melhor solução de quem joga, se já está na galeria. */
  mine: number | null
  /** Os desenhos dos outros. `null` enquanto quem joga não resolveu a prancha. */
  gallery: GalleryEntry[] | null
}

/** O que aconteceu com a última solução mandada pra galeria. */
export type Sent =
  | { levelId: string; state: 'sending' }
  | { levelId: string; state: 'saved' | 'kept'; cost: number }
  | { levelId: string; state: 'failed' | 'too-many' }

export interface OnlineState {
  player: Player | null
  levels: Record<string, LevelOnline>
  sent: Sent | null
}

export const online = createStore<OnlineState>({ player: null, levels: {}, sent: null })

// ───────────── cliente ─────────────

let client: Promise<SupabaseClient> | null = null

/** O cliente do Supabase, carregado só quando a parte online existe (fica fora do pacote principal). */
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
      online.set((s) => ({ ...s, player, levels: was?.id === player?.id ? s.levels : {} }))
      // Fora do callback: o cliente ainda está segurando a sessão aqui dentro.
      if (player && was?.id !== player.id) setTimeout(() => whenSignedIn?.(), 0)
    })
    return c
  })
  return client
}

/** Quem quer saber quando alguém entra (o estado do jogo junta o progresso e manda as soluções). */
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
  online.set((s) => ({ ...s, player: null, sent: null, levels: {} }))
}

// ───────────── galeria e custos ─────────────

/** Quantas soluções a galeria busca por prancha (depois de juntar as iguais, sobram menos). */
const FETCH = 200

interface ScoreRecord {
  user_id: string
  cost: number
  p95: number | null
  fingerprint: string
  profiles: { name: string; avatar_url: string | null } | null
  solutions: { design: Design } | null
}

/** Carrega o que a parte online sabe de uma prancha: os custos e, pra quem já resolveu, a galeria. */
export async function loadLevel(levelId: string): Promise<void> {
  const c = await supabase()
  if (!c) return
  const version = levelVersion(levelById(levelId))
  const costs = await c.from('level_costs').select('cost, players').eq('level_id', levelId).eq('level_version', version).order('cost')
  if (costs.error) return

  const me = online.get().player
  let mine: number | null = null
  let gallery: GalleryEntry[] | null = null
  if (me) {
    const found = await c.from('scores').select('cost').eq('user_id', me.id).eq('level_id', levelId).eq('level_version', version).eq('passed', true).maybeSingle()
    if (!found.error && found.data) mine = (found.data as { cost: number }).cost
  }
  if (me && mine !== null) {
    const res = await c
      .from('scores')
      .select('user_id, cost, p95, fingerprint, profiles(name, avatar_url), solutions(design)')
      .eq('level_id', levelId)
      .eq('level_version', version)
      .eq('passed', true)
      .order('cost')
      .order('p95', { nullsFirst: false })
      .limit(FETCH)
    if (!res.error) gallery = groupGallery(res.data as unknown as ScoreRecord[], me.id)
  }

  online.set((s) => ({ ...s, levels: { ...s.levels, [levelId]: { costs: costs.data as LevelOnline['costs'], mine, gallery } } }))
}

/** Junta as soluções iguais: o mesmo desenho aparece uma vez, com todo mundo que chegou nele. */
export function groupGallery(rows: ScoreRecord[], me: string): GalleryEntry[] {
  const byPrint = new Map<string, GalleryEntry>()
  for (const r of rows) {
    let entry = byPrint.get(r.fingerprint)
    if (!entry) {
      entry = { fingerprint: r.fingerprint, cost: r.cost, p95: r.p95, authors: [], design: r.solutions?.design ?? null, mine: false }
      byPrint.set(r.fingerprint, entry)
    }
    if (r.user_id === me) entry.mine = true
    if (r.profiles) entry.authors.push({ name: r.profiles.name, avatar: r.profiles.avatar_url })
  }
  return [...byPrint.values()].sort((a, b) => a.cost - b.cost || b.authors.length - a.authors.length)
}

/**
 * Manda uma solução aprovada pra galeria. Só vale pra quem entrou; quem joga como
 * visitante segue sem galeria. A função devolve o resultado que ela mesma calculou.
 */
export async function submit(levelId: string, design: Design, quiet = false): Promise<void> {
  const c = await supabase()
  if (!c || !online.get().player) return
  if (!quiet) online.set((s) => ({ ...s, sent: { levelId, state: 'sending' } }))
  const { data, error } = await c.functions.invoke('submit', { body: { levelId, design } })
  if (!quiet) {
    const tooMany = (error as { context?: Response } | null)?.context?.status === 429
    const sent: Sent = error || !data?.score ? { levelId, state: tooMany ? 'too-many' : 'failed' } : { levelId, state: data.saved ? 'saved' : 'kept', cost: data.score.cost }
    online.set((s) => ({ ...s, sent }))
  }
  await loadLevel(levelId)
}

// ───────────── progresso na conta ─────────────

/** O progresso guardado na conta de quem entrou, ou `null` se ainda não tem. */
export async function pullSave(): Promise<unknown> {
  const c = await supabase()
  const me = online.get().player
  if (!c || !me) return null
  const res = await c.from('saves').select('data').eq('user_id', me.id).maybeSingle()
  if (res.error || !res.data) return null
  return (res.data as { data: unknown }).data
}

/** Guarda o progresso na conta de quem entrou. */
export async function pushSave(data: unknown): Promise<boolean> {
  const c = await supabase()
  const me = online.get().player
  if (!c || !me) return false
  const res = await c.from('saves').upsert({ user_id: me.id, data, updated_at: new Date().toISOString() })
  return !res.error
}
