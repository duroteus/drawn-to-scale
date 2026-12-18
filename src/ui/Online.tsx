import { useEffect, useRef, useState } from 'react'
import { PIECE } from '../engine/design.ts'
import type { Design } from '../engine/types.ts'
import type { LevelId } from '../game/levels.ts'
import { medalOf } from '../game/medals.ts'
import { useT } from '../i18n/index.ts'
import { ONLINE, loadLevel, online, signIn, signOut } from '../online/online.ts'
import type { GalleryEntry, LevelOnline } from '../online/online.ts'
import { barsOf, shareOf } from '../online/stats.ts'
import { game, levelOf } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { solutionsOpen } from '../state/ui.ts'
import { Model } from './art.tsx'
import { wireShape } from './geometry.ts'
import { Medal } from './Medal.tsx'
import { Icon } from './Symbol.tsx'

/**
 * A parte online, na tela: o modal de soluções (quanto custou e como os outros
 * resolveram) e a conta. Num build sem a chave do Clerk, nada disso desenha.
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

function Avatar({ src, size = 20 }: { src: string | null; size?: number }) {
  // Foto do GitHub ou do Google; sem foto (ou se ela não carregar), um círculo vazio do mesmo tamanho.
  const [broken, setBroken] = useState(false)
  if (!src || broken) return <i className="avatar" style={{ width: size, height: size }} />
  return <img className="avatar" src={src} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setBroken(true)} />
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
        <p>{t.online.costsEmpty}</p>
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
                <span className={`costs__bar medal--${medalOf(levelId, b.from)}`} style={{ height: `${Math.max(6, (100 * b.players) / tallest)}%` }} />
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

function Gallery({ levelId, data }: { levelId: LevelId; data: LevelOnline | undefined }) {
  const t = useT()
  const player = useStore(online, (s) => s.player)
  const entries: GalleryEntry[] = data?.gallery?.filter((e) => e.design) ?? []
  const others = entries.filter((e) => !e.mine || e.authors.length > 1)

  let body
  if (!player) body = <p>{t.online.galleryOut}</p>
  else if (!data) body = null
  else if (data.gallery === null) body = <p>{t.online.galleryLocked}</p>
  else if (others.length === 0) body = <p>{t.online.galleryEmpty}</p>
  else
    body = (
      <ul className="gallery__list">
        {entries.slice(0, SHOWN).map((e) => (
          <li key={e.fingerprint} className={`gallery__item${e.mine ? ' is-mine' : ''}`}>
            <DesignThumb design={e.design!} />
            <p className="gallery__meta">
              <Medal medal={medalOf(levelId, e.cost)} size={20} />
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
        {data && <Costs levelId={level.id} data={data} />}
        <Gallery levelId={level.id} data={data} />
        <Account />
      </div>
    </dialog>
  )
}
