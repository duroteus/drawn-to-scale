import { overBudgetOnly, tooOld, tooSlow } from '../engine/evaluate.ts'
import { useT, wordsOf } from '../i18n/index.ts'
import { Support } from './Support.tsx'
import { GalleryLine, RankLine } from './Online.tsx'
import { replay } from '../state/clock.ts'
import { backToDrawing, furthestOpen, game, isUnlocked, levelOf, nextLevel, openSheet, shownRun, shownVerdict, watchCase } from '../state/game.ts'
import { screenSize } from '../state/narrow.ts'
import { useStore } from '../state/store.ts'
import { Hero } from './art.tsx'
import { CauseTip } from './CauseTip.tsx'
import { Hint } from './Hint.tsx'
import { Medal } from './Medal.tsx'
import { Icon } from './Symbol.tsx'
import { LEVELS } from '../game/levels.ts'
import { pathOf } from '../game/paths.ts'
import { SITE } from '../links.ts'
import { goldOf, medalOf } from '../game/medals.ts'
import { successOf } from '../game/score.ts'
import { ShareButton } from './Share.tsx'
import { pointsOf } from '../game/points.ts'

/**
 * A prancha em que qualquer servidor pode cair: um ensaio pra cada um, e como o projeto se
 * saiu. Com o ensaio na tela, cada linha abre o dela. De volta ao desenho, vira só a lista.
 */
function Cases({ live }: { live: boolean }) {
  const cases = useStore(game, (s) => s.result?.cases)
  const design = useStore(game, (s) => s.resultDesign)
  const watching = useStore(game, (s) => s.watching)
  const level = useStore(game, levelOf)
  const t = useT()
  // Com uma peça só, o ensaio dela é o que já está na tela.
  if (!cases || !design || cases.all.length < 2) return null
  const shown = watching ?? cases.worst
  const fault = level.events.some((e) => e.type === 'fault')

  function watch(i: number) {
    watchCase(i)
    // Numa coluna só, a folha fica embaixo do laudo: sem isto, o ensaio tocava fora da vista.
    if (screenSize.get() !== 'wide') document.querySelector('.board')?.scrollIntoView({ block: 'start' })
  }

  return (
    <div className="cases">
      <p>
        {t.report.cases(fault)}
        {live && ` ${t.report.pick}`}
      </p>
      <ul>
        {cases.all.map(({ node, verdict }, i) => {
          const numbers = verdict.checks.filter((c) => c.req.type !== 'budget')
          const row = (
            <>
              <Icon name={verdict.passed ? 'check' : 'cross'} size={14} />
              <strong>{t.pieceName(design.nodes[node])}</strong>
              <span className="sr-only">{t.report.caseResult(verdict.passed)}</span>
              {i === cases.worst && <em>{t.report.worst}</em>}
              {numbers.map((c) => (
                <span key={c.req.type} className={`cases__value num${c.pass ? '' : ' is-bad'}`}>
                  {t.requirement.value(c.req.type, c.value)}
                </span>
              ))}
            </>
          )
          return (
            <li key={node} className={verdict.passed ? 'is-pass' : 'is-fail'}>
              {live ? (
                <button type="button" className="cases__row pressable" aria-pressed={i === shown} onClick={() => watch(i)} title={t.report.watch}>
                  {row}
                </button>
              ) : (
                <span className="cases__row">{row}</span>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/**
 * O laudo do ensaio: onde os pedidos se perderam ou demoraram e, se passou, o que a prancha ensinou.
 * `compact` é a versão que fica na coluna enquanto o jogador volta a desenhar.
 *
 * No fim do ensaio ele vem em duas partes, com o diário no meio: primeiro o que
 * aconteceu (`summary`), depois o diário, que é o detalhe disso, e por último o desfecho
 * (`outcome`): medalha, lição e os botões do que fazer agora, que fecham a leitura.
 *
 * Na janela que abre quando o ensaio termina (`Verdict`), o desfecho vem separado: o que
 * se ganhou (`result`) rola junto com o resto, e os botões (`actions`) ficam no rodapé,
 * sempre à vista.
 */
export function Laudo({ compact = false, part, windowed = false }: { compact?: boolean; part?: 'summary' | 'outcome' | 'result' | 'actions'; windowed?: boolean }) {
  const result = useStore(game, (s) => s.result)
  // A lista das causas é a do ensaio que está na tela. O desfecho é sempre o do oficial.
  const run = useStore(game, shownRun)
  const shown = useStore(game, shownVerdict)
  const design = useStore(game, (s) => s.resultDesign)
  const level = useStore(game, levelOf)
  const practice = useStore(game, (s) => !!s.practiceReturn)
  const next = useStore(game, nextLevel)
  // Quem chegou por um link pode aprovar uma prancha e a seguinte ainda estar trancada.
  const locked = useStore(game, (s) => next !== undefined && !isUnlocked(s, next))
  const t = useT()
  if (!result || !design || !run || !shown) return null

  const { verdict } = result
  const causes = shown.causes.slice(0, 4)
  const lost = shown.total - shown.ok
  const over = overBudgetOnly(shown)
  const slow = tooSlow(shown)
  const old = tooOld(shown)
  // Fora o que se perdeu: as respostas demoraram demais, ou saíram de cópia vencida demais.
  const besides = `${slow ? ` ${t.report.slow(slow)}` : ''}${old ? ` ${t.report.old(slow ? 'failed' : old)}` : ''}`
  // No modo avançado ainda não há medalha por custo: ela vai sair das soluções enviadas.
  const medal = medalOf(level.id, verdict.cost, successOf(result))
  const gold = goldOf(level.id)
  const points = level.kind === 'advanced' ? pointsOf(level, verdict) : null
  // Peça que não recebeu nada está solta ou sobrando: custa e não ajuda.
  const idle = design.nodes.filter((n, i) => n.kind !== 'client' && run.stats[i].received === 0)

  const summary = part === undefined || part === 'summary'
  // O desfecho tem duas metades: o que se ganhou e os botões. Na coluna vêm juntas.
  const outcome = !compact && (part === undefined || part === 'outcome' || part === 'result')
  const actions = !compact && (part === undefined || part === 'outcome' || part === 'actions')
  // Na janela, a coluna (por trás) mostra o mesmo laudo: cada título com o seu id.
  const titleId = windowed ? 'verdict-what' : 'laudo-title'

  /** Fim do jogo: o desenho e a frase de despedida. Na janela, sobe pro corpo e sai do rodapé. */
  const end = verdict.passed && !next && level.kind === 'project' && (
    <div className="laudo__end">
      <Hero width={210} />
      <p>{t.report.end}</p>
    </div>
  )
  // Quem chegou por um link e aprovou com a seguinte trancada volta pra ordem dele.
  const onward =
    verdict.passed && locked && !practice ? (
      <button type="button" className="btn btn--main pressable laudo__next" onClick={() => openSheet(furthestOpen(game.get(), LEVELS[0]).id)}>
        {t.report.openSheet(furthestOpen(game.get(), LEVELS[0]).number)}
      </button>
    ) : verdict.passed && next && !locked && (!practice || next.id === 'maquina-maior') ? (
      <button type="button" className="btn btn--main pressable laudo__next" onClick={() => openSheet(next.id)}>
        {next.kind === 'case' ? t.report.nextStage(next.number) : t.report.openSheet(next.number)}
      </button>
    ) : null
  // Voltar ao desenho é o passo principal quando reprovou. Na janela, também quando não há pra onde seguir.
  const mainBack = !verdict.passed || (part === 'actions' && !onward)
  const back = (
    <button type="button" className={`btn pressable ${mainBack ? 'btn--main' : 'btn--quiet'}`} onClick={backToDrawing}>
      {t.bench.back}
    </button>
  )
  const again = (
    <button type="button" className="btn btn--quiet pressable" onClick={replay}>
      {t.bench.again}
    </button>
  )

  const Wrap = summary ? 'section' : 'div'
  const kind = summary ? 'laudo' : part === 'actions' ? 'laudo laudo--actions' : 'laudo laudo--outcome'
  return (
    <Wrap className={kind} aria-labelledby={summary ? titleId : undefined}>
      {summary && (
        <>
      <h2 id={titleId}>{compact ? t.report.last : t.report.title}</h2>
      <Cases live={!compact} />
      {causes.length === 0 || slow === 'none' || old === 'none' ? (
        <>
          <p>
            {t.report.allServed(shown.total)}
            {besides}
          </p>
          {over && <p>{t.report.overBudget(t.format.money(over.cost), t.format.money(over.max))}</p>}
        </>
      ) : (
        <p>
          {lost > 0 ? t.report.lost(lost, shown.total) : t.report.unfinished}
          {/* Aprovado com perdas: elas cabem no que a prancha pede, e o laudo diz isso logo. */}
          {shown.passed && ` ${result.cases ? t.report.toleratedCase : t.report.tolerated}`}
          {besides}
        </p>
      )}
      {(causes.length > 0 || idle.length > 0) && (
        <ul className={`laudo__causes pencil${shown.passed ? ' is-tolerated' : ''}`}>
          {/* Cada linha tem uma dica: passando o cursor, ela explica por que aquilo acontece e o que evitaria. */}
          {causes.map((c, i) => (
            <Hint key={i} tag="li" tip={<CauseTip causes={[c]} design={design} />}>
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

      {/* Aprovou: a frase pronta pra mostrar o resultado, com o link da prancha. */}
      {outcome && verdict.passed && !practice && (
        <div className="share-line">
          <ShareButton
            url={SITE + pathOf(level)}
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

      {part === 'result' && end}

      {actions && (
        <div className="laudo__actions">
          {part === 'actions' ? (
            // No rodapé da janela, o passo principal fica por último: à direita, onde o olho termina.
            <>
              {again}
              {back}
              {onward}
            </>
          ) : (
            <>
              {onward}
              {end}
              {back}
              {again}
            </>
          )}
        </div>
      )}
    </Wrap>
  )
}
