import type { StripeEmbeddedCheckout } from '@stripe/stripe-js'
import type { Currency } from './donation.ts'

/**
 * O apoio pelo cartão, dentro do jogo. O Stripe monta o formulário num quadro (iframe)
 * na página: o jogo escolhe o valor e mostra o agradecimento, e não vê os dados do cartão.
 *
 * Só existe se o build tiver a chave pública do Stripe (VITE_STRIPE_PUBLISHABLE_KEY) e o
 * servidor tiver a secreta (STRIPE_SECRET_KEY). O script do Stripe só é baixado quando
 * alguém decide apoiar: quem só joga não carrega nada dele.
 */

const KEY = (import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY as string | undefined)?.trim() || null

/** Dá pra pagar com cartão sem sair do jogo neste build? */
export const CARD_HERE = Boolean(KEY)

/** O parâmetro do endereço na volta de um pagamento que precisou sair da página. */
export const RETURN_PARAM = 'apoio'

/**
 * Por que o pagamento não abriu:
 * - `off`: o servidor está sem a chave do Stripe;
 * - `too-many`: muitas tentativas do mesmo endereço em pouco tempo;
 * - `blocked`: o script do Stripe não carregou (bloqueador de anúncios, rede);
 * - `failed`: qualquer outra coisa.
 */
export type CheckoutError = 'off' | 'too-many' | 'blocked' | 'failed'

export class CheckoutFailure extends Error {
  reason: CheckoutError
  constructor(reason: CheckoutError) {
    super(reason)
    this.reason = reason
  }
}

export interface Pledge {
  currency: Currency
  amount: number
  locale: string
}

async function clientSecret(pledge: Pledge): Promise<string> {
  let res: Response
  try {
    res = await fetch('/api/donate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(pledge) })
  } catch {
    throw new CheckoutFailure('failed')
  }
  if (res.status === 503) throw new CheckoutFailure('off')
  if (res.status === 429) throw new CheckoutFailure('too-many')
  const data = res.ok ? ((await res.json().catch(() => null)) as { clientSecret?: unknown } | null) : null
  if (typeof data?.clientSecret !== 'string') throw new CheckoutFailure('failed')
  return data.clientSecret
}

async function stripeJs() {
  try {
    const { loadStripe } = await import('@stripe/stripe-js/pure')
    const stripe = await loadStripe(KEY!)
    if (stripe) return stripe
  } catch {
    // O script não veio: cai no erro de baixo.
  }
  throw new CheckoutFailure('blocked')
}

export interface OpenCheckout {
  /** Resolve quando o formulário está na tela; rejeita com `CheckoutFailure` se não abriu. */
  ready: Promise<void>
  /** Tira o formulário da tela. Vale a qualquer momento, mesmo antes de ele abrir. */
  close(): void
}

/** O Stripe só aceita um formulário embutido por vez: cada abertura espera a anterior sair. */
let previous: Promise<void> = Promise.resolve()

/**
 * Monta o formulário de pagamento em `el`. `onPaid` é chamado quando o pagamento termina
 * sem sair da página.
 */
export function openCheckout(el: HTMLElement, pledge: Pledge, onPaid: () => void): OpenCheckout {
  let closed = false
  let checkout: StripeEmbeddedCheckout | null = null
  let release = () => {}
  const before = previous
  previous = new Promise<void>((resolve) => (release = resolve))

  const ready = (async () => {
    if (!KEY) throw new CheckoutFailure('off')
    await before
    if (closed) return
    // O script e a sessão vêm ao mesmo tempo: nenhum espera o outro.
    const [stripe, secret] = await Promise.all([stripeJs(), clientSecret(pledge)])
    if (closed) return
    let made: StripeEmbeddedCheckout
    try {
      made = await stripe.createEmbeddedCheckoutPage({ fetchClientSecret: async () => secret, onComplete: onPaid })
    } catch {
      throw new CheckoutFailure('failed')
    }
    if (closed) return made.destroy()
    made.mount(el)
    checkout = made
  })()
  // Não abriu: a vez passa pro próximo.
  ready.catch(() => release())

  return {
    ready,
    close() {
      closed = true
      checkout?.destroy()
      checkout = null
      // Se ainda estava abrindo, espera terminar (e se desfazer) antes de passar a vez.
      void ready.then(release, release)
    },
  }
}

/** Na volta de um pagamento que saiu da página: ele terminou pago? `null` se não deu pra saber. */
export async function donationPaid(session: string): Promise<boolean | null> {
  try {
    const res = await fetch(`/api/donate?session=${encodeURIComponent(session)}`)
    if (!res.ok) return null
    const data = (await res.json()) as { paid?: unknown }
    return data.paid === true
  } catch {
    return null
  }
}
