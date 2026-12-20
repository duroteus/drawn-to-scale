import type { Design } from '../engine/types.ts'
import { createStore } from '../state/store.ts'
import { markOf, pendingOf } from './pending.ts'
import type { LevelOnline, ProfileEntry } from './stats.ts'

export type { Author, Board, BoardEntry, GalleryEntry, LevelOnline, ProfileEntry } from './stats.ts'

/**
 * O lado online do jogo: entrar com o GitHub, a galeria de soluções e o progresso
 * guardado na conta. É opcional de ponta a ponta. Num build sem o login configurado
 * (GITHUB_CLIENT_ID e GITHUB_CLIENT_SECRET, ver vite.config.ts), nada daqui aparece e o
 * jogo funciona igual. Sem entrar, também: só não vê a galeria.
 *
 * Não há ranking. Quem resolve uma prancha vê quanto custaram as soluções dos outros e
 * como elas foram desenhadas. Copiar não tira nada de ninguém, então não há o que
 * trapacear.
 *
 * Tudo passa pela API do próprio site (server/api.ts), login incluído: a sessão fica
 * num cookie que esta página não lê. O navegador nunca manda custo nem resultado: manda
 * o desenho, e o servidor roda o ensaio de novo pra calcular.
 */

/** O build sabe se o servidor tem o login do GitHub configurado (vite.config.ts). */
const LOGIN = import.meta.env.VITE_LOGIN === '1'
/**
 * Só no desenvolvimento: entra direto com este id, sem GitHub (o servidor precisa de
 * DEV_AUTH=1). Serve pra jogar e testar a parte online sem uma conta de verdade.
 */
const DEV_USER = import.meta.env.DEV ? (import.meta.env.VITE_DEV_USER as string | undefined) : undefined

/** A parte online existe neste build? */
export const ONLINE = Boolean(LOGIN || DEV_USER)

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
  /** `null`: o servidor não respondeu da última vez (a tela avisa em vez de esperar pra sempre). */
  levels: Record<string, LevelOnline | null | undefined>
  sent: Sent | null
  /** As soluções guardadas na conta. `undefined`: ainda não pediu; `null`: o servidor não respondeu. */
  profile?: ProfileEntry[] | null
}

export const online = createStore<OnlineState>({ player: null, levels: {}, sent: null })

// ───────────── login ─────────────

function setPlayer(player: Player | null): void {
  const was = online.get().player
  if (was?.id === player?.id && was?.name === player?.name && was?.avatar === player?.avatar) return
  online.set((s) => ({ ...s, player, levels: was?.id === player?.id ? s.levels : {}, sent: was?.id === player?.id ? s.sent : null, profile: was?.id === player?.id ? s.profile : undefined }))
  if (player && was?.id !== player.id) setTimeout(() => whenSignedIn?.(), 0)
}

/** Quem quer saber quando alguém entra (o estado do jogo junta o progresso e manda as soluções). */
let whenSignedIn: (() => void) | null = null
export function onSignIn(fn: () => void): void {
  whenSignedIn = fn
}

/** Descobre quem está jogando: a sessão, se houver, veio da volta do GitHub. */
export function startOnline(): void {
  if (DEV_USER) {
    setPlayer({ id: DEV_USER, name: DEV_USER, avatar: null })
    return
  }
  if (!LOGIN) return
  void fetch('/api/auth/me')
    .then((res) => (res.ok ? (res.json() as Promise<{ player: Player | null }>) : null))
    .then((data) => setPlayer(data?.player ?? null))
    .catch(() => {
      // Sem rede: segue como visitante.
    })
}

/** Vai pro GitHub e volta pra esta mesma página, já com a sessão. */
export function signIn(): void {
  if (!LOGIN) return
  location.assign(`/api/auth/start?back=${encodeURIComponent(location.pathname + location.search)}`)
}

export async function signOut(): Promise<void> {
  if (LOGIN) await fetch('/api/auth/logout', { method: 'POST' }).catch(() => null)
  setPlayer(null)
}

// ───────────── API do site ─────────────

/** Chama a API do site com a identidade de quem está jogando. */
async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set('content-type', 'application/json')
  // A sessão vai sozinha, no cookie.
  if (DEV_USER) headers.set('x-dev-user', DEV_USER)
  return fetch(`/api/${path}`, { ...init, headers })
}

/** Carrega o que a parte online sabe de uma prancha: os custos e, pra quem já resolveu, a galeria. */
export async function loadLevel(levelId: string): Promise<void> {
  if (!ONLINE) return
  // Tentando de novo depois de uma falha: volta a mostrar que está carregando.
  if (online.get().levels[levelId] === null) online.set((s) => ({ ...s, levels: { ...s.levels, [levelId]: undefined } }))
  try {
    const res = await api(`level?id=${encodeURIComponent(levelId)}`)
    if (!res.ok) throw new Error(String(res.status))
    const data = (await res.json()) as LevelOnline
    online.set((s) => ({ ...s, levels: { ...s.levels, [levelId]: data } }))
  } catch {
    // Sem rede ou servidor fora: se já tinha o que mostrar, fica; se não, a tela avisa.
    online.set((s) => (s.levels[levelId] ? s : { ...s, levels: { ...s.levels, [levelId]: null } }))
  }
}

// ───────────── o que já foi pra galeria ─────────────

const SENT_KEY = 'prancheta:sent'

/**
 * O que esta conta já resolveu com a galeria, neste aparelho: folha → marca do envio
 * (ver pending.ts). Fica guardado entre visitas. Outra conta no mesmo aparelho começa do zero.
 */
function doneOf(player: string): Record<string, string> {
  try {
    const saved = JSON.parse(localStorage.getItem(SENT_KEY) ?? 'null') as { player?: unknown; done?: unknown } | null
    if (saved?.player === player && saved.done && typeof saved.done === 'object') return saved.done as Record<string, string>
  } catch {
    // Sem armazenamento, ou dado corrompido: é como se nada tivesse sido mandado.
  }
  return {}
}

function remember(player: string, levelId: string, mark: string): void {
  try {
    localStorage.setItem(SENT_KEY, JSON.stringify({ player, done: { ...doneOf(player), [levelId]: mark } }))
  } catch {
    // Sem armazenamento: na próxima visita o envio é refeito, e o servidor só mantém o que já tem.
  }
}

/**
 * Manda uma solução aprovada pra galeria. Só vale pra quem entrou; quem joga como
 * visitante segue sem galeria. O servidor devolve o resultado que ele mesmo calculou.
 * Devolve como o envio terminou (`null` pra quem não entrou).
 */
export async function submit(levelId: string, design: Design, quiet = false): Promise<Exclude<Sent['state'], 'sending'> | null> {
  const player = online.get().player
  if (!ONLINE || !player) return null
  if (!quiet) online.set((s) => ({ ...s, sent: { levelId, state: 'sending' } }))
  let sent: Exclude<Sent, { state: 'sending' }>
  // O servidor deu a palavra final sobre este desenho: guardou, manteve o que já tinha, ou
  // recusou porque ele não vale pra folha. Mandar de novo não muda nada.
  let settled = false
  try {
    const res = await api('submit', { method: 'POST', body: JSON.stringify({ levelId, design }) })
    const data = (await res.json().catch(() => null)) as { saved?: boolean; score?: { cost: number } } | null
    if (res.status === 429) sent = { levelId, state: 'too-many' }
    else if (!res.ok || !data?.score) sent = { levelId, state: 'failed' }
    else sent = { levelId, state: data.saved ? 'saved' : 'kept', cost: data.score.cost }
    settled = Boolean(res.ok && data?.score) || res.status === 422
  } catch {
    sent = { levelId, state: 'failed' }
  }
  if (settled) {
    const mark = markOf(levelId, design)
    if (mark) remember(player.id, levelId, mark)
  }
  if (!quiet) online.set((s) => ({ ...s, sent }))
  await loadLevel(levelId)
  if (online.get().profile !== undefined) void loadProfile()
  return sent.state
}

/**
 * Leva pra galeria as melhores soluções guardadas que a conta ainda não tem: as feitas
 * como visitante, ou em outro aparelho. Pula o que já foi mandado e o desenho que não
 * vale mais pra folha de hoje. Manda uma de cada vez, poucas por visita, pra nunca chegar
 * perto do limite de envios por minuto do servidor: o resto vai na próxima.
 */
export async function sendPending(bests: [levelId: string, design: Design][]): Promise<void> {
  const player = online.get().player
  if (!ONLINE || !player) return
  const { send, drop } = pendingOf(bests, doneOf(player.id))
  for (const p of drop) remember(player.id, p.levelId, p.mark)
  for (const p of send) {
    // Saiu da conta no meio, ou o servidor pediu calma: o resto fica pra próxima visita.
    if (online.get().player?.id !== player.id) return
    if ((await submit(p.levelId, p.design, true)) === 'too-many') return
  }
}

/** Carrega as soluções guardadas na conta e onde cada uma está hoje. */
export async function loadProfile(): Promise<void> {
  if (!online.get().player) return
  if (online.get().profile === null) online.set((s) => ({ ...s, profile: undefined }))
  try {
    const res = await api('profile')
    if (!res.ok) throw new Error(String(res.status))
    const data = (await res.json()) as { entries: ProfileEntry[] }
    online.set((s) => ({ ...s, profile: data.entries }))
  } catch {
    online.set((s) => (s.profile ? s : { ...s, profile: null }))
  }
}

// ───────────── a medalha que a pessoa já viu ─────────────

const SEEN = 'drawn-medals'
type MedalName = 'gold' | 'silver' | 'bronze'
const WORTH: Record<MedalName, number> = { gold: 3, silver: 2, bronze: 1 }

function seenMedals(): Record<string, MedalName> {
  try {
    return (JSON.parse(localStorage.getItem(SEEN) ?? '{}') ?? {}) as Record<string, MedalName>
  } catch {
    return {}
  }
}

/**
 * No modo avançado a medalha muda quando alguém manda coisa melhor. Pra poder dizer
 * "você tinha ouro", o navegador lembra a melhor medalha que já mostrou em cada prancha.
 * Devolve a medalha de antes, se era melhor que a de agora; senão, null.
 */
export function medalBefore(levelId: string, now: MedalName): MedalName | null {
  const was = seenMedals()[levelId]
  return was && WORTH[was] > WORTH[now] ? was : null
}

/** Anota a medalha que a pessoa acabou de ver. Depois de avisar da queda, a de agora vira a referência. */
export function rememberMedal(levelId: string, now: MedalName): void {
  const all = seenMedals()
  if (all[levelId] === now) return
  try {
    localStorage.setItem(SEEN, JSON.stringify({ ...all, [levelId]: now }))
  } catch {
    // Sem armazenamento: só não avisa da queda.
  }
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
