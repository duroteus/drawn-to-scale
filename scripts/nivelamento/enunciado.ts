import type { PieceKind } from '../../src/engine/types.ts'
import type { Tried } from './sheet.ts'
import type { Sheet } from './sheet.ts'

/**
 * A conferência do enunciado: o que cada trecho do texto de uma prancha cita da montagem que
 * passa. É uma busca por palavras, não um julgamento: aponta a frase, e quem lê decide se ela
 * conta a situação ou entrega a conclusão.
 */

type Locale = 'pt' | 'en'

/** Quando o jogador lê o trecho. */
export type Moment = 'opening' | 'sums' | 'asked' | 'passed'

export interface Passage {
  name: string
  moment: Moment
  text: Record<Locale, string>
}

/** O que um texto cita: peças pelo nome, e tamanhos, quantidades e preços como estão escritos. */
export interface Cited {
  pieces: PieceKind[]
  sizes: string[]
}

export interface PassageCheck extends Passage {
  /** O que os dois idiomas citam juntos. */
  cited: Cited
  /** Peças e tamanhos que um idioma cita e o outro não. */
  onlyIn: Record<Locale, string[]>
}

export interface Sentence extends Cited {
  passage: string
  text: string
}

export interface StatementCheck {
  reference: Tried
  /** Numa entrevista, a etapa de antes: o desenho dela é o ponto de partida desta. */
  previous: string | null
  /** O que separa a folha como ela abre da referência. */
  decisions: string[]
  /** As peças que a referência tem a mais que o ponto de partida. */
  toAdd: PieceKind[]
  /** As que o jogador já tem ao começar. */
  there: PieceKind[]
  passages: PassageCheck[]
  /** As frases de antes do primeiro ensaio que citam uma peça a pôr, uma de fora, um tamanho ou um preço. */
  sentences: Sentence[]
}

const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Como cada peça aparece num texto corrido, já sem acento e em minúscula. */
const WORDS: Record<Locale, Partial<Record<PieceKind, string>>> = {
  pt: { cdn: 'cdn', lb: 'balanceador(?:es)?', server: 'servidor(?:es)?', cache: 'caches?', db: 'bancos?', replica: 'replicas?', queue: 'filas?', worker: 'workers?', limiter: 'limitador(?:es)?', breaker: 'disjuntor(?:es)?', partner: 'parceiros?' },
  en: { cdn: 'cdn', lb: '(?:load )?balancers?', server: 'servers?', cache: 'caches?', db: 'databases?', replica: 'replicas?', queue: 'queues?', worker: 'workers?', limiter: '(?:rate )?limiters?', breaker: '(?:circuit )?breakers?', partner: 'partners?' },
}

/** De dois pra cima: "um servidor" conta como a coisa é hoje, "quatro servidores" já é a resposta. */
const MANY: Record<Locale, string> = {
  pt: '(?:[2-9]|\\d{2,}|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)',
  en: '(?:[2-9]|\\d{2,}|two|three|four|five|six|seven|eight|nine|ten)',
}

const ANY: Record<Locale, string> = {
  pt: '(?:\\d+(?:[.,]\\d+)?|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)',
  en: '(?:\\d+(?:[.,]\\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)',
}

/** O número começa aqui: sem isto, o "4" de "1,4 núcleo" viraria uma máquina de 4. */
const ALONE = '(?<![\\w.,])'

const UNIT: Record<Locale, string> = { pt: '(?:nucleos?|vcpus?|gb)', en: '(?:cores?|vcpus?|gb)' }

/** "R$ 1.500" e "$1,500": o valor, pra tirar o que é só o orçamento repetido. */
const MONEY: Record<Locale, RegExp> = { pt: /r\$\s?(\d+(?:\.\d{3})*)/g, en: /\$\s?(\d+(?:,\d{3})*)/g }

export function cites(text: string, locale: Locale, sheet: Sheet): Cited {
  const low = plain(text)
  const kinds = Object.keys(WORDS[locale]) as PieceKind[]
  const pieces = kinds.filter((kind) => new RegExp(`\\b${WORDS[locale][kind]}\\b`).test(low))
  const names = kinds.map((kind) => WORDS[locale][kind]).join('|')
  const found: string[] = []
  const keep = (re: RegExp, ok: (m: RegExpExecArray) => boolean = () => true) => {
    for (const m of low.matchAll(re)) if (ok(m)) found.push(text.slice(m.index, m.index + m[0].length))
  }
  // "2 núcleos", "8 GB"
  keep(new RegExp(`${ALONE}${ANY[locale]}[ -]${UNIT[locale]}\\b`, 'g'))
  // "quatro servidores", "3 réplicas"
  keep(new RegExp(`${ALONE}${MANY[locale]} (?:${names})\\b`, 'g'))
  // O nome de uma máquina do catálogo ("C4") ou de um tamanho ("Banco M").
  if (sheet.advanced) for (const id of sheet.game.MACHINE_IDS) if (new RegExp(`\\b${id}\\b`).test(text)) found.push(id)
  if (!sheet.advanced) keep(new RegExp(`\\b(?:${names}) [pmg]\\b`, 'g'))
  // Um preço que não é o orçamento.
  const budgets = sheet.level.requirements.flatMap((r) => (r.type === 'budget' ? [r.max] : []))
  keep(MONEY[locale], (m) => !budgets.includes(Number(m[1].replace(/[.,]/g, ''))))
  return { pieces, sizes: [...new Set(found)] }
}

/** Os trechos de uma prancha, na ordem em que o jogador chega neles. */
export function passagesOf(sheet: Sheet): Passage[] {
  const { game, level } = sheet
  const [pt, en] = [game.pt.levels[level.id], game.en.levels[level.id]]
  const both = (a: string, b: string): Record<Locale, string> => ({ pt: a, en: b })
  const out: Passage[] = [
    { name: 'pedido', moment: 'opening', text: both(pt.ask, en.ask) },
    { name: 'história', moment: 'opening', text: both(pt.story.join(' '), en.story.join(' ')) },
  ]
  if (level.kind === 'case' && level.number === 1) {
    const sums = (texts: typeof game.pt) => Object.values(texts.cases[level.case].estimates).map((e) => `${e.question} ${e.how} ${e.explain}`).join(' ')
    out.push({ name: 'contas', moment: 'sums', text: both(sums(game.pt), sums(game.en)) })
  }
  out.push({ name: 'ensaio', moment: 'opening', text: both(pt.scenario, en.scenario) })
  pt.hints.forEach((hint, i) => out.push({ name: `dica ${i + 1}`, moment: 'asked', text: both(hint, en.hints[i] ?? '') }))
  out.push({ name: 'lição', moment: 'passed', text: both(`${pt.lesson.title}. ${pt.lesson.body} ${pt.lesson.vertical ?? ''}`, `${en.lesson.title}. ${en.lesson.body} ${en.lesson.vertical ?? ''}`) })
  return out
}

/** Servidor e banco estão em quase toda história: citar um deles não diz nada. */
export const TELLING = (kind: PieceKind): boolean => kind !== 'server' && kind !== 'db'

const sentencesOf = (text: string): string[] => text.split(/(?<=[.!?])\s+/).filter(Boolean)

export function statementCheck(sheet: Sheet): StatementCheck {
  const { game, level } = sheet
  const reference = sheet.test(sheet.fromDesign(game.solve(level)))
  // Numa entrevista, a etapa continua o desenho da anterior: o que há pra pôr é só o que ela não tinha.
  const previous = level.kind === 'case' ? game.trackOf(level)[level.number - 2] : undefined
  const before: PieceKind[] = previous ? game.solve(previous).nodes.map((n) => n.kind) : sheet.start.map((p) => p.kind)
  const count = (kind: PieceKind, list: PieceKind[]) => list.filter((k) => k === kind).length
  const now = reference.build.map((p) => p.kind)
  const kinds = [...new Set(now)].filter((kind) => kind !== 'client')
  const toAdd = kinds.filter((kind) => count(kind, now) > count(kind, before))
  const there = [...new Set(before)].filter((kind) => kind !== 'client' && !toAdd.includes(kind))
  const passages = passagesOf(sheet).map((passage): PassageCheck => {
    const [pt, en] = [cites(passage.text.pt, 'pt', sheet), cites(passage.text.en, 'en', sheet)]
    const only = (mine: Cited, other: Cited) => [...mine.pieces.filter((kind) => !other.pieces.includes(kind)), ...(mine.sizes.length && !other.sizes.length ? mine.sizes : [])]
    return { ...passage, cited: { pieces: [...new Set([...pt.pieces, ...en.pieces])], sizes: pt.sizes.length ? pt.sizes : en.sizes }, onlyIn: { pt: only(pt, en), en: only(en, pt) } }
  })
  const sentences = passages
    .filter((p) => p.moment === 'opening' || p.moment === 'sums')
    .flatMap((p) => sentencesOf(p.text.pt).map((text): Sentence => ({ passage: p.name, text, ...cites(text, 'pt', sheet) })))
    .map((s) => ({ ...s, pieces: s.pieces.filter((kind) => TELLING(kind) && !there.includes(kind)) }))
    .filter((s) => s.pieces.length || s.sizes.length)
  return { reference, previous: previous?.id ?? null, decisions: sheet.decisions(reference.build), toAdd, there, passages, sentences }
}

/** As contas de uma prancha pra tabela que junta todas. */
export interface StatementRow {
  id: string
  decisions: number
  /** Peças a pôr, fora servidor e banco. */
  toAdd: PieceKind[]
  /** Dessas, as que o texto de antes do primeiro ensaio cita. */
  told: PieceKind[]
  /** Peças que o texto de antes do primeiro ensaio cita e a referência não usa. */
  outside: PieceKind[]
  /** Tamanhos, quantidades e preços no texto de antes do primeiro ensaio. */
  sizes: string[]
  hints: number
  /** Peças a pôr, fora servidor e banco, que nenhuma dica cita. */
  unhinted: PieceKind[]
}

export function statementRow(id: string, c: StatementCheck): StatementRow {
  const opening = c.passages.filter((p) => p.moment === 'opening')
  const cited = new Set(opening.flatMap((p) => p.cited.pieces))
  const hints = c.passages.filter((p) => p.moment === 'asked')
  const hinted = new Set(hints.flatMap((p) => p.cited.pieces))
  const used = new Set<PieceKind>([...c.toAdd, ...c.there])
  return {
    id,
    decisions: c.decisions.length,
    toAdd: c.toAdd.filter(TELLING),
    told: c.toAdd.filter((kind) => TELLING(kind) && cited.has(kind)),
    outside: [...cited].filter((kind) => !used.has(kind)),
    sizes: [...new Set(opening.flatMap((p) => p.cited.sizes))],
    hints: hints.length,
    unhinted: c.toAdd.filter((kind) => TELLING(kind) && !hinted.has(kind)),
  }
}
