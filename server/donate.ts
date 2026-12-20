import { createHash } from 'node:crypto'
import { isCurrency, validAmount } from '../src/online/donation.ts'
import type { Currency } from '../src/online/donation.ts'
import { db } from './db.ts'

/**
 * O apoio pelo cartão, sem sair do jogo. O servidor cria uma sessão do Stripe Checkout no
 * modo embutido e devolve só o segredo dela; o formulário do cartão é montado pelo Stripe
 * dentro de um quadro (iframe) na página. O número do cartão nunca passa por este código.
 *
 * - POST /api/donate, com `{ currency, amount, locale }`: cria a sessão;
 * - GET /api/donate?session=…: diz se a sessão terminou paga. Só serve pra volta de um
 *   pagamento que precisou sair da página (o cartão normalmente não precisa).
 *
 * Sem STRIPE_SECRET_KEY, as duas rotas respondem que o apoio está desligado.
 */

const STRIPE = 'https://api.stripe.com/v1/checkout/sessions'
/** A versão da API fica fixa: os nomes dos parâmetros não mudam sozinhos por baixo do jogo. */
export const STRIPE_VERSION = '2026-12-16.endive'

/** Quantas sessões o mesmo endereço pode abrir. Quem está doando abre uma ou duas. */
const PER_MINUTE = 5
const PER_HOUR = 30

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export interface Donation {
  currency: Currency
  /** Em unidades inteiras da moeda. */
  amount: number
  locale: 'pt-BR' | 'en'
}

/** Confere o pedido que veio do navegador. Tudo que não for moeda e valor conhecidos é recusado. */
export function donationOf(body: unknown): Donation | null {
  if (!body || typeof body !== 'object') return null
  const { currency, amount, locale } = body as Record<string, unknown>
  if (!isCurrency(currency) || !validAmount(currency, amount)) return null
  return { currency, amount, locale: locale === 'en' ? 'en' : 'pt-BR' }
}

/** Os parâmetros da sessão, no formato de formulário que a API do Stripe recebe. */
export function sessionParams(donation: Donation, origin: string): URLSearchParams {
  const item = 'line_items[0]'
  return new URLSearchParams({
    mode: 'payment',
    ui_mode: 'embedded_page',
    // A página só muda se o meio de pagamento exigir (um redirecionamento do banco, por exemplo).
    redirect_on_completion: 'if_required',
    return_url: `${origin}/?apoio={CHECKOUT_SESSION_ID}`,
    submit_type: 'donate',
    locale: donation.locale,
    [`${item}[quantity]`]: '1',
    [`${item}[price_data][currency]`]: donation.currency,
    // O Stripe recebe o valor em centavos.
    [`${item}[price_data][unit_amount]`]: String(donation.amount * 100),
    [`${item}[price_data][product_data][name]`]: donation.locale === 'en' ? 'Support for Drawn to Scale' : 'Apoio ao Drawn to Scale',
  })
}

/** O formato dos ids de sessão do Checkout. Só o que tiver essa cara vai pra API do Stripe. */
export const isSessionId = (value: string): boolean => /^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(value)

/**
 * A chave do limite de frequência: o endereço de quem pediu, embaralhado. O endereço em
 * si não é guardado, e o registro some em uma hora. Na Vercel, `x-forwarded-for` é
 * escrito pela plataforma: quem pede não consegue forjar.
 */
export function clientKey(req: Request): string {
  const ip = req.headers.get('x-real-ip')?.trim() || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'sem-endereco'
  return `doar:${createHash('sha256').update(ip).digest('hex').slice(0, 32)}`
}

/** Passou do limite? Se não, registra este pedido. Usa a mesma tabela do envio de soluções. */
async function tooMany(key: string): Promise<boolean> {
  const pool = db()
  const recent = await pool.query<{ minute: number; hour: number }>(
    `select count(*) filter (where at > now() - interval '1 minute')::int as minute, count(*)::int as hour
     from submissions where user_id = $1 and at > now() - interval '1 hour'`,
    [key],
  )
  const { minute, hour } = recent.rows[0]
  if (minute >= PER_MINUTE || hour >= PER_HOUR) return true
  await pool.query('insert into submissions (user_id) values ($1)', [key])
  await pool.query("delete from submissions where user_id = $1 and at < now() - interval '1 hour'", [key])
  return false
}

async function stripe(key: string, url: string, body?: URLSearchParams): Promise<Record<string, unknown> | null> {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${key}`, 'stripe-version': STRIPE_VERSION },
    body,
  })
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (!res.ok || !data) {
    const error = (data?.error ?? {}) as Record<string, unknown>
    // A mensagem do Stripe diz o que recusou (moeda, parâmetro). A chave nunca aparece nela.
    console.error('stripe', res.status, error.type, error.code, error.message)
    return null
  }
  return data
}

export async function donate(req: Request, body: unknown): Promise<Response> {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) return json({ error: 'off' }, 503)
  const donation = donationOf(body)
  if (!donation) return json({ error: 'amount' }, 400)
  if (await tooMany(clientKey(req))) return json({ error: 'too-many' }, 429)

  const session = await stripe(key, STRIPE, sessionParams(donation, new URL(req.url).origin))
  if (typeof session?.client_secret !== 'string') return json({ error: 'stripe' }, 502)
  return json({ clientSecret: session.client_secret })
}

export async function donationStatus(req: Request): Promise<Response> {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) return json({ error: 'off' }, 503)
  const id = new URL(req.url).searchParams.get('session') ?? ''
  if (!isSessionId(id)) return json({ error: 'session' }, 400)
  if (await tooMany(clientKey(req))) return json({ error: 'too-many' }, 429)

  const session = await stripe(key, `${STRIPE}/${id}`)
  if (!session) return json({ error: 'stripe' }, 502)
  return json({ paid: session.status === 'complete' })
}
