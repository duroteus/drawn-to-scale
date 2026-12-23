import { useMemo } from 'react'
import { useT } from '../i18n/index.ts'
import { designOf, game, isOnSheet, levelOf, openRevision, reviewOf, showHint } from '../state/game.ts'
import { revisionRows } from '../state/revisions.ts'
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
  const progress = useStore(game, (s) => s.progress[s.levelId])
  // A linha cujo desenho está na folha não tem o que abrir. O desenho entra aqui só pra
  // refazer a conta quando ele muda.
  const design = useStore(game, designOf)
  const reviewing = useStore(game, (s) => reviewOf(s)?.design ?? null)
  const rows = useMemo(() => revisionRows(revisions ?? [], progress), [revisions, progress])
  const designOfRow = (open: number | 'best' | null) => (open === 'best' ? progress?.best : (revisions ?? []).find((r) => r.n === open)?.design) ?? null
  const scored = level.kind === 'advanced'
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

      {rows.length > 0 && (
        <section className="revisions" aria-labelledby="revisions-title">
          <h2 id="revisions-title">{t.brief.revisions}</h2>
          <table>
            <tbody>
              {rows.map((r) => {
                const saved = designOfRow(r.open)
                // `design` e `reviewing` mudam junto com a folha: é o que refaz esta conta.
                const onSheet = !!saved && !!design && (saved === reviewing || isOnSheet(game.get(), saved))
                return (
                  <tr key={r.n ?? 'best'} className={`${r.passed ? 'is-pass' : 'is-fail'}${r.best ? ' is-best' : ''}${onSheet ? ' is-on-sheet' : ''}`}>
                    <th scope="row" className="num">
                      {r.n === null ? t.brief.bestRow : `R${r.n}`}
                    </th>
                    <td>
                      <Icon name={r.passed ? 'check' : 'cross'} size={13} />
                      <span className="sr-only">{r.passed ? t.brief.approved : t.brief.rejected}</span>
                      {r.best && r.n !== null && <em>{t.brief.best}</em>}
                    </td>
                    {/* No modo avançado o que resume a aprovação é a nota. Sem ela (reprovou, ou é
                        revisão guardada antes de a nota entrar aqui), fica o que foi medido. */}
                    <td className="num">{t.format.money(r.cost)}</td>
                    <td className={`num${scored && r.points !== null ? ' revisions__points' : ''}`}>
                      {scored && r.points !== null ? t.brief.points(t.format.number(r.points)) : r.main ? t.requirement.summary(r.main) : ''}
                    </td>
                    <td className="revisions__open">
                      {r.open !== null && (
                        // Apertado: é o desenho que está na folha.
                        <button
                          type="button"
                          className="pressable"
                          aria-pressed={onSheet}
                          disabled={onSheet}
                          title={onSheet ? t.brief.onSheet : t.brief.seeRevision(r.n)}
                          onClick={() => openRevision(r.open!)}
                        >
                          <Icon name="eye" size={15} />
                          <span className="sr-only">{onSheet ? t.brief.onSheet : t.brief.seeRevision(r.n)}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      )}
    </>
  )
}
