// A galeria e a distribuição de custos de uma prancha: os tipos e as contas. Sem tela
// nem rede, então servem pro jogo, pro servidor e pros testes.
import type { Design } from '../engine/types.ts'
import type { NoteCount } from '../game/rank.ts'

/** Quem desenhou uma solução da galeria. */
export interface Author {
  name: string
  avatar: string | null
}

/** Um desenho da galeria. Desenhos iguais (as mesmas peças e ligações) viram um só. */
export interface GalleryEntry {
  fingerprint: string
  cost: number
  /** A fração de pedidos atendidos: junto com o custo, decide a medalha. */
  success: number
  p95: number | null
  authors: Author[]
  design: Design | null
  mine: boolean
}

/** O que a parte online sabe de uma prancha, na versão atual dela. */
export interface LevelOnline {
  /**
   * Quantas pessoas resolveram com cada custo, do mais barato pro mais caro, e a maior
   * fração de pedidos atendidos com aquele custo (a melhor medalha que ele deu).
   */
  costs: { cost: number; players: number; best: number }[]
  /** O custo da melhor solução de quem joga, se já está na galeria. */
  mine: number | null
  /** Os desenhos dos outros. `null` enquanto quem joga não resolveu a prancha. */
  gallery: GalleryEntry[] | null
  /** Só no modo avançado: a classificação por nota, no lugar dos custos e dos desenhos. */
  board?: Board
}

/** Uma linha da classificação do modo avançado: quem, com que nota. O desenho não sai do servidor. */
export interface BoardEntry {
  name: string
  avatar: string | null
  points: number
  cost: number
  p95: number | null
  mine: boolean
}

/** A classificação de uma prancha do modo avançado. */
export interface Board {
  /** Quantas pessoas tiveram cada nota, da maior pra menor: é o que decide posição e medalha. */
  notes: NoteCount[]
  /** As melhores soluções, com o nome de quem fez. */
  top: BoardEntry[]
  /** A nota de quem joga, se já mandou uma solução. */
  mine: number | null
  /** A nota da solução de referência do jogo: uma marca pra comparar, fora da disputa. */
  reference: number | null
}

/** Uma solução guardada na conta, como o perfil mostra. */
export interface ProfileEntry {
  levelId: string
  cost: number
  success: number
  /** Só no modo avançado. */
  points: number | null
  /** A prancha mudou depois: a solução não vale mais pra galeria nem pra classificação. */
  stale: boolean
  /** No modo avançado, onde a nota está hoje entre as enviadas. */
  position: number | null
  total: number | null
}

/** No máximo tantas barras: com mais custos diferentes que isso, eles se juntam em faixas. */
const BARS = 12

export interface Bar {
  from: number
  to: number
  players: number
  /** A maior fração de pedidos atendidos entre os custos da barra: a cor sai da melhor medalha dela. */
  best: number
  mine: boolean
}

/** As barras do histograma: um custo por barra, ou faixas iguais quando são muitos. */
export function barsOf(costs: LevelOnline['costs'], mine: number | null): Bar[] {
  if (costs.length === 0) return []
  if (costs.length <= BARS) return costs.map((c) => ({ from: c.cost, to: c.cost, players: c.players, best: c.best, mine: c.cost === mine }))
  const lo = costs[0].cost
  const hi = costs[costs.length - 1].cost
  const step = (hi - lo) / BARS
  const bars: Bar[] = Array.from({ length: BARS }, (_, i) => ({ from: Math.round(lo + i * step), to: Math.round(lo + (i + 1) * step), players: 0, best: 0, mine: false }))
  for (const c of costs) {
    const i = Math.min(BARS - 1, Math.floor((c.cost - lo) / step))
    bars[i].players += c.players
    bars[i].best = Math.max(bars[i].best, c.best)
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

/** Uma solução como sai do banco, com o nome e a foto de quem desenhou. */
export interface SolutionRow {
  user_id: string
  cost: number
  success: number
  p95: number | null
  fingerprint: string
  design: Design
  name: string
  avatar_url: string | null
}

/** Junta as soluções iguais: o mesmo desenho aparece uma vez, com todo mundo que chegou nele. */
export function groupGallery(rows: SolutionRow[], me: string): GalleryEntry[] {
  const byPrint = new Map<string, GalleryEntry>()
  for (const r of rows) {
    let entry = byPrint.get(r.fingerprint)
    if (!entry) {
      entry = { fingerprint: r.fingerprint, cost: r.cost, success: r.success, p95: r.p95, authors: [], design: r.design, mine: false }
      byPrint.set(r.fingerprint, entry)
    }
    if (r.user_id === me) entry.mine = true
    entry.authors.push({ name: r.name, avatar: r.avatar_url })
  }
  return [...byPrint.values()].sort((a, b) => a.cost - b.cost || b.authors.length - a.authors.length)
}
