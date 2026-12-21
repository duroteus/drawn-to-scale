import { PIECE } from '../engine/design.ts'
import type { Design, PieceKind, PieceNode } from '../engine/types.ts'

/**
 * Geometria dos fios. A mesma curva serve pro traço no desenho (SVG) e pro caminho
 * que os pedidos percorrem na animação, então os dois nunca desalinham.
 *
 * A peça é uma miniatura em pé com o nome embaixo. O fio chega na miniatura, não na
 * caixa inteira: pelos lados, na altura do meio dela; por cima ou por baixo, no eixo.
 */

export interface Pt {
  x: number
  y: number
}

/** Onde fica o meio da miniatura dentro da peça (o fio chega nessa altura). */
export const MODEL = { cy: 34 } as const

/**
 * Até onde vai cada miniatura, a partir do meio dela: [pros lados, pra cima].
 * O fio encosta na silhueta de cada uma, em vez de parar numa caixa igual pra todas.
 */
const EXTENT: Record<PieceKind, [number, number]> = {
  client: [31, 12],
  cdn: [25, 28],
  lb: [32, 20],
  server: [23, 29],
  cache: [29, 18],
  db: [24, 27],
  replica: [31, 28],
  queue: [33, 14],
  worker: [24, 22],
  limiter: [28, 20],
  breaker: [20, 29],
  partner: [27, 22],
}

/** Meia largura da miniatura: onde ficam as bolinhas de ligar. */
export function reachOf(kind: PieceKind): number {
  return EXTENT[kind][0]
}

type Side = 'left' | 'right' | 'top' | 'bottom'

const NORMAL: Record<Side, Pt> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
}

/** O meio da miniatura: é dele que os fios e os efeitos partem. */
export function center(n: PieceNode): Pt {
  return { x: n.x + PIECE.w / 2, y: n.y + MODEL.cy }
}

function anchor(n: PieceNode, side: Side): Pt {
  const c = center(n)
  const [reach, rise] = EXTENT[n.kind]
  if (side === 'left') return { x: c.x - reach, y: c.y }
  if (side === 'right') return { x: c.x + reach, y: c.y }
  if (side === 'top') return { x: c.x, y: c.y - rise }
  // Por baixo, o fio chega depois do nome e do custo.
  return { x: c.x, y: n.y + PIECE.h - 6 }
}

/** Folga mínima entre as silhuetas pra o fio ir pelos lados quando as peças estão perto. */
const SIDE_GAP = 16

/**
 * De que lado de cada peça o fio sai e chega. Pelos lados quando há espaço entre as
 * miniaturas: sempre que estão a uma peça de distância, e também mais perto, se estão
 * na mesma faixa de altura e sobra folga entre os desenhos. Por cima ou por baixo só
 * quando uma está mesmo em cima da outra; senão o fio daria a volta pela peça.
 */
function sidesBetween(a: Pt, b: Pt, reachA: number, reachB: number): [Side, Side] {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const level = Math.abs(dy) < PIECE.h && Math.abs(dx) - reachA - reachB >= SIDE_GAP
  if (Math.abs(dx) >= PIECE.w || level) return dx >= 0 ? ['right', 'left'] : ['left', 'right']
  return dy >= 0 ? ['bottom', 'top'] : ['top', 'bottom']
}

export interface WireShape {
  /** Curva de Bézier cúbica: sai de p0, chega em p3. */
  p0: Pt
  p1: Pt
  p2: Pt
  p3: Pt
  d: string
  /** Ponta de seta em p3. */
  arrow: string
  mid: Pt
}

function bezier(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const c = 3 * u * t * t
  const d = t * t * t
  return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y }
}

function shape(p0: Pt, n0: Pt, p3: Pt, n3: Pt): WireShape {
  const horizontal = n0.x !== 0
  const reach = Math.max(22, (horizontal ? Math.abs(p3.x - p0.x) : Math.abs(p3.y - p0.y)) * 0.45)
  const p1 = { x: p0.x + n0.x * reach, y: p0.y + n0.y * reach }
  const p2 = { x: p3.x + n3.x * reach, y: p3.y + n3.y * reach }
  const r = (v: number) => Math.round(v * 10) / 10
  const d = `M${r(p0.x)} ${r(p0.y)}C${r(p1.x)} ${r(p1.y)} ${r(p2.x)} ${r(p2.y)} ${r(p3.x)} ${r(p3.y)}`
  // A seta aponta contra a normal do lado de chegada.
  const side = { x: -n3.y, y: n3.x }
  const tip = (s: number) => `${r(p3.x + n3.x * 8 + side.x * 4.2 * s)} ${r(p3.y + n3.y * 8 + side.y * 4.2 * s)}`
  const arrow = `M${tip(1)}L${r(p3.x)} ${r(p3.y)}L${tip(-1)}`
  return { p0, p1, p2, p3, d, arrow, mid: bezier(p0, p1, p2, p3, 0.5) }
}

export function wireShape(from: PieceNode, to: PieceNode): WireShape {
  const [sa, sb] = sidesBetween(center(from), center(to), reachOf(from.kind), reachOf(to.kind))
  return shape(anchor(from, sa), NORMAL[sa], anchor(to, sb), NORMAL[sb])
}

/** Fio provisório, enquanto o jogador arrasta de uma peça até o cursor. */
export function looseWire(from: PieceNode, to: Pt): WireShape {
  const [sa, sb] = sidesBetween(center(from), to, reachOf(from.kind), 0)
  return shape(anchor(from, sa), NORMAL[sa], to, NORMAL[sb])
}

/** A peça sob um ponto da folha, com uma folga pra facilitar soltar o fio nela. */
export function pieceAt(design: Design, p: Pt, margin = 6): PieceNode | undefined {
  for (let i = design.nodes.length - 1; i >= 0; i--) {
    const n = design.nodes[i]
    if (p.x >= n.x - margin && p.x <= n.x + PIECE.w + margin && p.y >= n.y - margin && p.y <= n.y + PIECE.h + margin) {
      return n
    }
  }
  return undefined
}

// ───────────── peça em cima de um fio ─────────────

/** A que distância do fio (em unidades da folha) o meio da miniatura precisa estar pra entrar nele. */
const SPLICE_REACH = 18
/** Mais perto que isso de uma das pontas, a peça estaria em cima de outra peça, não do fio. */
const SPLICE_CLEAR = 72

/**
 * O fio em cima do qual está o ponto `at`: o meio da miniatura de uma peça na mão. A mira
 * é apertada de propósito (o meio da peça tem que estar em cima do traço, não só a caixa
 * dela encostando), pra ninguém ligar sem querer numa folha cheia. Com mais de um fio no
 * alcance, vale o mais próximo. Os fios da própria peça (`skip`) não contam.
 */
export function wireAt(design: Design, at: Pt, skip?: string): Design['wires'][number] | null {
  const byId = new Map(design.nodes.map((n) => [n.id, n]))
  let best: Design['wires'][number] | null = null
  let reach = SPLICE_REACH
  for (const wire of design.wires) {
    if (wire.from === skip || wire.to === skip) continue
    const a = byId.get(wire.from)
    const b = byId.get(wire.to)
    if (!a || !b) continue
    const ends = [center(a), center(b)]
    if (ends.some((end) => Math.hypot(at.x - end.x, at.y - end.y) < SPLICE_CLEAR)) continue
    const track = trackOf(wireShape(a, b))
    for (let i = 1; i < track.xs.length; i++) {
      const d = toSegment(at, track.xs[i - 1], track.ys[i - 1], track.xs[i], track.ys[i])
      if (d < reach) {
        reach = d
        best = wire
      }
    }
  }
  return best
}

/** A distância de um ponto a um trecho de reta. */
function toSegment(p: Pt, x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0
  const dy = y1 - y0
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((p.x - x0) * dx + (p.y - y0) * dy) / len)) : 0
  return Math.hypot(p.x - (x0 + dx * t), p.y - (y0 + dy * t))
}

// ───────────── caminho da animação ─────────────

const SAMPLES = 28

/** A curva amostrada em pontos, com o comprimento acumulado: dá posição por distância percorrida. */
export interface Track {
  xs: Float32Array
  ys: Float32Array
  len: Float32Array
  total: number
}

export function trackOf(s: WireShape): Track {
  const xs = new Float32Array(SAMPLES + 1)
  const ys = new Float32Array(SAMPLES + 1)
  const len = new Float32Array(SAMPLES + 1)
  for (let i = 0; i <= SAMPLES; i++) {
    const p = bezier(s.p0, s.p1, s.p2, s.p3, i / SAMPLES)
    xs[i] = p.x
    ys[i] = p.y
    len[i] = i ? len[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]) : 0
  }
  return { xs, ys, len, total: len[SAMPLES] }
}

export function tracksOf(design: Design): (Track | null)[] {
  const byId = new Map(design.nodes.map((n) => [n.id, n]))
  return design.wires.map((w) => {
    const a = byId.get(w.from)
    const b = byId.get(w.to)
    return a && b ? trackOf(wireShape(a, b)) : null
  })
}

/**
 * Posição a uma fração `f` do caminho (0 = saída, 1 = chegada), deslocada `lane` pra
 * direita de quem viaja. Ida e volta andam em sentidos opostos, então cada uma fica
 * de um lado do fio, como numa rua de mão dupla.
 */
export function pointOn(track: Track, f: number, dir: 1 | -1, lane: number, out: Pt): void {
  const target = Math.max(0, Math.min(1, f)) * track.total
  let i = 1
  while (i < SAMPLES && track.len[i] < target) i++
  const span = track.len[i] - track.len[i - 1] || 1
  const k = (target - track.len[i - 1]) / span
  const dx = (track.xs[i] - track.xs[i - 1]) * dir
  const dy = (track.ys[i] - track.ys[i - 1]) * dir
  const d = Math.hypot(dx, dy) || 1
  out.x = track.xs[i - 1] + (track.xs[i] - track.xs[i - 1]) * k + (-dy / d) * lane
  out.y = track.ys[i - 1] + (track.ys[i] - track.ys[i - 1]) * k + (dx / d) * lane
}
