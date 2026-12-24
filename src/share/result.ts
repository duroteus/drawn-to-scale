import type { Locale } from '../i18n/detect.ts'
import { SHEETS } from '../game/levels.ts'
import type { GameLevel } from '../game/levels.ts'
import { medalOf } from '../game/medals.ts'
import type { Medal } from '../game/medals.ts'

/**
 * O resultado que vai no link de compartilhar: a prancha, o idioma e os números do ensaio
 * aprovado. Nunca o desenho: quem vê o post não ganha a resposta. O link leva pra prancha
 * do zero, e é dele que o LinkedIn e o WhatsApp tiram a imagem do cartão.
 *
 * Os números vêm de quem compartilhou e não são conferidos por ninguém: dá pra montar um
 * link com números inventados. Pra um post isso basta; só não deixamos passar o impossível
 * (prancha que não existe, custo acima do teto, mais de 100%).
 */
export interface SharedResult {
  level: GameLevel
  locale: Locale
  /** Custo por mês, em reais ou dólares (o número é o mesmo nos dois idiomas). */
  cost: number
  /** De 0 a 1: a fração de pedidos atendidos. */
  success: number
  /** Em que revisão a prancha foi aprovada. */
  revision: number
  /** Modo avançado: a nota. Nas outras pranchas, `null`. */
  points: number | null
}

/** Onde ficam os resultados no endereço do site: /r/feed-3. */
export const RESULT_ROOT = '/r/'

const LOCALES: readonly Locale[] = ['pt', 'en']
/** A maior revisão que o link aceita: ninguém chega perto. */
const MAX_REVISION = 9999

/** O teto de custo da prancha, se ela tem um. */
const budgetOf = (level: GameLevel): number | undefined => level.requirements.find((r) => r.type === 'budget')?.max

/** O endereço do resultado, a partir da raiz do site. A fração vai em milésimos e a nota em décimos, pra o link ter só números inteiros. */
export function resultPath({ level, locale, cost, success, revision, points }: SharedResult): string {
  const query = new URLSearchParams({ l: locale, c: String(Math.round(cost)), s: String(Math.round(success * 1000)), v: String(revision) })
  if (points !== null) query.set('n', String(Math.round(points * 10)))
  return `${RESULT_ROOT}${level.id}?${query}`
}

/** Um número inteiro do link entre `min` e `max`, ou `null` se faltar ou não for isso. */
function whole(query: URLSearchParams, key: string, min: number, max: number): number | null {
  const text = query.get(key)
  if (text === null || !/^\d{1,7}$/.test(text)) return null
  const value = Number(text)
  return value >= min && value <= max ? value : null
}

/** O resultado de um link, ou `null` se ele não descreve um resultado possível. */
export function readResult(id: string, query: URLSearchParams): SharedResult | null {
  const level = SHEETS.find((l) => l.id === id)
  const locale = LOCALES.find((l) => l === query.get('l'))
  if (!level || !locale) return null
  const cost = whole(query, 'c', 0, budgetOf(level) ?? 100_000)
  const success = whole(query, 's', 0, 1000)
  const revision = whole(query, 'v', 1, MAX_REVISION)
  if (cost === null || success === null || revision === null) return null
  let points: number | null = null
  if (level.kind === 'advanced') {
    const tenths = whole(query, 'n', 0, 1000)
    if (tenths === null) return null
    points = tenths / 10
  } else if (query.has('n')) return null
  return { level, locale, cost, success: success / 1000, revision, points }
}

/** A medalha do resultado: a mesma conta do laudo. O modo avançado não tem medalha por custo. */
export const medalIn = ({ level, cost, success }: SharedResult): Medal | null => (level.kind === 'advanced' ? null : medalOf(level.id, cost, success))
