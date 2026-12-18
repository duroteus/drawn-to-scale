import type { Clerk } from '@clerk/clerk-js'
import type { Design } from '../engine/types.ts'
import { createStore } from '../state/store.ts'
import type { LevelOnline } from './stats.ts'

export type { Author, GalleryEntry, LevelOnline } from './stats.ts'

/**
 * O lado online do jogo: entrar com GitHub ou Google, a galeria de soluções e o
 * progresso guardado na conta. É opcional de ponta a ponta. Sem a chave do Clerk no
 * build (VITE_CLERK_PUBLISHABLE_KEY), nada daqui aparece e o jogo funciona igual. Sem
 * entrar, também: só não vê a galeria.
 *
 * Não há ranking. Quem resolve uma prancha vê quanto custaram as soluções dos outros e
 * como elas foram desenhadas. Copiar não tira nada de ninguém, então não há o que
 * trapacear.
 *
 * O login é do Clerk; o resto passa pela API do próprio site (server/api.ts). O
 * navegador nunca manda custo nem resultado: manda o desenho, e o servidor roda o
 * ensaio de novo pra calcular.
 */

const CLERK_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined
/**
 * Só no desenvolvimento: entra direto com este id, sem Clerk (o servidor precisa de
 * DEV_AUTH=1). Serve pra jogar e testar a parte online sem uma conta de verdade.
 */
const DEV_USER = import.meta.env.DEV ? (import.meta.env.VITE_DEV_USER as string | undefined) : undefined

/** A parte online existe neste build? */
export const ONLINE = Boolean(CLERK_KEY || DEV_USER)

export type Provider = 'github' | 'google'

export interface Player {
  id: string
  name: string
  avatar: string | null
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

// ───────────── login ─────────────

/** O parâmetro que marca a volta do GitHub ou do Google, pro Clerk terminar o login. */
const CALLBACK = 'entrando'

let clerk: Promise<Clerk> | null = null

/** O Clerk, carregado só quando a parte online existe (fica fora do pacote principal). */
function loadClerk(): Promise<Clerk> | null {
  if (!CLERK_KEY) return null
  clerk ??= import('@clerk/clerk-js').then(async ({ Clerk }) => {
    const c = new Clerk(CLERK_KEY)
    await c.load()
    c.addListener(({ user }) => setPlayer(user ? playerOf(user) : null))
    const url = new URL(location.href)
    if (url.searchParams.has(CALLBACK)) {
      url.searchParams.delete(CALLBACK)
      const home = url.pathname + url.search
      // Termina o login e tira o parâmetro do endereço, sem recarregar a página.
      await c.handleRedirectCallback({ signInFallbackRedirectUrl: home, signUpFallbackRedirectUrl: home }, async (to) => {
        history.replaceState(null, '', to.startsWith('http') ? new URL(to).pathname + new URL(to).search : to)
      })
    }
    setPlayer(c.user ? playerOf(c.user) : null)
    return c
  })
  return clerk
}

type ClerkUser = NonNullable<Clerk['user']>

function playerOf(user: ClerkUser): Player {
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  const email = user.primaryEmailAddress?.emailAddress
  return {
    id: user.id,
    name: text(user.fullName) ?? text(user.username) ?? text(user.firstName) ?? text(email?.split('@')[0]) ?? '',
    avatar: text(user.imageUrl),
  }
}

function setPlayer(player: Player | null): void {
  const was = online.get().player
  if (was?.id === player?.id && was?.name === player?.name && was?.avatar === player?.avatar) return
  online.set((s) => ({ ...s, player, levels: was?.id === player?.id ? s.levels : {}, sent: was?.id === player?.id ? s.sent : null }))
  if (player && was?.id !== player.id) setTimeout(() => whenSignedIn?.(), 0)
}

/** Quem quer saber quando alguém entra (o estado do jogo junta o progresso e manda as soluções). */
let whenSignedIn: (() => void) | null = null
export function onSignIn(fn: () => void): void {
  whenSignedIn = fn
}

/** Começa a sessão (e termina o login que voltou do GitHub ou do Google, se for o caso). */
export function startOnline(): void {
  if (DEV_USER) {
    setPlayer({ id: DEV_USER, name: DEV_USER, avatar: null })
    return
  }
  void loadClerk()
}

export async function signIn(provider: Provider): Promise<void> {
  const c = await loadClerk()
  if (!c?.client) return
  const back = new URL(location.href)
  back.hash = ''
  const home = back.toString()
  back.searchParams.set(CALLBACK, '1')
  await c.client.signIn.authenticateWithRedirect({ strategy: `oauth_${provider}`, redirectUrl: back.toString(), redirectUrlComplete: home })
}

export async function signOut(): Promise<void> {
  const c = await loadClerk()
  await c?.signOut()
  setPlayer(null)
}

// ───────────── API do site ─────────────

/** Chama a API do site com a identidade de quem está jogando. */
async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set('content-type', 'application/json')
  if (DEV_USER) headers.set('x-dev-user', DEV_USER)
  else {
    const token = await (await loadClerk())?.session?.getToken()
    if (token) headers.set('authorization', `Bearer ${token}`)
  }
  return fetch(`/api/${path}`, { ...init, headers })
}

/** Carrega o que a parte online sabe de uma prancha: os custos e, pra quem já resolveu, a galeria. */
export async function loadLevel(levelId: string): Promise<void> {
  if (!ONLINE) return
  try {
    const res = await api(`level?id=${encodeURIComponent(levelId)}`)
    if (!res.ok) return
    const data = (await res.json()) as LevelOnline
    online.set((s) => ({ ...s, levels: { ...s.levels, [levelId]: data } }))
  } catch {
    // Sem rede: a galeria fica como estava.
  }
}

/**
 * Manda uma solução aprovada pra galeria. Só vale pra quem entrou; quem joga como
 * visitante segue sem galeria. O servidor devolve o resultado que ele mesmo calculou.
 */
export async function submit(levelId: string, design: Design, quiet = false): Promise<void> {
  if (!ONLINE || !online.get().player) return
  if (!quiet) online.set((s) => ({ ...s, sent: { levelId, state: 'sending' } }))
  let sent: Sent
  try {
    const res = await api('submit', { method: 'POST', body: JSON.stringify({ levelId, design }) })
    const data = (await res.json().catch(() => null)) as { saved?: boolean; score?: { cost: number } } | null
    if (res.status === 429) sent = { levelId, state: 'too-many' }
    else if (!res.ok || !data?.score) sent = { levelId, state: 'failed' }
    else sent = { levelId, state: data.saved ? 'saved' : 'kept', cost: data.score.cost }
  } catch {
    sent = { levelId, state: 'failed' }
  }
  if (!quiet) online.set((s) => ({ ...s, sent }))
  await loadLevel(levelId)
}

// ───────────── progresso na conta ─────────────

/** O progresso guardado na conta de quem entrou, ou `null` se ainda não tem. */
export async function pullSave(): Promise<unknown> {
  if (!online.get().player) return null
  try {
    const res = await api('save')
    if (!res.ok) return null
    return ((await res.json()) as { data: unknown }).data
  } catch {
    return null
  }
}

/** Guarda o progresso na conta de quem entrou. */
export async function pushSave(data: unknown): Promise<boolean> {
  if (!online.get().player) return false
  try {
    const res = await api('save', { method: 'PUT', body: JSON.stringify(data) })
    return res.ok
  } catch {
    return false
  }
}
