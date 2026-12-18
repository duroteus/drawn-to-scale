/**
 * Em que idioma o jogo abre. Só funções puras: quem lê o navegador de verdade é
 * `locale.ts`, e os testes exercitam a regra por aqui.
 *
 * A regra, na ordem:
 *   1. `?lang=en` (ou `pt`) no endereço: serve pra mandar um link já num idioma.
 *   2. O que o jogador escolheu na chave de idioma, guardado no navegador.
 *   3. Automático: português pra quem está no Brasil, inglês pro resto do mundo.
 *
 * "Estar no Brasil" sai do fuso horário do aparelho. O jogo é só arquivos estáticos,
 * sem servidor pra olhar o IP, e o fuso responde a mesma pergunta sem mandar dado
 * nenhum pra fora. Quando o fuso não diz nada (navegador que informa sempre UTC),
 * vale o idioma preferido do navegador.
 */

export type Locale = 'pt' | 'en'

export const LOCALES: readonly Locale[] = ['pt', 'en']

/** Os fusos do Brasil no banco de dados IANA, mais os nomes antigos que alguns sistemas ainda informam. */
const BRAZIL_ZONES = new Set(
  [
    'America/Noronha',
    'America/Belem',
    'America/Fortaleza',
    'America/Recife',
    'America/Araguaina',
    'America/Maceio',
    'America/Bahia',
    'America/Sao_Paulo',
    'America/Campo_Grande',
    'America/Cuiaba',
    'America/Santarem',
    'America/Porto_Velho',
    'America/Boa_Vista',
    'America/Manaus',
    'America/Eirunepe',
    'America/Rio_Branco',
    // nomes antigos
    'America/Porto_Acre',
    'Brazil/Acre',
    'Brazil/DeNoronha',
    'Brazil/East',
    'Brazil/West',
  ].map((zone) => zone.toLowerCase()),
)

/** O aparelho está num fuso do Brasil? `null` quando o fuso não diz onde a pessoa está. */
export function inBrazil(timeZone: string | null | undefined): boolean | null {
  const zone = timeZone?.trim().toLowerCase()
  if (!zone) return null
  if (BRAZIL_ZONES.has(zone)) return true
  // "UTC", "GMT", "Etc/GMT+3": fusos genéricos, que não pertencem a lugar nenhum.
  if (!zone.includes('/') || zone.startsWith('etc/')) return null
  return false
}

/** "en", "en-US", "pt_BR"… → o idioma do jogo que corresponde, se houver. */
export function parseLocale(value: string | null | undefined): Locale | null {
  const code = value?.trim().toLowerCase().split(/[-_]/)[0]
  return code === 'pt' || code === 'en' ? code : null
}

/** O que o navegador informa e que pesa na escolha do idioma. */
export interface LocaleSignals {
  /** O que veio em `?lang=` no endereço. */
  query?: string | null
  /** A escolha feita na chave de idioma, guardada no navegador. */
  saved?: string | null
  /** O fuso horário do aparelho, como "America/Sao_Paulo". */
  timeZone?: string | null
  /** Os idiomas preferidos do navegador, em ordem. */
  languages?: readonly string[] | null
}

/** O idioma de quem nunca escolheu: português no Brasil, inglês fora. */
export function autoLocale({ timeZone, languages }: LocaleSignals): Locale {
  const here = inBrazil(timeZone)
  if (here !== null) return here ? 'pt' : 'en'
  // Sem fuso que sirva: navegador em português do Brasil conta como estar no Brasil.
  return /^pt([-_]br)?$/i.test(languages?.[0]?.trim() ?? '') ? 'pt' : 'en'
}

export function detectLocale(signals: LocaleSignals): Locale {
  return parseLocale(signals.query) ?? parseLocale(signals.saved) ?? autoLocale(signals)
}
