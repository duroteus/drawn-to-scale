import type { ReactNode } from 'react'
import type { PieceKind, ReqKind } from '../engine/types.ts'

/** Símbolos das peças: traço único, sem preenchimento, como numa legenda de desenho técnico. */
const SHAPES: Record<PieceKind, ReactNode> = {
  client: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6" />
      <circle cx="17.2" cy="9.2" r="2.4" />
      <path d="M16.6 14.3c2.7.2 4.4 2.3 4.4 5.2" />
    </>
  ),
  cdn: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path d="M12 3.5c2.6 2.4 3.9 5.2 3.9 8.5s-1.3 6.1-3.9 8.5c-2.6-2.4-3.9-5.2-3.9-8.5s1.3-6.1 3.9-8.5z" />
    </>
  ),
  lb: (
    <>
      <path d="M2.5 12h6.5" />
      <path d="M9 12l4.5-6.5h6M9 12h10.5M9 12l4.5 6.5h6" />
      <path d="M17.8 3.6l2 1.9-2 1.9M17.8 10.1l2 1.9-2 1.9M17.8 16.6l2 1.9-2 1.9" />
    </>
  ),
  server: (
    <>
      <rect x="3.5" y="4" width="17" height="7" rx="1.2" />
      <rect x="3.5" y="13" width="17" height="7" rx="1.2" />
      <path d="M11 7.5h6M11 16.5h6" />
      <circle cx="7" cy="7.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="7" cy="16.5" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  cache: <path d="M13.6 2.8L5.2 13.6h6L9.9 21.2l8.9-11.2h-6.2l1-7.2z" />,
  db: (
    <>
      <ellipse cx="12" cy="6" rx="7.5" ry="3" />
      <path d="M4.5 6v12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6" />
      <path d="M4.5 12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3" />
    </>
  ),
  replica: (
    <>
      <ellipse cx="10" cy="9" rx="6.5" ry="2.6" />
      <path d="M3.5 9v8.5c0 1.44 2.9 2.6 6.5 2.6s6.5-1.16 6.5-2.6V9" />
      <path d="M8.2 4.7c1-.5 2.6-.8 4.3-.8 4 0 8 1.1 8 2.7v8.3c0 .8-.7 1.5-1.9 2" strokeDasharray="2.2 1.8" />
    </>
  ),
  queue: (
    <>
      <rect x="2.8" y="5.5" width="4.8" height="9.5" rx="1" />
      <rect x="9.6" y="5.5" width="4.8" height="9.5" rx="1" />
      <rect x="16.4" y="5.5" width="4.8" height="9.5" rx="1" />
      <path d="M3.5 19.5h16M17.4 17.4l2.1 2.1-2.1 2.1" />
    </>
  ),
  worker: (
    <>
      <circle cx="12" cy="12" r="6.4" />
      <circle cx="12" cy="12" r="2.6" />
      <path d="M12 2.6v3M12 18.4v3M2.6 12h3M18.4 12h3M5.4 5.4l2.1 2.1M16.5 16.5l2.1 2.1M5.4 18.6l2.1-2.1M16.5 7.5l2.1-2.1" />
    </>
  ),
}

export function PieceSymbol({ kind, size = 24 }: { kind: PieceKind; size?: number }) {
  return (
    <svg
      className="symbol"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {SHAPES[kind]}
    </svg>
  )
}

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
