import type { ReactNode } from 'react'
import type { ReqKind } from '../engine/types.ts'

/**
 * A forma de cada tipo de pedido. É a mesma que a camada de animação desenha:
 * círculo, quadrado, triângulo e losango, pra não depender só de cor.
 */
export function RequestGlyph({ kind, hollow = false }: { kind: ReqKind; hollow?: boolean }) {
  const shapes: Record<ReqKind, ReactNode> = {
    read: <circle cx="7" cy="7" r="4.6" />,
    write: <rect x="2.8" y="2.8" width="8.4" height="8.4" />,
    static: <path d="M7 1.9l5.2 9.3H1.8z" />,
    job: <path d="M7 1.2L12.8 7 7 12.8 1.2 7z" />,
  }
  return (
    <svg
      className={`glyph glyph--${kind}`}
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill={hollow ? 'none' : 'currentColor'}
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {shapes[kind]}
    </svg>
  )
}

/** O pedido de robô, na legenda: um círculo na cor da tinta, com a anteninha que a animação desenha. */
export function BotGlyph() {
  return (
    <svg className="glyph glyph--bot" width="14" height="16" viewBox="0 -2 14 16" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <circle cx="7" cy="8.4" r="4.2" />
      <path d="M7 3.6V1" />
      <circle cx="7" cy="0" r="1.1" stroke="none" />
    </svg>
  )
}

/** A tentativa repetida, na legenda: a forma do pedido com o anel que a animação desenha em volta. */
export function RepeatGlyph() {
  return (
    <svg className="glyph" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.9" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="8" cy="8" r="3.9" fill="currentColor" />
    </svg>
  )
}

/** A resposta que saiu de uma cópia vencida, na legenda: um reloginho. */
export function OldGlyph() {
  return (
    <svg className="glyph" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="7" cy="7" r="5.2" />
      <path d="M7 3.9V7l2.4 1.3" strokeWidth="1.3" />
    </svg>
  )
}

/** Ícones dos controles. Desenhados aqui pra ter o mesmo traço dos símbolos das peças. */
const ICONS = {
  play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" />,
  pause: <path d="M7.5 5v14M16.5 5v14" strokeWidth="3" />,
  prev: <path d="M17.5 5.5l-8 6.5 8 6.5zM6.5 5v14" />,
  next: <path d="M6.5 5.5l8 6.5-8 6.5zM17.5 5v14" />,
  end: <path d="M4.5 6l6.5 6-6.5 6M12.5 6l6.5 6-6.5 6" />,
  undo: <path d="M9 7L4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-2" />,
  redo: <path d="M15 7l4.5 4.5L15 16M19 11.5h-9a5 5 0 0 0 0 10h2" />,
  reset: <path d="M4.5 5v5h5M5.2 10A7.5 7.5 0 1 1 4.6 14" />,
  trash: <path d="M3.5 6h17M9 6V3.5h6V6M6 6l1 14h10l1-14M10 10v6M14 10v6" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  left: <path d="M14.5 5.5L8 12l6.5 6.5" />,
  right: <path d="M9.5 5.5L16 12l-6.5 6.5" />,
  check: <path d="M4.5 12.5l5 5 10-11" />,
  cross: <path d="M6 6l12 12M18 6L6 18" />,
  lock: (
    <>
      <rect x="5.5" y="11" width="13" height="9" rx="1.4" />
      <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
    </>
  ),
  label: <path d="M3.5 7.5v9h11l5-4.5-5-4.5zM7.5 12h4" />,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  share: <path d="M12 3.5v11M7.5 8L12 3.5 16.5 8M5 12.5v7h14v-7" />,
  install: <path d="M12 4v10.5M7.5 10l4.5 4.5 4.5-4.5M5 16.5V19.5h14v-3" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.2 15.2L21 21" />
    </>
  ),
  report: <path d="M5 3h10l4 4v14H5zM14 3v5h5M8.5 12h7M8.5 16h5" />,
  eye: <path d="M2.5 12s3.6-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.6 6.5-9.5 6.5S2.5 12 2.5 12zM12 9.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2z" />,
  list: <path d="M8.5 7h11M8.5 12h11M8.5 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01" />,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof ICONS

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  )
}
