import { useEffect, useRef } from 'react'
import { useT } from '../i18n/index.ts'
import { ONLINE } from '../online/online.ts'
import { useStore } from '../state/store.ts'
import { closeWelcome, introPlaying, welcomeOpen } from '../state/ui.ts'
import { Icon } from './Symbol.tsx'

const REPO = 'https://github.com/duroteus/drawn-to-scale'

/**
 * As boas-vindas: o que é o jogo e como se joga uma prancha. Abrem sozinhas no primeiro
 * acesso, depois que a abertura animada sai, e voltam pelo índice de pranchas.
 * Fechar de qualquer jeito (botão, Esc, clique fora) conta como lido.
 */
export function WelcomeDialog() {
  const t = useT()
  const open = useStore(welcomeOpen, (v) => v)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    // Lê a abertura direto da guarda: ela avisa num efeito de layout, antes deste rodar.
    const sync = () => {
      const show = open && !introPlaying.get()
      if (show && !el.open) {
        el.showModal()
        // O foco vai pro "Começar", não pro fechar: é a ação esperada.
        el.querySelector<HTMLButtonElement>('.welcome__start')?.focus()
      }
      if (!open && el.open) el.close()
    }
    sync()
    return introPlaying.subscribe(sync)
  }, [open])

  return (
    <dialog
      ref={dialog}
      className="index welcome"
      aria-labelledby="welcome-title"
      onClose={closeWelcome}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeWelcome()
      }}
    >
      <div className="index__sheet">
        <header className="index__head">
          <h2 id="welcome-title" className="welcome__title">
            <span className="welcome__hello">{t.welcome.hello}</span>
            <span className="welcome__brand">Drawn to Scale</span>
          </h2>
          <button type="button" className="tool" onClick={closeWelcome}>
            <Icon name="close" />
            <span className="sr-only">{t.index.close}</span>
          </button>
        </header>
        <p className="welcome__lead">{t.welcome.lead}</p>
        <ol className="welcome__steps">
          {t.welcome.steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
        <p>{t.welcome.path}</p>
        <p className="welcome__note">
          {t.welcome.saved}
          {ONLINE && ` ${t.welcome.signIn}`} {t.welcome.source}{' '}
          <a href={REPO} target="_blank" rel="noreferrer">
            {t.welcome.github}
          </a>
        </p>
        <footer className="welcome__foot">
          <button type="button" className="btn btn--main welcome__start" onClick={closeWelcome}>
            {t.welcome.start}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
