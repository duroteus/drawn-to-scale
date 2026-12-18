import type { PieceKind, PieceNode, Size } from './types.ts'

/**
 * Números de cada peça. O mundo do jogo é em escala de brinquedo: poucos pedidos
 * por segundo e tempos longos, pra dar pra acompanhar cada bolinha no desenho.
 * O que importa é a proporção entre eles.
 */
export interface PieceSpec {
  kind: PieceKind
  /** Custo por mês, na moeda do jogo. */
  cost: number
  /** Atendimentos simultâneos (Infinity = sem limite). */
  slots: number
  /** Sala de espera: quantos pedidos aguardam uma vaga antes de serem recusados. */
  queue: number
  /** ms de trabalho próprio por pedido (servidor) ou por consulta (cache, CDN). */
  work: number
  /** Servidor: ms a mais pra entregar um arquivo estático. */
  staticMs: number
  /** ms pra processar uma tarefa pesada (servidor sem fila, ou worker). */
  jobMs: number
  /** Banco: ms por leitura / por escrita. */
  readMs: number
  writeMs: number
  /** Cache/CDN: quantos itens cabem. Fila: quantas mensagens cabem. */
  cap: number
}

const base = { slots: Infinity, queue: 0, work: 0, staticMs: 0, jobMs: 0, readMs: 0, writeMs: 0, cap: 0 }

export const SPECS: Record<PieceKind, PieceSpec> = {
  client: { ...base, kind: 'client', cost: 0 },
  cdn: { ...base, kind: 'cdn', cost: 50, work: 20, cap: 64 },
  lb: { ...base, kind: 'lb', cost: 40 },
  server: { ...base, kind: 'server', cost: 100, slots: 3, queue: 3, work: 150, staticMs: 250, jobMs: 2500 },
  cache: { ...base, kind: 'cache', cost: 60, slots: 16, queue: 16, work: 20, cap: 24 },
  db: { ...base, kind: 'db', cost: 200, slots: 3, queue: 3, readMs: 300, writeMs: 450 },
  replica: { ...base, kind: 'replica', cost: 160, slots: 3, queue: 3, readMs: 300, writeMs: 450 },
  queue: { ...base, kind: 'queue', cost: 30, cap: 80 },
  worker: { ...base, kind: 'worker', cost: 80, slots: 2, jobMs: 2500 },
}

/** Tempos gerais do mundo, em ms. */
export const TIMING = {
  /** Quanto o usuário espera antes de desistir. */
  patience: 6000,
  /** Quanto os vizinhos demoram pra perceber que uma peça caiu (ou voltou). */
  detect: 1000,
  /** Quanto a réplica demora pra assumir quando o banco principal cai. */
  failover: 2500,
  /** Espera antes de tentar de novo uma tarefa que falhou no worker. */
  retry: 600,
  /** Quantas tentativas uma tarefa tem no worker. */
  attempts: 3,
  /** Intervalo de amostragem do estado das peças. */
  sample: 100,
} as const

/** Tempo de viagem por um fio, em ms. Depende só dos tipos das pontas, não do desenho. */
export function hopMs(from: PieceKind, to: PieceKind): number {
  if (to === 'cdn') return 120 // a CDN fica perto do usuário
  if (to === 'cache') return 100 // o cache fica colado no servidor
  if (from === 'client' || from === 'cdn') return 300 // internet
  return 200 // rede interna
}

/** Quem pode chamar quem. A direção do fio sai daqui: nunca existem os dois sentidos. */
export const CAN_CALL: Record<PieceKind, PieceKind[]> = {
  client: ['cdn', 'lb', 'server'],
  cdn: ['lb', 'server'],
  lb: ['server'],
  server: ['cache', 'db', 'replica', 'queue'],
  cache: [],
  db: ['replica'],
  replica: [],
  queue: ['worker'],
  worker: ['db'],
}

// ───────────── tamanhos de máquina ─────────────

/** Os tamanhos, do menor pro maior. Cada degrau dobra as vagas e a sala de espera. */
export const SIZES: readonly Size[] = [1, 2, 4]

/** As peças que existem em mais de um tamanho: as máquinas que atendem com vagas. */
export const SIZABLE: readonly PieceKind[] = ['server', 'db', 'replica']

/**
 * Custo por mês de cada tamanho, na ordem de SIZES (o primeiro é o de SPECS). Sobe mais
 * rápido que as vagas: a máquina com o dobro de vagas custa mais que duas pequenas, e a
 * grande custa mais que quatro. É o preço de não precisar mexer no desenho.
 */
export const SIZE_COSTS: Readonly<Record<string, readonly number[]>> = {
  server: [100, 220, 500],
  db: [200, 440, 1000],
  replica: [160, 350, 800],
}

export const sizeOf = (node: { size?: Size }): Size => node.size ?? 1

export function canResize(kind: PieceKind): boolean {
  return SIZABLE.includes(kind)
}

/** Custo por mês de um tipo de peça num tamanho. */
export function costAt(kind: PieceKind, size: Size): number {
  return SIZE_COSTS[kind]?.[SIZES.indexOf(size)] ?? SPECS[kind].cost
}

/** Os números de uma peça no tamanho dela. */
export function specOf(node: Pick<PieceNode, 'kind' | 'size'>): PieceSpec {
  const base = SPECS[node.kind]
  const size = sizeOf(node)
  if (size === 1 || !canResize(node.kind)) return base
  return { ...base, slots: base.slots * size, queue: base.queue * size, cost: costAt(node.kind, size) }
}
