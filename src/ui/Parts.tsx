import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { PIECE, addedCount, canSplice, dropSpot } from '../engine/design.ts'
import { DEFAULT_MACHINE, SPECS, machineCost, usesMachine } from '../engine/pieces.ts'
import type { Design, PieceKind } from '../engine/types.ts'
import { KIND_ORDER } from '../game/catalog.ts'
import { useT } from '../i18n/index.ts'
import { designOf, game, levelOf, peek, place } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { boardView } from './boardView.ts'
import { Model } from './art.tsx'
import { MODEL, wireAt } from './geometry.ts'
import { landingAt, spliceAt } from '../state/ui.ts'

interface Ghost {
  kind: PieceKind
  x: number
  y: number
  over: boolean
}

/**
 * A bandeja de peças: as miniaturas que ainda dá pra usar nesta prancha, com quantas
 * sobram e quanto custa cada uma. Clicar acrescenta a peça no lugar de costume;
 * arrastar tira ela da bandeja e deixa escolher onde pousar.
 */
/** O canto da peça quando o cursor está em `p`: ele segura a miniatura pelo meio dela, não pelo meio da peça inteira. */
const held = (p: { x: number; y: number }) => ({ x: p.x - PIECE.w / 2, y: p.y - MODEL.cy })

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
    if (e.button !== 0 || !e.isPrimary) return
    dragged.current = false
    const start = { x: e.clientX, y: e.clientY }
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return
      if (!dragged.current && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return
      if (!dragged.current) peek(null)
      dragged.current = true
      // A margem em volta da folha também vale: a peça pousa na borda mais perto.
      const over = boardView.onStage(ev.clientX, ev.clientY)
      setGhost({ kind, x: ev.clientX, y: ev.clientY, over })
      // Em cima de um fio em que esta peça pode entrar, o fio acende.
      const design = designOf(game.get())
      const p = boardView.toSheet(ev.clientX, ev.clientY)
      const into = over ? spliceOf(design, p) : null
      spliceAt.set(into)
      // E as casas da malha em que ela vai encaixar se for solta agora ficam destacadas.
      const at = held(p)
      landingAt.set(over ? dropSpot(design, at.x, at.y, into !== null) : null)
    }
    /** O fio em que esta peça entraria se fosse solta em `p`. */
    const spliceOf = (design: Design, p: { x: number; y: number }) => {
      const wire = wireAt(design, p)
      return wire && canSplice(design, kind, wire.id) ? wire.id : null
    }
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return
      stop.current?.()
      // Num arrasto muito rápido o navegador pode não entregar nenhum movimento entre apertar e
      // soltar. O que vale é o lugar em que o botão foi solto, e não o último movimento visto.
      const pulled = dragged.current || Math.hypot(ev.clientX - start.x, ev.clientY - start.y) >= 6
      if (!pulled || ev.type !== 'pointerup' || !boardView.onStage(ev.clientX, ev.clientY)) return
      dragged.current = true
      const p = boardView.toSheet(ev.clientX, ev.clientY)
      place(kind, held(p), spliceOf(designOf(game.get()), p))
    }
    stop.current = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      stop.current = null
      spliceAt.set(null)
      landingAt.set(null)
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
          // Modo avançado: o preço depende da máquina. Na lista vai o da menor, com um "+".
          const onMachine = level.packets !== undefined && usesMachine(kind)
          const price = t.format.money(onMachine ? machineCost(kind, DEFAULT_MACHINE) : SPECS[kind].cost)
          return (
            <li key={kind}>
              <button
                type="button"
                className="part pressable"
                data-kind={kind}
                disabled={disabled}
                onPointerDown={(e) => !disabled && onPointerDown(e, kind)}
                onClick={(e) => {
                  // Um arrasto termina num clique no mesmo botão: esse não conta.
                  if (!dragged.current || e.detail === 0) place(kind)
                  dragged.current = false
                }}
                // Ao fechar uma janela sobre a bancada, a peça reaparece sob o ponteiro parado.
                // Só trocar o enunciado quando a pessoa realmente mover o mouse.
                onPointerMove={(e) => {
                  if (!disabled && e.pointerType !== 'touch' && e.buttons === 0) peek(kind)
                }}
                onPointerLeave={() => peek(null)}
                onFocus={(e) => {
                  if (e.currentTarget.matches(':focus-visible')) peek(kind)
                }}
                onBlur={() => peek(null)}
                aria-label={t.parts.describe(t.pieces[kind].name, left, total, onMachine ? t.machines.from(price) : price)}
              >
                <Model kind={kind} size={40} />
                <span className="part__name">{t.pieces[kind].name}</span>
                <span className="part__meta num">{t.parts.left(left, total)}</span>
                <span className="part__cost num">{onMachine ? `${price}+` : price}</span>
              </button>
            </li>
          )
        })}
      </ul>

      {ghost && (
        <div
          className={`ghost${ghost.over ? ' is-over' : ''}`}
          style={{ left: ghost.x, top: ghost.y, transform: `translate(-50%, -50%) scale(${boardView.fit.k})` }}
          aria-hidden="true"
        >
          <Model kind={ghost.kind} size={68} />
        </div>
      )}
    </section>
  )
}
