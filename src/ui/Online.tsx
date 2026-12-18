import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n/index.ts'
import { ONLINE, loadBoard, loadRanking, online, signIn, signOut } from '../online/online.ts'
import type { BoardRow } from '../online/online.ts'
import { game, levelOf } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { boardOpen } from '../state/ui.ts'
import { Icon } from './Symbol.tsx'

/**
 * O placar e a conta. Usados pelo jogo e pelo protótipo de design. Num build sem
 * Supabase, nenhum deles desenha nada.
 *
 * O placar mora num modal, aberto pelo troféu: no carimbo da prancha (sempre) e no
 * laudo de quem acabou de passar (com a posição conquistada).
 */

/** O troféu, no traço de quem rabisca na margem da prancha: linhas um pouco tortas, de propósito. */
export function Trophy({ size = 18 }: { size?: number }) {
  return (
    <svg className="trophy" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6.3 4.4c1.9-.3 9.4-.4 11.5-.2" />
      <path d="M7.1 4.5c-.2 5.1 1.4 8.6 4.9 8.9 3.6-.2 5.2-3.7 4.9-9.1" />
      <path d="M7.2 6.1c-2.7-.3-3.3 3.6.6 4.2" />
      <path d="M16.9 6c2.8-.2 3.1 3.7-.8 4.3" />
      <path d="M12 13.4c.1 1 0 2.2-.1 3.3" />
      <path d="M9.4 19.4c.1-1.8 1.1-2.7 2.6-2.8 1.5.1 2.4 1 2.5 2.7" />
      <path d="M8.3 19.6c2.4-.2 5.1-.3 7.6-.1" />
      <path d="M10.5 7.2c.2 1.5.6 2.6 1.4 3.4" strokeWidth="1.1" />
    </svg>
  )
}

/** O botão do troféu, no carimbo. */
export function TrophyButton() {
  const t = useT()
  if (!ONLINE) return null
  return (
    <button type="button" className="tool pressable" onClick={() => boardOpen.set(true)} title={t.online.open}>
      <Trophy />
      <span className="sr-only">{t.online.open}</span>
    </button>
  )
}

/** No laudo: o troféu e a posição conquistada. Abre o placar. */
export function LevelStatus({ levelId }: { levelId: string }) {
  const t = useT()
  const player = useStore(online, (s) => s.player)
  const board = useStore(online, (s) => s.boards[levelId])
  const sent = useStore(online, (s) => (s.sent?.levelId === levelId ? s.sent : null))

  useEffect(() => {
    if (ONLINE) void loadBoard(levelId)
  }, [levelId, player])

  if (!ONLINE) return null
  let status = player ? '' : t.online.signInLead
  if (sent?.state === 'sending') status = t.online.sending
  else if (sent?.state === 'failed') status = t.online.failed
  else if (sent && board?.mine) status = (sent.state === 'saved' ? t.online.saved : t.online.kept)(board.mine.position, board.total)
  else if (player && board?.mine) status = t.online.kept(board.mine.position, board.total)

  return (
    <button type="button" className="trophy-line pressable" onClick={() => boardOpen.set(true)}>
      <Trophy size={26} />
      <span>
        {status} <span className="trophy-line__more">{t.online.open}</span>
      </span>
    </button>
  )
}

function Avatar({ src }: { src: string | null }) {
  // Foto do GitHub ou do Google; sem foto (ou se ela não carregar), um círculo vazio do mesmo tamanho.
  const [broken, setBroken] = useState(false)
  if (!src || broken) return <i className="board-row__avatar" />
  return <img className="board-row__avatar" src={src} alt="" width={20} height={20} referrerPolicy="no-referrer" onError={() => setBroken(true)} />
}

/** Os botões de entrar, ou quem entrou e o botão de sair. */
export function Account() {
  const t = useT()
  const player = useStore(online, (s) => s.player)
  if (!ONLINE) return null
  if (player) {
    return (
      <p className="account">
        <Avatar src={player.avatar} />
        <span>{t.online.signedAs(player.name)}</span>
        <button type="button" className="link" onClick={() => void signOut()}>
          {t.online.signOut}
        </button>
      </p>
    )
  }
  return (
    <div className="account account--out">
      <p>{t.online.signInLead}</p>
      <span className="account__buttons">
        <button type="button" className="btn btn--quiet pressable" onClick={() => void signIn('github')}>
          {t.online.github}
        </button>
        <button type="button" className="btn btn--quiet pressable" onClick={() => void signIn('google')}>
          {t.online.google}
        </button>
      </span>
    </div>
  )
}

/** O placar de uma prancha: as primeiras posições, e a sua se estiver mais pra baixo. */
export function LevelBoard({ levelId }: { levelId: string }) {
  const t = useT()
  const player = useStore(online, (s) => s.player)
  const board = useStore(online, (s) => s.boards[levelId])

  useEffect(() => {
    if (ONLINE) void loadBoard(levelId)
  }, [levelId, player])

  if (!ONLINE) return null

  const rows: BoardRow[] = board?.top ?? []
  const mineOutside = board?.mine && !rows.some((r) => r.userId === board.mine!.userId) ? board.mine : null

  return (
    <section className="board-list" aria-labelledby={`board-${levelId}`}>
      <h3 id={`board-${levelId}`}>{t.online.board}</h3>
      {board && rows.length === 0 && <p className="board-list__empty">{t.online.empty}</p>}
      {rows.length > 0 && (
        <ol className="board-list__rows">
          {[...rows, ...(mineOutside ? [mineOutside] : [])].map((r) => (
            <li key={r.userId} className={`board-row${r.userId === player?.id ? ' is-mine' : ''}`}>
              <span className="board-row__place num">{t.online.place(r.position)}</span>
              <Avatar src={r.avatar} />
              <span className="board-row__name">
                {r.name}
                {r.userId === player?.id && <span className="board-row__you"> ({t.online.you})</span>}
              </span>
              <span className="board-row__cost num">{t.format.money(r.cost)}</span>
              <span className="board-row__time num">{r.p95 == null ? '' : t.format.seconds(r.p95)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

/** O ranking geral. */
export function Ranking({ open }: { open: boolean }) {
  const t = useT()
  const ranking = useStore(online, (s) => s.ranking)
  const player = useStore(online, (s) => s.player)

  useEffect(() => {
    if (ONLINE && open) void loadRanking()
  }, [open, player])

  if (!ONLINE) return null
  return (
    <section className="board-list ranking" aria-labelledby="ranking-title">
      <h3 id="ranking-title">{t.online.ranking}</h3>
      <p>{t.online.rankingLead}</p>
      {ranking && ranking.length === 0 && <p className="board-list__empty">{t.online.rankingEmpty}</p>}
      {ranking && ranking.length > 0 && (
        <ol className="board-list__rows">
          {ranking.map((r) => (
            <li key={r.userId} className={`board-row${r.userId === player?.id ? ' is-mine' : ''}`}>
              <span className="board-row__place num">{t.online.place(r.position)}</span>
              <Avatar src={r.avatar} />
              <span className="board-row__name">{r.name}</span>
              <span className="board-row__points num">{t.online.points(r.points, r.solved)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

/** O modal do placar: o da prancha aberta, o ranking geral e a conta. */
export function LeaderboardDialog() {
  const t = useT()
  const open = useStore(boardOpen, (v) => v)
  const level = useStore(game, levelOf)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  if (!ONLINE) return null
  const title = level.kind === 'case' ? `${t.cases[level.case].title}: ${t.levels[level.id].title}` : t.levels[level.id].title
  return (
    <dialog
      ref={dialog}
      className="index leaderboard"
      aria-labelledby="leaderboard-title"
      onClose={() => boardOpen.set(false)}
      onClick={(e) => {
        if (e.target === e.currentTarget) boardOpen.set(false)
      }}
    >
      <div className="index__sheet">
        <header className="index__head">
          <h2 id="leaderboard-title" className="leaderboard__title">
            <Trophy size={30} />
            {t.online.title}
          </h2>
          <button type="button" className="tool" onClick={() => boardOpen.set(false)}>
            <Icon name="close" />
            <span className="sr-only">{t.index.close}</span>
          </button>
        </header>
        <p className="leaderboard__sheet">{title}</p>
        {open && <LevelBoard levelId={level.id} />}
        <Ranking open={open} />
        <Account />
      </div>
    </dialog>
  )
}
