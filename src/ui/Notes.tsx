import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { CSSProperties, ReactNode } from 'react'
import { costOf, meets } from '../engine/evaluate.ts'
import type { Requirement } from '../engine/types.ts'
import { ADVANCED, CASES, LEVELS } from '../game/levels.ts'
import { useT, wordsOf } from '../i18n/index.ts'
import { clockView } from '../state/clock.ts'
import { designOf, game, levelOf, resultIsCurrent } from '../state/game.ts'
import { screenSize } from '../state/narrow.ts'
import { tutorial } from '../state/tutorial.ts'
import { useStore } from '../state/store.ts'
import { Brief } from './Brief.tsx'
import { KindDetail, PieceDetail } from './Detail.tsx'
import { Diary } from './Diary.tsx'
import { Laudo } from './Laudo.tsx'
import { Icon } from './Symbol.tsx'

type RowState = 'idle' | 'ok' | 'bad' | 'pass' | 'fail'

/** O visto (ou o xis) que o revisor risca na caixa. O traço se desenha quando o laudo sai. */
function Tick({ pass }: { pass: boolean }) {
  return (
    <svg className="need__tick" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
      {pass ? (
        <path d="M4.5 12.5l5 5 10-11" pathLength={1} />
      ) : (
        <>
          <path d="M6 6l12 12" pathLength={1} />
          <path d="M18 6L6 18" pathLength={1} />
        </>
      )}
    </svg>
  )
}

/** O carimbo do revisor. A palavra em caixa alta é do próprio carimbo, não um rótulo. */
function Stamp({ passed, revision }: { passed: boolean; revision: number }) {
  const t = useT()
  return (
    <div className={`stamp ${passed ? 'stamp--ok' : 'stamp--no'}`} role="status">
      <svg viewBox="0 0 190 76" aria-hidden="true">
        <defs>
          <filter id="ink-wear">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="7" result="noise" />
            <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -6 4" result="holes" />
            <feComposite in="SourceGraphic" in2="holes" operator="in" />
          </filter>
        </defs>
        <g filter="url(#ink-wear)">
          <rect x="3" y="3" width="184" height="70" rx="7" fill="none" stroke="currentColor" strokeWidth="4" />
          <rect x="9.5" y="9.5" width="171" height="57" rx="3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <text x="95" y="42" textAnchor="middle" className="stamp__word">
            {t.notes.stampWord(passed)}
          </text>
          <text x="95" y="59" textAnchor="middle" className="stamp__rev">
            {t.notes.revision(revision)}
          </text>
        </g>
      </svg>
      <span className="sr-only">{t.notes.stamp(passed, revision)}</span>
    </div>
  )
}

function Requirements() {
  const level = useStore(game, levelOf)
  const design = useStore(game, designOf)
  const playing = useStore(game, (s) => s.mode === 'play')
  const result = useStore(game, (s) => s.result)
  const current = useStore(game, resultIsCurrent)
  const revision = useStore(game, (s) => {
    const list = s.revisions[s.levelId]
    return list?.length ? list[list.length - 1].n : 0
  })
  const out = useStore(game, (s) => s.revealed)
  const frame = useStore(clockView, (v) => v.frame)
  const t = useT()
  const show = t.requirement.value

  const cost = costOf(design, level)
  // O laudo aparece no fim da reprodução, e continua valendo enquanto o desenho for o mesmo.
  const revealed = result !== null && (playing ? out : current)

  function row(req: Requirement, i: number): { value: string | null; state: RowState } {
    if (result && revealed) {
      const check = result.verdict.checks[i]
      // O custo acompanha o desenho mesmo com o laudo na tela.
      const value = req.type === 'budget' ? cost : check.value
      const pass = req.type === 'budget' ? cost <= req.max : check.pass
      return { value: show(req.type, value), state: pass ? 'pass' : 'fail' }
    }
    if (result && playing) {
      const live = result.verdict.checks[i].series[frame]
      if (Number.isNaN(live)) return { value: null, state: 'idle' }
      return { value: show(req.type, live), state: meets(req, live) ? 'ok' : 'bad' }
    }
    if (req.type === 'budget') {
      return { value: show(req.type, cost), state: cost <= req.max ? 'ok' : 'bad' }
    }
    return { value: null, state: 'idle' }
  }

  return (
    <section className="needs" aria-labelledby="needs-title">
      <h2 id="needs-title">{t.notes.needs}</h2>
      <ul className="needs__list">
        {level.requirements.map((req, i) => {
          const { value, state } = row(req, i)
          const note = t.requirement.note(req)
          return (
            <li key={i} className={`need need--${state}`} style={{ '--i': i } as CSSProperties}>
              <span className="need__box" aria-hidden="true">
                {(state === 'pass' || state === 'fail') && <Tick pass={state === 'pass'} />}
              </span>
              <span className="need__label">{t.requirement.label(req, wordsOf(t, level).requests)}</span>
              {value && (
                <span className="need__value num">
                  {value}
                  {state === 'pass' && <span className="sr-only"> ({t.notes.met})</span>}
                  {state === 'fail' && <span className="sr-only"> ({t.notes.unmet})</span>}
                </span>
              )}
              {note && <span className="need__note">{note}</span>}
            </li>
          )
        })}
      </ul>
      {result && revealed && <Stamp key={revision} passed={result.verdict.passed} revision={revision} />}
    </section>
  )
}

/**
 * No celular, a parte de baixo das notas (o que fazer, as dicas, o laudo) abre e fecha
 * num botão. Ela começa aberta: é a primeira coisa que a pessoa precisa ler. Quando a
 * pessoa rola até a folha chegar no topo da tela, ela fecha sozinha, uma vez só, e a
 * rolagem é compensada no mesmo instante: o que sumiu estava fora da vista, então a folha
 * fica parada onde estava. Daí em diante, só o botão abre e fecha. No computador o botão
 * não aparece e a parte de baixo fica sempre à vista.
 */
function NotesPanel({ title, report, children }: { title: string; report: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(() => report || !tutorial.get())
  const toggle = useRef<HTMLButtonElement | null>(null)
  // Fecha sozinho só uma vez. Com o laudo aberto, não: a pessoa está lendo o resultado.
  const auto = useRef(!report)

  useEffect(() => {
    if (!auto.current) return
    const onScroll = () => {
      const button = toggle.current
      const board = document.querySelector<HTMLElement>('.board')
      if (!auto.current || !button || !board || getComputedStyle(button).display === 'none') return
      const before = board.getBoundingClientRect().top
      if (before > 0) return
      auto.current = false
      window.removeEventListener('scroll', onScroll)
      flushSync(() => setOpen(false))
      // A folha subiu o tanto que a parte de baixo ocupava: a rolagem desce junto, e ela fica no lugar.
      window.scrollBy(0, board.getBoundingClientRect().top - before)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <>
      <button
        ref={toggle}
        type="button"
        className="notes__toggle"
        aria-expanded={open}
        aria-controls="notes-body"
        onClick={() => {
          // Quem abriu ou fechou com a mão decidiu: o painel não fecha mais sozinho.
          auto.current = false
          setOpen(!open)
        }}
      >
        {title}
        <Icon name="right" />
      </button>
      {children}
    </>
  )
}

/** A coluna de notas da prancha: o que o cliente quer, o que o projeto precisa cumprir e o laudo. */
export function Notes() {
  const guiding = useStore(tutorial, (v) => v !== null)
  const level = useStore(game, levelOf)
  const playing = useStore(game, (s) => s.mode === 'play')
  const selected = useStore(game, (s) => {
    const chosen = s.selection
    return chosen?.type === 'piece' ? designOf(s).nodes.find((node) => node.id === chosen.id) : null
  })
  // Fora do computador, os detalhes da peça abrem por cima da tela (PieceSheet), e a
  // coluna de notas continua com o pedido, o diário ou o laudo.
  const narrow = useStore(screenSize, (v) => v !== 'wide')
  const peeked = useStore(game, (s) => s.peek)
  const current = useStore(game, resultIsCurrent)
  const revealed = useStore(game, (s) => s.revealed)
  const t = useT()
  const text = t.levels[level.id]

  // `view` identifica o que a parte de baixo mostra. Quando muda, ela é remontada e a
  // rolagem volta pro topo: o laudo aparece inteiro, não no meio do diário.
  let title: string
  let view: string
  let body
  if (selected && !narrow) {
    title = t.notes.detail(t.pieceName(selected))
    view = `piece:${selected.id}`
    body = <PieceDetail id={selected.id} />
  } else if (playing) {
    title = revealed ? t.notes.report : t.diary.title
    view = revealed ? 'laudo' : 'diary'
    body = (
      <>
        {/* O que aconteceu, o diário (o detalhe disso) e só então o desfecho, com os botões no fim. */}
        {revealed && <Laudo part="summary" />}
        <Diary follow={!revealed} />
        {revealed && <Laudo part="outcome" />}
      </>
    )
  } else if (peeked) {
    title = t.notes.detail(t.pieces[peeked].name)
    view = 'kind'
    body = <KindDetail kind={peeked} />
  } else {
    title = t.notes.brief
    view = 'brief'
    body = (
      <>
        {current && <Laudo compact />}
        <Brief />
      </>
    )
  }

  return (
    <aside className="notes" aria-label={t.notes.region}>
      {/* O título e os requisitos ficam sempre à vista. Só a parte de baixo rola. */}
      <div className="notes__top" key={level.id}>
        <header className="notes__head">
          {level.kind === 'case' ? (
            <>
              <p className="notes__no">{t.notes.stage(level.number, CASES[level.case].length)}</p>
              <h1>{t.cases[level.case].title}</h1>
              <p className="notes__step">{text.title}</p>
            </>
          ) : (
            <>
              <p className="notes__no">
                {level.kind === 'advanced' ? t.notes.advanced(level.number, ADVANCED.length) : t.notes.sheet(level.number, LEVELS.length, level.tier)}
              </p>
              <h1>{text.title}</h1>
            </>
          )}
          <p className="notes__ask">{text.ask}</p>
        </header>
        <Requirements />
      </div>
      <NotesPanel key={`${level.id}:${playing && revealed}:${guiding}`} title={title} report={playing && revealed}>
        <div id="notes-body" className="notes__body" key={view}>
          {body}
        </div>
      </NotesPanel>
    </aside>
  )
}
