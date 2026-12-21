import { useEffect, useLayoutEffect, useRef } from 'react'
import { ADVANCED, CASES, CASE_IDS, LEVELS, SHEETS, TIERS, trackOf } from '../game/levels.ts'
import type { GameLevel } from '../game/levels.ts'
import { useT } from '../i18n/index.ts'
import { advancedOpen, game, isUnlocked, levelOf, openSheet, relock, unlockEverything } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { indexOpen, welcomeOpen } from '../state/ui.ts'
import { LangSwitch } from './LangSwitch.tsx'
import { Drafter, SolutionsButton } from './Online.tsx'
import { Social } from './Social.tsx'
import { Support } from './Support.tsx'
import { Icon } from './Symbol.tsx'
import { Medal } from './Medal.tsx'
import { medalOf } from '../game/medals.ts'
import { rankMedal } from '../game/rank.ts'
import { loadProfile, online } from '../online/online.ts'
import { Hero } from './art.tsx'

const two = (n: number) => String(n).padStart(2, '0')

/**
 * Quando o nome fica sozinho numa linha, em cima da chave de idioma e dos ícones (tablet),
 * a letra cresce ou encolhe até ele fechar na mesma largura da fileira de baixo. Nos outros
 * arranjos (o nome ao lado da fileira) ele fica no tamanho do CSS. A fileira muda de largura
 * quando o botão Instalar aparece ou some, então o ajuste acompanha.
 */
/** A letra de balão do nome, a mesma do CSS (.block__brand). */
const BRAND_FONT = "'Bagel Fat One'"

function useBrandFit() {
  const brand = useRef<HTMLParagraphElement | null>(null)
  useLayoutEffect(() => {
    const el = brand.current
    const top = el?.parentElement
    if (!el || !top) return
    const fit = () => {
      el.style.fontSize = ''
      const lang = top.querySelector<HTMLElement>('.lang')
      const social = top.querySelector<HTMLElement>('.social')
      const words = [...el.children] as HTMLElement[]
      if (!lang || !social || words.length === 0) return
      // Medidas de layout (offset), e não da tela: o nome entra com uma animação de escala,
      // e no meio dela a tela mostraria ele menor do que é.
      if (el.offsetTop + el.offsetHeight > lang.offsetTop + 1) return
      // A largura natural da fileira (chave, vão, ícones), e não de ponta a ponta: com o
      // carimbo mais largo, sobra espaço entre as duas, e o nome cresceria junto.
      const gap = parseFloat(getComputedStyle(top).columnGap) || 0
      const target = lang.offsetWidth + gap + social.offsetWidth
      const last = words[words.length - 1]
      const width = last.offsetLeft + last.offsetWidth - words[0].offsetLeft
      if (target <= 0 || width <= 0) return
      el.style.fontSize = `${(parseFloat(getComputedStyle(el).fontSize) * target) / width}px`
    }
    // A fileira muda de largura quando o Instalar aparece, e o carimbo quando a tela muda.
    // O ajuste dá sempre o mesmo resultado, então não vira laço com o observador.
    const watch = new ResizeObserver(fit)
    watch.observe(top)
    const social = top.querySelector('.social')
    if (social) watch.observe(social)
    // Medir com a fonte reserva dá a largura errada, e a chegada da fonte não muda o
    // tamanho de nada que o observador veja: mede de novo quando ela estiver carregada.
    let alive = true
    fit()
    void document.fonts?.load(`${getComputedStyle(el).fontSize} ${BRAND_FONT}`).then(() => alive && fit())
    return () => {
      alive = false
      watch.disconnect()
    }
  }, [])
  return brand
}

/**
 * O carimbo no canto da folha, como em toda prancha de projeto: de quem é, qual
 * folha é esta e como ir pras outras.
 */
export function TitleBlock() {
  const level = useStore(game, levelOf)
  const progress = useStore(game, (s) => s.progress)
  const unlockAll = useStore(game, (s) => s.unlockAll)
  const state = { ...game.get(), progress, unlockAll }
  const t = useT()
  const brand = useBrandFit()

  // As setas e os números andam dentro da trilha: as pranchas do projeto, ou as etapas da entrevista.
  const track = trackOf(level)
  const approved = track.filter((l) => progress[l.id]?.passed).length
  const previous = track[level.number - 2]
  const next = track[level.number]
  const canNext = next !== undefined && isUnlocked(state, next)
  const interview = level.kind === 'case' ? level.case : null

  return (
    <footer className="block" aria-label={t.block.region}>
      <div className="block__top">
        <p ref={brand} className="block__brand">
          <span>Drawn</span> <span>to</span> <span>Scale</span>
        </p>
        <div className="block__side">
          <LangSwitch />
          <Social />
        </div>
      </div>
      <dl className="block__fields">
        <div className="block__wide">
          <dt>{interview ? t.block.interview : level.kind === 'advanced' ? t.index.advanced : t.block.project}</dt>
          <dd>{interview ? t.cases[interview].title : level.kind === 'advanced' ? t.levels[level.id].title : t.block.projectName}</dd>
        </div>
        <div>
          <dt>{interview ? t.block.stage : t.block.sheet}</dt>
          <dd className="num">{t.block.of(two(level.number), two(track.length))}</dd>
        </div>
        <div>
          <dt>{t.block.approved}</dt>
          <dd className="num">{t.block.of(String(approved), String(track.length))}</dd>
        </div>
      </dl>
      <Drafter />
      <nav className="block__nav" aria-label={t.block.nav}>
        <button
          type="button"
          className="tool pressable"
          disabled={!previous}
          onClick={() => previous && openSheet(previous.id)}
          title={t.block.previous}
        >
          <Icon name="left" />
          <span className="sr-only">{t.block.previous}</span>
        </button>
        <button type="button" className="tool tool--text pressable" onClick={() => indexOpen.set(true)} title={t.block.allHint}>
          <Icon name="list" size={16} />
          {t.block.all}
        </button>
        <SolutionsButton />
        <button
          type="button"
          className="tool pressable"
          disabled={!canNext}
          onClick={() => next && openSheet(next.id)}
          title={next && !canNext ? t.block.nextLocked : t.block.next}
        >
          <Icon name="right" />
          <span className="sr-only">{t.block.next}</span>
        </button>
      </nav>
    </footer>
  )
}

/** A lista de todas as pranchas do projeto. */
export function SheetIndex() {
  const open = useStore(indexOpen, (v) => v)
  const currentId = useStore(game, (s) => s.levelId)
  const progress = useStore(game, (s) => s.progress)
  const unlockAll = useStore(game, (s) => s.unlockAll)
  const dialog = useRef<HTMLDialogElement>(null)
  const state = { ...game.get(), progress, unlockAll }
  const t = useT()

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  // Com o índice aberto, quem entrou vê as medalhas do modo avançado em dia.
  const player = useStore(online, (s) => s.player)
  const profile = useStore(online, (s) => s.profile)
  useEffect(() => {
    if (open && player) void loadProfile()
  }, [open, player])

  const anyLocked = SHEETS.some((l) => !isUnlocked(state, l))

  /** Uma folha na lista: número, título, pedido e se está aprovada, aberta ou trancada. */
  const item = (l: GameLevel) => {
    const unlocked = isUnlocked(state, l)
    const done = progress[l.id]
    // No modo avançado a medalha sai da posição entre as soluções enviadas: vem do perfil de quem entrou.
    const ranked = profile?.find((e) => e.levelId === l.id && !e.stale && e.position !== null && e.total !== null)
    const medal = ranked ? rankMedal(ranked.position!, ranked.total!) : done?.bestCost != null ? medalOf(l.id, done.bestCost, done.bestSuccess ?? 1) : null
    return (
      <li key={l.id}>
        <button
          type="button"
          className="index__item pressable"
          disabled={!unlocked}
          aria-current={l.id === currentId ? 'page' : undefined}
          onClick={() => {
            openSheet(l.id)
            indexOpen.set(false)
          }}
        >
          <span className="index__no num">{two(l.number)}</span>
          <span className="index__text">
            <strong>{t.levels[l.id].title}</strong>
            <span>{t.levels[l.id].ask}</span>
          </span>
          <span className={`index__state${done?.passed ? ' is-pass' : ''}`}>
            {!unlocked ? (
              <>
                <Icon name="lock" size={14} />
                {/* A primeira do modo avançado não depende da anterior: o que falta está dito no título da seção. */}
                {l.kind === 'advanced' && l.number === 1 ? <span className="sr-only">{t.index.advancedLocked}</span> : t.index.lockedUntil(two(l.number - 1))}
              </>
            ) : done?.passed ? (
              <>
                {medal ? (
                  <span className="index__medal" title={t.medals.name[medal]}>
                    <Medal medal={medal} size={24} />
                    <span className="sr-only">{t.medals.name[medal]}</span>
                  </span>
                ) : (
                  <Icon name="check" size={14} />
                )}
                {t.index.approved(done.bestPoints != null ? t.score.value(done.bestPoints) : done.bestCost != null ? t.format.money(done.bestCost) : null)}
              </>
            ) : (
              t.index.pending
            )}
          </span>
        </button>
      </li>
    )
  }


  return (
    <dialog
      ref={dialog}
      className="index"
      aria-labelledby="index-title"
      onClose={() => indexOpen.set(false)}
      onClick={(e) => {
        // Clicar fora da folha (no fundo escurecido) fecha.
        if (e.target === e.currentTarget) indexOpen.set(false)
      }}
    >
      <div className="index__sheet">
        <header className="index__head">
          <div>
            <h2 id="index-title">{t.index.title}</h2>
            <p>{t.index.lead}</p>
          </div>
          {/* A ilustração cede lugar quando falta largura (ver .index__art no CSS). */}
          {open && (
            <div className="index__art">
              <Hero width={176} />
            </div>
          )}
          <button type="button" className="tool pressable index__close" onClick={() => indexOpen.set(false)}>
            <Icon name="close" />
            <span className="sr-only">{t.index.close}</span>
          </button>
        </header>
        {/* As pranchas agrupadas por nível, do tutorial ao sênior. */}
        <div className="index__tiers">
          {TIERS.map((tier) => (
            <section key={tier} className="index__tier" aria-labelledby={`tier-${tier}`}>
              <h3 id={`tier-${tier}`}>{t.tiers[tier].name}</h3>
              <p>{t.tiers[tier].about}</p>
              <ol className="index__list">
                {LEVELS.filter((l) => l.tier === tier).map(item)}
              </ol>
            </section>
          ))}
        </div>
        <section className="index__tier index__interviews" aria-labelledby="tier-interviews">
          <h3 id="tier-interviews">{t.index.interviews}</h3>
          <p>{t.index.interviewsAbout}</p>
          {CASE_IDS.map((id) => (
            <div key={id} className="index__case">
              <h4>{t.cases[id].title}</h4>
              <ol className="index__list">{CASES[id].map(item)}</ol>
            </div>
          ))}
        </section>
        <section className="index__tier index__advanced" aria-labelledby="tier-advanced">
          <h3 id="tier-advanced">{t.index.advanced}</h3>
          <p>
            {t.index.advancedAbout}
            {!advancedOpen(state) && ` ${t.index.advancedLocked}`}
          </p>
          <ol className="index__list">{ADVANCED.map(item)}</ol>
        </section>
        <p className="index__foot index__about">
          <button
            type="button"
            className="link"
            onClick={() => {
              indexOpen.set(false)
              welcomeOpen.set(true)
            }}
          >
            {t.welcome.again}
          </button>
        </p>
        <Support />
        {state.unlockAll ? (
          <p className="index__foot">
            {t.index.allOpen}{' '}
            <button type="button" className="link" onClick={relock}>
              {t.index.relock}
            </button>
          </p>
        ) : (
          anyLocked && (
            <p className="index__foot">
              {t.index.know}{' '}
              <button type="button" className="link" onClick={unlockEverything}>
                {t.index.unlock}
              </button>
            </p>
          )
        )}
      </div>
    </dialog>
  )
}
