import { createHash, createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// O banco é de mentira: o teste só olha o que o login manda gravar e ler.
const query = vi.fn()
vi.mock('./db.ts', () => ({ db: () => ({ query }) }))

const { handle } = await import('./api.ts')
const { profileFrom, safeBack, seal, unseal } = await import('./auth.ts')

const SITE = 'https://www.drawntoscale.dev'

beforeEach(() => {
  vi.stubEnv('GITHUB_CLIENT_ID', 'Iv1.cliente')
  vi.stubEnv('GITHUB_CLIENT_SECRET', 'segredo-de-teste')
  query.mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

/** Os cookies que a resposta pede pro navegador guardar, por nome. */
function setCookies(res: Response): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of res.headers.getSetCookie()) out[line.slice(0, line.indexOf('='))] = line
  return out
}
const valueOf = (line: string) => line.slice(line.indexOf('=') + 1, line.indexOf(';'))

/** Começa o login e devolve o cookie da ida e os parâmetros mandados pro GitHub. */
async function begin(back = '/?prancha=3') {
  const res = await handle(new Request(`${SITE}/api/auth/start?back=${encodeURIComponent(back)}`))
  const to = new URL(res.headers.get('location') ?? '')
  return { res, to, pending: valueOf(setCookies(res).dts_login) }
}

/** Um GitHub de mentira: devolve o token e depois a pessoa. */
function fakeGitHub(user: object = { id: 42, login: 'ana', name: 'Ana Souza', avatar_url: 'https://avatars.githubusercontent.com/u/42' }) {
  const fetch = vi.fn(async (url: string | URL, init?: RequestInit) => {
    if (String(url).startsWith('https://github.com/login/oauth/access_token')) {
      return Response.json({ access_token: 'gho_token', token_type: 'bearer', scope: '' })
    }
    if (String(url) === 'https://api.github.com/user') {
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer gho_token')
      return Response.json(user)
    }
    throw new Error(`pedido inesperado: ${String(url)}`)
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

describe('a assinatura da sessão', () => {
  const key = Buffer.from('chave-de-teste-com-trinta-e-dois!')
  const exp = Math.floor(Date.now() / 1000) + 60

  it('devolve os dados quando nada mudou', () => {
    expect(unseal(seal({ sub: 'gh:1', exp }, key), key)).toEqual({ sub: 'gh:1', exp })
  })

  it('recusa dados ou assinatura mexidos, chave errada, prazo vencido e lixo', () => {
    const good = seal({ sub: 'gh:1', exp }, key)
    const [body, sig] = good.split('.')
    const other = Buffer.from(JSON.stringify({ sub: 'gh:2', exp })).toString('base64url')
    expect(unseal(`${other}.${sig}`, key)).toBeNull()
    // Troca um caractere por outro diferente. Pôr um valor fixo no lugar podia coincidir com o original.
    const flipped = `${sig[0] === 'A' ? 'B' : 'A'}${sig.slice(1)}`
    expect(unseal(`${body}.${flipped}`, key)).toBeNull()
    expect(unseal(good, Buffer.from('outra-chave'))).toBeNull()
    expect(unseal(seal({ sub: 'gh:1', exp: exp - 120 }, key), key)).toBeNull()
    for (const junk of [undefined, '', 'a', 'a.b.c', `${body}.`, '.x']) expect(unseal(junk, key), String(junk)).toBeNull()
  })
})

describe('a volta depois de entrar', () => {
  it('só aceita um caminho deste site', () => {
    expect(safeBack('/?prancha=3')).toBe('/?prancha=3')
    expect(safeBack('/')).toBe('/')
    for (const bad of [null, '', 'https://mal.com', '//mal.com', '/\\mal.com', 'mal', `/${'a'.repeat(400)}`]) expect(safeBack(bad), String(bad)).toBe('/')
  })
})

describe('o nome e a foto da galeria', () => {
  it('usa o nome, ou o login quando não tem nome', () => {
    expect(profileFrom({ id: 1, login: 'ana', name: 'Ana Souza', avatar_url: 'https://a/1' })).toEqual({ name: 'Ana Souza', avatar_url: 'https://a/1' })
    expect(profileFrom({ id: 1, login: 'ana', name: null, avatar_url: null })).toEqual({ name: 'ana', avatar_url: null })
    expect(profileFrom({ id: 1, login: 'ana', name: '   ', avatar_url: 'http://a/1' })).toEqual({ name: 'ana', avatar_url: null })
    expect(profileFrom({ id: 1, login: 'ana', name: 'x'.repeat(80), avatar_url: null }).name).toHaveLength(60)
  })
})

describe('o login com o GitHub', () => {
  it('sem as chaves, não começa e ninguém entrou', async () => {
    vi.unstubAllEnvs()
    vi.stubEnv('GITHUB_CLIENT_ID', '')
    vi.stubEnv('GITHUB_CLIENT_SECRET', '')
    expect((await handle(new Request(`${SITE}/api/auth/start`))).status).toBe(503)
    expect(await (await handle(new Request(`${SITE}/api/auth/me`))).json()).toEqual({ player: null })
    expect(query).not.toHaveBeenCalled()
  })

  it('manda pro GitHub com estado e desafio, e guarda como conferir a volta', async () => {
    const { res, to, pending } = await begin()
    expect(res.status).toBe(302)
    expect(to.origin + to.pathname).toBe('https://github.com/login/oauth/authorize')
    expect(to.searchParams.get('client_id')).toBe('Iv1.cliente')
    expect(to.searchParams.get('redirect_uri')).toBe(`${SITE}/api/auth/callback`)
    expect(to.searchParams.get('code_challenge_method')).toBe('S256')
    expect(to.searchParams.get('state')).toMatch(/^[\w-]{32}$/)
    expect(to.searchParams.get('scope')).toBeNull()
    const line = setCookies(res).dts_login
    expect(line).toContain('HttpOnly')
    expect(line).toContain('Secure')
    expect(line).toContain('SameSite=Lax')
    expect(line).toContain('Path=/api/auth')
    expect(pending).toContain('.')
  })

  it('cada ida tem um estado diferente', async () => {
    const a = await begin()
    const b = await begin()
    expect(a.to.searchParams.get('state')).not.toBe(b.to.searchParams.get('state'))
  })

  it('volta com o código, cria a sessão e grava o nome e a foto', async () => {
    const { to, pending } = await begin('/?prancha=3')
    const fetch = fakeGitHub()
    query.mockResolvedValue({ rows: [] })
    const res = await handle(
      new Request(`${SITE}/api/auth/callback?code=abc&state=${to.searchParams.get('state')}`, { headers: { cookie: `dts_login=${pending}` } }),
    )
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/?prancha=3')

    // O GitHub recebe o verificador que bate com o desafio da ida.
    const body = new URLSearchParams(String(fetch.mock.calls[0][1]?.body))
    expect(body.get('code')).toBe('abc')
    expect(body.get('client_secret')).toBe('segredo-de-teste')
    const challenge = createHash('sha256').update(body.get('code_verifier') ?? '').digest('base64url')
    expect(challenge).toBe(to.searchParams.get('code_challenge'))

    expect(query.mock.calls[0][1]).toEqual(['gh:42', 'Ana Souza', 'https://avatars.githubusercontent.com/u/42'])
    const cookies = setCookies(res)
    expect(cookies.dts_login).toContain('Max-Age=0')
    expect(cookies.dts_session).toContain('HttpOnly')
    expect(cookies.dts_session).toContain('Max-Age=2592000')

    // Com a sessão, a pessoa é ela.
    query.mockResolvedValue({ rows: [{ name: 'Ana Souza', avatar_url: 'https://avatars.githubusercontent.com/u/42' }] })
    const me = await handle(new Request(`${SITE}/api/auth/me`, { headers: { cookie: `dts_session=${valueOf(cookies.dts_session)}` } }))
    expect(await me.json()).toEqual({ player: { id: 'gh:42', name: 'Ana Souza', avatar: 'https://avatars.githubusercontent.com/u/42' } })
  })

  it('não entra com o estado trocado, sem o cookie da ida ou quando a pessoa recusa', async () => {
    const { to, pending } = await begin('/?prancha=3')
    const fetch = fakeGitHub()
    const state = to.searchParams.get('state')
    const tries = [
      new Request(`${SITE}/api/auth/callback?code=abc&state=outro`, { headers: { cookie: `dts_login=${pending}` } }),
      new Request(`${SITE}/api/auth/callback?code=abc&state=${state}`),
      new Request(`${SITE}/api/auth/callback?error=access_denied&state=${state}`, { headers: { cookie: `dts_login=${pending}` } }),
    ]
    for (const req of tries) {
      const res = await handle(req)
      expect(res.status).toBe(302)
      expect(setCookies(res).dts_session).toBeUndefined()
    }
    expect(fetch).not.toHaveBeenCalled()
    expect(query).not.toHaveBeenCalled()
  })

  it('não entra se o GitHub não der o token', async () => {
    const { to, pending } = await begin()
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'bad_verification_code' })))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await handle(new Request(`${SITE}/api/auth/callback?code=velho&state=${to.searchParams.get('state')}`, { headers: { cookie: `dts_login=${pending}` } }))
    expect(res.status).toBe(302)
    expect(setCookies(res).dts_session).toBeUndefined()
    expect(query).not.toHaveBeenCalled()
  })

  it('sessão forjada não vale', async () => {
    const key = createHmac('sha256', 'outro-segredo').update('drawn-to-scale:sessao').digest()
    const fake = seal({ sub: 'gh:1', exp: Math.floor(Date.now() / 1000) + 60 }, key)
    const me = await handle(new Request(`${SITE}/api/auth/me`, { headers: { cookie: `dts_session=${fake}` } }))
    expect(await me.json()).toEqual({ player: null })
    expect(query).not.toHaveBeenCalled()
  })

  it('pedidos que mudam algo só valem vindos do próprio site', async () => {
    const key = createHmac('sha256', 'segredo-de-teste').update('drawn-to-scale:sessao').digest()
    const session = `dts_session=${seal({ sub: 'gh:42', exp: Math.floor(Date.now() / 1000) + 60 }, key)}`
    query.mockResolvedValue({ rows: [] })
    const save = (origin?: string) =>
      handle(new Request(`${SITE}/api/save`, { method: 'PUT', headers: { cookie: session, ...(origin ? { origin } : {}) }, body: '{"a":1}' }))
    expect((await save('https://mal.example')).status).toBe(401)
    expect((await save()).status).toBe(401)
    expect(query).not.toHaveBeenCalled()
    expect((await save(SITE)).status).toBe(200)
    expect(query.mock.calls[0][1]).toEqual(['gh:42', '{"a":1}'])
  })

  it('sair apaga a sessão, mas só a pedido do próprio site', async () => {
    const out = await handle(new Request(`${SITE}/api/auth/logout`, { method: 'POST', headers: { origin: SITE } }))
    expect(out.status).toBe(200)
    expect(setCookies(out).dts_session).toContain('Max-Age=0')
    expect((await handle(new Request(`${SITE}/api/auth/logout`, { method: 'POST', headers: { origin: 'https://mal.example' } }))).status).toBe(403)
    expect((await handle(new Request(`${SITE}/api/auth/logout`))).status).toBe(405)
  })
})
