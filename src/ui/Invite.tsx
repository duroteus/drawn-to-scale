import { useEffect, useRef } from 'react'
import { useT } from '../i18n/index.ts'
import { acceptInvitation, declineInvitation } from '../state/address.ts'
import { game } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { beginTutorial } from '../state/tutorial.ts'
import { closeWelcome, introPlaying, invitation, welcomeOpen } from '../state/ui.ts'
import { sheetContext } from './sheetCatalog.ts'
import { Icon } from './Symbol.tsx'

/**
 * Quem abre o link de uma prancha ainda trancada: o que ela pede, e a escolha entre jogar
 * só ela ou seguir a ordem. Quase sempre é a primeira visita da pessoa, então isto entra
 * no lugar das boas-vindas. Fechar sem escolher é ficar onde estava.
 */
export function InviteDialog() {
  const t = useT()
  const level = useStore(invitation, (v) => v)
  const first = useStore(welcomeOpen, (v) => v)
  const started = useStore(game, (s) => Object.values(s.progress).some((p) => p.passed))
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    const sync = () => {
      if (level && !introPlaying.get() && !el.open) {
        el.showModal()
        el.querySelector<HTMLButtonElement>('.welcome__start')?.focus({ preventScroll: true })
      }
      if (!level && el.open) el.close()
    }
    sync()
    return introPlaying.subscribe(sync)
  }, [level])

  const newcomer = first && !started

  return (
    <dialog
      ref={dialog}
      className="index welcome invite"
      aria-labelledby="invite-title"
      onClose={declineInvitation}
      onClick={(e) => {
        if (e.target === e.currentTarget) declineInvitation()
      }}
    >
      {level && (
        <div className="index__sheet">
          <header className="index__head">
            <h2 id="invite-title" className="welcome__title">
              <span className="invite__track">{sheetContext(t, level)}</span>
              <span className="invite__name">{t.levels[level.id].title}</span>
            </h2>
            <button type="button" className="tool" onClick={declineInvitation}>
              <Icon name="close" />
              <span className="sr-only">{t.index.close}</span>
            </button>
          </header>
          <p className="welcome__lead">{t.levels[level.id].ask}</p>
          <p className="invite__locked">
            <Icon name="lock" size={17} />
            <span>{t.invite.locked}</span>
          </p>
          <p>{t.invite.about}</p>
          {newcomer && (
            <details className="welcome__more">
              <summary>{t.guide.how}</summary>
              <ol className="welcome__steps">
                {t.welcome.steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </details>
          )}
          <footer className="welcome__foot">
            <button
              type="button"
              className="link"
              onClick={() => {
                if (newcomer) closeWelcome()
                declineInvitation()
                if (newcomer) beginTutorial()
              }}
            >
              {newcomer ? t.invite.start : t.invite.resume}
            </button>
            <button
              type="button"
              className="btn btn--main welcome__start"
              onClick={() => {
                closeWelcome()
                acceptInvitation()
              }}
            >
              {t.invite.play}
            </button>
          </footer>
        </div>
      )}
    </dialog>
  )
}
