import { useEffect, useId, useRef, useState } from 'react'
import { useT } from '../i18n/index.ts'
import { install, promptInstall } from '../state/install.ts'
import { useStore } from '../state/store.ts'
import { HintCard } from './Hint.tsx'
import { Icon } from './Symbol.tsx'

/**
 * O botão "Instalar", no carimbo da prancha, ao lado do GitHub e do LinkedIn: só o ícone, com
 * o nome ao passar o cursor e pra leitor de tela. Onde o navegador sabe instalar (Chrome, Edge,
 * Android), abre a janela dele. No iPhone e no iPad, mostra o caminho pelo menu
 * Compartilhar. Onde não dá, ou com o jogo já aberto como app, não aparece.
 */
export function InstallButton() {
  const t = useT()
  const way = useStore(install, (w) => w)
  const button = useRef<HTMLButtonElement | null>(null)
  const [steps, setSteps] = useState(false)
  const id = useId()

  // O passo a passo do iOS fecha com um toque fora dele.
  useEffect(() => {
    if (!steps) return
    const away = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || !button.current?.contains(e.target)) setSteps(false)
    }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [steps])

  if (!way) return null

  return (
    <>
      <button
        ref={button}
        type="button"
        className="social__link pressable"
        title={t.block.installHint}
        aria-expanded={way === 'ios' ? steps : undefined}
        aria-describedby={steps ? id : undefined}
        onClick={() => (way === 'prompt' ? void promptInstall() : setSteps((open) => !open))}
      >
        <Icon name="install" size={16} />
        <span className="sr-only">{t.block.install}</span>
      </button>
      {steps && (
        <HintCard id={id} anchor={() => button.current?.getBoundingClientRect() ?? null} order={['above', 'left', 'below']} onClose={() => setSteps(false)}>
          <strong>{t.block.installIos.title}</strong>
          <ol className="install__steps">
            {t.block.installIos.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </HintCard>
      )}
    </>
  )
}
