import { useState } from 'react'
import type { FormEvent } from 'react'
import { ESTIMATES } from '../game/levels.ts'
import type { CaseId, Estimate } from '../game/levels.ts'
import { useT } from '../i18n/index.ts'
import type { Messages } from '../i18n/index.ts'
import { answerEstimate, game, levelOf, showHint } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { Icon } from './Symbol.tsx'
import { limitsOf } from '../game/points.ts'
import { DatasheetButton, PacketTable } from './Machines.tsx'

/** A conta ficou na ordem de grandeza certa: entre a metade e o dobro (com tolerância 2). */
function close(value: number, e: Estimate): boolean {
  return value >= e.answer / e.tolerance && value <= e.answer * e.tolerance
}

/** Lê um número digitado do jeito de cada idioma: "2.400,5" em português, "2,400.5" em inglês. */
function parse(text: string, m: Messages): number {
  const clean = text.trim().replace(/\s/g, '')
  const normal = m.locale === 'pt' ? clean.replace(/\./g, '').replace(',', '.') : clean.replace(/,/g, '')
  return normal ? Number(normal) : NaN
}

/** Arredonda a resposta certa como alguém faria de cabeça: sem casas depois de 10. */
const plain = (value: number, m: Messages) => m.format.number(value >= 10 ? Math.round(value) : value)

/**
 * As contas do começo da entrevista: estimar os números antes de desenhar. Não trava o
 * ensaio (numa entrevista também dá pra seguir errando a conta), mas mostra a resposta
 * e o raciocínio depois de conferir.
 */
function Estimates({ id }: { id: CaseId }) {
  const t = useT()
  const saved = useStore(game, (s) => s.estimates)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const text = t.cases[id].estimates

  function check(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    for (const est of ESTIMATES[id]) {
      const typed = draft[est.id]
      if (typed !== undefined) answerEstimate(`${id}:${est.id}`, parse(typed, t))
    }
  }

  return (
    <section className="estimates" aria-labelledby="estimates-title">
      <h2 id="estimates-title">{t.brief.estimates}</h2>
      <p className="estimates__lead">{t.brief.estimatesLead}</p>
      {/* Os números do enunciado ficam aqui, ao lado das perguntas: ninguém precisa voltar à história pra achar. */}
      <h3 className="estimates__given-title">{t.brief.estimatesGiven}</h3>
      <ul className="estimates__given">
        {t.cases[id].given.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <form onSubmit={check}>
        <ol className="estimates__list">
          {ESTIMATES[id].map((est) => {
            const key = `${id}:${est.id}`
            const value = saved[key]
            const words = text[est.id]
            const answer = `${plain(est.answer, t)} ${words.unit}`
            return (
              <li key={est.id}>
                <label htmlFor={`estimate-${key}`}>{words.question}</label>
                <span className="estimates__field">
                  <input
                    id={`estimate-${key}`}
                    inputMode="decimal"
                    autoComplete="off"
                    value={draft[est.id] ?? (value !== undefined ? t.format.number(value) : '')}
                    onChange={(e) => setDraft((d) => ({ ...d, [est.id]: e.target.value }))}
                  />
                  <span>{words.unit}</span>
                </span>
                {/* O caminho da conta, sem o resultado. Depois de conferir, a explicação completa toma o lugar. */}
                {value === undefined && (
                  <details className="estimates__how">
                    <summary>{t.brief.estimateHow}</summary>
                    <p>{words.how}</p>
                  </details>
                )}
                {value !== undefined && (
                  <p className={`estimates__verdict ${close(value, est) ? 'is-ok' : 'is-off'}`} role="status">
                    <strong>{close(value, est) ? t.brief.estimateOk(answer) : t.brief.estimateOff(answer)}</strong> {words.explain}
                  </p>
                )}
              </li>
            )
          })}
        </ol>
        <button type="submit" className="btn btn--quiet pressable">
          {t.brief.check}
        </button>
      </form>
    </section>
  )
}

/** O briefing: a história, o que o ensaio vai fazer, as dicas e as tentativas anteriores. */
export function Brief() {
  const level = useStore(game, levelOf)
  const shown = useStore(game, (s) => s.hints[s.levelId] ?? 0)
  const revisions = useStore(game, (s) => s.revisions[s.levelId])
  const t = useT()
  const text = t.levels[level.id]
  const left = text.hints.length - shown
  const limits = level.kind === 'advanced' ? limitsOf(level) : null

  return (
    <>
      <section className="brief">
        {text.story.map((paragraph, i) => (
          <p key={i}>{paragraph}</p>
        ))}
      </section>

      {level.kind === 'case' && level.number === 1 && <Estimates id={level.case} />}

      <section className="brief" aria-labelledby="scenario-title">
        <h2 id="scenario-title">{t.brief.scenario}</h2>
        <p>{text.scenario}</p>
      </section>

      {/* Modo avançado: o peso de cada pedido, que é o dado da conta, e a ficha com o resto. */}
      {level.packets && (
        <section className="brief" aria-labelledby="packets-title">
          <h2 id="packets-title">{t.machines.packets.title}</h2>
          <PacketTable level={level} />
          <p className="brief__note">{t.machines.packets.note}</p>
          <DatasheetButton />
        </section>
      )}

      {limits && level.kind === 'advanced' && (
        <section className="brief" aria-labelledby="score-title">
          <h2 id="score-title">{t.score.name}</h2>
          <p>{t.score.brief(level.weights.time, level.weights.cost, t.format.seconds(limits.time), t.format.money(limits.cost))}</p>
        </section>
      )}

      <section className="hints" aria-labelledby="hints-title">
        <h2 id="hints-title" className="sr-only">
          {t.brief.hints}
        </h2>
        {shown > 0 && (
          <ol className="hints__list pencil">
            {text.hints.slice(0, shown).map((hint, i) => (
              <li key={i}>{hint}</li>
            ))}
          </ol>
        )}
        {left > 0 && (
          <button type="button" className="link pressable" onClick={() => showHint(text.hints.length)}>
            {shown === 0 ? t.brief.askHint : t.brief.askAnother}
          </button>
        )}
      </section>

      {revisions && revisions.length > 0 && (
        <section className="revisions" aria-labelledby="revisions-title">
          <h2 id="revisions-title">{t.brief.revisions}</h2>
          <table>
            <tbody>
              {revisions.map((r) => (
                <tr key={r.n} className={r.passed ? 'is-pass' : 'is-fail'}>
                  <th scope="row" className="num">
                    R{r.n}
                  </th>
                  <td>
                    <Icon name={r.passed ? 'check' : 'cross'} size={13} />
                    {r.passed ? t.brief.approved : t.brief.rejected}
                  </td>
                  <td className="num">{r.main ? t.requirement.summary(r.main) : ''}</td>
                  <td className="num">{t.format.money(r.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  )
}
