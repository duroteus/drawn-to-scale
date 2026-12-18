// As contas da distribuição de custos de uma prancha. Sem tela nem rede: dá pra testar.
import type { LevelOnline } from './online.ts'

/** No máximo tantas barras: com mais custos diferentes que isso, eles se juntam em faixas. */
const BARS = 12

export interface Bar {
  from: number
  to: number
  players: number
  mine: boolean
}

/** As barras do histograma: um custo por barra, ou faixas iguais quando são muitos. */
export function barsOf(costs: LevelOnline['costs'], mine: number | null): Bar[] {
  if (costs.length === 0) return []
  if (costs.length <= BARS) return costs.map((c) => ({ from: c.cost, to: c.cost, players: c.players, mine: c.cost === mine }))
  const lo = costs[0].cost
  const hi = costs[costs.length - 1].cost
  const step = (hi - lo) / BARS
  const bars: Bar[] = Array.from({ length: BARS }, (_, i) => ({ from: Math.round(lo + i * step), to: Math.round(lo + (i + 1) * step), players: 0, mine: false }))
  for (const c of costs) {
    const i = Math.min(BARS - 1, Math.floor((c.cost - lo) / step))
    bars[i].players += c.players
    if (c.cost === mine) bars[i].mine = true
  }
  return bars
}

/** A fatia das soluções que custou igual ou menos que a de quem joga, em porcentagem, arredondada pra cima. */
export function shareOf(costs: LevelOnline['costs'], mine: number): number {
  const total = costs.reduce((a, c) => a + c.players, 0)
  const atMost = costs.filter((c) => c.cost <= mine).reduce((a, c) => a + c.players, 0)
  return total ? Math.max(1, Math.ceil((100 * atMost) / total)) : 100
}
