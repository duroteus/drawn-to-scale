import type { Design, Fx, Hop, ReqKind, SimRun } from '../engine/types.ts'
import type { Fit } from './boardView.ts'
import { center, pointOn } from './geometry.ts'
import type { Pt, Track } from './geometry.ts'

/**
 * Desenha um instante do ensaio num canvas: cada pedido em viagem e os efeitos nas
 * peças. É uma função do tempo, sem estado: voltar, pausar e acelerar saem de graça.
 *
 * Linguagem visual dos pedidos:
 *   forma = tipo (círculo consulta, quadrado compra, triângulo foto, losango nota)
 *   cheio = pedido indo · vazado = resposta voltando · X vermelho = erro
 *   menor = chamada interna (servidor falando com banco, cache ou fila)
 *   anel em volta = outra tentativa de um pedido que já tinha ido
 *   reloginho = resposta que saiu de uma cópia vencida
 *   apagado = o usuário, ou o aplicativo dele, já desistiu de esperar por este
 */

export interface Palette {
  paper: string
  ink: string
  faint: string
  pencil: string
  ok: string
  kinds: Record<ReqKind, string>
}

export function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => css.getPropertyValue(name).trim()
  return {
    paper: v('--paper'),
    ink: v('--ink'),
    faint: v('--ink-2'),
    pencil: v('--pencil'),
    ok: v('--stamp-ok'),
    kinds: { read: v('--read'), write: v('--write'), static: v('--static'), job: v('--job') },
  }
}

const LANE = 5.5
const FX_MS = 520

function firstFrom<T extends { t0: number }>(list: T[], t: number): number {
  let lo = 0
  let hi = list.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (list[mid].t0 < t) lo = mid + 1
    else hi = mid
  }
  return lo
}

function firstFx(list: Fx[], t: number): number {
  let lo = 0
  let hi = list.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (list[mid].t < t) lo = mid + 1
    else hi = mid
  }
  return lo
}

function outline(ctx: CanvasRenderingContext2D, kind: ReqKind, x: number, y: number, r: number): void {
  ctx.beginPath()
  if (kind === 'read') {
    ctx.arc(x, y, r, 0, Math.PI * 2)
  } else if (kind === 'write') {
    const s = r * 0.9
    ctx.rect(x - s, y - s, s * 2, s * 2)
  } else if (kind === 'static') {
    ctx.moveTo(x, y - r * 1.2)
    ctx.lineTo(x + r * 1.15, y + r * 0.85)
    ctx.lineTo(x - r * 1.15, y + r * 0.85)
    ctx.closePath()
  } else {
    const s = r * 1.3
    ctx.moveTo(x, y - s)
    ctx.lineTo(x + s, y)
    ctx.lineTo(x, y + s)
    ctx.lineTo(x - s, y)
    ctx.closePath()
  }
}

function cross(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, halo: string): void {
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x - r, y - r)
  ctx.lineTo(x + r, y + r)
  ctx.moveTo(x + r, y - r)
  ctx.lineTo(x - r, y + r)
  ctx.strokeStyle = halo
  ctx.lineWidth = 5
  ctx.stroke()
  ctx.strokeStyle = color
  ctx.lineWidth = 2.2
  ctx.stroke()
}

/** A anteninha em cima do pedido de robô: um traço curto com uma bolinha na ponta. */
function antenna(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.beginPath()
  ctx.moveTo(x, y - r - 0.5)
  ctx.lineTo(x, y - r - 4)
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  ctx.lineCap = 'round'
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(x, y - r - 5, 1.5, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

/** O anel em volta de uma tentativa repetida, com um respiro de papel entre ele e a forma. */
function ring(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, halo: string): void {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.strokeStyle = halo
  ctx.lineWidth = 3.4
  ctx.stroke()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.3
  ctx.stroke()
}

/** Os ponteiros dentro da resposta que saiu de uma cópia vencida: ela vira um reloginho. */
function hands(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.beginPath()
  ctx.moveTo(x, y - r * 0.62)
  ctx.lineTo(x, y)
  ctx.lineTo(x + r * 0.5, y + r * 0.26)
  ctx.strokeStyle = color
  ctx.lineWidth = 1.3
  ctx.lineCap = 'round'
  ctx.stroke()
}

function packet(ctx: CanvasRenderingContext2D, h: Hop, p: Pt, pal: Palette): void {
  // Pedido de robô: a mesma forma, na cor da tinta e com uma anteninha.
  const color = h.bot ? pal.ink : pal.kinds[h.kind]
  if (h.shape === 'err') {
    cross(ctx, p.x, p.y, 4, pal.pencil, pal.paper)
    return
  }
  if (h.bot && (h.shape === 'req' || h.shape === 'ok')) antenna(ctx, p.x, p.y, h.shape === 'req' ? 5.6 : 4.9, color)
  if (h.again && h.shape !== 'miss' && h.shape !== 'aux') ring(ctx, p.x, p.y, h.shape === 'req' ? 9 : 7.6, color, pal.paper)
  ctx.lineJoin = 'round'
  if (h.shape === 'req' || h.shape === 'sub') {
    outline(ctx, h.kind, p.x, p.y, h.shape === 'req' ? 5.6 : 4)
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = pal.paper
    ctx.lineWidth = 1.4
    ctx.stroke()
  } else if (h.shape === 'ok') {
    outline(ctx, h.kind, p.x, p.y, 4.9)
    ctx.fillStyle = pal.paper
    ctx.fill()
    ctx.strokeStyle = color
    ctx.lineWidth = 2.1
    ctx.stroke()
    if (h.old) hands(ctx, p.x, p.y, 4.9, color)
  } else if (h.shape === 'miss') {
    // O cache não tinha: volta uma resposta vazia, pequena e sem cor.
    outline(ctx, h.kind, p.x, p.y, 3.3)
    ctx.fillStyle = pal.paper
    ctx.fill()
    ctx.strokeStyle = pal.faint
    ctx.lineWidth = 1.2
    ctx.stroke()
  } else {
    outline(ctx, h.kind, p.x, p.y, 2.4)
    ctx.globalAlpha *= 0.6
    ctx.fillStyle = color
    ctx.fill()
  }
}

function effect(ctx: CanvasRenderingContext2D, fx: Fx, age: number, design: Design, pal: Palette, i: number): void {
  const node = design.nodes[fx.node]
  if (!node) return
  const fade = 1 - age
  const c = center(node)
  if (fx.type === 'crash' || fx.type === 'recover' || fx.type === 'fault' || fx.type === 'trip') {
    // Um anel que se abre a partir da miniatura.
    ctx.globalAlpha = fade
    ctx.beginPath()
    ctx.ellipse(c.x, c.y, 40 + age * 46, 34 + age * 40, 0, 0, Math.PI * 2)
    ctx.strokeStyle = fx.type === 'recover' ? pal.ok : pal.pencil
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.globalAlpha = 1
    return
  }
  // Pedido recusado ou perdido: um X vermelho sobe de cima da miniatura e some.
  const spread = ((i * 37) % 5) * 9
  const x = c.x + 30 - spread
  const y = c.y - 30 - age * 16
  ctx.globalAlpha = fade
  cross(ctx, x, y, 4.2, pal.pencil, pal.paper)
  ctx.globalAlpha = 1
}

const scratch: Pt = { x: 0, y: 0 }

/** Quantos pedidos de uma rajada vão em cada fileira, e a distância entre eles, em px da folha. */
const PACK_COLS = 5
const PACK_GAP = 9
/** Quantos pedidos já foram desenhados em cada grupo (mesmo fio, mesmo sentido, mesmo instante), neste quadro. */
const packs = new Map<number, number>()

export function paintFrame(
  ctx: CanvasRenderingContext2D,
  t: number,
  run: SimRun,
  design: Design,
  tracks: (Track | null)[],
  pal: Palette,
  fit: Fit,
  dpr: number,
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.setTransform(dpr * fit.k, 0, 0, dpr * fit.k, dpr * fit.tx, dpr * fit.ty)

  const { hops, reqs } = run
  packs.clear()
  for (let i = firstFrom(hops, t - run.maxHop); i < hops.length && hops[i].t0 <= t; i++) {
    const h = hops[i]
    if (h.t1 < t) continue
    const track = tracks[h.wire]
    if (!track) continue
    const f = (t - h.t0) / (h.t1 - h.t0)
    // Pedidos que saem juntos pelo mesmo fio (uma rajada) andam em grupo: o primeiro na
    // frente, os outros atrás e ao lado, em vez de um escondendo o outro.
    const key = h.t0 * 8192 + h.wire * 2 + (h.dir === 1 ? 1 : 0)
    const slot = packs.get(key) ?? 0
    packs.set(key, slot + 1)
    const col = slot % PACK_COLS
    const behind = (col * PACK_GAP) / track.total
    const lane = LANE + ((slot - col) / PACK_COLS) * PACK_GAP
    pointOn(track, h.dir === 1 ? f - behind : 1 - f + behind, h.dir, lane, scratch)
    // O usuário já desistiu deste pedido, ou o aplicativo já largou esta tentativa: ela segue
    // viagem, mas ninguém espera mais por ela.
    const req = reqs[h.req]
    const abandoned = (h.until !== undefined && t > h.until) || (req !== undefined && (req.reason === 'timeout' || req.reason === 'no-answer') && t > req.t1)
    ctx.globalAlpha = abandoned ? 0.25 : 1
    packet(ctx, h, scratch, pal)
  }
  ctx.globalAlpha = 1

  const { fx } = run
  for (let i = firstFx(fx, t - FX_MS); i < fx.length && fx[i].t <= t; i++) {
    effect(ctx, fx[i], (t - fx[i].t) / FX_MS, design, pal, i)
  }
}
