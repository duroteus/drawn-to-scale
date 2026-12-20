import type { PieceKind } from '../engine/types.ts'

/**
 * O que o jogo sabe de cada tipo de peça além dos números do motor. O que o jogador
 * lê sobre elas (nome, o que faz, o que vale saber) fica em `src/i18n`.
 */

/** Onde cada peça costuma ficar na folha quando o jogador só clica pra acrescentar. */
export const HOME: Record<PieceKind, { x: number; y: number }> = {
  client: { x: 40, y: 300 },
  cdn: { x: 40, y: 140 },
  lb: { x: 260, y: 300 },
  server: { x: 480, y: 300 },
  cache: { x: 700, y: 60 },
  db: { x: 920, y: 300 },
  replica: { x: 920, y: 420 },
  queue: { x: 700, y: 480 },
  worker: { x: 920, y: 460 },
  // Entre os usuários e o balanceador (na prancha dele, o balanceador fica mais à direita).
  limiter: { x: 210, y: 300 },
  breaker: { x: 700, y: 200 },
  partner: { x: 920, y: 140 },
}

/** Ordem em que as peças aparecem na lista: na ordem em que o pedido passa por elas. */
export const KIND_ORDER: PieceKind[] = ['client', 'cdn', 'limiter', 'lb', 'server', 'cache', 'db', 'replica', 'queue', 'worker', 'breaker', 'partner']
