import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { PIECE } from '../engine/design.ts'
import type { Design } from '../engine/types.ts'
import type { LevelId } from '../game/levels.ts'
import { medalOf } from '../game/medals.ts'
import type { Medal as MedalName } from '../game/medals.ts'
import { standingOf } from '../game/rank.ts'
import type { Standing } from '../game/rank.ts'
import { useT } from '../i18n/index.ts'
import { ONLINE, loadLevel, medalBefore, online, rememberMedal, signIn, signOut } from '../online/online.ts'
import type { Board, GalleryEntry, LevelOnline } from '../online/online.ts'
import { barsOf, shareOf } from '../online/stats.ts'
import { game, levelOf } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { profileOpen, solutionsOpen } from '../state/ui.ts'
import { Model, Vignette } from './art.tsx'
import { wireShape } from './geometry.ts'
import { Medal } from './Medal.tsx'
import { GitHubMark } from './Social.tsx'
import { Icon } from './Symbol.tsx'

/**
 * A parte online, na tela: o modal de soluções (quanto custou e como os outros
 * resolveram) e a conta. Num build sem o login configurado, nada disso desenha.
 *
 * O modal abre pelo botão das folhas, no carimbo, e pela linha no laudo de quem acabou
 * de passar.
 */

/** Duas folhas empilhadas, com um diagrama riscado na da frente. No traço do resto da margem. */
export function SolutionsIcon({ size = 18 }: { size?: number }) {
  return (
    <svg className="solutions-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7.4 4.3c3.6-.2 8.1-.2 12.4 0 .2 4.4.1 8.8-.1 12.9" />
      <path d="M4.2 7.4c4.2-.2 8.3-.1 12.4 0 .2 4.3.2 8.4 0 12.5-4.1.2-8.3.1-12.3 0-.2-4.2-.2-8.3-.1-12.5Z" />
      <path d="M6.9 12.1h2.2M11.8 10.6h2.1M11.8 15.6h2.1M9.1 12.1c1 0 1.3-1.5 2.7-1.5M9.1 12.1c1 0 1.3 3.5 2.7 3.5" strokeWidth="1.2" />
    </svg>
  )
}

/** O botão de soluções, no carimbo. */
export function SolutionsButton() {
  const t = useT()
  if (!ONLINE) return null
  return (
    <button type="button" className="tool pressable" onClick={() => solutionsOpen.set(true)} title={t.online.open}>
      <SolutionsIcon />
      <span className="sr-only">{t.online.open}</span>
    </button>
  )
}

/** No laudo de quem passou: o que aconteceu com a solução e o caminho pra galeria. */
export function GalleryLine({ levelId }: { levelId: string }) {
  const t = useT()
  const player = useStore(online, (s) => s.player)
  const sent = useStore(online, (s) => (s.sent?.levelId === levelId ? s.sent : null))

  if (!ONLINE) return null
  let status = player ? '' : t.online.signInLead
  if (sent?.state === 'sending') status = t.online.sending
  else if (sent?.state === 'saved') status = t.online.saved
  else if (sent?.state === 'kept') status = t.online.kept
  else if (sent?.state === 'failed') status = t.online.failed
  else if (sent?.state === 'too-many') status = t.online.tooMany

  return (
    <button type="button" className="gallery-line pressable" onClick={() => solutionsOpen.set(true)}>
      <SolutionsIcon size={26} />
      <span>
        {status} <span className="gallery-line__more">{t.online.open}</span>
      </span>
    </button>
  )
}

export function Avatar({ src, size = 20 }: { src: string | null; size?: number }) {
  // Foto do GitHub; sem foto (ou se ela não carregar), um círculo vazio do mesmo tamanho.
  const [broken, setBroken] = useState(false)
  if (!src || broken) return <i className="avatar" style={{ width: size, height: size }} />
  return <img className="avatar" src={src} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setBroken(true)} />
}

/** Entrar com o GitHub: com a marca dele, pra ninguém precisar ler pra saber o que é. */
function SignInButton() {
  const t = useT()
  return (
    <button type="button" className="btn btn--quiet pressable signin" onClick={signIn}>
      <GitHubMark size={15} />
      {t.online.github}
    </button>
  )
}

/**
 * No carimbo, o campo "Desenhista", como em toda prancha de projeto: quem está jogando
 * (foto e nome, e o clique abre as soluções) ou, pra quem não entrou, o convite.
 */
export function Drafter() {
  const t = useT()
  const player = useStore(online, (s) => s.player)
  if (!ONLINE) return null
  return (
    <div className={`drafter${player ? '' : ' drafter--out'}`}>
      <span className="drafter__label">{t.online.drafter}</span>
      {player ? (
        <button type="button" className="drafter__who pressable" onClick={() => profileOpen.set(true)} title={t.profile.open}>
          <Avatar src={player.avatar} size={22} />
          <span className="drafter__name">{player.name}</span>
        </button>
      ) : (
        <>
          <SignInButton />
          <span className="drafter__why">{t.online.why}</span>
        </>
      )}
    </div>
  )
}

/** Os botões de entrar, ou quem entrou e o botão de sair. */
export function Account() {
  const t = useT()
  const player = useStore(online, (s) => s.player)
  if (!ONLINE) return null
  if (player) {
    return (
      <div className="account">
        <p className="account__who">
          <Avatar src={player.avatar} />
          <span>{t.online.signedAs(player.name)}</span>
          <button type="button" className="link" onClick={() => void signOut()}>
            {t.online.signOut}
          </button>
        </p>
        <p className="account__note">{t.online.synced}</p>
      </div>
    )
  }
  return (
    <div className="account account--out">
      <p>{t.online.signInLead}</p>
      <span className="account__buttons">
        <SignInButton />
      </span>
    </div>
  )
}

// ───────────── quanto custou ─────────────

function Costs({ levelId, data }: { levelId: LevelId; data: LevelOnline }) {
  const t = useT()
  const { costs, mine } = data
  const total = costs.reduce((a, c) => a + c.players, 0)
  const bars = barsOf(costs, mine)
  const tallest = Math.max(1, ...bars.map((b) => b.players))
  const common = [...costs].sort((a, b) => b.players - a.players || a.cost - b.cost)[0]
  const share = mine !== null ? shareOf(costs, mine) : null

  return (
    <section className="costs" aria-labelledby="costs-title">
      <h3 id="costs-title">{t.online.costs}</h3>
      {total === 0 ? (
        <StateNote kind="empty">
          <p>{t.online.costsEmpty}</p>
        </StateNote>
      ) : (
        <>
          <p>
            {t.online.costsLead(total, t.format.money(common.cost))}
            {share !== null && share <= 50 && ` ${t.online.share(share)}`}
          </p>
          {/* O histograma repete o que o texto acima já diz: fica fora do leitor de tela. */}
          <div className="costs__chart" aria-hidden="true">
            {bars.map((b, i) => (
              <div key={i} className={`costs__col${b.mine ? ' is-mine' : ''}`}>
                {b.mine && <span className="costs__you">{t.online.you}</span>}
                <span className={`costs__bar medal--${medalOf(levelId, b.from, b.best) ?? 'bronze'}`} style={{ height: `${Math.max(6, (100 * b.players) / tallest)}%` }} />
              </div>
            ))}
          </div>
          <div className="costs__axis num" aria-hidden="true">
            <span>{t.format.money(bars[0].from)}</span>
            <span>{t.format.money(bars[bars.length - 1].to)}</span>
          </div>
        </>
      )}
    </section>
  )
}

/** Uma vinheta da família da marca com o texto do estado ao lado. */
export function StateNote({ kind, children }: { kind: Parameters<typeof Vignette>[0]['kind']; children: ReactNode }) {
  return (
    <div className={`state-note state-note--${kind}`}>
      <Vignette kind={kind} width={156} />
      <div className="state-note__text">{children}</div>
    </div>
  )
}

/** Enquanto os custos não chegam, ou se o servidor não respondeu. */
function CostsLoading({ failed, onRetry, title }: { failed: boolean; onRetry: () => void; title?: string }) {
  const t = useT()
  return (
    <section className="costs" aria-labelledby="costs-title" aria-busy={!failed}>
      <h3 id="costs-title">{title ?? t.online.costs}</h3>
      {failed ? (
        <StateNote kind="error">
          <p role="status">{t.online.loadFailed}</p>
          <button type="button" className="btn btn--quiet pressable" onClick={onRetry}>
            {t.online.retry}
          </button>
        </StateNote>
      ) : (
        <StateNote kind="loading">
          <p role="status">{t.online.loading}</p>
        </StateNote>
      )}
    </section>
  )
}

// ───────────── modo avançado: a classificação ─────────────

/**
 * Onde a nota de quem joga está entre as enviadas, e a medalha que isso dá. Se a medalha
 * caiu desde a última vez que a pessoa viu, `was` traz a de antes, uma vez só.
 */
function useStanding(levelId: string): (Standing & { was: MedalName | null }) | null {
  const board = useStore(online, (s) => s.levels[levelId]?.board)
  const standing = board && board.mine !== null ? standingOf(board.notes, board.mine) : null
  const medal = standing?.medal ?? null
  const was = useMemo(() => (medal ? medalBefore(levelId, medal) : null), [levelId, medal])
  useEffect(() => {
    if (medal) rememberMedal(levelId, medal)
  }, [levelId, medal])
  return standing ? { ...standing, was } : null
}

/** A posição e a medalha, numa linha: no laudo de quem acabou de passar e no alto da classificação. */
export function RankLine({ levelId }: { levelId: string }) {
  const t = useT()
  const standing = useStanding(levelId)
  if (!ONLINE || !standing) return null
  return (
    <div className="medal-line rank-line">
      <Medal medal={standing.medal} size={40} />
      <p>
        <strong>
          {t.medals.name[standing.medal]} <span className="rank-line__place num">{t.rank.place(standing.position, standing.total)}</span>
        </strong>
        <span>{standing.was ? t.rank.dropped(t.medals.name[standing.was]) : t.rank.medalNote[standing.medal]}</span>
      </p>
    </div>
  )
}

/** A classificação de uma prancha avançada: as melhores notas, com quem fez. Os desenhos não aparecem. */
function Standings({ levelId, board }: { levelId: string; board: Board }) {
  const t = useT()
  const player = useStore(online, (s) => s.player)
  const total = board.notes.reduce((a, n) => a + n.players, 0)
  const placeOf = (points: number) => standingOf(board.notes, points)

  return (
    <section className="standings" aria-labelledby="standings-title">
      <h3 id="standings-title">{t.rank.title}</h3>
      <RankLine levelId={levelId} />
      {board.mine === null && <p className="standings__note">{player ? t.rank.notYet : t.rank.signIn}</p>}
      {total === 0 ? (
        <StateNote kind="empty">
          <p>{t.rank.empty}</p>
        </StateNote>
      ) : (
        <table className="standings__table">
          <thead>
            <tr>
              <th scope="col">{t.rank.columns.place}</th>
              <th scope="col">{t.rank.columns.who}</th>
              <th scope="col" className="num">
                {t.rank.columns.points}
              </th>
              <th scope="col" className="num standings__extra">
                {t.rank.columns.time}
              </th>
              <th scope="col" className="num standings__extra">
                {t.rank.columns.cost}
              </th>
            </tr>
          </thead>
          <tbody>
            {board.top.map((e, i) => {
              const place = placeOf(e.points)
              return (
                <tr key={i} className={e.mine ? 'is-mine' : undefined}>
                  <td className="num">
                    <span className="standings__place">
                      <Medal medal={place.medal} size={18} />
                      {place.position}
                    </span>
                  </td>
                  <td>
                    <span className="standings__who">
                      <Avatar src={e.avatar} size={18} />
                      <span>{e.name}</span>
                      {e.mine && <em>{t.rank.you}</em>}
                    </span>
                  </td>
                  <td className="num">
                    <strong>{t.format.number(e.points)}</strong>
                  </td>
                  <td className="num standings__extra">{e.p95 !== null ? t.format.seconds(Math.round(e.p95 / 10) * 10) : ''}</td>
                  <td className="num standings__extra">{t.format.money(e.cost)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {board.reference !== null && <p className="standings__note">{t.rank.reference(t.score.value(board.reference))}</p>}
      <p className="standings__note">{t.rank.hidden}</p>
    </section>
  )
}

// ───────────── como resolveram ─────────────

/** Um desenho em miniatura: só as peças e os fios, recortado em volta do que tem. */
export function DesignThumb({ design }: { design: Design }) {
  const byId = new Map(design.nodes.map((n) => [n.id, n]))
  // A miniatura ocupa o meio da peça, 68 px de largura a partir do alto.
  const left = (x: number) => x + (PIECE.w - 68) / 2
  const xs = design.nodes.flatMap((n) => [left(n.x), left(n.x) + 68])
  const ys = design.nodes.flatMap((n) => [n.y, n.y + 68])
  const pad = 12
  const box = [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) - Math.min(...xs) + 2 * pad, Math.max(...ys) - Math.min(...ys) + 2 * pad]
  return (
    <svg className="thumb" viewBox={box.join(' ')} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {design.wires.map((w) => {
        const a = byId.get(w.from)
        const b = byId.get(w.to)
        if (!a || !b) return null
        const s = wireShape(a, b)
        return (
          <g key={w.id} className="thumb__wire">
            <path d={s.d} />
            <path d={s.arrow} />
          </g>
        )
      })}
      {design.nodes.map((n) => (
        <g key={n.id} transform={`translate(${left(n.x)} ${n.y})`}>
          <Model kind={n.kind} size={68} />
        </g>
      ))}
    </svg>
  )
}

/** Quantos desenhos a galeria mostra. */
const SHOWN = 8

function Gallery({ levelId, data, art }: { levelId: LevelId; data: LevelOnline | null | undefined; art: boolean }) {
  const t = useT()
  const player = useStore(online, (s) => s.player)
  const entries: GalleryEntry[] = data?.gallery?.filter((e) => e.design) ?? []
  const others = entries.filter((e) => !e.mine || e.authors.length > 1)

  let body
  // Uma vinheta por painel basta: se a parte de cima já mostra uma, aqui vai só o texto.
  const note = (kind: 'locked' | 'alone', text: string) =>
    art ? (
      <StateNote kind={kind}>
        <p>{text}</p>
      </StateNote>
    ) : (
      <p>{text}</p>
    )
  if (!data) body = null
  else if (!player) body = note('locked', t.online.galleryOut)
  else if (data.gallery === null) body = note('locked', t.online.galleryLocked)
  else if (others.length === 0) body = note('alone', t.online.galleryEmpty)
  else
    body = (
      <ul className="gallery__list">
        {entries.slice(0, SHOWN).map((e) => (
          <li key={e.fingerprint} className={`gallery__item${e.mine ? ' is-mine' : ''}`}>
            <DesignThumb design={e.design!} />
            <p className="gallery__meta">
              {medalOf(levelId, e.cost, e.success) && <Medal medal={medalOf(levelId, e.cost, e.success)!} size={20} />}
              <strong className="num">{t.format.money(e.cost)}</strong>
              <span>
                {t.online.people(e.authors.length)}
                {e.mine && `, ${t.online.yours}`}
              </span>
              <span className="gallery__faces">
                {e.authors.slice(0, 3).map((a, i) => (
                  <Avatar key={i} src={a.avatar} size={18} />
                ))}
              </span>
            </p>
          </li>
        ))}
      </ul>
    )

  return (
    <section className="gallery" aria-labelledby="gallery-title">
      <h3 id="gallery-title">{t.online.gallery}</h3>
      {body}
    </section>
  )
}

/** O modal de soluções da prancha aberta: quanto custou, como resolveram e a conta. */
export function SolutionsDialog() {
  const t = useT()
  const open = useStore(solutionsOpen, (v) => v)
  const level = useStore(game, levelOf)
  const player = useStore(online, (s) => s.player)
  const data = useStore(online, (s) => s.levels[level.id])
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  useEffect(() => {
    if (ONLINE && open) void loadLevel(level.id)
  }, [open, level.id, player])

  if (!ONLINE) return null
  const title = level.kind === 'case' ? `${t.cases[level.case].title}: ${t.levels[level.id].title}` : t.levels[level.id].title
  return (
    <dialog
      ref={dialog}
      className="index solutions"
      aria-labelledby="solutions-title"
      onClose={() => solutionsOpen.set(false)}
      onClick={(e) => {
        if (e.target === e.currentTarget) solutionsOpen.set(false)
      }}
    >
      <div className="index__sheet">
        <header className="index__head">
          <h2 id="solutions-title" className="solutions__title">
            <SolutionsIcon size={28} />
            {t.online.title}
          </h2>
          <button type="button" className="tool" onClick={() => solutionsOpen.set(false)}>
            <Icon name="close" />
            <span className="sr-only">{t.index.close}</span>
          </button>
        </header>
        <p className="solutions__sheet">{title}</p>
        {data?.board ? (
          <Standings levelId={level.id} board={data.board} />
        ) : data ? (
          <Costs levelId={level.id} data={data} />
        ) : (
          <CostsLoading failed={data === null} onRetry={() => void loadLevel(level.id)} title={level.kind === 'advanced' ? t.rank.title : undefined} />
        )}
        {level.kind !== 'advanced' && <Gallery levelId={level.id} data={data} art={Boolean(data && data.costs.length > 0)} />}
        <Account />
      </div>
    </dialog>
  )
}
