/**
 * O apoio pelo cartão: as moedas, os valores sugeridos e os limites. O jogo e o servidor
 * leem daqui, pra tela nunca oferecer um valor que o servidor recusa.
 *
 * Os valores são em unidades inteiras da moeda (R$ 10, não R$ 10,50): é uma doação, e
 * ninguém precisa de centavos.
 */

export type Currency = 'brl' | 'usd'

export interface DonationRange {
  /** Os valores que aparecem como botão. */
  presets: readonly number[]
  /** O menor e o maior valor aceitos em "outro valor". */
  min: number
  max: number
}

export const DONATION: Record<Currency, DonationRange> = {
  brl: { presets: [5, 10, 20], min: 2, max: 1000 },
  usd: { presets: [2, 5, 10], min: 1, max: 200 },
}

export const CURRENCIES = Object.keys(DONATION) as Currency[]

export const isCurrency = (value: unknown): value is Currency => typeof value === 'string' && Object.hasOwn(DONATION, value)

/** O valor é um inteiro dentro dos limites da moeda? */
export function validAmount(currency: Currency, amount: unknown): amount is number {
  const { min, max } = DONATION[currency]
  return typeof amount === 'number' && Number.isInteger(amount) && amount >= min && amount <= max
}

/** O símbolo da moeda: quem joga em português vê "US$", quem joga em inglês vê "$". */
export function currencySign(currency: Currency, tag: string): string {
  if (currency === 'brl') return 'R$'
  return tag.startsWith('pt') ? 'US$' : '$'
}

/** O valor escrito na moeda: "R$ 1.000", "US$ 5", "$5". */
export function donationMoney(currency: Currency, amount: number, tag: string): string {
  const sign = currencySign(currency, tag)
  return sign === '$' ? `$${amount.toLocaleString(tag)}` : `${sign} ${amount.toLocaleString(tag)}`
}
