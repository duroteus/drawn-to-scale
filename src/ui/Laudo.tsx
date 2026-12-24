import { useMemo } from 'react'
import { grouped, overBudgetOnly, tooOld, tooSlow, unhelpful } from '../engine/evaluate.ts'
import { locale, useT, wordsOf } from '../i18n/index.ts'
import { resultPath } from '../share/result.ts'
import { Support } from './Support.tsx'
import { GalleryLine, RankLine } from './Online.tsx'
import { closeVerdict } from '../state/verdict.ts'
import { backToDrawing, furthestOpen, game, isUnlocked, levelOf, nextLevel, openRevision, openSheet, shownRun, shownVerdict, watchCase } from '../state/game.ts'
import { screenSize } from '../state/narrow.ts'
import { useStore } from '../state/store.ts'
import { Hero } from './art.tsx'
import { CauseTip } from './CauseTip.tsx'
import { Hint } from './Hint.tsx'
import { Medal } from './Medal.tsx'
import { Icon } from './Symbol.tsx'
import { LEVELS } from '../game/levels.ts'
import { SITE } from '../links.ts'
import { compareApproved, goldOf, medalOf } from '../game/medals.ts'
import type { LevelId } from '../game/levels.ts'
import { successOf } from '../game/score.ts'
import { ShareButton } from './Share.tsx'
import { pointsOf } from '../game/points.ts'

function watch(index: number | null) {
  watchCase(index)
  // Depois de abrir o laudo nas notas do celular, traz a reprodução pra vista.
  if (screenSize.get() !== 'wide') {
    requestAnimationFrame(() => document.querySelector('.board')?.scrollIntoView({ block: 'start' }))
  }
}

/**
 * A prancha em que qualquer servidor pode cair: um ensaio pra cada um, e como o projeto se
 * saiu. Cada linha abre o ensaio daquela peça.
 */
function Cases() {
  const cases = useStore(game, (s) => s.result?.cases)
  const design = useStore(game, (s) => s.resultDesign)
  const watching = useStore(game, (s) => s.watching)
  const level = useStore(game, levelOf)
  const t = useT()
  // Com uma peça só, o ensaio dela é o que já está na tela.
  if (!cases || !design || cases.all.length < 2) return null
  const shown = watching ?? cases.worst
  const fault = level.events.some((e) => e.type === 'fault')

  return (
    <div className="cases">
      <p>
        {t.report.cases(fault)}
        {' '}{t.report.pick}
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
              <button type="button" className="cases__row pressable" aria-pressed={i === shown} onClick={() => watch(i)} title={t.report.watch}>
                {row}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** O desfecho é sempre o oficial, mesmo ao rever a queda de outro servidor. */
export function ReportActions() {
  const t = useT()
  const passed = useStore(game, (s) => s.result?.verdict.passed)
  const watching = useStore(game, (s) => s.watching)
  const practice = useStore(game, (s) => !!s.practiceReturn)
  const next = useStore(game, nextLevel)
  // Quem chegou por um link pode aprovar uma prancha e a seguinte ainda estar trancada.
  const locked = useStore(game, (s) => next !== undefined && !isUnlocked(s, next))
  // Quem chegou por um link e aprovou com a seguinte trancada volta pra ordem dele.
  const onward =
    passed && locked && !practice ? (
      <button type="button" className="btn btn--main pressable laudo__next" onClick={() => openSheet(furthestOpen(game.get(), LEVELS[0]).id)}>
        {t.report.openSheet(furthestOpen(game.get(), LEVELS[0]).number)}
      </button>
    ) : passed && next && !locked && (!practice || next.id === 'maquina-maior') ? (
      <button type="button" className="btn btn--main pressable laudo__next" onClick={() => openSheet(next.id)}>
        {next.kind === 'case' ? t.report.nextStage(next.number) : t.report.openSheet(next.number)}
      </button>
    ) : null

  return (
    <div className="laudo__actions">
      <button type="button" className="btn btn--quiet pressable" onClick={() => watch(watching)}>
        {t.bench.again}
      </button>
      <button type="button" className={`btn pressable ${onward ? 'btn--quiet' : 'btn--main'}`} onClick={() => {
        closeVerdict()
        backToDrawing()
      }}>
        {t.bench.back}
      </button>
      {onward}
    </div>
  )
}

/** O diagnóstico e o resultado ficam juntos na janela. Só o rodapé é fixo. */
export function Laudo() {
  const result = useStore(game, (s) => s.result)
  // A lista das causas é a do ensaio que está na tela. O desfecho é sempre o do oficial.
  const run = useStore(game, shownRun)
  const shown = useStore(game, shownVerdict)
  const design = useStore(game, (s) => s.resultDesign)
  const level = useStore(game, levelOf)
  const practice = useStore(game, (s) => !!s.practiceReturn)
  const next = useStore(game, nextLevel)
  const progress = useStore(game, (s) => s.progress[s.levelId])
  const attempts = useStore(game, (s) => s.revisions[s.levelId]?.length ?? 0)
  const revision = useStore(game, (s) => s.revisions[s.levelId]?.at(-1)?.n ?? 0)
  const code = useStore(locale, (current) => current)
  const t = useT()
  // Peça que custa e não ajudou. Conferir a réplica refaz o ensaio sem ela: uma vez por resultado.
  const useless = useMemo(
    () => (result && design && run && shown ? unhelpful({ ...run, verdict: shown, ...(result.cases ? { cases: result.cases } : {}) }, design, level) : []),
    [result, design, run, shown, level],
  )
  if (!result || !design || !run || !shown) return null

  const { verdict } = result
  // Causas iguais em peças iguais ocupam uma linha só: sobra lugar pras que são diferentes.
  const causes = grouped(shown.causes, design).slice(0, 4)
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
  // A que não recebeu nada (solta ou sobrando) vai numa linha só; as outras, uma linha cada,
  // dizendo o que deixaram de fazer.
  const idle = useless.flatMap((u) => (u.why === 'idle' ? [design.nodes[u.node]] : []))
  const unneeded = useless.flatMap((u) => (u.why === 'idle' ? [] : [u]))

  // Aprovou: a frase pronta pra mostrar o resultado, com o link do resultado. Fica no próprio
  // quadro da medalha (ou da nota, no avançado), que é o que se compartilha. O link leva os
  // números e o idioma, nunca o desenho: o cartão dele mostra a imagem do resultado, e quem
  // abre cai na prancha do zero.
  const shared = resultPath({ level, locale: code, cost: verdict.cost, success: successOf(result), revision: Math.max(1, revision), points: points ? points.total : null })
  const share = verdict.passed && !practice && (
    <ShareButton
      url={SITE + shared}
      text={t.share.result({
        sheet: t.levels[level.id].title,
        medal,
        success: t.format.rate(successOf(result)),
        cost: t.format.money(verdict.cost),
        points: points ? t.format.number(points.total) : null,
      })}
    />
  )

  // A melhor aprovação da prancha. Quando não é este ensaio, o laudo diz qual foi e abre o desenho dela.
  let bestLine = null
  if (!practice && progress?.passed && progress.bestCost != null) {
    const seeBest = progress.best && (
      <button
        type="button"
        className="link pressable"
        onClick={() => {
          closeVerdict()
          openRevision('best')
        }}
      >
        {t.report.seeBest}
      </button>
    )
    const rev = progress.bestRev ?? null
    if (level.kind === 'advanced') {
      if (progress.bestPoints != null) {
        const isBest = verdict.passed && !!points && points.total >= progress.bestPoints
        if (!isBest) bestLine = <p className="best-line">{t.report.bestScore(t.format.number(progress.bestPoints), rev)} {seeBest}</p>
        // Na primeira aprovação a frase não diz nada: só aparece quando há com o que comparar.
        else if (attempts > 1) bestLine = <p className="best-line">{t.report.isBestScore}</p>
      }
    } else {
      const mine = { cost: progress.bestCost, success: progress.bestSuccess ?? 1 }
      const isBest = verdict.passed && compareApproved(level.id as LevelId, { cost: verdict.cost, success: successOf(result) }, mine) <= 0
      if (!isBest) bestLine = <p className="best-line">{t.report.bestResult(medalOf(level.id, mine.cost, mine.success), t.format.money(mine.cost), rev)} {seeBest}</p>
    }
  }

  const end = verdict.passed && !next && level.kind === 'project' && (
    <div className="laudo__end">
      <Hero width={210} />
      <p>{t.report.end}</p>
    </div>
  )

  return (
    <>
      <section className="laudo" aria-labelledby="verdict-what">
        <h2 id="verdict-what">{t.report.title}</h2>
        <Cases />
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
        {(causes.length > 0 || useless.length > 0) && (
          <ul className={`laudo__causes pencil${shown.passed ? ' is-tolerated' : ''}`}>
            {/* Cada linha tem uma dica: passando o cursor, ela explica por que aquilo acontece e o que evitaria. */}
            {causes.map(({ cause, members }, i) => (
              <Hint key={i} tag="li" tip={<CauseTip causes={[cause]} design={design} />}>
                {t.cause(cause, design, wordsOf(t, level).requests)}
                {members.length > 1 && ` ${t.same(members.slice(1).map((c) => ({ piece: design.nodes[c.node], count: c.count })))}`}
              </Hint>
            ))}
            {idle.length > 0 && <li>{t.idle(idle)}</li>}
            {unneeded.map((u) => (
              <li key={u.node}>{t.unhelpful(u, design)}</li>
            ))}
          </ul>
        )}
      </section>
      <div className="laudo laudo--outcome">
        {verdict.passed && medal && gold && (
          <div className="medal-line">
            <Medal medal={medal} size={40} />
            <p>
              <strong>{t.medals.name[medal]}</strong>
              <span>{t.medals.note(medal, t.medals.goal(gold.success === undefined ? null : t.format.rate(gold.success), t.format.money(gold.cost)))}</span>
            </p>
            {share}
          </div>
        )}

        {points && (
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
            {share}
          </div>
        )}
        {bestLine}
        {/* A medalha do modo avançado sai da posição entre as soluções enviadas (só pra quem entrou). */}
        {points && <RankLine levelId={level.id} />}

        {verdict.passed && (
          <div className="lesson">
            <h3>{t.levels[level.id].lesson.title}</h3>
            <p>{t.levels[level.id].lesson.body}</p>
            {/* Passou só crescendo a máquina: a lição fala de balanceador, então diz o que faltou. */}
            {t.levels[level.id].lesson.vertical && !design.nodes.some((n) => n.kind === 'lb') && <p>{t.levels[level.id].lesson.vertical}</p>}
          </div>
        )}

        {verdict.passed && level.kind === 'project' && next?.kind === 'project' && next.tier !== level.tier && (
          <p className="laudo__promo">{t.report.promoted(level.tier, next.tier)}</p>
        )}
        {verdict.passed && level.kind === 'case' && !next && <p className="laudo__promo">{t.report.caseDone}</p>}

        {verdict.passed && !practice && <GalleryLine levelId={level.id} />}
        {/* No fim do jogo (última prancha ou entrevista concluída), o convite pra apoiar. */}
        {verdict.passed && !next && <Support />}
        {end}
      </div>
    </>
  )
}
