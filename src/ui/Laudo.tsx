import { overBudgetOnly } from '../engine/evaluate.ts'
import { useT, wordsOf } from '../i18n/index.ts'
import { Support } from './Support.tsx'
import { GalleryLine, RankLine } from './Online.tsx'
import { replay } from '../state/clock.ts'
import { backToDrawing, game, levelOf, nextLevel, openSheet } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { Hero } from './art.tsx'
import { CauseTip } from './CauseTip.tsx'
import { Hint } from './Hint.tsx'
import { Medal } from './Medal.tsx'
import { goldOf, medalOf } from '../game/medals.ts'
import { successOf } from '../game/score.ts'
import { ShareButton } from './Share.tsx'
import { pointsOf } from '../game/points.ts'

/**
 * O laudo do ensaio: onde os pedidos se perderam e, se passou, o que a prancha ensinou.
 * `compact` é a versão que fica na coluna enquanto o jogador volta a desenhar.
 *
 * No fim do ensaio ele vem em duas partes, com o diário no meio: primeiro o que
 * aconteceu (`summary`), depois o diário, que é o detalhe disso, e por último o desfecho
 * (`outcome`): medalha, lição e os botões do que fazer agora, que fecham a leitura.
 */
export function Laudo({ compact = false, part }: { compact?: boolean; part?: 'summary' | 'outcome' }) {
  const result = useStore(game, (s) => s.result)
  const design = useStore(game, (s) => s.resultDesign)
  const level = useStore(game, levelOf)
  const practice = useStore(game, (s) => !!s.practiceReturn)
  const next = useStore(game, nextLevel)
  const t = useT()
  if (!result || !design) return null

  const { verdict } = result
  const causes = verdict.causes.slice(0, 4)
  const lost = verdict.total - verdict.ok
  const over = overBudgetOnly(verdict)
  // No modo avançado ainda não há medalha por custo: ela vai sair das soluções enviadas.
  const medal = medalOf(level.id, verdict.cost, successOf(result))
  const gold = goldOf(level.id)
  const points = level.kind === 'advanced' ? pointsOf(level, verdict) : null
  // Peça que não recebeu nada está solta ou sobrando: custa e não ajuda.
  const idle = design.nodes.filter((n, i) => n.kind !== 'client' && result.stats[i].received === 0)

  const summary = part !== 'outcome'
  const outcome = part !== 'summary' && !compact

  const Wrap = summary ? 'section' : 'div'
  return (
    <Wrap className={summary ? 'laudo' : 'laudo laudo--outcome'} aria-labelledby={summary ? 'laudo-title' : undefined}>
      {summary && (
        <>
      <h2 id="laudo-title">{compact ? t.report.last : t.report.title}</h2>
      {causes.length === 0 ? (
        <>
          <p>{t.report.allServed(verdict.total)}</p>
          {over && <p>{t.report.overBudget(t.format.money(over.cost), t.format.money(over.max))}</p>}
        </>
      ) : (
        <p>
          {lost > 0 ? t.report.lost(lost, verdict.total) : t.report.unfinished}
          {/* Aprovado com perdas: elas cabem no que a prancha pede, e o laudo diz isso logo. */}
          {verdict.passed && ` ${t.report.tolerated}`}
        </p>
      )}
      {(causes.length > 0 || idle.length > 0) && (
        <ul className={`laudo__causes pencil${verdict.passed ? ' is-tolerated' : ''}`}>
          {/* Cada linha tem uma dica: passando o cursor, ela explica por que aquilo acontece e o que evitaria. */}
          {causes.map((c, i) => (
            <Hint key={i} tag="li" tip={<CauseTip cause={c} design={design} />}>
              {t.cause(c, design, wordsOf(t, level).requests)}
            </Hint>
          ))}
          {idle.length > 0 && <li>{t.idle(idle)}</li>}
        </ul>
      )}
        </>
      )}

      {outcome && verdict.passed && medal && gold && (
        <div className="medal-line">
          <Medal medal={medal} size={40} />
          <p>
            <strong>{t.medals.name[medal]}</strong>
            <span>{t.medals.note(medal, t.medals.goal(gold.success === undefined ? null : t.format.rate(gold.success), t.format.money(gold.cost)))}</span>
          </p>
        </div>
      )}

      {outcome && points && (
        <div className="medal-line score-line">
          <strong className="score-line__total num">{t.format.number(points.total)}</strong>
          <div>
            <strong>{t.score.name}</strong>
            <dl>
              <div>
                <dt>{t.score.time}</dt>
                <dd>{t.score.part(t.format.seconds(points.time.value), t.format.seconds(points.time.limit), points.time.points, points.time.weight)}</dd>
              </div>
              <div>
                <dt>{t.score.cost}</dt>
                <dd>{t.score.part(t.format.money(points.cost.value), t.format.money(points.cost.limit), points.cost.points, points.cost.weight)}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}
      {/* A medalha do modo avançado sai da posição entre as soluções enviadas (só pra quem entrou). */}
      {outcome && points && <RankLine levelId={level.id} />}

      {/* Aprovou: a frase pronta pra mostrar o resultado, com o link do jogo. */}
      {outcome && verdict.passed && !practice && (
        <div className="share-line">
          <ShareButton
            text={t.share.result({
              sheet: t.levels[level.id].title,
              medal,
              success: t.format.rate(successOf(result)),
              cost: t.format.money(verdict.cost),
              points: points ? t.format.number(points.total) : null,
            })}
          />
        </div>
      )}

      {outcome && verdict.passed && (
        <div className="lesson">
          <h3>{t.levels[level.id].lesson.title}</h3>
          <p>{t.levels[level.id].lesson.body}</p>
          {/* Passou só crescendo a máquina: a lição fala de balanceador, então diz o que faltou. */}
          {t.levels[level.id].lesson.vertical && !design.nodes.some((n) => n.kind === 'lb') && <p>{t.levels[level.id].lesson.vertical}</p>}
        </div>
      )}

      {outcome && verdict.passed && level.kind === 'project' && next?.kind === 'project' && next.tier !== level.tier && (
        <p className="laudo__promo">{t.report.promoted(level.tier, next.tier)}</p>
      )}
      {outcome && verdict.passed && level.kind === 'case' && !next && <p className="laudo__promo">{t.report.caseDone}</p>}

      {outcome && verdict.passed && !practice && <GalleryLine levelId={level.id} />}
      {/* No fim do jogo (última prancha ou entrevista concluída), o convite pra apoiar. */}
      {outcome && verdict.passed && !next && <Support />}

      {outcome && (
        <div className="laudo__actions">
          {verdict.passed && next && (!practice || next.id === 'maquina-maior') && (
            <button type="button" className="btn btn--main pressable laudo__next" onClick={() => openSheet(next.id)}>
              {next.kind === 'case' ? t.report.nextStage(next.number) : t.report.openSheet(next.number)}
            </button>
          )}
          {verdict.passed && !next && level.kind === 'project' && (
            <div className="laudo__end">
              <Hero width={210} />
              <p>{t.report.end}</p>
            </div>
          )}
          <button type="button" className={`btn pressable ${verdict.passed ? 'btn--quiet' : 'btn--main'}`} onClick={backToDrawing}>
            {t.bench.back}
          </button>
          <button type="button" className="btn btn--quiet pressable" onClick={replay}>
            {t.bench.again}
          </button>
        </div>
      )}
    </Wrap>
  )
}
