import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useT } from '../i18n/index.ts'
import { introPlaying } from '../state/ui.ts'
import '../styles/intro.css'

/**
 * A abertura: o nome escrito a traço, como caneta no papel, e um sistema pequeno sendo
 * desenhado a lápis embaixo (usuários, balanceador, dois servidores, banco), com os fios
 * se ligando e alguns pedidos passando. No fim a camada dissolve e mostra o jogo, que já
 * estava carregado por baixo.
 *
 * Toca uma vez por visita, sai com um clique ou qualquer tecla, e não toca pra quem pediu
 * movimento reduzido. É só uma camada por cima: o jogo não espera por ela.
 */

const SEEN = 'drawn-intro'
/** Quando a camada começa a sair, contado do começo da animação (ms). Bate com intro.css. */
const LEAVE_AT = 3300
const FADE = 600

function shouldPlay(): boolean {
  try {
    if (sessionStorage.getItem(SEEN)) return false
  } catch {
    // Sem armazenamento: toca, e na próxima também.
  }
  if (document.documentElement.classList.contains('reduce-motion')) return false
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Um caminho de caixa com cantos levemente arredondados, pra ser desenhado a traço. */
function box(x: number, y: number, w: number, h: number): string {
  const r = 5
  return `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`
}

/** As peças do desenho, na ordem em que aparecem. */
const PIECES = [
  { kind: 'client', x: 8, y: 78, w: 108, tag: '' },
  { kind: 'lb', x: 168, y: 78, w: 116, tag: '' },
  { kind: 'server', x: 336, y: 24, w: 116, tag: 'A' },
  { kind: 'server', x: 336, y: 132, w: 116, tag: 'B' },
  { kind: 'db', x: 504, y: 78, w: 100, tag: '' },
] as const

/** Os fios, na ordem em que são puxados. Os pedidos depois viajam por estes mesmos caminhos. */
const WIRES = [
  'M116 100H168',
  'M284 100C310 100 310 46 336 46',
  'M284 100C310 100 310 154 336 154',
  'M452 46C478 46 478 100 504 100',
  'M452 154C478 154 478 100 504 100',
]

/** O caminho de um pedido, de ponta a ponta, por cima ou por baixo. */
const TRIPS = [
  'M116 100H168H284C310 100 310 46 336 46H452C478 46 478 100 504 100',
  'M116 100H168H284C310 100 310 154 336 154H452C478 154 478 100 504 100',
]

export function Intro() {
  const t = useT()
  const [phase, setPhase] = useState<'off' | 'wait' | 'play' | 'leave'>(() => (shouldPlay() ? 'wait' : 'off'))
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  // Avisa antes de qualquer efeito comum rodar: as boas-vindas não podem abrir por cima da abertura.
  useLayoutEffect(() => {
    introPlaying.set(phase !== 'off')
  }, [phase])

  // Espera a letra do nome carregar (no máximo 800 ms): escrever com a letra errada e trocar no meio estraga.
  useEffect(() => {
    if (phase !== 'wait') return
    try {
      sessionStorage.setItem(SEEN, '1')
    } catch {
      // Sem armazenamento, sem problema.
    }
    let started = false
    const start = () => {
      if (started) return
      started = true
      setPhase('play')
    }
    document.fonts?.load('80px "Bagel Fat One"').then(start, start)
    const fallback = setTimeout(start, 800)
    return () => clearTimeout(fallback)
  }, [phase])

  useEffect(() => {
    const list = timers.current
    if (phase === 'play') list.push(setTimeout(() => setPhase('leave'), LEAVE_AT))
    if (phase === 'leave') list.push(setTimeout(() => setPhase('off'), FADE))
    return () => {
      for (const id of list) clearTimeout(id)
      list.length = 0
    }
  }, [phase])

  // Qualquer tecla pula. A camada fica fora da navegação por teclado: o jogo já está pronto embaixo.
  useEffect(() => {
    if (phase === 'off' || phase === 'leave') return
    const skip = () => setPhase('leave')
    window.addEventListener('keydown', skip, { once: true })
    return () => window.removeEventListener('keydown', skip)
  }, [phase])

  if (phase === 'off') return null

  return (
    <div className={`intro is-${phase}`} onClick={() => setPhase('leave')} aria-hidden="true">
      <div className="intro__stage">
        <svg className="intro__name" viewBox="0 0 272 196">
          <text x="4" y="70" className="intro__word" style={{ '--d': '0ms', '--w': '520ms' } as CSSProperties}>
            Drawn
          </text>
          <text x="6" y="112" className="intro__word intro__word--small" style={{ '--d': '480ms', '--w': '260ms' } as CSSProperties}>
            to
          </text>
          <text x="4" y="184" className="intro__word" style={{ '--d': '700ms', '--w': '560ms' } as CSSProperties}>
            Scale
          </text>
        </svg>

        <svg className="intro__draft" viewBox="0 0 612 196">
          <defs>
            <filter id="intro-pencil" x="-5%" y="-10%" width="110%" height="120%">
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="grain" />
              <feDisplacementMap in="SourceGraphic" in2="grain" scale="1.6" />
            </filter>
          </defs>
          <g filter="url(#intro-pencil)">
            {PIECES.map((p, i) => (
              <g key={i} className="intro__piece" style={{ '--i': i } as CSSProperties}>
                <path d={box(p.x, p.y, p.w, 44)} pathLength={1} />
                <text x={p.x + p.w / 2} y={p.y + 27}>
                  {t.pieceName({ kind: p.kind, tag: p.tag })}
                </text>
              </g>
            ))}
            {WIRES.map((d, i) => (
              <path key={d} className="intro__wire" d={d} pathLength={1} style={{ '--i': i } as CSSProperties} />
            ))}
          </g>
          {[0, 1, 2, 3].map((i) => (
            <circle key={i} className="intro__packet" r="4.5" style={{ '--i': i, offsetPath: `path('${TRIPS[i % 2]}')` } as CSSProperties} />
          ))}
        </svg>
      </div>
      <span className="intro__skip">{window.matchMedia('(hover: none)').matches ? t.intro.skipTouch : t.intro.skip}</span>
    </div>
  )
}
