import { SPECS, hopMs } from '../engine/pieces.ts'
import type { Blame, Design, Load, PieceKind, PieceNode, Requirement } from '../engine/types.ts'
import type { Scope } from '../game/scope.ts'
import type { Locale } from './detect.ts'
import type { Format, PieceRef, PieceStateId, PieceText } from './types.ts'

/** O que os idiomas têm em comum: como arredondar um número não muda com a língua. */

export const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * Quanto tempo uma tarefa prende a vaga de um worker, nas pranchas de tamanho fixo: o trabalho
 * em si, mais buscar a tarefa na fila e gravar o resultado no banco. É por este número que se
 * conta quantas tarefas por segundo um worker dá conta, e não só pelo tempo de trabalho.
 * Arredondado pra baixo, de meio em meio segundo, pra caber numa frase ("uns 3,5 s").
 */
export const WORKER_TASK_MS = Math.floor((SPECS.worker.jobMs + hopMs('queue', 'worker') + 2 * hopMs('worker', 'db') + SPECS.db.writeMs) / 500) * 500

/**
 * Quanto tempo um pedido prende a vaga de um servidor, nas pranchas de tamanho fixo, quando
 * ninguém faz ele esperar: a parte do servidor, a ida e a volta de cada chamada e o trabalho de
 * quem ele chama. A consulta vai ao banco. A cobrança passa antes pelo serviço de fora.
 */
export const SLOT_MS = {
  read: SPECS.server.work + 2 * hopMs('server', 'db') + SPECS.db.readMs,
  charge: SPECS.server.work + 2 * hopMs('server', 'partner') + SPECS.partner.work + 2 * hopMs('server', 'db') + SPECS.db.writeMs,
} as const

/**
 * Lê as contas da entrevista. O idioma decide casos ambíguos como "2.400".
 * O teclado do celular pode usar outro separador decimal que o idioma do jogo.
 */
export function parseEstimate(raw: string, locale: Locale): number {
  const text = raw.trim().replace(/\s/g, '')
  const grouped = locale === 'pt' ? /^[+-]?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/ : /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/
  if (grouped.test(text)) return Number(locale === 'pt' ? text.replaceAll('.', '').replace(',', '.') : text.replaceAll(',', ''))
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(text)) return NaN
  return Number(text.replace(',', '.'))
}

export { dataOf } from '../engine/diagnose.ts'

/**
 * O banco já divide as leituras com uma réplica? Precisa de uma réplica copiando dele e de
 * alguma peça ligada nos dois. Quando sim, a dica não sugere o que já está feito.
 */
export function sharesReads(design: Design, db: PieceNode): boolean {
  const kindOf = (id: string) => design.nodes.find((n) => n.id === id)?.kind
  const callers = (id: string) => design.wires.filter((w) => w.to === id).map((w) => w.from)
  const mine = callers(db.id)
  const replicas = design.wires.filter((w) => w.from === db.id && kindOf(w.to) === 'replica').map((w) => w.to)
  return replicas.some((replica) => callers(replica).some((from) => from !== db.id && mine.includes(from)))
}

/**
 * `node` já tem a ajuda de uma peça do tipo `kind`? A CDN e o limitador ficam na entrada, na
 * frente de todo mundo. O cache e a fila ajudam quem está ligado neles: um banco só tem a ajuda
 * do cache se todo servidor que chama ele tiver um. A réplica divide leituras com o banco dela.
 */
export function helped(design: Design, node: PieceNode, kind: PieceKind): boolean {
  const kindOf = (id: string) => design.nodes.find((n) => n.id === id)?.kind
  if (kind === 'cdn' || kind === 'limiter') return design.wires.some((w) => kindOf(w.to) === kind)
  if (kind === 'replica') return node.kind === 'replica' || sharesReads(design, node)
  if (kind !== 'cache' && kind !== 'queue') return false
  const servers = node.kind === 'server' ? [node.id] : design.wires.filter((w) => w.to === node.id && kindOf(w.from) === 'server').map((w) => w.from)
  return servers.length > 0 && servers.every((id) => design.wires.some((w) => w.from === id && kindOf(w.to) === kind))
}

/**
 * Vale sugerir a peça `kind` pra aliviar `node`? Se ela já está ligada, não. No projeto da
 * padaria, vale mesmo que ela só apareça mais adiante. No modo avançado cada prancha é um
 * desafio solto: o que ela não tem não ajuda em nada.
 */
export const worth = (kind: PieceKind, node: PieceNode, design: Design, scope: Scope): boolean =>
  !helped(design, node, kind) && (!scope.machines || scope.has(kind) === 'here')

/** A saída que alivia um banco cheio: a peça, e a fatia do que chegava nele que ela resolve. */
export interface Relief {
  kind: Load
  count: number
  of: number
  remedy: 'limiter' | 'cache' | 'replica' | 'another-replica'
}

/** Uma fatia que não é a maior só vale a saída dela se não for pequena: aliviar 1 pedido em cada 10 não muda o ensaio. */
const WORTH_RELIEVING = 0.25

/** A peça que tira este tipo de pedido de cima do banco, se a prancha tem uma pra pôr e ela ainda não está ajudando. */
function remedyFor(kind: Load, node: PieceNode, design: Design, scope: Scope): Relief['remedy'] | undefined {
  const free = (piece: PieceKind) => scope.has(piece) === 'here' && scope.room(piece)
  if (kind === 'bot') return free('limiter') && !helped(design, node, 'limiter') ? 'limiter' : undefined
  if (kind === 'repeat') return free('cache') && !helped(design, node, 'cache') ? 'cache' : undefined
  // Leitura nova: nenhum cache tem a resposta. O que divide ela é uma réplica, ou mais uma.
  if (kind === 'unique' && free('replica')) return helped(design, node, 'replica') ? 'another-replica' : 'replica'
  // Gravação só o banco principal faz: nenhuma peça tira dele.
  return undefined
}

/**
 * O que alivia o banco `node`, escolhido pelo que mais chegou nele enquanto estava cheio
 * (`load`, do maior pro menor): robô pede limitador, leitura repetida pede cache, leitura
 * nova pede réplica. Se a saída da maior fatia não serve aqui, vale a da seguinte.
 */
export function reliefFor(load: NonNullable<Blame['load']>, node: PieceNode, design: Design, scope: Scope): Relief | undefined {
  for (const [i, part] of load.parts.entries()) {
    if (i > 0 && part.count < load.of * WORTH_RELIEVING) return undefined
    const remedy = remedyFor(part.kind, node, design, scope)
    if (remedy) return { ...part, of: load.of, remedy }
  }
  return undefined
}

/** De cada 10 pedidos, quantos são `count` em `of`. Nunca 0: se a fatia existe, é pelo menos 1. */
export const inTen = (count: number, of: number): number => Math.min(10, Math.max(1, Math.round((10 * count) / of)))

/** "1 pedido", "3 pedidos" */
export function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/** Os estados do disjuntor, na ordem em que acontecem. */
export const PIECE_STATES: readonly PieceStateId[] = ['closed', 'open', 'half']

/** A chave de um par de tipos de peça, igual nos dois sentidos. */
export const pairKey = (a: PieceKind, b: PieceKind): string => [a, b].sort().join('+')

/** "Servidor" + "A" → "Servidor A". Peça sem marca fica só com o nome do tipo. */
export function namer(pieces: Record<PieceKind, PieceText>): (piece: PieceRef) => string {
  return (piece) => (piece.tag ? `${pieces[piece.kind].label} ${piece.tag}` : pieces[piece.kind].label)
}

interface FormatOptions {
  /** Código do idioma pro `Intl`: decide vírgula ou ponto decimal. */
  tag: string
  /** Põe o símbolo da moeda num número já formatado. */
  money(amount: string): string
  /** A palavra que liga os dois últimos itens de uma lista. */
  and: string
  /** Vírgula antes do "e" em listas de três ou mais ("a, b, and c"). */
  serialComma?: boolean
}

export function createFormat({ tag, money, and, serialComma = false }: FormatOptions): Format {
  const one = new Intl.NumberFormat(tag, { maximumFractionDigits: 1 })
  const two = new Intl.NumberFormat(tag, { maximumFractionDigits: 2 })
  const fixed = new Intl.NumberFormat(tag, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false })
  return {
    money: (value) => money(one.format(value)),
    seconds: (ms) => `${two.format(ms / 1000)} s`,
    clockTime: (ms) => `${fixed.format(Math.floor(ms / 100) / 10)} s`,
    // Pra baixo, senão 96,96% apareceria como "97%" ao lado de um requisito de 97% reprovado.
    rate: (value) => (Number.isNaN(value) ? '—' : `${one.format(Math.floor(value * 1000 + 1e-9) / 10)}%`),
    number: (value) => one.format(value),
    list(items) {
      if (items.length <= 1) return items.join('')
      const head = items.slice(0, -1).join(', ')
      return `${head}${serialComma && items.length > 2 ? ',' : ''} ${and} ${items[items.length - 1]}`
    },
  }
}

/** O valor medido de um requisito, no mesmo formato do alvo. */
export function requirementValue(format: Format, type: Requirement['type'], value: number): string {
  if (Number.isNaN(value)) return '—'
  switch (type) {
    case 'success':
    case 'fresh':
    case 'jobs':
    case 'partner':
      return format.rate(value)
    case 'p95':
      // Pra cima: 2,51 s tem que aparecer como acima de 2,5 s.
      return format.seconds(Math.ceil(value / 100 - 1e-9) * 100)
    case 'budget':
      return format.money(value)
  }
}
