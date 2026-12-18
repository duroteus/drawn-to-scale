import { useEffect, useRef } from 'react'
import { useT, wordsOf } from '../../../src/i18n/index.ts'
import { clockView, seek } from '../../../src/state/clock.ts'
import { game, levelOf } from '../../../src/state/game.ts'
import { useStore } from '../../../src/state/store.ts'

/**
 * O diário do ensaio: o que foi acontecendo, em ordem. Clicar numa linha volta àquele
 * instante. Com `follow` (durante a reprodução), cada linha só entra quando acontece,
 * pra não entregar o que vem depois, e a rolagem acompanha a última.
 */
export function Diary({ follow }: { follow: boolean }) {
  const result = useStore(game, (s) => s.result)
  const design = useStore(game, (s) => s.resultDesign)
  const now = useStore(clockView, (v) => v.event)
  const level = useStore(game, levelOf)
  const list = useRef<HTMLOListElement>(null)
  const t = useT()
  const words = wordsOf(t, level)

  useEffect(() => {
    if (!follow) return
    const el = list.current?.querySelector<HTMLElement>('[aria-current="true"]')
    el?.scrollIntoView({ block: 'nearest' })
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
