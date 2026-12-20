import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { db } from './db.ts'

/**
 * Quem está jogando. O login é com o GitHub, direto, sem serviço no meio: o site manda
 * a pessoa pro GitHub, o GitHub devolve um código, o servidor troca o código pelos dados
 * públicos dela (id, nome, foto) e guarda numa sessão assinada, num cookie que o
 * JavaScript da página não lê. Nada do que o jogador manda no corpo do pedido decide
 * quem ele é.
 *
 * Precisa de GITHUB_CLIENT_ID e GITHUB_CLIENT_SECRET (de um OAuth App do GitHub). A
 * chave que assina a sessão sai do segredo: trocar o segredo desloga todo mundo.
 *
 * Só no desenvolvimento, com DEV_AUTH=1 e fora da Vercel, dá pra dizer quem é pelo
 * cabeçalho `x-dev-user`: assim o jogo e os testes rodam sem conta no GitHub.
 */
const DEV = process.env.DEV_AUTH === '1' && !process.env.VERCEL

/** De onde o jogo pode mandar pedidos que mudam alguma coisa (proteção contra sites forjando pedidos). */
const ORIGINS = (process.env.APP_ORIGINS ?? 'https://www.drawntoscale.dev,https://drawntoscale.dev,https://drawn-to-scale.vercel.app')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

const SESSION = 'dts_session'
const PENDING = 'dts_login'
/** Quanto a sessão dura. Depois disso, é entrar de novo (um clique, se o GitHub lembrar). */
const SESSION_DAYS = 30
/** Quanto tempo a pessoa tem pra voltar do GitHub. */
const PENDING_MINUTES = 10

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } })

function keys(): { id: string; secret: string } | null {
  const id = process.env.GITHUB_CLIENT_ID?.trim()
  const secret = process.env.GITHUB_CLIENT_SECRET?.trim()
  return id && secret ? { id, secret } : null
}

/** O login existe neste servidor? */
export function loginReady(): boolean {
  return keys() !== null
}

// ───────────── assinatura ─────────────

const b64 = (data: Buffer | string) => Buffer.from(data).toString('base64url')

function signingKey(): Buffer | null {
  const k = keys()
  return k ? createHmac('sha256', k.secret).update('drawn-to-scale:sessao').digest() : null
}

/** `dados.assinatura`, com os dados em JSON. */
export function seal(payload: object, key: Buffer): string {
  const body = b64(JSON.stringify(payload))
  return `${body}.${b64(createHmac('sha256', key).update(body).digest())}`
}

/** Os dados, se a assinatura confere e o prazo (`exp`, em segundos) não passou. */
export function unseal<T extends { exp: number }>(value: string | undefined, key: Buffer, now = Date.now()): T | null {
  if (!value) return null
  const [body, sig, extra] = value.split('.')
  if (!body || !sig || extra !== undefined) return null
  const want = createHmac('sha256', key).update(body).digest()
  const got = Buffer.from(sig, 'base64url')
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T
    return typeof data?.exp === 'number' && data.exp * 1000 > now ? data : null
  } catch {
    return null
  }
}

// ───────────── cookies ─────────────

function cookiesOf(req: Request): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const at = part.indexOf('=')
    if (at > 0) out[part.slice(0, at).trim()] = part.slice(at + 1).trim()
  }
  return out
}

function cookie(req: Request, name: string, value: string, maxAge: number, path = '/'): string {
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : ''
  return `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`
}

// ───────────── quem é ─────────────

/** O pedido veio de uma página do próprio jogo? Só conta pra pedidos que mudam algo. */
function sameSite(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD') return true
  const origin = req.headers.get('origin')
  if (!origin) return false
  return ORIGINS.includes(origin) || (!process.env.VERCEL && /^http:\/\/localhost:\d+$/.test(origin))
}

/** O id de quem fez o pedido ("gh:123"), ou `null` se ninguém entrou. */
export async function whoIs(req: Request): Promise<string | null> {
  if (DEV) {
    const id = req.headers.get('x-dev-user')?.trim()
    return id ? id.slice(0, 64) : null
  }
  const key = signingKey()
  if (!key || !sameSite(req)) return null
  return unseal<{ sub: string; exp: number }>(cookiesOf(req)[SESSION], key)?.sub ?? null
}

/** Garante que quem manda uma solução tem nome na galeria (no login de verdade, ele já tem). */
export async function ensureProfile(userId: string): Promise<void> {
  await db().query('insert into profiles (id, name, avatar_url) values ($1, $2, null) on conflict (id) do nothing', [userId, userId.slice(0, 60)])
}

// ───────────── o caminho do login ─────────────

/** Pra onde voltar depois de entrar: só um caminho deste site. */
export function safeBack(value: string | null): string {
  if (!value || value.length > 300 || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/'
  return value
}

const callbackOf = (req: Request) => `${new URL(req.url).origin}/api/auth/callback`

/** GET /api/auth/start?back=/…: manda pro GitHub, guardando num cookie como conferir a volta. */
function start(req: Request): Response {
  const k = keys()
  const key = signingKey()
  if (!k || !key) return json({ error: 'off' }, 503)
  const state = b64(randomBytes(24))
  const verifier = b64(randomBytes(32))
  const back = safeBack(new URL(req.url).searchParams.get('back'))
  const exp = Math.floor(Date.now() / 1000) + PENDING_MINUTES * 60
  const to = new URL('https://github.com/login/oauth/authorize')
  to.searchParams.set('client_id', k.id)
  to.searchParams.set('redirect_uri', callbackOf(req))
  to.searchParams.set('state', state)
  to.searchParams.set('code_challenge', b64(createHash('sha256').update(verifier).digest()))
  to.searchParams.set('code_challenge_method', 'S256')
  to.searchParams.set('allow_signup', 'true')
  return new Response(null, {
    status: 302,
    headers: {
      location: to.toString(),
      'cache-control': 'no-store',
      'set-cookie': cookie(req, PENDING, seal({ state, verifier, back, exp }, key), PENDING_MINUTES * 60, '/api/auth'),
    },
  })
}

interface GitHubUser {
  id: number
  login: string
  name: string | null
  avatar_url: string | null
}

/** Troca o código pelo token e o token pelos dados públicos da pessoa. O token não é guardado. */
async function gitHubUser(code: string, verifier: string, redirect: string): Promise<GitHubUser | null> {
  const k = keys()
  if (!k) return null
  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: k.id, client_secret: k.secret, code, code_verifier: verifier, redirect_uri: redirect }),
  })
  const token = (await tokenRes.json().catch(() => null)) as { access_token?: string; error?: string } | null
  if (!token?.access_token) {
    console.error('github token', tokenRes.status, token?.error)
    return null
  }
  const userRes = await fetch('https://api.github.com/user', {
    headers: { authorization: `Bearer ${token.access_token}`, accept: 'application/vnd.github+json', 'user-agent': 'drawn-to-scale' },
  })
  const user = (await userRes.json().catch(() => null)) as GitHubUser | null
  if (!userRes.ok || typeof user?.id !== 'number' || typeof user.login !== 'string') {
    console.error('github user', userRes.status)
    return null
  }
  return user
}

/** O nome e a foto que vão pra galeria. */
export function profileFrom(user: GitHubUser): { name: string; avatar_url: string | null } {
  const name = (user.name?.trim() || user.login).slice(0, 60)
  const avatar = user.avatar_url?.trim() ?? ''
  return { name, avatar_url: avatar.startsWith('https://') && avatar.length <= 500 ? avatar : null }
}

/** GET /api/auth/callback: a volta do GitHub. Confere, cria a sessão e devolve pro jogo. */
async function callback(req: Request): Promise<Response> {
  const key = signingKey()
  if (!key) return json({ error: 'off' }, 503)
  const url = new URL(req.url)
  const pending = unseal<{ state: string; verifier: string; back: string; exp: number }>(cookiesOf(req)[PENDING], key)
  const clear = cookie(req, PENDING, '', 0, '/api/auth')
  const back = (to: string, session?: string) => {
    const headers = new Headers({ location: to, 'cache-control': 'no-store' })
    headers.append('set-cookie', clear)
    if (session) headers.append('set-cookie', session)
    return new Response(null, { status: 302, headers })
  }

  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  // Sem o cookie, com o estado trocado ou sem código (a pessoa recusou): volta sem entrar.
  if (!pending || !code || !state || state !== pending.state) return back(pending ? safeBack(pending.back) : '/')

  const user = await gitHubUser(code, pending.verifier, callbackOf(req))
  if (!user) return back(safeBack(pending.back))

  const id = `gh:${user.id}`
  const profile = profileFrom(user)
  await db().query(
    `insert into profiles (id, name, avatar_url, updated_at) values ($1, $2, $3, now())
     on conflict (id) do update set name = excluded.name, avatar_url = excluded.avatar_url, updated_at = now()`,
    [id, profile.name, profile.avatar_url],
  )
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86_400
  return back(safeBack(pending.back), cookie(req, SESSION, seal({ sub: id, exp }, key), SESSION_DAYS * 86_400))
}

/** GET /api/auth/me: quem entrou, com nome e foto, ou `null`. */
async function me(req: Request): Promise<Response> {
  const id = await whoIs(req)
  if (!id) return json({ player: null })
  const res = await db().query<{ name: string; avatar_url: string | null }>('select name, avatar_url from profiles where id = $1', [id])
  const row = res.rows[0]
  return json({ player: row ? { id, name: row.name, avatar: row.avatar_url } : null })
}

/** POST /api/auth/logout: apaga a sessão. */
function logout(req: Request): Response {
  if (!sameSite(req)) return json({ error: 'origin' }, 403)
  return json({ ok: true }, 200, { 'set-cookie': cookie(req, SESSION, '', 0) })
}

/** As rotas de /api/auth/*. `null` se o caminho não é delas. */
export async function auth(req: Request, path: string): Promise<Response | null> {
  if (path === '/api/auth/start') return req.method === 'GET' ? start(req) : json({ error: 'method' }, 405)
  if (path === '/api/auth/callback') return req.method === 'GET' ? await callback(req) : json({ error: 'method' }, 405)
  if (path === '/api/auth/me') return req.method === 'GET' ? await me(req) : json({ error: 'method' }, 405)
  if (path === '/api/auth/logout') return req.method === 'POST' ? logout(req) : json({ error: 'method' }, 405)
  return null
}
