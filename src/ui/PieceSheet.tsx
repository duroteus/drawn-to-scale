import { useEffect, useRef } from 'react'
import { useT } from '../i18n/index.ts'
import { designOf, game, select } from '../state/game.ts'
import { narrowScreen } from '../state/narrow.ts'
import { useStore } from '../state/store.ts'
import { PieceDetail } from './Detail.tsx'
import { Icon } from './Symbol.tsx'

/**
 * No celular, os detalhes da peça escolhida (tamanho da máquina, ligações, tirar da
 * folha) abrem neste painel, preso na base da tela, onde o polegar alcança. Ele cobre a
 * bancada, não a folha, e não trava nada: dá pra tocar em outra peça e o painel passa pra
 * ela, ou tocar no fundo da folha pra fechar. No computador os detalhes ficam na coluna
 * de notas, que está sempre à vista, e este painel não aparece.
 */
export function PieceSheet() {
  const narrow = useStore(narrowScreen, (v) => v)
  const id = useStore(game, (s) => (s.selection?.type === 'piece' && designOf(s).nodes.some((n) => n.id === s.selection!.id) ? s.selection.id : null))
  const sheet = useRef<HTMLElement | null>(null)
  const t = useT()

  // A peça escolhida não pode ficar escondida atrás do painel: se ficaria, a página rola
  // o bastante pra ela aparecer logo acima dele.
  useEffect(() => {
    if (!narrow || !id) return
    const frame = requestAnimationFrame(() => {
      const piece = document.querySelector<HTMLElement>(`.token[data-piece="${CSS.escape(id)}"]`)
      const panel = sheet.current
      if (!piece || !panel) return
      const below = piece.getBoundingClientRect().bottom + 12 - panel.getBoundingClientRect().top
      if (below > 0) window.scrollBy({ top: below, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    })
    return () => cancelAnimationFrame(frame)
  }, [narrow, id])

  if (!narrow || !id) return null

  return (
    <aside ref={sheet} className="piece-sheet" aria-label={t.notes.region}>
      <button type="button" className="tool pressable piece-sheet__close" onClick={() => select(null)}>
        <Icon name="close" />
        <span className="sr-only">{t.detail.close}</span>
      </button>
      <div className="piece-sheet__body">
        <PieceDetail id={id} />
      </div>
    </aside>
  )
}
