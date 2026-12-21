import { useT } from '../i18n/index.ts'
import { game, levelOf, showHint } from '../state/game.ts'
import { Estimates } from './Estimates.tsx'
import { useStore } from '../state/store.ts'
import { Icon } from './Symbol.tsx'
import { limitsOf } from '../game/points.ts'
import { DatasheetButton, PacketTable } from './Machines.tsx'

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
