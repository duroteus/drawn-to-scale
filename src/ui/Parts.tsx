import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { PIECE, addedCount } from '../engine/design.ts'
import { SPECS } from '../engine/pieces.ts'
import type { PieceKind } from '../engine/types.ts'
import { KIND_ORDER } from '../game/catalog.ts'
import { useT } from '../i18n/index.ts'
import { designOf, game, levelOf, peek, place } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { boardView } from './boardView.ts'
import { PieceSymbol } from './Symbol.tsx'

interface Ghost {
  kind: PieceKind
  x: number
  y: number
  over: boolean
}

/**
 * A lista de peças da prancha, com quantas ainda há e quanto custa cada uma.
 * Clicar acrescenta a peça no lugar de costume; arrastar deixa escolher onde.
 */
export function Parts() {
  const level = useStore(game, levelOf)
  const design = useStore(game, designOf)
  const editing = useStore(game, (s) => s.mode === 'edit')
  const [ghost, setGhost] = useState<Ghost | null>(null)
  const dragged = useRef(false)
  const stop = useRef<(() => void) | null>(null)
  const t = useT()

  useEffect(() => () => stop.current?.(), [])

  const kinds = KIND_ORDER.filter((k) => (level.inventory[k] ?? 0) > 0)

  function onPointerDown(e: ReactPointerEvent, kind: PieceKind) {
    if (e.button !== 0) return
    dragged.current = false
    const start = { x: e.clientX, y: e.clientY }
    const move = (ev: PointerEvent) => {
      if (!dragged.current && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return
      dragged.current = true
      setGhost({ kind, x: ev.clientX, y: ev.clientY, over: boardView.contains(ev.clientX, ev.clientY) })
    }
    const end = (ev: PointerEvent) => {
      stop.current?.()
      if (!dragged.current || ev.type !== 'pointerup' || !boardView.contains(ev.clientX, ev.clientY)) return
      const p = boardView.toSheet(ev.clientX, ev.clientY)
      place(kind, { x: p.x - PIECE.w / 2, y: p.y - PIECE.h / 2 })
    }
    stop.current = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      stop.current = null
      setGhost(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  return (
    <section className="parts" aria-labelledby="parts-title">
      <h2 id="parts-title">{t.parts.title}</h2>
      {kinds.length === 0 && <p className="parts__none">{t.parts.none}</p>}
      <ul className="parts__list">
        {kinds.map((kind) => {
          const total = level.inventory[kind] ?? 0
          const left = total - addedCount(design, kind)
          const disabled = !editing || left <= 0
          return (
            <li key={kind}>
              <button
                type="button"
                className="part"
                disabled={disabled}
                onPointerDown={(e) => !disabled && onPointerDown(e, kind)}
                onClick={() => {
                  // Um arrasto termina num clique no mesmo botão: esse não conta.
                  if (!dragged.current) place(kind)
                  dragged.current = false
                }}
                onPointerEnter={() => peek(kind)}
                onPointerLeave={() => peek(null)}
                onFocus={() => peek(kind)}
                onBlur={() => peek(null)}
                aria-label={t.parts.describe(t.pieces[kind].name, left, total, t.format.money(SPECS[kind].cost))}
              >
                <PieceSymbol kind={kind} size={22} />
                <span className="part__name">{t.pieces[kind].name}</span>
                <span className="part__meta num">{t.parts.left(left, total)}</span>
                <span className="part__cost num">{t.format.money(SPECS[kind].cost)}</span>
              </button>
            </li>
          )
        })}
      </ul>

      {ghost && (
        <div
          className={`piece piece--ghost piece--${ghost.kind}${ghost.over ? ' is-over' : ''}`}
          style={{
            left: ghost.x,
            top: ghost.y,
            width: PIECE.w,
            height: PIECE.h,
            transform: `translate(-50%, -50%) scale(${boardView.fit.k})`,
          }}
          aria-hidden="true"
        >
          <PieceSymbol kind={ghost.kind} size={26} />
          <span className="piece__text">
            <span className="piece__name">{t.pieces[ghost.kind].label}</span>
            <span className="piece__meta">{t.format.money(SPECS[ghost.kind].cost)}</span>
          </span>
        </div>
      )}
    </section>
  )
}
