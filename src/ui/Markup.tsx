import type { CSSProperties } from 'react'
import { SHEET } from '../engine/design.ts'
import type { Cause, PieceNode } from '../engine/types.ts'
import { useT } from '../i18n/index.ts'
import { designOf, game, resultIsCurrent } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { center } from './geometry.ts'

/**
 * As anotações do revisor: depois do ensaio, cada peça onde pedidos se perderam ganha
 * um círculo e um recado curto. Ficam no desenho enquanto o jogador conserta, e somem
 * quando ele muda as peças ou as ligações.
 *
 * Projeto reprovado: a lápis vermelho, porque é o que precisa ser corrigido. Projeto
 * aprovado: a grafite, mais fino. As perdas couberam no que a prancha tolera, então a
 * anotação só conta onde elas foram, sem cara de erro.
 */

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return (h >>> 0) / 4294967296
}

/** Uma volta e pouco, meio torta, como quem circula algo às pressas. */
function loop(cx: number, cy: number, rx: number, ry: number, seed: number): string {
  const steps = 40
  const start = -2.6 + seed * 0.7
  const sweep = Math.PI * 2 * 1.13
  const pts: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const f = i / steps
    const a = start + sweep * f
    const wobble = 1 + 0.05 * Math.sin(a * 2 + seed * 9) + 0.025 * Math.sin(a * 5 + seed * 20) + 0.07 * f
    pts.push([cx + rx * wobble * Math.cos(a), cy + ry * wobble * Math.sin(a)])
  }
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2
    const my = (pts[i][1] + pts[i + 1][1]) / 2
    d += `Q${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`
  }
  return d
}

interface Mark {
  node: PieceNode
  notes: string[]
}

export function Markup() {
  const visible = useStore(game, (s) => resultIsCurrent(s))
  const waiting = useStore(game, (s) => s.mode === 'play' && !s.revealed)
  const result = useStore(game, (s) => s.result)
  const tested = useStore(game, (s) => s.resultDesign)
  const design = useStore(game, designOf)
  const t = useT()

  // Durante a reprodução, o revisor só anota quando o ensaio termina.
  if (!visible || !result || !tested || waiting) return null

  const marks: Mark[] = []
  const add = (cause: Cause) => {
    const id = tested.nodes[cause.node]?.id
    const node = design.nodes.find((n) => n.id === id)
    if (!node) return
    const mark = marks.find((m) => m.node === node)
    if (mark) {
      if (mark.notes.length < 2) mark.notes.push(t.mark(cause))
    } else if (marks.length < 5) {
      marks.push({ node, notes: [t.mark(cause)] })
    }
  }
  result.verdict.causes.forEach(add)
  if (!marks.length) return null

  return (
    <svg className={result.verdict.passed ? 'markup markup--passed' : 'markup'} viewBox={`0 0 ${SHEET.w} ${SHEET.h}`} width={SHEET.w} height={SHEET.h} aria-hidden="true">
      <defs>
        <filter id="pencil" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" result="grain" />
          <feDisplacementMap in="SourceGraphic" in2="grain" scale="1.8" />
        </filter>
      </defs>
      <g filter="url(#pencil)">
        {marks.map((mark, i) => {
          const { node, notes } = mark
          const seed = hash(node.id)
          // O círculo pega só a miniatura: o nome e o custo embaixo continuam legíveis.
          const c = center(node)
          const cx = c.x
          const cy = c.y - 3
          const rx = 47
          const ry = 32
          // O recado vai em cima da peça. Se não couber, embaixo.
          const above = cy - ry - notes.length * 17 > 8
          const ty = above ? cy - ry - 9 - (notes.length - 1) * 17 : cy + ry + 22
          const tx = Math.max(6, Math.min(node.x - 8, SHEET.w - 190))
          return (
            <g key={node.id} className="mark" style={{ '--i': i } as CSSProperties}>
              <path className="mark__loop" d={loop(cx, cy, rx, ry, seed)} pathLength={1} />
              <text className="mark__note pencil" x={tx} y={ty} transform={`rotate(${-2.5 + seed * 2} ${tx} ${ty})`}>
                {notes.map((note, j) => (
                  <tspan key={j} x={tx} dy={j ? 17 : 0}>
                    {note}
                  </tspan>
                ))}
              </text>
            </g>
          )
        })}
      </g>
    </svg>
  )
}
