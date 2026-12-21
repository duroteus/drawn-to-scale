import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ESTIMATES } from '../game/levels.ts'
import type { CaseId, Estimate } from '../game/levels.ts'
import { useT } from '../i18n/index.ts'
import type { Messages } from '../i18n/index.ts'
import { parseEstimate } from '../i18n/shared.ts'
import { answerEstimate, game } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { Calculator } from './art.tsx'
import { Icon } from './Symbol.tsx'

/** A conta ficou na ordem de grandeza certa: entre a metade e o dobro (com tolerância 2). */
function close(value: number, e: Estimate): boolean {
  return value >= e.answer / e.tolerance && value <= e.answer * e.tolerance
}

/** Arredonda a resposta certa como alguém faria de cabeça: sem casas depois de 10. */
const plain = (value: number, m: Messages) => m.format.number(value >= 10 ? Math.round(value) : value)

/** A folha de contas tem a própria área de leitura. O enunciado e a prancheta ficam no lugar. */
export function Estimates({ id }: { id: CaseId }) {
  const t = useT()
  const saved = useStore(game, (s) => s.estimates)
  const sheet = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const items = ESTIMATES[id]
  const checked = items.filter((est) => saved[`${id}:${est.id}`] !== undefined && draft[est.id] === undefined).length
  const pending = items.some((est) => draft[est.id]?.trim())
  const done = checked === items.length

  function check(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const answers = items.filter((est) => draft[est.id]?.trim()).map((est) => ({
      id: est.id, value: parseEstimate(draft[est.id], t.locale),
    }))
    const invalid = answers.find((a) => !Number.isFinite(a.value))
    if (invalid) {
      setError(invalid.id)
      document.getElementById(`estimate-${id}:${invalid.id}`)?.focus()
      return
    }
    for (const a of answers) answerEstimate(`${id}:${a.id}`, a.value)
    setDraft({})
    // Em telas baixas, a primeira correção pode estar fora da área visível.
    if (answers.length) {
      requestAnimationFrame(() => document.getElementById(`row-${id}:${answers[0].id}`)?.scrollIntoView({ block: 'nearest' }))
    }
  }

  return (
    <>
      <button
        type="button"
        className="estimates-open btn pressable"
        aria-haspopup="dialog"
        onClick={() => sheet.current?.showModal()}
      >
        <Calculator size={44} />
        <span>
          {checked ? t.brief.estimatesReview : t.brief.estimatesOpen}
          <small>{checked ? t.brief.estimatesProgress(checked, items.length) : t.brief.estimatesOptional}</small>
        </span>
        <Icon name="right" />
      </button>
      <dialog
        ref={sheet}
        className="index estimates"
        aria-labelledby="estimates-title estimates-case"
        onClick={(e) => {
          if (e.target === e.currentTarget) sheet.current?.close()
        }}
      >
        <form className="index__sheet" onSubmit={check}>
          <header className="index__head">
            <Calculator size={58} />
            <div>
              <p id="estimates-case">{t.cases[id].title}</p>
              <h2 id="estimates-title">{t.brief.estimates}</h2>
            </div>
            <button type="button" className="tool pressable" onClick={() => sheet.current?.close()} aria-label={t.index.close}>
              <Icon name="close" />
            </button>
          </header>
          <div className="estimates__body">
            <p className="estimates__lead">{t.brief.estimatesLead}</p>
            <ul className="estimates__given" aria-label={t.brief.estimatesGiven}>
              {t.cases[id].given.map(([figure, description]) => (
                <li key={figure}><strong className="num">{figure}</strong> {description}</li>
              ))}
            </ul>
            <ol className="estimates__list">
              {items.map((est, index) => {
                const key = `${id}:${est.id}`
                const words = t.cases[id].estimates[est.id]
                const value = saved[key]
                const scored = value !== undefined && draft[est.id] === undefined
                const ok = scored && close(value, est)
                const answer = `${plain(est.answer, t)} ${words.unit}`
                const field = `estimate-${key}`
                const invalid = error === est.id
                return (
                  <li key={key} id={`row-${key}`}>
                    <span className="estimates__number" aria-hidden="true">{index + 1}.</span>
                    <label htmlFor={field}>{words.question}</label>
                    <div className="estimates__field">
                      <input
                        id={field}
                        inputMode="decimal"
                        autoComplete="off"
                        aria-invalid={invalid}
                        aria-describedby={`${field}-unit ${field}-note`}
                        value={draft[est.id] ?? (value !== undefined ? value.toLocaleString(t.tag, { maximumFractionDigits: 15 }) : '')}
                        onChange={(e) => {
                          if (invalid) setError(null)
                          setDraft((d) => ({ ...d, [est.id]: e.target.value }))
                        }}
                      />
                      <span id={`${field}-unit`}>{words.unit}</span>
                    </div>
                    <div className="estimates__note" id={`${field}-note`} aria-live="polite">
                      {invalid && <p role="alert">{t.brief.estimateInvalid}</p>}
                      <details
                        key={scored ? 'answer' : 'how'}
                        className={scored ? `estimates__verdict ${ok ? 'is-ok' : 'is-off'}` : 'estimates__how'}
                        onToggle={(e) => {
                          if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: 'nearest' })
                        }}
                      >
                        <summary>
                          {scored && <Icon name={ok ? 'check' : 'cross'} size={17} />}
                          {scored ? ok ? t.brief.estimateOk(answer) : t.brief.estimateOff(answer) : t.brief.estimateHow}
                          <Icon name="right" size={15} />
                        </summary>
                        <p>{scored ? words.explain : words.how}</p>
                      </details>
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>
          <footer className="estimates__foot">
            <span role="status">{checked && !pending ? t.brief.estimatesProgress(checked, items.length) : t.brief.estimateMargin}</span>
            {done ? (
              <button type="button" className="btn btn--main pressable" onClick={() => sheet.current?.close()}>{t.brief.estimateDone}</button>
            ) : (
              <button type="submit" disabled={!pending} className="btn btn--main pressable">{t.brief.check}</button>
            )}
          </footer>
        </form>
      </dialog>
    </>
  )
}
