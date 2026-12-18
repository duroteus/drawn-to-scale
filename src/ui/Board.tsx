import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { SHEET, resolveWire } from '../engine/design.ts'
import type { PieceNode } from '../engine/types.ts'
import { useT } from '../i18n/index.ts'
import { connect, designOf, disconnect, game, redo, resetSheet, say, select, undo } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { boardView, fitSheet } from './boardView.ts'
import type { Fit } from './boardView.ts'
import { looseWire, pieceAt, wireShape } from './geometry.ts'
import type { Pt } from './geometry.ts'
import { Markup } from './Markup.tsx'
import { Packets } from './Packets.tsx'
import { Piece } from './Piece.tsx'
import { Icon } from './Symbol.tsx'

/** Um fio sendo puxado de uma peça até o cursor. */
interface Pull {
  from: string
  to: Pt
  over: string | null
  ok: boolean
}

function useFit(): [RefObject<HTMLDivElement | null>, Fit] {
  const ref = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState<Fit>(boardView.fit)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    boardView.el = el
    const measure = () => {
      const next = fitSheet(el.clientWidth, el.clientHeight)
      boardView.fit = next
      setFit(next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => {
      observer.disconnect()
      boardView.el = null
    }
  }, [])

  return [ref, fit]
}

function Tools() {
  const canUndo = useStore(game, (s) => s.past.length > 0)
  const canRedo = useStore(game, (s) => s.future.length > 0)
  const t = useT()
  return (
    <div className="board__tools" role="toolbar" aria-label={t.board.tools}>
      <button type="button" className="tool" onClick={undo} disabled={!canUndo} title={t.board.undoHint}>
        <Icon name="undo" />
        <span className="sr-only">{t.board.undo}</span>
      </button>
      <button type="button" className="tool" onClick={redo} disabled={!canRedo} title={t.board.redoHint}>
        <Icon name="redo" />
        <span className="sr-only">{t.board.redo}</span>
      </button>
      <button type="button" className="tool tool--text" onClick={resetSheet} title={t.board.resetHint}>
        <Icon name="reset" />
        {t.board.reset}
      </button>
    </div>
  )
}

export function Board() {
  const design = useStore(game, designOf)
  const editing = useStore(game, (s) => s.mode === 'edit')
  const selection = useStore(game, (s) => s.selection)
  const [ref, fit] = useFit()
  const [pull, setPull] = useState<Pull | null>(null)
  const stop = useRef<(() => void) | null>(null)
  const t = useT()

  // Se o componente sair da tela com um fio no ar, solta os ouvintes globais.
  useEffect(() => () => stop.current?.(), [])

  const byId = new Map<string, PieceNode>(design.nodes.map((n) => [n.id, n]))

  function startWire(id: string, e: ReactPointerEvent) {
    if (e.button !== 0 || game.get().mode !== 'edit') return
    e.preventDefault()
    e.stopPropagation()
    select({ type: 'piece', id })
    let lastOver: string | null = null

    const track = (ev: PointerEvent): Pull => {
      const to = boardView.toSheet(ev.clientX, ev.clientY)
      const current = designOf(game.get())
      const target = pieceAt(current, to)
      const over = target && target.id !== id ? target.id : null
      let ok = false
      if (over) {
        const verdict = resolveWire(current, id, over)
        ok = verdict.ok
        // Explica na hora por que não liga, sem esperar o jogador soltar.
        if (!verdict.ok && over !== lastOver) say({ type: 'wire-refused', why: verdict.why }, 'bad')
      }
      lastOver = over
      return { from: id, to, over, ok }
    }
    const move = (ev: PointerEvent) => setPull(track(ev))
    const end = (ev: PointerEvent) => {
      const last = track(ev)
      stop.current?.()
      if (ev.type === 'pointerup' && last.over) connect(id, last.over)
    }
    stop.current = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      stop.current = null
      setPull(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    setPull({ from: id, to: boardView.toSheet(e.clientX, e.clientY), over: null, ok: false })
  }

  function wireKey(e: KeyboardEvent, id: string) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      select({ type: 'wire', id })
    }
  }

  /** Em telas pequenas a folha não cabe inteira: arrastar o fundo desliza a vista. */
  function startPan(e: ReactPointerEvent<HTMLDivElement>) {
    select(null)
    const el = e.currentTarget
    if (e.button !== 0 || (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)) return
    const from = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop }
    el.setPointerCapture(e.pointerId)
    el.onpointermove = (ev) => {
      el.scrollLeft = from.left - (ev.clientX - from.x)
      el.scrollTop = from.top - (ev.clientY - from.y)
    }
    el.onpointerup = el.onpointercancel = () => {
      el.onpointermove = el.onpointerup = el.onpointercancel = null
    }
  }

  const puller = pull ? byId.get(pull.from) : undefined
  const empty = design.nodes.length === 1 && design.wires.length === 0

  return (
    <section className={`board${editing ? '' : ' is-playing'}`} aria-label={t.board.region}>
      <div className="board__view" ref={ref} onPointerDown={startPan}>
        <div className="board__stage" style={{ width: fit.w, height: fit.h }}>
          <div
            className="board__sheet"
            style={{ width: SHEET.w, height: SHEET.h, transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.k})` }}
          >
            <svg className="board__wires" viewBox={`0 0 ${SHEET.w} ${SHEET.h}`} width={SHEET.w} height={SHEET.h}>
              {design.wires.map((wire) => {
                const a = byId.get(wire.from)
                const b = byId.get(wire.to)
                if (!a || !b) return null
                const shape = wireShape(a, b)
                const selected = selection?.type === 'wire' && selection.id === wire.id
                return (
                  <g key={wire.id} className={`wire${selected ? ' is-selected' : ''}`}>
                    <path
                      className="wire__hit"
                      d={shape.d}
                      role="button"
                      tabIndex={0}
                      aria-label={t.board.wire(t.pieceName(a), t.pieceName(b))}
                      aria-pressed={selected}
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        select({ type: 'wire', id: wire.id })
                      }}
                      onKeyDown={(e) => wireKey(e, wire.id)}
                    />
                    <path className="wire__line" d={shape.d} />
                    <path className="wire__arrow" d={shape.arrow} />
                    {selected && editing && (
                      <g
                        className="wire__cut"
                        transform={`translate(${shape.mid.x} ${shape.mid.y})`}
                        role="button"
                        tabIndex={0}
                        aria-label={t.board.cut(t.pieceName(a), t.pieceName(b))}
                        onPointerDown={(e) => {
                          e.stopPropagation()
                          disconnect(wire.id)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            disconnect(wire.id)
                          }
                        }}
                      >
                        <circle r="11" />
                        <path d="M-4 -4L4 4M4 -4L-4 4" />
                      </g>
                    )}
                  </g>
                )
              })}
              {pull && puller && (
                <path className={`wire__pull${pull.over ? (pull.ok ? ' is-ok' : ' is-bad') : ''}`} d={looseWire(puller, pull.to).d} />
              )}
            </svg>

            {design.nodes.map((node, index) => (
              <Piece
                key={node.id}
                node={node}
                index={index}
                selected={selection?.type === 'piece' && selection.id === node.id}
                drop={pull && pull.over === node.id ? (pull.ok ? 'ok' : 'bad') : null}
                onWireStart={startWire}
              />
            ))}

            <Markup />

            {empty && editing && (
              <p className="board__empty">
                {t.board.empty[0]}
                <br />
                {t.board.empty[1]}
              </p>
            )}
          </div>

          <Packets fit={fit} />
        </div>
      </div>
      {editing && <Tools />}
    </section>
  )
}
