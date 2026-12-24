import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent, RefObject } from 'react'
import { PIECE, SHEET, spliceInto } from '../engine/design.ts'
import { choiceIn, chosen, machineOf, memoryOf, sizeOf, specOf, usesMachine } from '../engine/pieces.ts'
import type { Level, PieceNode } from '../engine/types.ts'
import { useT } from '../i18n/index.ts'
import type { ChoiceTexts } from '../i18n/types.ts'
import { clockView } from '../state/clock.ts'
import { designOf, dragEnd, dragTo, game, landingOf, levelOf, nudge, pickEndpoint, select, shownRun } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { boardView } from './boardView.ts'
import { Model } from './art.tsx'
import { center, reachOf, wireAt } from './geometry.ts'
import { TAP, detailFor } from '../state/narrow.ts'
import { landingAt, spliceAt } from '../state/ui.ts'

interface Live {
  busy: number
  waiting: number
  up: boolean
  /** No ar, mas com a versão com defeito: respondendo erro. */
  faulty: boolean
  /** No ar, mas demorando pra responder (serviço de fora travado, banco lento). */
  slow: boolean
  aux: number
  /** Modo avançado: memória ocupada, em MB. */
  mem: number
}

/** O estado desta peça no instante atual do ensaio (ou null fora do ensaio). */
function useLive(index: number): Live | null {
  const frame = useStore(clockView, (v) => (v.active ? v.frame : -1))
  const result = useStore(game, (s) => (s.mode === 'play' ? shownRun(s) : null))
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

/**
 * A escolha que vale nesta peça, em poucas palavras: o algoritmo do balanceador, o que o
 * aplicativo faz sem resposta, quem busca a cópia do cache. `null` em peça que não tem.
 */
function useChoice(node: PieceNode): string | null {
  const level = useStore(game, levelOf)
  const texts: ChoiceTexts = useT()
  const id = choiceIn(level, node.kind)
  if (!id) return null
  const short: Record<string, string> = texts[id].short
  return short[chosen(node, id)]
}

/** A linha embaixo do nome durante o ensaio: vagas ocupadas, fila, acerto do cache. */
function Status({ node, live, packets, choice }: { node: PieceNode; live: Live; packets: Level['packets']; choice: string | null }) {
  const spec = specOf(node, packets)
  const t = useT()
  // Um banco lento continua mostrando os núcleos e a memória: é neles que se vê o que o atraso faz.
  const gauged = packets && usesMachine(node.kind) && node.kind !== 'cache'
  if (!live.up) return <span className="token__meta">{t.piece.down}</span>
  if (live.faulty) return <span className="token__meta">{t.piece.faulty}</span>
  if (live.slow && !gauged) return <span className="token__meta">{t.piece.slow}</span>
  if (node.kind === 'breaker') {
    return <span className="token__meta">{live.aux === 1 ? t.piece.breaker.open : live.aux > 0 ? t.piece.breaker.testing : t.piece.breaker.closed}</span>
  }
  if (node.kind === 'limiter') return <span className="token__meta">{live.aux > 0 ? t.piece.cut(live.aux) : <>&nbsp;</>}</span>
  // Quem tem uma escolha mostra a que está valendo. O cache mostra o resultado dela: os acertos ou,
  // enquanto a cópia nova não chega, quantos estão parados esperando.
  if (choice && node.kind !== 'cache') return <span className="token__meta">{choice}</span>
  if (choice && live.waiting > 0) return <span className="token__meta">{t.piece.held(live.waiting)}</span>
  // Modo avançado: os núcleos ocupados e, ao lado, quanto da memória está tomada.
  if (gauged) {
    const memory = Math.min(100, Math.round((100 * live.mem) / memoryOf(machineOf(node))))
    return (
      <span className="token__load" aria-label={t.machines.load(live.busy, spec.slots, memory)}>
        <Pips on={live.busy} total={spec.slots} kind="slot" />
        <span className={`token__mem${memory >= 95 ? ' is-full' : ''}`}>
          <i style={{ width: `${memory}%` }} />
        </span>
        {node.kind === 'replica' && live.aux === 1 && <span className="token__tag">{t.piece.primary}</span>}
        {live.slow && <span className="token__tag">{t.piece.slow}</span>}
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

/**
 * A lixeira pousa no canto de baixo, à direita, da parte da prancha que está à vista (no
 * celular a prancha pode estar cortada pela tela). Fica fora da grade que rola e muda de
 * escala. Se o arrasto começa em cima desse canto, ela vai pro canto de cima, pra ninguém
 * apagar uma peça sem querer.
 */
function positionTrash(trash: HTMLElement, startX: number, startY: number) {
  const board = trash.parentElement!.getBoundingClientRect()
  const right = Math.min(innerWidth, board.right) - 4
  const top = Math.max(0, board.top) + 4
  const bottom = Math.min(innerHeight, board.bottom) - 4
  const near = startX > right - trash.offsetWidth - 24 && startY > bottom - trash.offsetHeight - 24
  trash.style.right = `${board.right - right}px`
  trash.style.top = near ? `${top - board.top}px` : 'auto'
  trash.style.bottom = near ? 'auto' : `${board.bottom - bottom}px`
  // No canto de cima, em tela estreita, ela encosta nos botões da folha: o CSS esconde eles.
  trash.dataset.at = near ? 'top' : 'bottom'
}

/** A peça afunila e desce pra dentro da lixeira, que fecha a tampa em seguida. */
const SWALLOW = 460
const GULP = 300

/**
 * Soltou na lixeira: a peça some do desenho na hora (é o que vale pro jogo), e quem faz
 * a cena é uma cópia dela, só de enfeite. A cópia afunila pela base e escorre pra boca da
 * lixeira, como uma janela indo pro Dock; a lixeira fica aberta enquanto engole e fecha
 * depois. Com movimento reduzido, nada disso: a peça só some.
 *
 * A cópia vai numa camada própria, por cima da lixeira (a folha fica embaixo dela), com
 * o mesmo tamanho, lugar e escala da folha: assim a peça aparece igualzinha e no mesmo ponto.
 */
function swallow(token: HTMLElement, trash: HTMLElement, k: number) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || typeof token.animate !== 'function') return
  const bin = trash.querySelector('.wastebasket')?.getBoundingClientRect()
  const sheet = token.parentElement
  const board = trash.parentElement
  if (!bin || !sheet || !board) return
  const box = token.getBoundingClientRect()
  const page = sheet.getBoundingClientRect()
  const frame = board.getBoundingClientRect()
  // Do pé da peça até a boca da lixeira, nas unidades da folha: é pelo pé que ela entra.
  const dx = (bin.left + bin.width / 2 - (box.left + box.width / 2)) / k
  const dy = (bin.top + bin.height * 0.36 - box.bottom) / k
  const opacity = Number(getComputedStyle(token).opacity) || 1

  const layer = document.createElement('div')
  layer.className = 'board__sheet board__swallow'
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText = `left:${page.left - frame.left}px;top:${page.top - frame.top}px;width:${sheet.style.width};height:${sheet.style.height};transform:scale(${k});--scale:${k}`

  const copy = token.cloneNode(true) as HTMLElement
  // Só enfeite: sem nome pra quem procura a peça, sem foco, sem a animação de pousar.
  for (const name of ['data-piece', 'role', 'tabindex', 'aria-label', 'aria-pressed']) copy.removeAttribute(name)
  copy.classList.remove('is-over-trash', 'is-held', 'is-selected')
  copy.style.animation = 'none'
  layer.appendChild(copy)
  board.appendChild(layer)

  trash.classList.remove('is-closing')
  trash.classList.add('is-eating')
  // A peça encolhe em direção ao próprio pé, que fica preso na boca da lixeira.
  copy.style.transformOrigin = '50% 100%'
  const at = (sx: number, sy: number, sink = 0) => `translate(${dx}px, ${dy + sink}px) scale(${sx}, ${sy})`
  const done = () => {
    layer.remove()
    trash.classList.replace('is-eating', 'is-closing')
    setTimeout(() => trash.classList.remove('is-closing'), GULP)
  }
  copy
    .animate(
      [
        { transform: 'translate(0px, 0px) scale(1, 1)', clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)', opacity, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
        // Sobe até o pé encostar na boca da lixeira, já afunilando a base…
        { transform: at(1, 1), clipPath: 'polygon(0% 0%, 100% 0%, 62% 100%, 38% 100%)', opacity: 1, offset: 0.34, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
        // …e o corpo escorre pra dentro, cada vez mais estreito.
        { transform: at(0.68, 0.7), clipPath: 'polygon(8% 0%, 92% 0%, 54% 100%, 46% 100%)', opacity: 1, offset: 0.7, easing: 'cubic-bezier(0.4, 0, 1, 1)' },
        { transform: at(0.14, 0.04, 4), clipPath: 'polygon(30% 0%, 70% 0%, 52% 100%, 48% 100%)', opacity: 0.25 },
      ],
      { duration: SWALLOW, fill: 'forwards' },
    )
    .finished.then(done, done)
}

/**
 * O fio em que a peça na mão entraria se fosse solta agora. Só pra peça sem fio nenhum:
 * peça já ligada, ao ser arrastada, só muda de lugar.
 */
function spliceFor(id: string): string | null {
  const design = designOf(game.get())
  const me = design.nodes.find((n) => n.id === id)
  if (!me || design.wires.some((w) => w.from === id || w.to === id)) return null
  const wire = wireAt(design, center(me), id)
  return wire && spliceInto(design, id, wire.id) ? wire.id : null
}

function overTrash(trash: HTMLElement | null, e: PointerEvent) {
  if (!trash) return false
  const box = trash.getBoundingClientRect()
  return e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom
}

interface Props {
  node: PieceNode
  index: number
  selected: boolean
  /** Um fio está sendo arrastado por cima desta peça: pode ligar ou não? */
  drop: 'ok' | 'bad' | null
  candidate: boolean
  /** Já marcada, com Ctrl ou Cmd apertado, como mais uma ponta do fio que está sendo ligado. */
  marked: boolean
  linkFrom: string | null
  trashRef: RefObject<HTMLDivElement | null>
  onWireStart: (id: string, e: PointerEvent) => void
}

/**
 * Uma peça na folha: a miniatura em pé, o nome embaixo. Pegar levanta a miniatura do
 * papel (a sombra cresce e clareia); soltar faz ela pousar com um quique curto.
 */
export function Piece({ node, index, selected, drop, candidate, marked, linkFrom, trashRef, onWireStart }: Props) {
  const editing = useStore(game, (s) => s.mode === 'edit')
  const live = useLive(index)
  const t = useT()
  const drag = useRef<{ pointerId: number; px: number; py: number; x: number; y: number; moved: boolean; trash: boolean } | null>(null)
  const tap = useRef<'piece' | 'link' | null>(null)
  const [held, setHeld] = useState<'move' | 'trash' | null>(null)
  const [settling, setSettling] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const packets = useStore(game, (s) => levelOf(s).packets)
  const spec = specOf(node, packets)
  const size = sizeOf(node)
  // Modo avançado: a máquina em que a peça roda vai escrita ao lado do custo.
  const machine = packets && usesMachine(node.kind) ? machineOf(node) : null

  useEffect(() => () => clearTimeout(timer.current), [])

  const moving = held !== null
  useEffect(() => {
    if (!moving) return
    function cancel() {
      if (!drag.current?.moved) return
      drag.current = null
      spliceAt.set(null)
      landingAt.set(null)
      dragEnd('cancel')
      setHeld(null)
    }
    function escape(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') cancel()
    }
    window.addEventListener('keydown', escape)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('blur', cancel)
      landingAt.set(null)
      if (drag.current?.moved) dragEnd('cancel')
    }
  }, [moving])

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
  // Modo avançado: o que está escolhido na peça vai escrito embaixo dela, no lugar do preço.
  const choice = useChoice(node)
  // O que vai no lugar do preço em quem não custa nada: os usuários, e o serviço de fora.
  const free = node.kind === 'partner' ? t.piece.outside : t.piece.customers

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !e.isPrimary) return
    e.stopPropagation()
    tap.current = linkFrom ? 'link' : 'piece'
    if (linkFrom) return
    select({ type: 'piece', id: node.id })
    if (!editing) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { pointerId: e.pointerId, px: e.clientX, py: e.clientY, x: node.x, y: node.y, moved: false, trash: false }
  }

  type Grip = NonNullable<typeof drag.current>

  /** Longe o bastante de onde apertou pra ser arrasto, e não clique? O dedo mexe uns pixels num toque: com ele, a folga é maior. */
  const pulled = (e: PointerEvent<HTMLDivElement>, d: Grip) => Math.hypot(e.clientX - d.px, e.clientY - d.py) >= (e.pointerType === 'touch' ? TAP : 4)

  /** Leva a peça pra onde o cursor está. A que pode ir pra lixeira acompanha também fora da folha, até a margem do palco. */
  function follow(e: PointerEvent<HTMLDivElement>, d: Grip) {
    const { k } = boardView.fit
    dragTo(node.id, d.x + (e.clientX - d.px) / k, d.y + (e.clientY - d.py) / k, node.fixed ? undefined : boardView.room())
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || e.pointerId !== d.pointerId) return
    const trash = node.fixed ? null : trashRef.current
    if (!d.moved) {
      if (!pulled(e, d)) return
      tap.current = null
      d.moved = true
      detailFor.set(null)
      if (trash) {
        positionTrash(trash, d.px, d.py)
        d.trash = true
      }
    }
    const binned = d.trash && overTrash(trash, e)
    setHeld(binned ? 'trash' : 'move')
    follow(e, d)
    // Em cima de um fio em que ela pode entrar, o fio acende (e é nele que ela entra ao soltar).
    spliceAt.set(binned ? null : spliceFor(node.id))
    // As casas da malha em que ela vai encaixar ficam destacadas. Em cima da lixeira, nenhuma.
    landingAt.set(binned ? null : landingOf(node.id))
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || e.pointerId !== d.pointerId) return
    drag.current = null
    const released = e.type === 'pointerup'
    // Num arrasto muito rápido o navegador pode não entregar nenhum movimento entre apertar e
    // soltar, ou entregar o último atrasado. O que vale é o lugar em que o botão foi solto.
    if (released && (d.moved || pulled(e, d))) {
      if (!d.moved) {
        tap.current = null
        d.moved = true
        detailFor.set(null)
      }
      follow(e, d)
    }
    if (!d.moved) return
    // Só vai pra lixeira quem viu a lixeira: sem movimento nenhum, ela nem chegou a aparecer.
    const remove = !node.fixed && d.trash && overTrash(trashRef.current, e)
    setHeld(null)
    // Apenas soltar de propósito sobre a lixeira apaga a peça.
    const dropped = released && remove
    if (dropped && trashRef.current) swallow(e.currentTarget, trashRef.current, boardView.fit.k)
    // O fio em que ela entra é o que está embaixo de onde ela foi solta.
    const into = released && !remove ? spliceFor(node.id) : null
    spliceAt.set(null)
    landingAt.set(null)
    dragEnd(!released ? 'cancel' : remove ? 'remove' : 'move', into)
    if (remove) return
    setSettling(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setSettling(false), 320)
  }

  // Abrir no clique evita que o mesmo toque que abre a janela acione um botão dentro dela.
  function onClick(e: MouseEvent<HTMLDivElement>) {
    const action = tap.current
    tap.current = null
    // Com Ctrl (ou Cmd, no Mac) apertado, o toque só marca: a ligação sai quando a tecla é solta.
    if (action === 'link' && linkFrom) pickEndpoint(node.id, e.ctrlKey || e.metaKey)
    if (action === 'piece') detailFor.set(node.id)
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
  if (held === 'trash') classes.push('is-over-trash')
  if (settling) classes.push('is-settling')
  if (candidate) classes.push('is-candidate')
  if (marked) classes.push('is-marked')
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
      aria-keyshortcuts={editing ? 'L' : undefined}
      aria-description={editing ? (linkFrom && candidate ? t.board.candidate(linkFrom) : t.board.keyboard) : undefined}
      onPointerDownCapture={() => { tap.current = null }}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onLostPointerCapture={onPointerUp}
      onKeyDown={onKeyDown}
    >
      <span className="token__ring" aria-hidden="true" />
      <Model kind={node.kind} size={68} />
      <span className="token__name">{t.pieceName(node)}</span>
      {live ? (
        <Status node={node} live={live} packets={packets} choice={choice} />
      ) : (
        <span className="token__meta token__meta--static">
          {choice ?? (spec.cost ? t.format.money(spec.cost) : free)}
          {size > 1 && <span className="token__size">{t.sizes[size].letter}</span>}
          {machine && <span className="token__size">{machine.id}</span>}
        </span>
      )}
      {/* No "só desenho", o nome e o preço saem de baixo da peça e aparecem aqui, numa etiqueta. */}
      <span className="token__tip" aria-hidden="true">
        <strong>{t.pieceName(node)}</strong>
        <span>
          {spec.cost ? t.format.money(spec.cost) : free}
          {size > 1 && <span className="token__size">{t.sizes[size].letter}</span>}
        </span>
      </span>
      {editing && (
        <>
          {/* As bolinhas de ligar ficam encostadas na silhueta de cada miniatura. */}
          <span className="token__port" style={{ left: port }} onPointerDown={(e) => onWireStart(node.id, e)} title={t.board.linkHint} aria-hidden="true" />
          <span className="token__port" style={{ right: port }} onPointerDown={(e) => onWireStart(node.id, e)} title={t.board.linkHint} aria-hidden="true" />
        </>
      )}
    </div>
  )
}
