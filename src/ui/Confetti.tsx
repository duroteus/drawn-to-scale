import { Suspense, lazy, useEffect, useRef, useState } from 'react'

/**
 * Confete de agradecimento: cai uma vez pela tela inteira quando uma doação é confirmada.
 * O mesmo efeito (e a mesma biblioteca, react-confetti) que o TabNews usa.
 *
 * O diálogo de doação fica na camada de cima da página e prende tudo que é `fixed` dentro
 * dele (por causa do `container-type`). Por isso o confete vai num `popover`: ele também
 * entra na camada de cima, acima do diálogo, e ocupa a janela inteira. Não recebe o
 * cursor, então os botões embaixo continuam funcionando.
 *
 * A biblioteca só carrega quando o confete aparece. Com "reduzir movimento" ligado no
 * sistema, não aparece nada.
 */

const ReactConfetti = lazy(() => import('react-confetti'))

/** As cores da prancha: tinta, os quatro tipos de pedido, carimbo, lápis e aviso. */
const PALETTE = ['--ink', '--read', '--write', '--static', '--job', '--stamp-ok', '--pencil', '--warn']

function colors(): string[] {
  const css = getComputedStyle(document.documentElement)
  return PALETTE.map((name) => css.getPropertyValue(name).trim()).filter(Boolean)
}

function calm(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function Confetti() {
  const layer = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }))
  const [falling, setFalling] = useState(() => !calm())

  useEffect(() => {
    if (!falling) return
    const el = layer.current
    // Mostrar o popover depois do diálogo é o que põe ele por cima. Espera um quadro: os
    // efeitos de dentro rodam antes dos de fora, e o diálogo pode estar abrindo agora.
    const frame = requestAnimationFrame(() => {
      if (el?.isConnected && !el.matches(':popover-open')) el.showPopover()
    })
    const resize = () => setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', resize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      if (el?.matches(':popover-open')) el.hidePopover()
    }
  }, [falling])

  if (!falling) return null
  return (
    <div ref={layer} popover="manual" className="confetti" aria-hidden="true">
      <Suspense fallback={null}>
        <ReactConfetti
          width={size.width}
          height={size.height}
          colors={colors()}
          recycle={false}
          numberOfPieces={800}
          tweenDuration={15000}
          gravity={0.15}
          onConfettiComplete={() => setFalling(false)}
        />
      </Suspense>
    </div>
  )
}
