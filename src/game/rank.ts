import type { Medal } from './medals.ts'

/**
 * A medalha do modo avançado: sai da posição entre as soluções enviadas, não de um
 * número fixo. Por fatia, pra valer com três jogadores ou com três mil:
 *
 * - ouro: os 10% de melhor nota (o primeiro lugar sempre leva);
 * - prata: até os 35%;
 * - bronze: quem passou.
 *
 * Empate divide a posição: duas pessoas com a maior nota são as duas primeiras. Como a
 * régua são os outros, a medalha muda quando alguém manda coisa melhor.
 */
export const GOLD_SHARE = 0.1
export const SILVER_SHARE = 0.35

/** Quantas pessoas tiveram cada nota. */
export interface NoteCount {
  points: number
  players: number
}

export interface Standing {
  /** A posição, a partir de 1. Quem empata fica na mesma. */
  position: number
  /** Quantas soluções estão na disputa. */
  total: number
  medal: Medal
}

/** A medalha de quem está nesta posição entre tantas soluções. */
export function rankMedal(position: number, total: number): Medal {
  if (position <= Math.max(1, Math.ceil(total * GOLD_SHARE))) return 'gold'
  if (position <= Math.ceil(total * SILVER_SHARE)) return 'silver'
  return 'bronze'
}

/** Onde uma nota fica entre as enviadas. A nota tem que estar entre elas. */
export function standingOf(notes: NoteCount[], mine: number): Standing {
  const total = notes.reduce((a, n) => a + n.players, 0)
  const ahead = notes.filter((n) => n.points > mine).reduce((a, n) => a + n.players, 0)
  const position = ahead + 1
  return { position, total, medal: rankMedal(position, total) }
}
