import { useEffect, useRef } from 'react'
import { useT, wordsOf } from '../i18n/index.ts'
import { clockView, seek } from '../state/clock.ts'
import { game, levelOf, shownRun } from '../state/game.ts'
import { useStore } from '../state/store.ts'

/**
 * O diário do ensaio: o que foi acontecendo, em ordem. Clicar numa linha volta àquele
 * instante. Com `follow` (durante a reprodução), cada linha só entra quando acontece,
 * pra não entregar o que vem depois, e a rolagem acompanha a última.
 */
export function Diary({ follow }: { follow: boolean }) {
  const result = useStore(game, shownRun)
  const design = useStore(game, (s) => s.resultDesign)
  const now = useStore(clockView, (v) => v.event)
  const level = useStore(game, levelOf)
  const list = useRef<HTMLOListElement>(null)
  const t = useT()
  const words = wordsOf(t, level)

  useEffect(() => {
    if (!follow) return
    const el = list.current?.querySelector<HTMLElement>('[aria-current="true"]')
    // Só as notas acompanham a reprodução. Rolar a página tiraria o desenho de vista.
    const panel = el?.closest<HTMLElement>('.notes__body')
    if (!el || !panel || !panel.clientHeight) return
    const row = el.getBoundingClientRect()
    const box = panel.getBoundingClientRect()
    if (row.bottom > box.bottom) panel.scrollTop += row.bottom - box.bottom
    else if (row.top < box.top) panel.scrollTop += row.top - box.top
  }, [now, follow])

  if (!result || !design) return null

  return (
    <section className="diary" aria-labelledby="diary-title">
      <h2 id="diary-title">{t.diary.title}</h2>
      <ol ref={list} className="diary__list">
        {(follow ? result.events.slice(0, now + 1) : result.events).map((ev, i) => (
          <li key={i} className={`diary__item diary__item--${ev.tone}${i > now ? ' is-ahead' : ''}`} aria-current={i === now}>
            <button type="button" onClick={() => seek(ev.t)}>
              <span className="diary__time num">{t.format.clockTime(ev.t)}</span>
              <span className="diary__text">{t.event(ev, design, words)}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}
