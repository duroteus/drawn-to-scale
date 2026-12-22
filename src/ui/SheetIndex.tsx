import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ADVANCED, CASES, CASE_IDS, LEVELS, SHEETS, trackOf } from '../game/levels.ts'
import type { GameLevel } from '../game/levels.ts'
import { medalOf } from '../game/medals.ts'
import { rankMedal } from '../game/rank.ts'
import { useT } from '../i18n/index.ts'
import { loadProfile, online } from '../online/online.ts'
import type { ProfileEntry } from '../online/online.ts'
import { advancedOpen, game, isUnlocked, levelOf, openSheet, relock, unlockEverything } from '../state/game.ts'
import type { Progress } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { beginTutorial } from '../state/tutorial.ts'
import { indexOpen, welcomeOpen } from '../state/ui.ts'
import { Hero, Model } from './art.tsx'
import { Medal } from './Medal.tsx'
import { SupportOption } from './Support.tsx'
import { Icon } from './Symbol.tsx'
import { catalog, FILTERS, interviewPage, PAGE_SIZE, searchSheets, sheetContext, suggestedGroup } from './sheetCatalog.ts'
import type { Filter, SheetGroup } from './sheetCatalog.ts'

const tracks = ['project', 'case', 'advanced'] as const
const stages = CASE_IDS.flatMap((id) => CASES[id])
const close = () => indexOpen.set(false)

function Approval({ level, done, profile }: { level: GameLevel; done: Progress; profile?: ProfileEntry[] | null }) {
  const t = useT()
  // A medalha do avançado vem da classificação entre as soluções enviadas.
  const rank = profile?.find((e) => e.levelId === level.id && !e.stale)
  const medal = rank?.position != null && rank.total != null
    ? rankMedal(rank.position, rank.total)
    : done.bestCost != null ? medalOf(level.id, done.bestCost, done.bestSuccess ?? 1) : null
  return (
    <span className="binder__approval" title={medal ? t.medals.name[medal] : t.index.approved}>
      <span className="sr-only">{t.index.approved} {medal && t.medals.name[medal]}</span>
      {medal ? <Medal medal={medal} size={23} /> : <Icon name="check" size={16} />}
      {done.bestPoints != null ? t.score.value(done.bestPoints) : done.bestCost != null && t.format.money(done.bestCost)}
    </span>
  )
}

function InterviewNav({ groups, filter, start, total, change }: {
  groups: SheetGroup[]
  filter: Filter
  start: number
  total: number
  change: (filter: Filter, page: number) => void
}) {
  const t = useT()
  const end = Math.min(start + PAGE_SIZE, total)
  return (
    <div className="binder__filters">
      <select aria-label={t.index.filter} value={filter} onChange={(e) => change(e.target.value as Filter, 0)}>
        {FILTERS.map((key) => {
          const count = key === 'all' ? groups.length : groups.filter((g) => g.status === key).length
          return <option key={key} value={key} disabled={!count}>{t.index.filters[key]} ({count})</option>
        })}
      </select>
      <span role="status">{t.block.of(`${start + 1}–${end}`, String(total))}</span>
      <button type="button" className="tool pressable" disabled={!start} aria-label={t.index.previous}
        onClick={() => change(filter, start / PAGE_SIZE - 1)}>
        <Icon name="left" />
      </button>
      <button type="button" className="tool pressable" disabled={end >= total} aria-label={t.index.next}
        onClick={() => change(filter, start / PAGE_SIZE + 1)}>
        <Icon name="right" />
      </button>
    </div>
  )
}

export function SheetIndex() {
  const open = useStore(indexOpen, (v) => v)
  const level = useStore(game, levelOf)
  // A cada abertura (ou se voltar à ordem mudar a prancha), o índice parte da folha atual.
  return open ? <Binder key={level.id} current={level} /> : null
}

function Binder({ current }: { current: GameLevel }) {
  const t = useT()
  const progress = useStore(game, (s) => s.progress)
  const unlockAll = useStore(game, (s) => s.unlockAll)
  const player = useStore(online, (s) => s.player)
  const profile = useStore(online, (s) => s.profile)
  const state = { ...game.get(), progress, unlockAll }
  const { project, interviews } = useMemo(() => catalog(t, progress), [t, progress])
  const [tab, setTab] = useState(current.kind)
  const [expanded, setExpanded] = useState(() => ({
    project: current.kind === 'project' ? current.tier : suggestedGroup(project).id,
    case: current.kind === 'case' ? current.case : suggestedGroup(interviews).id,
  }))
  const [selectedFilter, setFilter] = useState<Filter>('all')
  // Uma sincronização da conta pode esvaziar o filtro enquanto o índice está aberto.
  const filter = interviews.some((g) => g.status === selectedFilter) ? selectedFilter : 'all'
  const [page, setPage] = useState(() => Math.floor(interviews.findIndex((g) => g.id === expanded.case) / PAGE_SIZE))
  const cases = interviewPage(interviews, filter, page)
  const [locked, setLocked] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const [query, setQuery] = useState<string | null>(null)
  const searching = query !== null
  const dialog = useRef<HTMLDialogElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const magnify = useRef<HTMLButtonElement>(null)
  const options = useRef<HTMLButtonElement>(null)
  const advanced = advancedOpen(state)
  const approved = (levels: GameLevel[]) => levels.filter((l) => progress[l.id]?.passed).length
  const gate = t.index.advancedLocked(LEVELS.length, LEVELS.length - approved(LEVELS))
  const paged = interviews.length > PAGE_SIZE
  const track = tab === 'project' ? LEVELS : tab === 'advanced' ? ADVANCED : stages
  const summary = searching ? t.index.scope : tab === 'advanced' && !advanced
    ? t.index.challenges(track.length) : t.index.progress(approved(track), track.length, tab === 'case')

  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus({ preventScroll: true })
    return () => el.close()
  }, [])

  useEffect(() => {
    if (player) void loadProfile()
  }, [player])

  useLayoutEffect(() => {
    const list = body.current!
    list.scrollTop = 0
    if (searching) search.current?.focus()
    else list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [tab, searching, page, filter])

  useLayoutEffect(() => {
    if (locked) body.current?.querySelector('.binder__reason')?.scrollIntoView({ block: 'nearest' })
  }, [locked])

  function cancelSearch() {
    setQuery(null)
    setLocked(null)
    magnify.current?.focus()
  }

  function switchTab(next: GameLevel['kind']) {
    setTab(next)
    setLocked(null)
  }

  function navigate(e: KeyboardEvent<HTMLDivElement>) {
    const i = tracks.indexOf(tab)
    const last = tracks.length - 1
    const next = { ArrowLeft: i ? i - 1 : last, ArrowRight: i === last ? 0 : i + 1, Home: 0, End: last }[e.key]
    if (next === undefined) return
    e.preventDefault()
    switchTab(tracks[next])
    e.currentTarget.querySelectorAll('button')[next].focus()
  }

  function item(level: GameLevel) {
    const { id, number } = level
    const here = current.id === id
    const done = progress[id]
    const unlocked = isUnlocked(state, level)
    const explain = !unlocked && locked === id
    const words = t.levels[id]
    const byCase = searching && level.kind === 'case'
    const previous = trackOf(level)[number - 2]
    return (
      <li key={id}>
        <button type="button" className="binder__row pressable"
          aria-current={here ? 'page' : undefined}
          aria-expanded={unlocked ? undefined : explain}
          aria-describedby={explain ? 'sheet-reason' : undefined}
          onClick={() => {
            if (!unlocked) return setLocked(explain ? null : id)
            openSheet(id)
            close()
          }}>
          <span className="binder__number num">
            {String(number).padStart(2, '0')}
            {here && (
              <svg viewBox="0 0 42 34" fill="none" aria-hidden="true">
                <path stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" pathLength="1"
                  d="M34 6C21-2 2 5 2 18c0 13 18 16 30 10C45 21 41 3 19 4c-4 0-7 1-10 3" />
              </svg>
            )}
          </span>
          <span className="binder__words">
            <strong>{byCase ? sheetContext(t, level) : words.title}</strong>
            <small>{byCase ? words.title : searching ? sheetContext(t, level) : words.ask}</small>
          </span>
          <span className="binder__status">
            {here && <span className="binder__here">{t.index.current}</span>}
            {!unlocked ? (
              <><Icon name="lock" size={17} /><span className="sr-only">{t.index.locked}</span></>
            ) : done?.passed ? (
              <Approval level={level} done={done} profile={profile} />
            ) : (
              <><Icon name="right" size={16} /><span className="sr-only">{t.index.pending}</span></>
            )}
          </span>
        </button>
        {explain && (
          <p className="binder__reason" role="status" id="sheet-reason">
            {level.kind === 'advanced' && !advanced ? gate : t.index.lockedUntil(t.levels[previous.id].title)}
          </p>
        )}
      </li>
    )
  }

  function group(g: SheetGroup) {
    const kind = tab === 'case' ? 'case' : 'project'
    const open = expanded[kind] === g.id
    const complete = g.status === 'complete'
    return (
      <section key={g.id} className="binder__group">
        <h3>
          <button type="button" className="binder__label pressable" aria-expanded={open}
            onClick={(e) => {
              const section = e.currentTarget.closest('section')!
              setExpanded({ ...expanded, [kind]: open ? '' : g.id })
              setLocked(null)
              // Mostra as etapas junto do título. Se não couberem, começa pela primeira.
              requestAnimationFrame(() => {
                if (!body.current || !section.isConnected) return
                section.scrollIntoView({ block: section.clientHeight > body.current.clientHeight ? 'start' : 'nearest' })
              })
            }}>
            <Model kind={g.art} size={43} />
            <strong>{g.title}</strong>
            <span className={complete ? 'binder__approval' : 'binder__status'}>
              {complete && <Icon name="check" size={16} />}
              <span aria-hidden="true" className="num">{g.passed}/{g.levels.length}</span>
              <span className="sr-only">{t.index.progress(g.passed, g.levels.length, kind === 'case')}</span>
            </span>
            <Icon name="right" size={16} />
          </button>
        </h3>
        {open && <ol className="binder__steps">{g.levels.map(item)}</ol>}
      </section>
    )
  }

  function changeQuery(text: string) {
    setQuery(text)
    setLocked(null)
    body.current!.scrollTop = 0
    search.current?.focus()
  }

  function results(text: string) {
    if (!text.trim()) {
      const examples = [t.levels[CASES[CASE_IDS[0]][0].id].title, t.pieces.db.label, t.pieces.server.label]
      return (
        <>
          <p className="binder__count">{t.index.examples}</p>
          {examples.map((q) => (
            <button type="button" key={q} className="binder__example pressable" onClick={() => changeQuery(q)}>
              <Icon name="search" size={16} />{q}
            </button>
          ))}
        </>
      )
    }
    const matches = searchSheets(t, text)
    return (
      <>
        <p role="status" className="binder__count">{matches.length ? t.index.results(matches.length) : t.index.noResults}</p>
        <ol className="binder__results">{matches.map(item)}</ol>
      </>
    )
  }

  return (
    <dialog ref={dialog} className="index binder" aria-labelledby="index-title"
      onCancel={(e) => {
        e.preventDefault()
        if (more) {
          setMore(false)
          options.current?.focus()
        } else if (searching) cancelSearch()
        else close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
        else if (!(e.target as Element).closest('.binder__options')) setMore(false)
      }}>
      <div className="index__sheet">
        <header className="binder__head">
          <Hero width={102} />
          <div>
            <h2 id="index-title">{t.block.all}</h2>
            <p>{summary}</p>
          </div>
          <button ref={magnify} type="button" className="tool tool--text pressable" aria-label={t.index.search}
            onClick={() => searching ? search.current?.focus() : changeQuery('')}>
            <Icon name="search" /><span>{t.index.search}</span>
          </button>
          <button type="button" className="tool pressable" aria-label={t.index.close} onClick={close}>
            <Icon name="close" />
          </button>
        </header>
        {searching ? (
          <div className="binder__search">
            <input ref={search} type="search" value={query} aria-label={t.index.scope} placeholder={t.index.placeholder}
              onChange={(e) => changeQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  cancelSearch()
                }
              }} />
            <button type="button" className="link" onClick={cancelSearch}>{t.index.cancel}</button>
          </div>
        ) : (
          <div className="binder__tabs" role="tablist" aria-label={t.index.tracks} onKeyDown={navigate}>
            {tracks.map((kind) => (
              <button key={kind} type="button" role="tab" id={`tab-${kind}`} aria-selected={tab === kind}
                tabIndex={tab === kind ? 0 : -1} aria-controls="sheet-list" onClick={() => switchTab(kind)}>
                {kind === 'project' ? (
                  <>{t.locale === 'pt' && <span>{t.block.project} </span>}{t.index.project}</>
                ) : kind === 'case' ? t.index.interviews : (
                  <>{t.index.advancedTab}{!advanced && <Icon name="lock" size={14} />}</>
                )}
              </button>
            ))}
          </div>
        )}
        <div ref={body} id="sheet-list" className="binder__body"
          role={searching ? undefined : 'tabpanel'} aria-labelledby={searching ? undefined : `tab-${tab}`}>
          {searching ? results(query) : tab === 'advanced' ? (
            <>
              <p className="binder__notice">{advanced ? t.index.advancedAbout : gate}</p>
              <ol>{ADVANCED.map(item)}</ol>
            </>
          ) : tab === 'case' ? (
            <>
              {paged && (
                <InterviewNav groups={interviews} filter={filter} start={cases.start} total={cases.total}
                  change={(next, n) => {
                    setFilter(next)
                    setPage(n)
                    setLocked(null)
                  }} />
              )}
              {cases.groups.map(group)}
            </>
          ) : project.map(group)}
        </div>
        <footer className="binder__foot">
          <button type="button" className="link" title={t.guide.practice} onClick={() => {
            close()
            beginTutorial(true)
          }}>
            <Icon name="reset" size={16} />{t.guide.replay}
          </button>
          <div className="binder__options" onBlur={(e) => {
            if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setMore(false)
          }}>
            <button type="button" ref={options} className="link" aria-expanded={more} onClick={() => setMore(!more)}>
              {t.index.more}<span aria-hidden="true">•••</span>
            </button>
            {more && (
              <div className="binder__menu">
                <button type="button" className="link" onClick={() => {
                  close()
                  welcomeOpen.set(true)
                }}>{t.welcome.again}</button>
                {(unlockAll || SHEETS.some((l) => !isUnlocked(state, l))) && (
                  <button type="button" className="link" onClick={() => {
                    if (unlockAll) relock()
                    else unlockEverything()
                    setLocked(null)
                    setMore(false)
                    options.current?.focus()
                  }}>{unlockAll ? t.index.relock : t.index.unlock}</button>
                )}
                <SupportOption />
              </div>
            )}
          </div>
        </footer>
      </div>
    </dialog>
  )
}
