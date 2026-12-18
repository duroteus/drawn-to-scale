import { createStore } from '../state/store.ts'
import { detectLocale } from './detect.ts'
import type { Locale, LocaleSignals } from './detect.ts'

/**
 * O idioma em uso. É decidido uma vez, antes de a primeira tela ser desenhada (não há
 * um instante com o texto no idioma errado), e depois só muda pela chave de idioma.
 */

const KEY = 'prancheta:lang'
const PARAM = 'lang'

/** Lê do navegador o que pesa na escolha. Cada leitura pode faltar (ou ser bloqueada) sem derrubar as outras. */
function readSignals(): LocaleSignals {
  const signals: LocaleSignals = {}
  try {
    signals.query = new URLSearchParams(location.search).get(PARAM)
  } catch {
    // Fora do navegador não há endereço.
  }
  try {
    signals.saved = localStorage.getItem(KEY)
  } catch {
    // Navegador sem armazenamento: vale a detecção automática.
  }
  try {
    signals.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    // Sem fuso, a detecção cai no idioma do navegador.
  }
  try {
    signals.languages = navigator.languages?.length ? navigator.languages : [navigator.language]
  } catch {
    // Sem idioma preferido, sobra o inglês.
  }
  return signals
}

export const locale = createStore<Locale>(detectLocale(readSignals()))

/** Troca o idioma por escolha do jogador. A escolha fica guardada e passa a valer mais que a detecção. */
export function setLocale(next: Locale): void {
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // Sem armazenamento: a escolha vale só até recarregar.
  }
  try {
    // Um `?lang=` que ficasse no endereço desfaria a escolha na próxima recarga.
    const url = new URL(location.href)
    if (url.searchParams.has(PARAM)) {
      url.searchParams.delete(PARAM)
      history.replaceState(history.state, '', url)
    }
  } catch {
    // Endereço que não dá pra reescrever (página aberta de um arquivo, por exemplo).
  }
  locale.set(next)
}
