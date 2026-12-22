import type { GameLevel } from '../game/levels.ts'
import { useStore } from '../state/store.ts'
import type { Locale } from './detect.ts'
import { en } from './en.ts'
import { locale } from './locale.ts'
import { provider } from './provider.ts'
import { pt } from './pt.ts'
import type { Messages, SheetWords } from './types.ts'

/**
 * A porta de entrada dos textos. Os dois idiomas vão juntos no pacote: é pouco texto,
 * a troca é instantânea e o jogo continua funcionando como um arquivo só, sem rede.
 *
 * Pra acrescentar um idioma: crie o arquivo dele no formato de `Messages`, some aqui
 * e em `LOCALES` (detect.ts), e ensine a `parseLocale` o código dele.
 */
export const MESSAGES: Record<Locale, Messages> = { pt, en }

/** O nome das fases e dos pedidos de uma folha: nas entrevistas, os pedidos têm o nome do sistema. */
export function wordsOf(m: Messages, level: GameLevel): SheetWords {
  const own = level.kind === 'case' ? m.cases[level.case].requests : level.kind === 'advanced' ? m.advanced[level.id].requests : null
  const requests = own ? { ...m.requests, ...own } : m.requests
  return { phases: m.levels[level.id].phases, requests }
}

/** Os textos no idioma em uso. O componente é redesenhado quando o idioma muda. */
export function useT(): Messages {
  const code = useStore(locale, (current) => current)
  const mask = useStore(provider, (current) => current)
  // Trocar a máscara de nomes muda o que os textos devolvem: cada combinação tem a sua
  // referência, pra quem guarda resultado calculado a partir dos textos refazer a conta.
  const key = `${code}:${mask ?? ''}`
  let view = VIEWS.get(key)
  if (!view) VIEWS.set(key, (view = mask ? { ...MESSAGES[code] } : MESSAGES[code]))
  return view
}

const VIEWS = new Map<string, Messages>()

/**
 * Mantém a página no idioma em uso: o atributo `lang` (leitor de tela, hifenização,
 * tradutor do navegador), o título da aba e a descrição. Chamado uma vez, na entrada.
 */
export function followLocale(title: (m: Messages) => string = (m) => m.meta.title): void {
  const apply = () => {
    const m = MESSAGES[locale.get()]
    document.documentElement.lang = m.tag
    document.title = title(m)
    document.querySelector('meta[name="description"]')?.setAttribute('content', m.meta.description)
  }
  apply()
  locale.subscribe(apply)
}

export { LOCALES } from './detect.ts'
export type { Locale } from './detect.ts'
export { locale, setLocale } from './locale.ts'
export type { LevelText, Measure, Messages, Notice, PieceRef, PieceText, SheetWords, Vocab } from './types.ts'
