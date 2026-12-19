import type { Verdict } from '../engine/types.ts'
import type { AdvancedLevel } from './levels.ts'

/**
 * A nota de uma solução aprovada numa prancha do modo avançado.
 *
 * Tempo e custo são medidas diferentes, então cada um vira pontos de 0 a 100 antes de
 * somar. A régua é o limite da própria prancha: no limite vale 0, e quanto mais abaixo
 * dele, mais pontos (metade do limite vale 50). Os pesos de cada prancha dizem quanto de
 * cada parte entra na nota: num sistema em que a resposta rápida é tudo, o tempo pesa
 * mais; num que roda em lote, o custo.
 *
 * A conta é feita com os números que o jogador vê (uma casa decimal), pra ele conseguir
 * refazer na mão e chegar no mesmo resultado.
 */
export interface Part {
  /** Pontos desta parte, de 0 a 100. */
  points: number
  /** O que foi medido: ms, ou R$. */
  value: number
  /** O limite da prancha pra esta parte: ms, ou R$. */
  limit: number
  /** Quanto esta parte pesa na nota, de 0 a 1. */
  weight: number
}

export interface Points {
  total: number
  time: Part
  cost: Part
}

/** Uma casa decimal, com meio pra cima. A folga é pra 40,65 não virar 40,6 por erro de ponto flutuante. */
const round = (value: number): number => Math.round(value * 10 + 1e-6) / 10

/** Os pontos de uma parte: 0 no limite, 100 em zero. */
export function partPoints(value: number, limit: number): number {
  return round(Math.max(0, Math.min(100, 100 * (1 - value / limit))))
}

/** Os limites que servem de régua: o tempo de resposta máximo e o orçamento da prancha. */
export function limitsOf(level: AdvancedLevel): { time: number; cost: number } | null {
  let time: number | null = null
  let cost: number | null = null
  for (const req of level.requirements) {
    if (req.type === 'p95') time = req.max
    if (req.type === 'budget') cost = req.max
  }
  return time !== null && cost !== null ? { time, cost } : null
}

/** A nota de um ensaio aprovado. Reprovado não tem nota. */
export function pointsOf(level: AdvancedLevel, verdict: Verdict): Points | null {
  const limits = limitsOf(level)
  const measured = verdict.checks.find((c) => c.req.type === 'p95')
  if (!verdict.passed || !limits || !measured) return null
  // O tempo entra na conta como aparece na tela, em centésimos de segundo (1,53 s).
  const ms = Math.round(measured.value / 10) * 10
  const time: Part = { points: partPoints(ms, limits.time), value: ms, limit: limits.time, weight: level.weights.time }
  const cost: Part = { points: partPoints(verdict.cost, limits.cost), value: verdict.cost, limit: limits.cost, weight: level.weights.cost }
  return { total: round(time.points * time.weight + cost.points * cost.weight), time, cost }
}
