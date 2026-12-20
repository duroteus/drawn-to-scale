import { afterEach, describe, expect, it, vi } from 'vitest'
import { DONATION, donationMoney, validAmount } from '../src/online/donation.ts'
import { handle } from './api.ts'
import { clientKey, donationOf, isSessionId, sessionParams } from './donate.ts'

describe('o pedido de apoio', () => {
  it('aceita moeda e valor conhecidos', () => {
    expect(donationOf({ currency: 'brl', amount: 10, locale: 'pt' })).toEqual({ currency: 'brl', amount: 10, locale: 'pt-BR' })
    expect(donationOf({ currency: 'usd', amount: 5, locale: 'en' })).toEqual({ currency: 'usd', amount: 5, locale: 'en' })
  })

  it('recusa o que não for moeda e valor inteiro dentro dos limites', () => {
    const bad = [
      null,
      'brl',
      {},
      { currency: 'eur', amount: 10 },
      { currency: 'brl' },
      { currency: 'brl', amount: '10' },
      { currency: 'brl', amount: 10.5 },
      { currency: 'brl', amount: DONATION.brl.min - 1 },
      { currency: 'brl', amount: DONATION.brl.max + 1 },
      { currency: 'usd', amount: DONATION.usd.max + 1 },
      { currency: 'usd', amount: -5 },
      { currency: 'usd', amount: Number.NaN },
      { currency: 'toString', amount: 10 },
    ]
    for (const body of bad) expect(donationOf(body), JSON.stringify(body)).toBeNull()
  })

  it('todo valor sugerido na tela é aceito pelo servidor', () => {
    for (const currency of ['brl', 'usd'] as const) {
      for (const amount of DONATION[currency].presets) expect(validAmount(currency, amount)).toBe(true)
    }
  })

  it('escreve o valor na moeda certa em cada idioma', () => {
    expect(donationMoney('brl', 10, 'pt-BR')).toBe('R$ 10')
    expect(donationMoney('brl', 1000, 'pt-BR')).toBe('R$ 1.000')
    expect(donationMoney('usd', 5, 'pt-BR')).toBe('US$ 5')
    expect(donationMoney('usd', 5, 'en')).toBe('$5')
    expect(donationMoney('brl', 10, 'en')).toBe('R$ 10')
  })
})

describe('a sessão do Stripe', () => {
  it('manda o valor em centavos, na moeda pedida, no modo embutido', () => {
    const params = sessionParams({ currency: 'usd', amount: 5, locale: 'en' }, 'https://www.drawntoscale.dev')
    expect(params.get('mode')).toBe('payment')
    expect(params.get('ui_mode')).toBe('embedded_page')
    expect(params.get('redirect_on_completion')).toBe('if_required')
    expect(params.get('submit_type')).toBe('donate')
    expect(params.get('locale')).toBe('en')
    expect(params.get('line_items[0][quantity]')).toBe('1')
    expect(params.get('line_items[0][price_data][currency]')).toBe('usd')
    expect(params.get('line_items[0][price_data][unit_amount]')).toBe('500')
    expect(params.get('return_url')).toBe('https://www.drawntoscale.dev/?apoio={CHECKOUT_SESSION_ID}')
  })

  it('só reconhece ids de sessão com a cara dos do Stripe', () => {
    expect(isSessionId('cs_test_a1B2c3D4e5F6g7H8')).toBe(true)
    expect(isSessionId('cs_live_a1B2c3D4e5F6g7H8')).toBe(true)
    for (const bad of ['', 'cs_test_', 'cs_test_abc/../../charges', 'pi_123456789012', 'cs_test_abc def ghi jkl', 'cs_demo_a1B2c3D4e5F6']) {
      expect(isSessionId(bad), bad).toBe(false)
    }
  })
})

describe('o limite de frequência', () => {
  const from = (headers: Record<string, string>) => clientKey(new Request('https://x.test/api/donate', { headers }))

  it('a chave muda com o endereço e não guarda o endereço', () => {
    const a = from({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })
    const b = from({ 'x-forwarded-for': '203.0.113.8' })
    expect(a).not.toBe(b)
    expect(a).toBe(from({ 'x-forwarded-for': '203.0.113.7' }))
    expect(a).toMatch(/^doar:[0-9a-f]{32}$/)
    expect(a).not.toContain('203.0.113.7')
  })
})

describe('as rotas de apoio sem a chave do Stripe', () => {
  afterEach(() => vi.unstubAllEnvs())

  const post = (body: string) => handle(new Request('https://x.test/api/donate', { method: 'POST', body }))

  it('respondem que o apoio está desligado, sem chamar ninguém', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', '')
    const fetched = vi.spyOn(globalThis, 'fetch')
    const created = await post(JSON.stringify({ currency: 'brl', amount: 10 }))
    expect(created.status).toBe(503)
    expect(await created.json()).toEqual({ error: 'off' })
    const status = await handle(new Request('https://x.test/api/donate?session=cs_test_a1B2c3D4e5F6g7H8'))
    expect(status.status).toBe(503)
    expect(fetched).not.toHaveBeenCalled()
    fetched.mockRestore()
  })

  it('recusam corpo que não é JSON, corpo grande demais e outros métodos', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', '')
    expect((await post('não é json')).status).toBe(400)
    expect((await post(JSON.stringify({ currency: 'brl', amount: 10, lixo: 'x'.repeat(600) }))).status).toBe(413)
    expect((await handle(new Request('https://x.test/api/donate', { method: 'DELETE' }))).status).toBe(405)
  })
})

describe('as rotas de apoio com a chave', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('recusam valor fora do limite antes de falar com o Stripe', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_de_mentira')
    const fetched = vi.spyOn(globalThis, 'fetch')
    const res = await handle(new Request('https://x.test/api/donate', { method: 'POST', body: JSON.stringify({ currency: 'brl', amount: 999_999 }) }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'amount' })
    const status = await handle(new Request('https://x.test/api/donate?session=../charges'))
    expect(status.status).toBe(400)
    expect(fetched).not.toHaveBeenCalled()
    fetched.mockRestore()
  })
})
