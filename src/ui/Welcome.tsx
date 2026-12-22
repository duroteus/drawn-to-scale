import { useEffect, useRef } from 'react'
import { useT } from '../i18n/index.ts'
import { REPO } from '../links.ts'
import { ONLINE } from '../online/online.ts'
import { useStore } from '../state/store.ts'
import { closeWelcome, introPlaying, invitation, welcomeOpen } from '../state/ui.ts'
import { beginTutorial, tutorial } from '../state/tutorial.ts'
import { Model } from './art.tsx'
import { Icon } from './Symbol.tsx'


/**
 * As boas-vindas: o que é o jogo e como se joga uma prancha. Abrem sozinhas no primeiro
 * acesso, depois que a abertura animada sai, e voltam pelo índice de pranchas.
 * Fechar de qualquer jeito (botão, Esc, clique fora) conta como lido.
 */
export function WelcomeDialog() {
  const t = useT()
  const open = useStore(welcomeOpen, (v) => v)
  const guiding = useStore(tutorial, (v) => v !== null)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    // Lê a abertura direto da guarda: ela avisa num efeito de layout, antes deste rodar.
    const sync = () => {
      const show = open && !introPlaying.get() && !invitation.get()
      if (show && !el.open) {
        el.showModal()
        // O foco vai pro "Começar", não pro fechar: é a ação esperada.
        el.querySelector<HTMLButtonElement>('.welcome__start')?.focus({ preventScroll: true })
      }
      if (!open && el.open) el.close()
    }
    sync()
    // O convite de um link vem antes: as boas-vindas só abrem se ele for fechado sem escolha.
    const stops = [introPlaying.subscribe(sync), invitation.subscribe(sync)]
    return () => stops.forEach((stop) => stop())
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
        <div className="welcome__drawing" aria-hidden="true">
          <Model kind="client" size={48} />
          <span />
          <Model kind="server" size={48} />
          <span />
          <Model kind="db" size={48} />
        </div>
        <p>{t.guide.intro}</p>
        <details className="welcome__more">
          <summary>{t.guide.how}</summary>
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
            </a>{' '}
            {t.welcome.brands}
          </p>
        </details>
        <footer className="welcome__foot">
          {!guiding && <button type="button" className="link" onClick={closeWelcome}>{t.guide.skip}</button>}
          <button
            type="button"
            className="btn btn--main welcome__start"
            onClick={() => {
              closeWelcome()
              if (!guiding) beginTutorial()
            }}
          >
            {guiding ? t.welcome.start : t.guide.start}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
