import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { placeHint } from './hint.ts'
import type { Box, Place } from './hint.ts'

/**
 * O cartão da dica: explica por extenso o que um recado curto quer dizer.
 *
 * É desenhado direto na página, em posição fixa, e não onde o trecho está. Assim não é
 * cortado pela folha nem pela coluna que rola, e não encolhe junto com o zoom da prancha.
 * `anchor` devolve onde o trecho está na tela agora; o cartão se encosta nele.
 *
 * Dentro de uma janela aberta (o laudo), o cartão é filho dela e sobe pra camada de cima
 * da página: desenhado fora, ficaria atrás da janela e sem clique. `near` diz de onde ele saiu.
 */
export function HintCard({
  id,
  anchor,
  near,
  order,
  onClose,
  role = 'tooltip',
  className = '',
  children,
}: {
  id: string
  anchor: () => Box | null
  /** O trecho (ou botão) que abriu o cartão: se estiver numa janela, o cartão abre dentro dela. */
  near?: () => Element | null
  /** Os lados do trecho em que o cartão pode ficar, por ordem de preferência. */
  order?: readonly Place[]
  onClose: () => void
  /** Uma dica é `tooltip`; um cartão com botões (o de compartilhar) é `dialog`. */
  role?: 'tooltip' | 'dialog'
  className?: string
  children: ReactNode
}) {
  const card = useRef<HTMLDivElement | null>(null)
  const host = near?.()?.closest('dialog') ?? null

  // Na camada de cima, a posição volta a ser a da tela, e a janela não corta o cartão.
  useLayoutEffect(() => {
    const el = card.current
    if (!el || !host || typeof el.showPopover !== 'function') return
    try {
      el.showPopover()
    } catch {
      // Sem a camada de cima, o cartão fica dentro da janela mesmo.
    }
  }, [host])

  // Sem lista de dependências de propósito: reposiciona a cada desenho, que é quando o
  // trecho ou o texto podem ter mudado.
  useLayoutEffect(() => {
    const move = () => {
      const el = card.current
      const box = anchor()
      if (!el || !box) return
      const spot = placeHint(box, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }, order)
      el.style.left = `${spot.left}px`
      el.style.top = `${spot.top}px`
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    move()
    window.addEventListener('scroll', move, true)
    window.addEventListener('resize', move)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('scroll', move, true)
      window.removeEventListener('resize', move)
      window.removeEventListener('keydown', key)
    }
  })

  return createPortal(
    <div ref={card} id={id} role={role} className={`hint ${className}`.trim()} popover={host ? 'manual' : undefined}>
      {children}
    </div>,
    host ?? document.body,
  )
}

/**
 * Um trecho de texto com dica: ao passar o cursor nele (ou focar, ou tocar), abre o cartão.
 * Serve pra texto que não faz mais nada, como as linhas do laudo.
 */
export function Hint({ tag: Tag = 'span', className, tip, children }: { tag?: 'span' | 'li'; className?: string; tip: ReactNode; children: ReactNode }) {
  const anchor = useRef<HTMLElement | null>(null)
  // Sempre a mesma função: com uma nova a cada desenho, o React solta o trecho e só prende de
  // novo depois que o cartão procurou onde se encostar, e a dica abria no canto da tela.
  const hold = useCallback((el: HTMLElement | null) => {
    anchor.current = el
  }, [])
  const [open, setOpen] = useState(false)
  const id = useId()

  // Toque fora do trecho fecha: no celular não existe "tirar o cursor de cima".
  useLayoutEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || !anchor.current?.contains(e.target)) setOpen(false)
    }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [open])

  return (
    <Tag
      ref={hold}
      className={className ? `hinted ${className}` : 'hinted'}
      tabIndex={0}
      aria-describedby={open ? id : undefined}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setOpen(true)
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setOpen(false)
      }}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onClick={() => setOpen(true)}
    >
      {children}
      {open && (
        <HintCard id={id} anchor={() => anchor.current?.getBoundingClientRect() ?? null} near={() => anchor.current} onClose={() => setOpen(false)}>
          {tip}
        </HintCard>
      )}
    </Tag>
  )
}
