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
  const scenario = useStore(game, (s) => {
    const cases = s.result?.cases
    return cases && cases.all.length > 1 && s.revealed ? cases.all[s.watching ?? cases.worst] : null
  })
  const now = useStore(clockView, (v) => v.event)
  const level = useStore(game, levelOf)
  const list = useRef<HTMLOListElement>(null)
  const t = useT()
  const words = wordsOf(t, level)

  useEffect(() => {
    const panel = list.current
    const el = panel?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!el || !panel) return
    // Ao abrir as notas no celular ou mudar de instante, só a lista rola. Assim o
    // nome do cenário continua à vista e a página não tira o desenho do lugar.
    const observer = new ResizeObserver(() => {
      if (!panel.clientHeight) return
      const bottom = el.offsetTop + el.offsetHeight
      if (bottom > panel.scrollTop + panel.clientHeight) panel.scrollTop = bottom - panel.clientHeight
      else if (el.offsetTop < panel.scrollTop) panel.scrollTop = el.offsetTop
    })
    observer.observe(panel)
    return () => observer.disconnect()
  }, [now, follow, result])

  if (!result || !design) return null

  return (
    <section className="diary" aria-labelledby="diary-title">
      <header className="diary__head">
        <h2 id="diary-title">{t.diary.title}</h2>
        {scenario && <p className="diary__case">{t.diary.watch(design.nodes[scenario.node])}</p>}
      </header>
      <ol ref={list} className="diary__list">
        {(follow ? result.events.slice(0, now + 1) : result.events).map((ev, i) => (
          <li key={i} className={`diary__item diary__item--${ev.tone}${i > now ? ' is-ahead' : ''}`} aria-current={i === now}>
            <button type="button" title={t.diary.seek} onClick={() => seek(ev.t)}>
              <span className="diary__time num">{t.format.clockTime(ev.t)}</span>
              <span className="diary__text">{t.event(ev, design, words)}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}
