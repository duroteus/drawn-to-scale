import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { PIECE, SHEET, canAdd, freeSpot, resolveWire } from '../engine/design.ts'
import type { PieceNode } from '../engine/types.ts'
import { KIND_ORDER } from '../game/catalog.ts'
import { homeOf, WIDTHS } from '../game/layout.ts'
import { useT } from '../i18n/index.ts'
import { PROVIDERS, PROVIDER_NAME, PROVIDER_SHORT, aliasOf, chosenProvider, setProvider } from '../i18n/provider.ts'
import { clearWireRefusal, connect, connectMarked, connectRest, designOf, drawnOf, disconnect, disconnectSimilar, game, keepRevision, leaveRevision, levelOf, pickEndpoint, redo, resetSheet, restOf, reviewOf, select, setLayout, similarTo, undo } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { drawingOnly, landingAt, learnedSeveral, sawSeveralTip, setDrawingOnly, severalTip, spliceAt } from '../state/ui.ts'
import { boardView, fitSheet, gridLines } from './boardView.ts'
import type { Fit } from './boardView.ts'
import { Icon } from './Symbol.tsx'
import { Model, Wastebasket } from './art.tsx'
import { looseWire, pieceAt, wireShape } from './geometry.ts'
import type { Pt } from './geometry.ts'
import { Markup } from './Markup.tsx'
import { Packets } from './Packets.tsx'
import { Piece } from './Piece.tsx'
import { TAP, detailFor, screenSize } from '../state/narrow.ts'

/** Um fio sendo puxado de uma peça até o cursor. */
interface Pull {
  from: string
  to: Pt
  over: string | null
  /** Soltou em cima de uma peça que não liga: o fio treme antes de sumir. */
  rejected?: boolean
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
      // Antes de pintar: as pranchas em que ninguém mexeu já aparecem no arranjo desta tela.
      setLayout(next.layout)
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

/** A escolha dos nomes ocupa um só lugar na barra: o botão diz a escolha, e a lista aberta
 * mostra o mesmo servidor com o nome que ele ganha em cada provedor. Com mouse ela abre só de
 * passar por cima e fecha quando o cursor sai. No toque e no teclado, abre e fecha no botão. */
function NamesPicker({ phone }: { phone: boolean }) {
  const t = useT()
  const mask = useStore(chosenProvider, (v) => v)
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const root = useRef<HTMLDivElement>(null)
  /** O atraso do mouse: abrir espera um instante (quem só cruza a barra não abre nada) e
   * fechar espera outro (dá tempo de atravessar a folga entre o botão e a lista). */
  const timer = useRef<number | undefined>(undefined)
  /** Aberta pelo cursor: o clique que vem em seguida não pode fechar o que acabou de abrir. */
  const hovered = useRef(false)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  useEffect(() => {
    if (!open) return
    const away = (e: Event) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('focusin', away)
    return () => {
      document.removeEventListener('pointerdown', away, true)
      document.removeEventListener('focusin', away)
    }
  }, [open])

  function close() {
    setOpen(false)
    button.current?.focus({ preventScroll: true })
  }

  function hover(e: ReactPointerEvent, over: boolean) {
    if (e.pointerType !== 'mouse') return
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      hovered.current = over
      setOpen(over)
    }, over ? 110 : 240)
  }

  function navigate(e: KeyboardEvent<HTMLDivElement>) {
    if (!open) return
    if (e.key === 'Escape') {
      e.stopPropagation()
      close()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      const options = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('.names-picker__list button')]
      const index = options.findIndex((item) => item === e.target)
      const next = e.key === 'ArrowDown' ? index + 1 : index <= 0 ? options.length - 1 : index - 1
      options[next % options.length].focus({ preventScroll: true })
    }
  }

  const choice = mask ? PROVIDER_SHORT[mask] : t.board.namesPlain

  return (
    <div className={`names-picker${phone ? '' : ' names-picker--full'}`} ref={root} onKeyDown={navigate} onPointerEnter={(e) => hover(e, true)} onPointerLeave={(e) => hover(e, false)}>
      <button ref={button} type="button" className="tool pressable names-picker__toggle"
        aria-expanded={open} aria-controls={open ? 'names-options' : undefined}
        aria-label={`${t.board.namesTitle}, ${choice}`}
        onClick={(e) => {
          // No Safari, o toque pode deixar o foco na folha, fora do alcance do Escape.
          e.currentTarget.focus({ preventScroll: true })
          window.clearTimeout(timer.current)
          if (hovered.current && open) hovered.current = false
          else setOpen(!open)
        }}>
        {/* No telefone não cabe a legenda: fica só a escolha (ou "Nomes", sem escolha). */}
        {phone ? (mask ? PROVIDER_SHORT[mask] : t.board.names) : (
          <>
            <span className="names-picker__caption">{t.board.names}:</span>
            {choice}
          </>
        )}
        <Icon name="right" size={14} />
      </button>
      {open && (
        <div id="names-options" role="group" aria-labelledby="names-title" className="names-picker__list">
          <div className="names-picker__head">
            <strong id="names-title">{t.board.namesTitle}</strong>
            <Model kind="server" size={35} />
          </div>
          {[null, ...PROVIDERS].map((p) => (
            <button key={p ?? 'game'} type="button" aria-pressed={mask === p} title={p ? PROVIDER_NAME[p] : undefined} onClick={() => {
              setProvider(p)
              // Com o cursor em cima a lista continua aberta, pra comparar um provedor com o outro.
              if (!hovered.current) close()
            }}>
              <span>{mask === p && <Icon name="check" size={16} />}</span>
              {p ? PROVIDER_SHORT[p] : t.board.namesPlain}
              <small>{aliasOf('server', t.locale, p)?.label ?? t.board.serverExample}</small>
            </button>
          ))}
          {!phone && <p className="names-picker__note">{t.board.namesHint}</p>}
        </div>
      )}
    </div>
  )
}

/** A faixa de quem está olhando o desenho de uma revisão antiga: voltar ao seu, ou seguir deste. */
function ReviewBar() {
  const review = useStore(game, reviewOf)
  const t = useT()
  if (!review) return null
  return (
    <div className="board__tools board__review" role="group" aria-label={t.review.title(review.n)}>
      <strong role="status">{t.review.title(review.n)}</strong>
      <button type="button" className="tool tool--text pressable" onClick={leaveRevision}>
        <Icon name="undo" size={15} />
        {t.review.back}
      </button>
      <button type="button" className="tool tool--text pressable" onClick={keepRevision}>
        {t.review.keep}
      </button>
    </div>
  )
}

function Tools() {
  const phone = useStore(screenSize, (v) => v === 'phone')
  const canUndo = useStore(game, (s) => s.past.length > 0)
  const canRedo = useStore(game, (s) => s.future.length > 0)
  const onlyDrawing = useStore(drawingOnly, (v) => v)
  // Os nomes dos provedores só entram no modo avançado.
  const canMask = useStore(game, (s) => levelOf(s).kind === 'advanced')
  const t = useT()
  return (
    <div className="board__tools" role="toolbar" aria-label={t.board.tools}>
      <button type="button" className="tool pressable" onClick={undo} disabled={!canUndo} title={t.board.undoHint}>
        <Icon name="undo" />
        <span className="sr-only">{t.board.undo}</span>
      </button>
      <button type="button" className="tool pressable" onClick={redo} disabled={!canRedo} title={t.board.redoHint}>
        <Icon name="redo" />
        <span className="sr-only">{t.board.redo}</span>
      </button>
      <button type="button" className="tool tool--text tool--reset pressable" aria-label={t.board.reset} onClick={resetSheet} title={t.board.resetHint}>
        <Icon name="reset" />
        <span>{t.board.reset}</span>
      </button>
      <button
        type="button"
        className="tool tool--text tool--toggle pressable"
        aria-pressed={onlyDrawing}
        onClick={() => setDrawingOnly(!onlyDrawing)}
        title={t.board.drawingOnlyHint}
      >
        <Icon name="label" />
        {t.board.drawingOnly}
      </button>
      {canMask && <NamesPicker phone={phone} />}
    </div>
  )
}

/**
 * A malha do palco inteiro: papel milimetrado, com uma linha fina a cada 20 e uma mais forte a
 * cada 100. Cada linha é uma caixa de 1 px: o navegador encaixa a caixa no pixel do aparelho,
 * e todas saem com a mesma força em qualquer tamanho de tela.
 */
function Grid({ fit }: { fit: Fit }) {
  const { columns, rows } = useMemo(() => gridLines(fit), [fit])
  return (
    <div className="board__grid" aria-hidden="true">
      {columns.map((line) => (
        <i key={`x${line.at}`} className={line.major ? 'is-major' : undefined} style={{ left: line.at }} />
      ))}
      {rows.map((line) => (
        <b key={`y${line.at}`} className={line.major ? 'is-major' : undefined} style={{ top: line.at }} />
      ))}
    </div>
  )
}

const CELLS = { across: PIECE.w / SHEET.grid, down: PIECE.h / SHEET.grid }

/**
 * Onde a peça na mão vai encaixar: as casas da malha que ela vai ocupar, com as linhas mais
 * fortes e um contorno. Fica no palco, e não dentro da folha encolhida, pelas mesmas contas
 * da malha: assim as linhas do destaque caem exatamente em cima das linhas dela.
 */
function Landing({ fit, at }: { fit: Fit; at: { x: number; y: number } }) {
  const step = SHEET.grid * fit.k
  const edge = (i: number, last: number) => (i === 0 || i === last ? 'is-edge' : undefined)
  return (
    <div className="board__landing" aria-hidden="true" style={{ left: fit.tx + at.x * fit.k, top: fit.ty + at.y * fit.k, width: PIECE.w * fit.k, height: PIECE.h * fit.k }}>
      {Array.from({ length: CELLS.across + 1 }, (_, i) => (
        <i key={`x${i}`} className={edge(i, CELLS.across)} style={{ left: i * step }} />
      ))}
      {Array.from({ length: CELLS.down + 1 }, (_, i) => (
        <b key={`y${i}`} className={edge(i, CELLS.down)} style={{ top: i * step }} />
      ))}
    </div>
  )
}

/**
 * O recado ao lado da primeira ponta: ensina a ligar em várias de uma vez. Fica embaixo da peça,
 * ou em cima quando ela está no pé da folha, e nunca sai pelos lados. Aparece, fica uns segundos
 * e some sozinho (`onGone` avisa quando acabou de sumir).
 */
function Coach({ origin, text, onGone }: { origin: PieceNode; text: string; onGone: () => void }) {
  const above = origin.y + PIECE.h + 72 > SHEET.h
  const left = Math.min(Math.max(origin.x + PIECE.w / 2, 106), SHEET.w - 106)
  const [before, after = ''] = text.split(SEVERAL_KEY)
  return (
    <p className={`board__coach${above ? ' is-above' : ''}`} style={{ left, top: above ? origin.y - 10 : origin.y + PIECE.h + 10 }} aria-hidden="true" onAnimationEnd={onGone}>
      {before}
      <kbd>{SEVERAL_KEY}</kbd>
      {after}
    </p>
  )
}

/** A tecla que, apertada, deixa marcar várias peças antes de ligar: Cmd no Mac, Ctrl nos outros. */
const SEVERAL_KEY = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? 'Cmd' : 'Ctrl'

/** Marcas de corte nos quatro cantos: mostram até onde vai a área de desenho. */
const CROP = `M0 16V0H16M${SHEET.w - 16} 0H${SHEET.w}V16M${SHEET.w} ${SHEET.h - 16}V${SHEET.h}H${SHEET.w - 16}M16 ${SHEET.h}H0V${SHEET.h - 16}`

export function Board() {
  const design = useStore(game, drawnOf)
  const level = useStore(game, levelOf)
  const levelId = level.id
  const editing = useStore(game, (s) => s.mode === 'edit')
  const selection = useStore(game, (s) => s.selection)
  const lastWires = useStore(game, (s) => s.lastWires)
  // Olhando o desenho de uma revisão antiga, a faixa dela entra no lugar dos botões da folha.
  const reviewing = useStore(game, (s) => reviewOf(s) !== null)
  const peeked = useStore(game, (s) => s.peek)
  // O fio em que a peça na mão entra se for solta agora.
  const splice = useStore(spliceAt, (v) => v)
  // As casas em que a peça na mão vai encaixar se for solta agora.
  const landing = useStore(landingAt, (v) => v)
  const [ref, fit] = useFit()
  const trash = useRef<HTMLDivElement>(null)
  const [pull, setPull] = useState<Pull | null>(null)
  const [aim, setAim] = useState<string | null>(null)
  const refusal = useStore(game, (s) => s.note?.notice.type === 'wire-refused' ? s.note.notice : null)
  const stop = useRef<(() => void) | null>(null)
  const t = useT()

  // Folha recém-aberta: as peças pousam uma depois da outra e os fios se desenham em seguida.
  // Depois disso, o que o jogador acrescenta aparece na hora.
  const [settled, setSettled] = useState<string | null>(null)
  const fresh = settled !== levelId
  const onlyDrawing = useStore(drawingOnly, (v) => v)
  useEffect(() => {
    const t = setTimeout(() => setSettled(levelId), 1100)
    return () => clearTimeout(t)
  }, [levelId])

  // Prancha nova: a vista volta pro começo da folha, onde o desenho está.
  useLayoutEffect(() => {
    ref.current?.scrollTo(0, 0)
    // No celular, a próxima prancha abre no pedido, mesmo vindo do fim do laudo.
    window.scrollTo(0, 0)
  }, [levelId, ref])

  // Se o componente sair da tela com um fio no ar, solta os ouvintes globais.
  useEffect(() => () => stop.current?.(), [levelId, editing])

  // Ligar em várias de uma vez: com Ctrl (ou Cmd) apertado cada toque só marca, e soltar a tecla
  // liga em todas as marcadas. Sair da janela com a tecla apertada conta como soltar.
  const linking = editing && selection?.type === 'link'
  useEffect(() => {
    if (!linking) return
    const released = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Control' || e.key === 'Meta') connectMarked()
    }
    window.addEventListener('keyup', released)
    window.addEventListener('blur', connectMarked)
    return () => {
      window.removeEventListener('keyup', released)
      window.removeEventListener('blur', connectMarked)
    }
  }, [linking])

  const byId = new Map<string, PieceNode>(design.nodes.map((n) => [n.id, n]))

  const origin = editing && selection?.type === 'link' ? byId.get(selection.id) : undefined
  const candidates = origin ? design.nodes.filter((n) => resolveWire(design, origin.id, n.id).ok) : []
  const marked = (origin && selection?.marked) || []

  // A dica de ligar em várias aparece ao lado da primeira ponta, pra quem ainda não usou a tecla.
  // Some sozinha depois de uns segundos, e some na hora em que a pessoa marca a primeira peça
  // com a tecla: aí ela aprendeu, e a dica não volta. Quem solta a ponta sem marcar gasta uma
  // das vezes da dica.
  const tipsLeft = useStore(severalTip, (v) => v)
  const marking = marked.length > 0
  const coaching = !!origin && candidates.length > 1 && tipsLeft > 0 && !marking
  const coached = useRef(false)
  const originId = origin?.id
  const [coachGone, setCoachGone] = useState<string | null>(null)
  const coachOn = coaching && coachGone !== originId
  useEffect(() => {
    if (coaching) coached.current = true
  }, [coaching])
  useEffect(() => {
    if (marking) learnedSeveral()
  }, [marking])
  useEffect(() => {
    if (!originId) return
    return () => {
      const shown = coached.current
      coached.current = false
      // Na próxima vez que esta mesma peça for a primeira ponta, o recado aparece de novo.
      setCoachGone(null)
      if (shown) sawSeveralTip()
    }
  }, [originId])
  function focusPiece(id: string) {
    ref.current?.querySelector<HTMLElement>(`[data-piece="${CSS.escape(id)}"]`)?.focus()
  }

  // L escolhe a primeira ponta. As setas percorrem só os encaixes válidos, sem mover peças.
  function linkKey(e: KeyboardEvent) {
    if (!editing || e.altKey || e.ctrlKey || e.metaKey || !(e.target instanceof HTMLElement)) return
    const id = e.target.dataset.piece
    if (!id) return
    if (!origin && e.key.toLowerCase() === 'l') {
      e.preventDefault()
      if (e.repeat) return
      detailFor.set(null)
      pickEndpoint(id)
      const next = design.nodes.find((n) => resolveWire(design, id, n.id).ok)
      setAim(next?.id ?? null)
      if (next) {
        focusPiece(next.id)
      }
      return
    }
    if (!origin) return
    if (e.key === 'Escape') {
      select(null)
      focusPiece(origin.id)
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (!e.repeat) pickEndpoint(id)
    } else if (e.key.startsWith('Arrow')) {
      if (!candidates.length) return e.preventDefault()
      const index = candidates.findIndex((n) => n.id === id)
      const offset = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1
      const next = index < 0 ? (offset > 0 ? 0 : -1) : (index + offset) % candidates.length
      focusPiece(candidates.at(next)!.id)
    } else return
    e.preventDefault()
    e.stopPropagation()
  }

  function startWire(id: string, e: ReactPointerEvent) {
    if (e.button !== 0 || !e.isPrimary || game.get().mode !== 'edit') return
    // O navegador pode direcionar um toque no meio da peça à bolinha mais próxima.
    // Fora da área da bolinha, deixa o evento seguir até a peça (abrir ou mover).
    if (e.pointerType === 'touch' && document.elementFromPoint(e.clientX, e.clientY) !== e.currentTarget) return
    e.preventDefault()
    e.stopPropagation()
    clearWireRefusal()
    detailFor.set(null)
    setAim(null)
    select({ type: 'piece', id })

    const track = (ev: PointerEvent): Pull => {
      const to = boardView.toSheet(ev.clientX, ev.clientY)
      const current = designOf(game.get())
      const target = pieceAt(current, to)
      const over = target && target.id !== id ? target.id : null
      return { from: id, to, over }
    }
    const listen = (on: boolean) => {
      const fn = on ? window.addEventListener : window.removeEventListener
      fn('pointermove', move)
      fn('pointerup', end)
      fn('pointercancel', end)
      fn('keydown', cancel)
    }
    const cancel = (ev: globalThis.KeyboardEvent) => {
      if (ev.key === 'Escape') stop.current?.()
    }
    const move = (ev: PointerEvent) => {
      if (ev.pointerId === e.pointerId) setPull(track(ev))
    }
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return
      const last = ev.type === 'pointerup' && boardView.contains(ev.clientX, ev.clientY) ? track(ev) : null
      listen(false)
      stop.current = null
      // Sem arrasto, conserva a primeira ponta até o próximo toque.
      if (ev.type === 'pointerup' && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < TAP) {
        setPull(null)
        pickEndpoint(id)
        return
      }
      if (last?.over && !connect(id, last.over)) {
        // Não ligou: o fio treme em vermelho por um instante, pra mostrar a recusa.
        setPull({ ...last, rejected: true })
        setTimeout(() => setPull((p) => (p?.rejected ? null : p)), 280)
        return
      }
      setPull(null)
    }
    stop.current = () => {
      listen(false)
      stop.current = null
      setPull(null)
    }
    listen(true)
    setPull({ from: id, to: boardView.toSheet(e.clientX, e.clientY), over: null })
  }

  function wireKey(e: KeyboardEvent, id: string) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      select({ type: 'wire', id })
    }
  }

  /**
   * Em telas pequenas a folha não cabe inteira: arrastar o fundo desliza a vista. Com o
   * dedo, quem rola é o navegador (ver .board__view no CSS): pros lados, a folha; pra cima
   * e pra baixo, a página. Assim o polegar rola a página de cima da folha, que no celular
   * ocupa justo a parte da tela que ele alcança.
   */
  function startPan(e: ReactPointerEvent<HTMLDivElement>) {
    const el = e.currentTarget
    if (!origin) select(null)
    if (e.button !== 0 || !e.isPrimary) return
    const pan = e.pointerType !== 'touch' && (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight)
    if (!origin && !pan) return
    const from = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop }
    el.setPointerCapture(e.pointerId)
    if (pan) {
      el.onpointermove = (ev) => {
        el.scrollLeft = from.left - (ev.clientX - from.x)
        el.scrollTop = from.top - (ev.clientY - from.y)
      }
    }
    el.onpointerup = el.onpointercancel = (ev) => {
      // Deslizar a folha à procura de outra peça mantém a primeira ponta escolhida.
      if (origin && ev.type === 'pointerup' && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < TAP) select(null)
      el.onpointermove = el.onpointerup = el.onpointercancel = null
    }
  }

  const puller = pull ? byId.get(pull.from) : origin
  const target = origin ? candidates.find((n) => n.id === aim) : pull?.over ? byId.get(pull.over) : undefined
  const verdict = puller && target ? resolveWire(design, puller.id, target.id) : null
  // Já mostra o sentido real da chamada, mesmo puxando o fio de trás pra frente.
  const preview = verdict?.ok ? wireShape(byId.get(verdict.from)!, byId.get(verdict.to)!) : null

  // Os fantasmas e o recado de arrastar são do tutorial. Nas folhas em branco de depois eles
  // entregariam o desenho: lá a pessoa já sabe montar.
  const tutorial = level.kind === 'project' && level.tier === 'tutorial'
  const firstWire = tutorial && design.wires.length === 0
  const empty = firstWire && design.nodes.length === 1
  const ghosts = tutorial ? KIND_ORDER.filter((k) => (empty || k === peeked) && canAdd(design, level, k)) : []

  function homeStyle(kind: PieceNode['kind']) {
    const home = homeOf(kind, level, fit.layout)
    const { x, y } = freeSpot(design, home.x, home.y)
    return { left: x, top: y }
  }

  // Ligações em lote: com um fio escolhido, tirar os iguais; logo depois de puxar um fio, fazer
  // a mesma ligação nas outras peças iguais. Uma oferta de cada vez, e nunca no meio de um arrasto.
  const similar = useMemo(() => (editing && selection?.type === 'wire' ? similarTo(design, selection.id) : []), [editing, selection, design])
  const rest = useMemo(() => (editing ? restOf(design, lastWires) : null), [editing, design, lastWires])

  const pullState = pull?.rejected ? ' is-rejected' : pull?.over ? (verdict?.ok ? ' is-ok' : ' is-bad') : ''
  const classes = ['board']
  if (origin) classes.push('is-linking')
  if (firstWire) classes.push('is-tutorial')
  if (!editing) classes.push('is-playing')
  if (fresh) classes.push('is-fresh')
  if (onlyDrawing) classes.push('is-drawing-only')

  return (
    <section className={classes.join(' ')} aria-label={t.board.region} onKeyDownCapture={linkKey}>
      {/* A folha só rola quando chega no tamanho mínimo legível e ainda assim não cabe. */}
      <div className={`board__view${fit.scroll ? ' is-scrollable' : ''}`} ref={ref} onPointerDown={startPan}>
        <div className="board__stage" style={{ width: fit.w, height: fit.h }}>
          {/* A malha cobre o palco inteiro, e não só a folha. As cantoneiras marcam até onde
              vai a folha, que é onde as peças podem ficar. */}
          <Grid fit={fit} />
          {editing && landing && <Landing fit={fit} at={landing} />}
          <div
            key={levelId}
            className="board__sheet"
            onFocus={origin ? (e) => setAim((e.target as HTMLElement).dataset.piece ?? null) : undefined}
            onPointerOver={origin ? (e) => {
              if (e.pointerType === 'mouse' && e.target instanceof Element) setAim(e.target.closest<HTMLElement>('[data-piece]')?.dataset.piece ?? null)
            } : undefined}
            onPointerLeave={origin ? () => setAim(null) : undefined}
            style={{
              width: SHEET.w,
              height: SHEET.h,
              transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.k})`,
              '--scale': fit.k,
              '--drawing-width': `${WIDTHS[fit.layout]}px`,
            } as CSSProperties}
          >
            <svg className="board__wires" viewBox={`0 0 ${SHEET.w} ${SHEET.h}`} width={SHEET.w} height={SHEET.h}>
              <path className="board__crop" d={CROP} />
              {design.wires.map((wire, i) => {
                const a = byId.get(wire.from)
                const b = byId.get(wire.to)
                if (!a || !b) return null
                const shape = wireShape(a, b)
                const selected = selection?.type === 'wire' && selection.id === wire.id
                const related = editing && selection?.type === 'piece' && (selection.id === wire.from || selection.id === wire.to)
                return (
                  <g key={wire.id} className={`wire${selected ? ' is-selected' : related ? ' is-related' : ''}${wire.id === splice ? ' is-splice' : ''}`} style={{ '--i': i } as CSSProperties}>
                    <path
                      className="wire__hit"
                      d={shape.d}
                      role="button"
                      tabIndex={origin ? -1 : 0}
                      aria-label={t.board.wire(t.pieceName(a), t.pieceName(b))}
                      aria-pressed={selected}
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        select({ type: 'wire', id: wire.id })
                      }}
                      onKeyDown={(e) => wireKey(e, wire.id)}
                    />
                    <path className="wire__line" d={shape.d} pathLength={1} />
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
                        {/* O fio encolhe com a folha, a área de toque do corte continua acessível. */}
                        <circle className="wire__cut-hit" r={18 / fit.k} />
                        <circle r="11" />
                        <path d="M-4 -4L4 4M4 -4L-4 4" />
                      </g>
                    )}
                  </g>
                )
              })}
              {origin && preview && <path className="wire__pull" d={`${preview.d} ${preview.arrow}`} />}
              {origin && marked.map((id) => {
                // O fio de cada peça marcada já aparece no lugar, no sentido real da chamada.
                const wire = resolveWire(design, origin.id, id)
                if (!wire.ok) return null
                const shape = wireShape(byId.get(wire.from)!, byId.get(wire.to)!)
                return <path key={id} className="wire__pull is-marked" d={`${shape.d} ${shape.arrow}`} />
              })}
              {pull && puller && <path className={`wire__pull${pullState}`} d={preview ? `${preview.d} ${preview.arrow}` : looseWire(puller, pull.to).d} />}
            </svg>

            {design.nodes.map((node, index) => (
              <Piece
                key={node.id}
                node={node}
                index={index}
                selected={origin ? origin.id === node.id : selection?.type === 'piece' && selection.id === node.id}
                linkFrom={origin ? t.pieceName(origin) : null}
                drop={pull && !pull.rejected && pull.over === node.id ? (verdict?.ok ? 'ok' : 'bad') : null}
                candidate={origin ? candidates.includes(node) : !!pull && !pull.rejected && pull.over !== node.id && resolveWire(design, pull.from, node.id).ok}
                marked={marked.includes(node.id)}
                trashRef={trash}
                onWireStart={startWire}
              />
            ))}

            {origin && coachOn && (
              <Coach key={origin.id} origin={origin} text={t.board.several(SEVERAL_KEY)} onGone={() => setCoachGone(origin.id)} />
            )}

            <Markup />

            {editing && !pull && ghosts.map((kind) => (
              <div
                key={kind}
                className={`board__ghost${peeked === kind ? ' is-preview' : ''}`}
                style={homeStyle(kind)}
                aria-hidden="true"
              >
                <Model kind={kind} size={68} />
              </div>
            ))}
            {empty && editing && !origin && (
              <p className="board__empty">
                <strong>{t.board.empty[0]}</strong>
                {t.board.empty[1]}
              </p>
            )}
          </div>

          <Packets fit={fit} />
        </div>
      </div>
      {editing && (
        <div ref={trash} className="board__trash" aria-hidden="true">
          {/* Do tamanho das miniaturas da folha, que encolhem e crescem com ela. */}
          <Wastebasket size={Math.round(68 * fit.k)} />
        </div>
      )}
      {origin ? (
        <div className="board__tools board__link">
          <span role="status">{candidates.length ? t.board.choose(t.pieceName(origin), candidates.length) : t.board.noTarget(t.pieceName(origin))}</span>
          {/* Só onde há teclado e mouse: no toque, quem liga em várias é o botão que aparece depois do fio. */}
          {/* Enquanto o recado está ao lado da peça, o lembrete daqui não repete a mesma frase. */}
          {candidates.length > 1 && (marking || !coachOn) && (
            <span className="board__several">{marking ? t.board.markedSeveral(marked.length, SEVERAL_KEY) : t.board.several(SEVERAL_KEY)}</span>
          )}
          <button type="button" className="tool tool--text pressable" onClick={() => select(null)}>
            <Icon name="close" size={15} />
            {t.board.cancelLink}
          </button>
        </div>
      ) : editing && (reviewing ? <ReviewBar /> : <Tools />)}
      {editing && !origin && !pull && (similar.length > 0 || rest) && (
        <div className="board__offer">
          {similar.length > 0 ? (
            <button type="button" className="btn btn--quiet pressable" onClick={disconnectSimilar}>
              <Icon name="close" size={15} />
              {t.board.cutSimilar(similar.length)}
            </button>
          ) : (
            rest && (
              <button type="button" className="btn btn--quiet pressable" onClick={connectRest}>
                <Icon name="link" size={15} />
                {t.board.linkRest(rest.count, rest.kind)}
              </button>
            )
          )}
        </div>
      )}
      {editing && !pull && <p className="board__keys">{t.board.keyboard}</p>}
      {origin && refusal && <p className="board__refusal" role="status">{t.notice(refusal)}</p>}
      {verdict && !verdict.ok && (
        <p className="board__refusal" role="status">{t.notice({ type: 'wire-refused', why: verdict.why })}</p>
      )}
    </section>
  )
}
