import { trackOf } from '../game/levels.ts'
import { useT } from '../i18n/index.ts'
import { game, isUnlocked, levelOf, openSheet } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { indexOpen } from '../state/ui.ts'
import { endTutorial } from '../state/tutorial.ts'
import { LangSwitch } from './LangSwitch.tsx'
import { Drafter, SolutionsButton } from './Online.tsx'
import { Social } from './Social.tsx'
import { Icon } from './Symbol.tsx'

const two = (n: number) => String(n).padStart(2, '0')

/**
 * O carimbo no canto da folha, como em toda prancha de projeto: de quem é, qual
 * folha é esta e como ir pras outras.
 */
export function TitleBlock() {
  const practice = useStore(game, (s) => !!s.practiceReturn)
  const level = useStore(game, levelOf)
  const progress = useStore(game, (s) => s.progress)
  const unlockAll = useStore(game, (s) => s.unlockAll)
  const state = { ...game.get(), progress, unlockAll }
  const t = useT()

  // As setas e os números andam dentro da trilha: as pranchas do projeto, ou as etapas da entrevista.
  const track = trackOf(level)
  const approved = track.filter((l) => progress[l.id]?.passed).length
  const previous = track[level.number - 2]
  const next = track[level.number]
  const canNext = next !== undefined && isUnlocked(state, next)
  const interview = level.kind === 'case' ? level.case : null

  return (
    <footer className="block" aria-label={t.block.region}>
      <div className="block__top">
        <p className="block__brand">
          <span>Drawn</span> <span>to</span> <span>Scale</span>
        </p>
        <div className="block__side">
          <LangSwitch />
          <Social />
        </div>
      </div>
      <dl className="block__fields">
        <div className="block__wide">
          <dt>{interview ? t.block.interview : level.kind === 'advanced' ? t.index.advanced : t.block.project}</dt>
          <dd>{interview ? t.cases[interview].title : level.kind === 'advanced' ? t.levels[level.id].title : t.block.projectName}</dd>
        </div>
        <div>
          <dt>{interview ? t.block.stage : t.block.sheet}</dt>
          <dd className="num">{t.block.of(two(level.number), two(track.length))}</dd>
        </div>
        <div>
          <dt>{t.block.approved}</dt>
          <dd className="num">{t.block.of(String(approved), String(track.length))}</dd>
        </div>
      </dl>
      {practice ? (
        <button type="button" className="btn pressable" onClick={endTutorial}>{t.guide.leave}</button>
      ) : (
        <>
          <Drafter />
          <nav className="block__nav" aria-label={t.block.nav}>
            <button
              type="button"
              className="tool pressable"
              disabled={!previous}
              onClick={() => previous && openSheet(previous.id)}
              title={t.block.previous}
            >
              <Icon name="left" />
              <span className="sr-only">{t.block.previous}</span>
            </button>
            <button
              type="button"
              className="tool tool--text pressable"
              title={t.block.allHint}
              aria-haspopup="dialog"
              onClick={(e) => {
                // O Safari não foca o botão no clique. O diálogo devolve o foco a quem o abriu.
                e.currentTarget.focus({ preventScroll: true })
                indexOpen.set(true)
              }}
            >
              <Icon name="list" size={16} />
              {t.block.all}
            </button>
            <SolutionsButton />
            <button
              type="button"
              className="tool pressable"
              disabled={!canNext}
              onClick={() => next && openSheet(next.id)}
              title={next && !canNext ? t.block.nextLocked : t.block.next}
            >
              <Icon name="right" />
              <span className="sr-only">{t.block.next}</span>
            </button>
          </nav>
        </>
      )}
    </footer>
  )
}
