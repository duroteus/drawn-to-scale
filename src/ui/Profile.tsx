import { useEffect, useRef } from 'react'
import { SHEETS } from '../game/levels.ts'
import type { GameLevel } from '../game/levels.ts'
import { medalOf } from '../game/medals.ts'
import type { Medal as MedalName } from '../game/medals.ts'
import { rankMedal } from '../game/rank.ts'
import { useT } from '../i18n/index.ts'
import { ONLINE, loadProfile, medalBefore, online, rememberMedal, signOut } from '../online/online.ts'
import type { ProfileEntry } from '../online/online.ts'
import { openSheet } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { profileOpen } from '../state/ui.ts'
import { Medal } from './Medal.tsx'
import { Avatar, StateNote } from './Online.tsx'
import { Icon } from './Symbol.tsx'

/**
 * O perfil de quem entrou: a melhor solução guardada em cada prancha e onde ela está
 * hoje. No modo avançado a medalha sai da posição entre as soluções enviadas, então pode
 * ter mudado desde a última visita: quando caiu, a linha diz qual era.
 *
 * Abre pelo campo "Desenhista" do carimbo.
 */

interface Row {
  entry: ProfileEntry
  level: GameLevel
  medal: MedalName | null
  /** A medalha que a pessoa tinha visto antes, se era melhor que a de agora. */
  was: MedalName | null
}

function rowsOf(entries: ProfileEntry[]): Row[] {
  const rows: Row[] = []
  // Na ordem do jogo: pranchas, entrevistas, modo avançado.
  for (const level of SHEETS) {
    const entry = entries.find((e) => e.levelId === level.id)
    if (!entry) continue
    const ranked = !entry.stale && entry.position !== null && entry.total !== null
    const medal = entry.stale ? null : ranked ? rankMedal(entry.position!, entry.total!) : medalOf(level.id, entry.cost, entry.success)
    rows.push({ entry, level, medal, was: ranked && medal ? medalBefore(level.id, medal) : null })
  }
  return rows
}

export function ProfileDialog() {
  const open = useStore(profileOpen, (v) => v)
  const player = useStore(online, (s) => s.player)
  const profile = useStore(online, (s) => s.profile)
  const dialog = useRef<HTMLDialogElement>(null)
  const t = useT()

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  useEffect(() => {
    if (open && player) void loadProfile()
  }, [open, player])

  const rows = profile ? rowsOf(profile) : []
  // Depois de mostrar, a medalha de agora vira a referência: a queda é avisada uma vez só.
  useEffect(() => {
    if (!open || !profile) return
    return () => {
      for (const r of rowsOf(profile)) if (r.medal && r.level.kind === 'advanced') rememberMedal(r.level.id, r.medal)
    }
  }, [open, profile])

  if (!ONLINE || !player) return null
  const close = () => profileOpen.set(false)

  const group = (kind: GameLevel['kind'], title: string) => {
    const list = rows.filter((r) => r.level.kind === kind)
    if (list.length === 0) return null
    return (
      <section className="profile__group" aria-label={title}>
        <h3>{title}</h3>
        <ul className="profile__list">
          {list.map(({ entry, level, medal, was }) => (
            <li key={level.id}>
              <button
                type="button"
                className="profile__item pressable"
                title={t.profile.go}
                onClick={() => {
                  openSheet(level.id)
                  close()
                }}
              >
                <span className="profile__medal">{medal ? <Medal medal={medal} size={26} /> : <Icon name="reset" size={16} />}</span>
                <span className="profile__text">
                  <strong>{level.kind === 'case' ? `${t.cases[level.case].title}: ${t.levels[level.id].title}` : t.levels[level.id].title}</strong>
                  <span>
                    {entry.stale
                      ? t.profile.stale
                      : was
                        ? t.rank.dropped(t.medals.name[was])
                        : medal
                          ? t.medals.name[medal]
                          : ''}
                  </span>
                </span>
                <span className="profile__value num">
                  <strong>{entry.points !== null ? t.score.value(entry.points) : t.format.money(entry.cost)}</strong>
                  {entry.position !== null && entry.total !== null && <span>{t.rank.place(entry.position, entry.total)}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    )
  }

  let body
  if (profile === undefined) {
    body = (
      <StateNote kind="loading">
        <p role="status">{t.profile.loading}</p>
      </StateNote>
    )
  } else if (profile === null) {
    body = (
      <StateNote kind="error">
        <p role="status">{t.profile.failed}</p>
        <button type="button" className="btn btn--quiet pressable" onClick={() => void loadProfile()}>
          {t.online.retry}
        </button>
      </StateNote>
    )
  } else if (rows.length === 0) {
    body = (
      <StateNote kind="empty">
        <p>{t.profile.empty}</p>
      </StateNote>
    )
  } else {
    body = (
      <>
        {group('advanced', t.profile.advanced)}
        {group('project', t.profile.sheets)}
        {group('case', t.profile.cases)}
      </>
    )
  }

  return (
    <dialog
      ref={dialog}
      className="index solutions profile"
      aria-labelledby="profile-title"
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="index__sheet">
        <header className="index__head">
          <h2 id="profile-title" className="solutions__title">
            <Avatar src={player.avatar} size={30} />
            {player.name}
          </h2>
          <button type="button" className="tool" onClick={close}>
            <Icon name="close" />
            <span className="sr-only">{t.index.close}</span>
          </button>
        </header>
        <p className="solutions__sheet">{t.profile.lead}</p>
        <div className="profile__body">{body}</div>
        <p className="profile__foot">
          <span>{t.online.synced}</span>
          <button
            type="button"
            className="link"
            onClick={() => {
              void signOut()
              close()
            }}
          >
            {t.online.signOut}
          </button>
        </p>
      </div>
    </dialog>
  )
}
