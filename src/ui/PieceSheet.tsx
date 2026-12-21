import { useEffect, useRef } from 'react'
import { useT } from '../i18n/index.ts'
import { designOf, game, select } from '../state/game.ts'
import { detailFor, screenSize } from '../state/narrow.ts'
import { useStore } from '../state/store.ts'
import { PieceDetail } from './Detail.tsx'
import { Tutorial } from './Tutorial.tsx'
import { Icon } from './Symbol.tsx'

/**
 * Os detalhes da peça escolhida (tamanho da máquina, números, tirar da folha) fora do
 * computador, onde a coluna de notas não fica à vista enquanto a pessoa mexe na folha.
 *
 * - Tablet: uma janela no centro, com o fundo escurecido. Fecha no X, tocando fora ou com Esc.
 * - Celular: um painel preso na base da tela, onde o polegar alcança. Cobre a bancada, não
 *   a folha, e não trava nada: tocar em outra peça passa o painel pra ela, e tocar no fundo
 *   da folha fecha.
 *
 * No computador os detalhes ficam na coluna de notas, e isto não aparece.
 */
export function PieceSheet() {
  const screen = useStore(screenSize, (v) => v)
  const selected = useStore(game, (s) => (s.selection?.type === 'piece' && designOf(s).nodes.some((n) => n.id === s.selection!.id) ? s.selection.id : null))
  const asked = useStore(detailFor, (v) => v)
  // Só abre pra peça que a pessoa tocou, e enquanto ela continua escolhida.
  const id = selected !== null && selected === asked ? selected : null
  // Uma peça removida pode voltar pelo Desfazer. Só um novo toque reabre a ficha.
  useEffect(() => {
    if (asked && asked !== selected) detailFor.set(null)
  }, [asked, selected])
  if (!id || screen === 'wide') return null
  return screen === 'phone' ? <PhoneSheet id={id} /> : <TabletDialog id={id} />
}

/** Fecha os detalhes e tira a peça da seleção. */
function close(): void {
  detailFor.set(null)
  select(null)
}

function CloseButton() {
  const t = useT()
  return (
    <button type="button" className="tool pressable piece-sheet__close" onClick={close}>
      <Icon name="close" />
      <span className="sr-only">{t.detail.close}</span>
    </button>
  )
}

/** Celular: o painel na base da tela. */
function PhoneSheet({ id }: { id: string }) {
  const sheet = useRef<HTMLElement | null>(null)
  const t = useT()

  // A peça escolhida não pode ficar escondida atrás do painel: se ficaria, a página rola
  // o bastante pra ela aparecer logo acima dele.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const piece = document.querySelector<HTMLElement>(`.token[data-piece="${CSS.escape(id)}"]`)
      const panel = sheet.current
      if (!piece || !panel) return
      const below = piece.getBoundingClientRect().bottom + 12 - panel.getBoundingClientRect().top
      if (below > 0) window.scrollBy({ top: below, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    })
    return () => cancelAnimationFrame(frame)
  }, [id])

  return (
    <aside ref={sheet} className="piece-sheet" aria-label={t.notes.region}>
      <CloseButton />
      <div className="piece-sheet__body">
        <PieceDetail id={id} />
      </div>
      <Tutorial panel />
    </aside>
  )
}

/** Tablet: a janela no centro. Fechar (X, Esc ou tocar fora) tira a peça da seleção. */
function TabletDialog({ id }: { id: string }) {
  const dialog = useRef<HTMLDialogElement | null>(null)
  const outside = useRef(false)
  const t = useT()

  useEffect(() => {
    const el = dialog.current
    // Sem fechar na saída: a janela some junto com o componente, e um close() aqui
    // dispararia o onClose, que tira a peça da seleção.
    if (el && !el.open) el.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="piece-dialog"
      aria-label={t.notes.region}
      onClose={close}
      // Tocar no fundo escurecido, fora da janela, fecha. Só conta o toque que começou lá:
      // arrastar de dentro da ficha para fora não fecha a janela.
      onPointerDown={(e) => {
        outside.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (outside.current && e.target === e.currentTarget) close()
        outside.current = false
      }}
    >
      <CloseButton />
      <div className="piece-sheet__body">
        <PieceDetail id={id} />
      </div>
      <Tutorial panel />
    </dialog>
  )
}
