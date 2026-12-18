import { useRef } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { SHEET } from '../engine/design.ts'
import { sizeOf, specOf } from '../engine/pieces.ts'
import type { PieceNode } from '../engine/types.ts'
import { useT } from '../i18n/index.ts'
import { clockView } from '../state/clock.ts'
import { dragEnd, dragTo, game, nudge, select } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { boardView } from './boardView.ts'
import { PieceSymbol } from './Symbol.tsx'

interface Live {
  busy: number
  waiting: number
  up: boolean
  aux: number
}

/** O estado desta peça no instante atual do ensaio (ou null fora do ensaio). */
function useLive(index: number): Live | null {
  const frame = useStore(clockView, (v) => (v.active ? v.frame : -1))
  const result = useStore(game, (s) => (s.mode === 'play' ? s.result : null))
  if (!result || frame < 0) return null
  const { frames } = result
  const k = frame * frames.n + index
  return { busy: frames.busy[k], waiting: frames.queue[k], up: frames.up[k] === 1, aux: frames.aux[k] }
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

/** A segunda linha da peça durante o ensaio: vagas ocupadas, fila, acerto do cache. */
function Status({ node, live }: { node: PieceNode; live: Live }) {
  const spec = specOf(node)
  const t = useT()
  if (!live.up) return <span className="piece__meta">{t.piece.down}</span>
  switch (node.kind) {
    case 'server':
    case 'db':
    case 'replica':
    case 'worker':
      return (
        <span className="piece__load" aria-label={t.piece.load(live.busy, spec.slots, live.waiting)}>
          <Pips on={live.busy} total={spec.slots} kind="slot" />
          {spec.queue > 0 && <Pips on={live.waiting} total={spec.queue} kind="wait" />}
          {node.kind === 'replica' && live.aux === 1 && <span className="piece__tag">{t.piece.primary}</span>}
        </span>
      )
    case 'cache':
    case 'cdn':
      return <span className="piece__meta">{live.aux < 0 ? t.piece.empty : t.piece.hits(Math.round(live.aux * 100))}</span>
    case 'queue':
      return <span className="piece__meta">{t.piece.queued(live.waiting)}</span>
    default:
      return null
  }
}

interface Props {
  node: PieceNode
  index: number
  selected: boolean
  /** Um fio está sendo arrastado por cima desta peça: pode ligar ou não? */
  drop: 'ok' | 'bad' | null
  onWireStart: (id: string, e: PointerEvent) => void
}

export function Piece({ node, index, selected, drop, onWireStart }: Props) {
  const editing = useStore(game, (s) => s.mode === 'edit')
  const live = useLive(index)
  const t = useT()
  const drag = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null)
  const spec = specOf(node)
  const size = sizeOf(node)

  const full = live !== null && live.up && Number.isFinite(spec.slots) && spec.queue > 0 && live.busy >= spec.slots && live.waiting >= spec.queue
  const down = live !== null && !live.up

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    e.stopPropagation()
    select({ type: 'piece', id: node.id })
    if (!editing) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { px: e.clientX, py: e.clientY, x: node.x, y: node.y, moved: false }
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.hypot(e.clientX - d.px, e.clientY - d.py) < 4) return
    d.moved = true
    const { k } = boardView.fit
    dragTo(node.id, d.x + (e.clientX - d.px) / k, d.y + (e.clientY - d.py) / k)
  }

  function onPointerUp() {
    if (drag.current?.moved) dragEnd()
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
    } else if (editing && step[e.key]) {
      e.preventDefault()
      e.stopPropagation()
      select({ type: 'piece', id: node.id })
      nudge(node.id, ...step[e.key])
    }
  }

  const classes = ['piece', `piece--${node.kind}`]
  if (node.fixed) classes.push('is-existing')
  if (selected) classes.push('is-selected')
  if (drop) classes.push(`is-drop-${drop}`)
  if (full) classes.push('is-full')
  if (down) classes.push('is-down')

  return (
    <div
      className={classes.join(' ')}
      style={{ left: node.x, top: node.y }}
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
      <PieceSymbol kind={node.kind} size={26} />
      <span className="piece__text">
        <span className="piece__name">{t.pieceName(node)}</span>
        {live ? (
          <Status node={node} live={live} />
        ) : (
          <span className="piece__meta">
            {spec.cost ? t.format.money(spec.cost) : t.piece.customers}
            {size > 1 && <span className="piece__size">{t.sizes[size].letter}</span>}
          </span>
        )}
      </span>
      {editing && (
        <>
          <span className="piece__port piece__port--left" onPointerDown={(e) => onWireStart(node.id, e)} aria-hidden="true" />
          <span className="piece__port piece__port--right" onPointerDown={(e) => onWireStart(node.id, e)} aria-hidden="true" />
        </>
      )}
    </div>
  )
}
