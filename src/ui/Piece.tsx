import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'
import { PIECE, SHEET } from '../engine/design.ts'
import { balanceOf, machineOf, memoryOf, sizeOf, specOf, usesMachine } from '../engine/pieces.ts'
import type { Level, PieceNode } from '../engine/types.ts'
import { useT } from '../i18n/index.ts'
import { clockView } from '../state/clock.ts'
import { dragEnd, dragTo, game, levelOf, nudge, select } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { boardView } from './boardView.ts'
import { Model } from './art.tsx'
import { reachOf } from './geometry.ts'
import { TAP, detailFor } from '../state/narrow.ts'

interface Live {
  busy: number
  waiting: number
  up: boolean
  /** No ar, mas com a versão com defeito: respondendo erro. */
  faulty: boolean
  /** No ar, mas demorando pra responder (serviço de fora travado). */
  slow: boolean
  aux: number
  /** Modo avançado: memória ocupada, em MB. */
  mem: number
}

/** O estado desta peça no instante atual do ensaio (ou null fora do ensaio). */
function useLive(index: number): Live | null {
  const frame = useStore(clockView, (v) => (v.active ? v.frame : -1))
  const result = useStore(game, (s) => (s.mode === 'play' ? s.result : null))
  if (!result || frame < 0) return null
  const { frames } = result
  const k = frame * frames.n + index
  return { busy: frames.busy[k], waiting: frames.queue[k], up: frames.up[k] !== 0, faulty: frames.up[k] === 2, slow: frames.up[k] === 3, aux: frames.aux[k], mem: frames.mem[k] }
}

/**
 * As vagas (ou a sala de espera) de uma máquina. Na máquina maior é a mesma régua com
 * mais divisões, pra peça não crescer: o tamanho aparece na finura das marcas.
 */
function Pips({ on, total, kind }: { on: number; total: number; kind: 'slot' | 'wait' }) {
  const grain = total <= 3 ? '' : total <= 6 ? ' pips--m' : ' pips--l'
  return (
    <span className={`pips pips--${kind}${grain}`}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={i < on ? 'is-on' : undefined} />
      ))}
    </span>
  )
}

/** A linha embaixo do nome durante o ensaio: vagas ocupadas, fila, acerto do cache. */
function Status({ node, live, packets }: { node: PieceNode; live: Live; packets: Level['packets'] }) {
  const spec = specOf(node, packets)
  const t = useT()
  if (!live.up) return <span className="token__meta">{t.piece.down}</span>
  if (live.faulty) return <span className="token__meta">{t.piece.faulty}</span>
  if (live.slow) return <span className="token__meta">{t.piece.slow}</span>
  if (node.kind === 'breaker') {
    return <span className="token__meta">{live.aux === 1 ? t.piece.breaker.open : live.aux > 0 ? t.piece.breaker.testing : t.piece.breaker.closed}</span>
  }
  if (node.kind === 'limiter') return <span className="token__meta">{live.aux > 0 ? t.piece.cut(live.aux) : <>&nbsp;</>}</span>
  // Modo avançado: o balanceador mostra o algoritmo que está valendo.
  if (packets && node.kind === 'lb') return <span className="token__meta">{t.balance.short[balanceOf(node)]}</span>
  // Modo avançado: os núcleos ocupados e, ao lado, quanto da memória está tomada.
  if (packets && usesMachine(node.kind) && node.kind !== 'cache') {
    const memory = Math.min(100, Math.round((100 * live.mem) / memoryOf(machineOf(node))))
    return (
      <span className="token__load" aria-label={t.machines.load(live.busy, spec.slots, memory)}>
        <Pips on={live.busy} total={spec.slots} kind="slot" />
        <span className={`token__mem${memory >= 95 ? ' is-full' : ''}`}>
          <i style={{ width: `${memory}%` }} />
        </span>
        {node.kind === 'replica' && live.aux === 1 && <span className="token__tag">{t.piece.primary}</span>}
      </span>
    )
  }
  switch (node.kind) {
    case 'server':
    case 'db':
    case 'replica':
    case 'worker':
      return (
        <span className="token__load" aria-label={t.piece.load(live.busy, spec.slots, live.waiting)}>
          <Pips on={live.busy} total={spec.slots} kind="slot" />
          {spec.queue > 0 && <Pips on={live.waiting} total={spec.queue} kind="wait" />}
          {node.kind === 'replica' && live.aux === 1 && <span className="token__tag">{t.piece.primary}</span>}
        </span>
      )
    case 'cache':
    case 'cdn':
      return <span className="token__meta">{live.aux < 0 ? t.piece.empty : t.piece.hits(Math.round(live.aux * 100))}</span>
    case 'queue':
      return <span className="token__meta">{t.piece.queued(live.waiting)}</span>
    default:
      return <span className="token__meta">&nbsp;</span>
  }
}

interface Props {
  node: PieceNode
  index: number
  selected: boolean
  /** Um fio está sendo arrastado por cima desta peça: pode ligar ou não? */
  drop: 'ok' | 'bad' | null
  candidate: boolean
  onWireStart: (id: string, e: PointerEvent) => void
}

/**
 * Uma peça na folha: a miniatura em pé, o nome embaixo. Pegar levanta a miniatura do
 * papel (a sombra cresce e clareia); soltar faz ela pousar com um quique curto.
 */
export function Piece({ node, index, selected, drop, candidate, onWireStart }: Props) {
  const editing = useStore(game, (s) => s.mode === 'edit')
  const live = useLive(index)
  const t = useT()
  const drag = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null)
  const [held, setHeld] = useState(false)
  const [settling, setSettling] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const packets = useStore(game, (s) => levelOf(s).packets)
  const spec = specOf(node, packets)
  const size = sizeOf(node)
  // Modo avançado: a máquina em que a peça roda vai escrita ao lado do custo.
  const machine = packets && usesMachine(node.kind) ? machineOf(node) : null

  useEffect(() => () => clearTimeout(timer.current), [])

  // Lotada: sem vaga e sem lugar na espera. No modo avançado, com a memória toda tomada.
  const full =
    live !== null &&
    live.up &&
    (machine && node.kind !== 'cache'
      ? live.mem >= memoryOf(machine) * 0.95
      : Number.isFinite(spec.slots) && spec.queue > 0 && live.busy >= spec.slots && live.waiting >= spec.queue)
  const down = live !== null && !live.up
  const faulty = live !== null && (live.faulty || live.slow)
  // Disjuntor aberto: a peça avisa, em vermelho, que está recusando.
  const tripped = live !== null && node.kind === 'breaker' && live.aux === 1
  // Modo avançado: o algoritmo do balanceador vai escrito embaixo dele, no lugar do preço fixo.
  const balance = packets && node.kind === 'lb' ? t.balance.short[balanceOf(node)] : null

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    e.stopPropagation()
    select({ type: 'piece', id: node.id })
    // No ensaio não dá pra arrastar: o toque já é pra ver os números da peça.
    if (!editing) {
      detailFor.set(node.id)
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { px: e.clientX, py: e.clientY, x: node.x, y: node.y, moved: false }
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d) return
    if (!d.moved) {
      // O dedo mexe uns pixels num toque: com ele, a folga antes de virar arrasto é maior.
      if (Math.hypot(e.clientX - d.px, e.clientY - d.py) < (e.pointerType === 'touch' ? TAP : 4)) return
      d.moved = true
      setHeld(true)
    }
    const { k } = boardView.fit
    dragTo(node.id, d.x + (e.clientX - d.px) / k, d.y + (e.clientY - d.py) / k)
  }

  function onPointerUp() {
    // Um toque, sem arrastar: fora do computador, abre os detalhes da peça (PieceSheet).
    if (drag.current && !drag.current.moved) detailFor.set(node.id)
    if (drag.current?.moved) {
      dragEnd()
      setHeld(false)
      setSettling(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setSettling(false), 320)
    }
    drag.current = null
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return
    const step: Record<string, [number, number]> = {
      ArrowLeft: [-SHEET.grid, 0],
      ArrowRight: [SHEET.grid, 0],
      ArrowUp: [0, -SHEET.grid],
      ArrowDown: [0, SHEET.grid],
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      select({ type: 'piece', id: node.id })
      detailFor.set(node.id)
    } else if (editing && step[e.key]) {
      e.preventDefault()
      e.stopPropagation()
      select({ type: 'piece', id: node.id })
      nudge(node.id, ...step[e.key])
    }
  }

  const port = PIECE.w / 2 - reachOf(node.kind) - 6
  const classes = ['token', `token--${node.kind}`]
  if (node.fixed) classes.push('is-existing')
  if (selected) classes.push('is-selected')
  if (held) classes.push('is-held')
  if (settling) classes.push('is-settling')
  if (candidate) classes.push('is-candidate')
  if (drop) classes.push(`is-drop-${drop}`)
  if (full) classes.push('is-full')
  if (down) classes.push('is-down')
  if (faulty || tripped) classes.push('is-faulty')

  return (
    <div
      className={classes.join(' ')}
      style={{ left: node.x, top: node.y, '--i': index } as CSSProperties}
      data-piece={node.id}
      role="button"
      tabIndex={0}
      aria-label={t.piece.describe(t.pieceName(node), down, size)}
      aria-pressed={selected}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
    >
      <span className="token__ring" aria-hidden="true" />
      <Model kind={node.kind} size={68} />
      <span className="token__name">{t.pieceName(node)}</span>
      {live ? (
        <Status node={node} live={live} packets={packets} />
      ) : (
        <span className="token__meta token__meta--static">
          {balance ?? (spec.cost ? t.format.money(spec.cost) : t.piece.customers)}
          {size > 1 && <span className="token__size">{t.sizes[size].letter}</span>}
          {machine && <span className="token__size">{machine.id}</span>}
        </span>
      )}
      {/* No "só desenho", o nome e o preço saem de baixo da peça e aparecem aqui, numa etiqueta. */}
      <span className="token__tip" aria-hidden="true">
        <strong>{t.pieceName(node)}</strong>
        <span>
          {spec.cost ? t.format.money(spec.cost) : t.piece.customers}
          {size > 1 && <span className="token__size">{t.sizes[size].letter}</span>}
        </span>
      </span>
      {editing && (
        <>
          {/* As bolinhas de ligar ficam encostadas na silhueta de cada miniatura. */}
          <span className="token__port" style={{ left: port }} onPointerDown={(e) => onWireStart(node.id, e)} aria-hidden="true" />
          <span className="token__port" style={{ right: port }} onPointerDown={(e) => onWireStart(node.id, e)} aria-hidden="true" />
        </>
      )}
    </div>
  )
}
