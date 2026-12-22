import { useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { SHEET } from '../engine/design.ts'
import type { Cause, Design, PieceNode } from '../engine/types.ts'
import { useT } from '../i18n/index.ts'
import { designOf, game, resultIsCurrent, shownVerdict } from '../state/game.ts'
import { screenSize } from '../state/narrow.ts'
import { useStore } from '../state/store.ts'
import { CauseTip } from './CauseTip.tsx'
import { center } from './geometry.ts'
import { HintCard } from './Hint.tsx'
import { inside, union } from './hint.ts'
import type { Box, Place } from './hint.ts'

/**
 * As anotações do revisor: depois do ensaio, cada peça onde pedidos se perderam (ou, se o
 * tempo reprovou, onde eles demoraram) ganha um círculo e um recado curto. Ficam no desenho
 * enquanto o jogador conserta, e somem quando ele muda as peças ou as ligações.
 *
 * Projeto reprovado: a lápis vermelho, porque é o que precisa ser corrigido. Projeto
 * aprovado: em amarelo de aviso. As perdas couberam no que a prancha tolera, então a
 * anotação chama atenção pra onde elas foram sem dizer que está errado.
 *
 * O recado é curto de propósito. Parando o cursor em qualquer ponto da anotação (o círculo
 * ou o recado), uma dica conta o caso inteiro: o que aconteceu, por que acontece, o que
 * evitaria e, se o projeto passou, que aquilo coube no tolerado.
 */

/** Altura de uma linha de recado, e quanto a linha de base fica abaixo do topo dela. */
const LINE = 17
const ASCENT = 13
/** O círculo em volta da miniatura. */
const RX = 47
const RY = 32
/** Quanto o cursor precisa ficar parado na anotação pra dica abrir: quem só está de passagem, indo mexer na peça, não é interrompido. */
const REST = 280
/** A dica não cobre a própria anotação: tenta em cima, depois dos lados, e só então embaixo. */
const AROUND: readonly Place[] = ['above', 'right', 'left', 'below']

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

/** Uma anotação já no lugar: a peça, o que aconteceu nela, e onde ficam o círculo e o recado. */
interface Mark {
  node: PieceNode
  causes: Cause[]
  seed: number
  cx: number
  cy: number
  tx: number
  ty: number
}

function place(node: PieceNode, causes: Cause[]): Mark {
  // O círculo pega só a miniatura: o nome e o custo embaixo continuam legíveis.
  const c = center(node)
  const cx = c.x
  const cy = c.y - 3
  // O recado vai em cima da peça. Se não couber, embaixo.
  const above = cy - RY - causes.length * LINE > 8
  const ty = above ? cy - RY - 9 - (causes.length - 1) * LINE : cy + RY + 22
  const tx = Math.max(6, Math.min(node.x - 8, SHEET.w - 190))
  return { node, causes, seed: hash(node.id), cx, cy, tx, ty }
}

export function Markup() {
  const visible = useStore(game, (s) => resultIsCurrent(s))
  const waiting = useStore(game, (s) => s.mode === 'play' && !s.revealed)
  const verdict = useStore(game, shownVerdict)
  const tested = useStore(game, (s) => s.resultDesign)
  const design = useStore(game, designOf)

  // Durante a reprodução, o revisor só anota quando o ensaio termina.
  if (!visible || !verdict || !tested || waiting) return null

  const found: { node: PieceNode; causes: Cause[] }[] = []
  for (const cause of verdict.causes) {
    const id = tested.nodes[cause.node]?.id
    const node = design.nodes.find((n) => n.id === id)
    if (!node) continue
    const mark = found.find((m) => m.node === node)
    if (mark) {
      if (mark.causes.length < 2) mark.causes.push(cause)
    } else if (found.length < 5) {
      found.push({ node, causes: [cause] })
    }
  }
  if (!found.length) return null

  return <Marks marks={found.map((m) => place(m.node, m.causes))} tested={tested} passed={verdict.passed} />
}

/** A área de cada anotação na tela: o círculo e os recados dela juntos, num retângulo só. */
function areas(layer: HTMLElement): Map<string, Box> {
  const out = new Map<string, Box>()
  for (const el of layer.querySelectorAll<HTMLElement>('[data-mark]')) {
    const id = el.dataset.mark
    if (!id) continue
    const box = el.getBoundingClientRect()
    const sofar = out.get(id)
    out.set(id, sofar ? union(sofar, box) : box)
  }
  return out
}

function Marks({ marks, tested, passed }: { marks: Mark[]; tested: Design; passed: boolean }) {
  const t = useT()
  const layer = useRef<HTMLDivElement | null>(null)
  /** A peça cuja dica está aberta. */
  const [open, setOpen] = useState<string | null>(null)
  const id = useId()

  /*
   * A anotação fica por cima da peça, e a peça continua sendo de clicar e arrastar. Então
   * nada aqui recebe o cursor: a folha avisa por onde ele anda, e a conta de "está em cima
   * de qual anotação" é feita pela posição.
   */
  useEffect(() => {
    const sheet = layer.current?.parentElement
    if (!sheet) return
    /** A anotação embaixo do cursor. Enquanto for a mesma, nada muda. */
    let over: string | null = null
    let timer = 0
    const at = (x: number, y: number): string | null => {
      if (!layer.current) return null
      for (const [mark, box] of areas(layer.current)) if (inside(box, x, y)) return mark
      return null
    }
    const show = (mark: string | null, wait: number) => {
      window.clearTimeout(timer)
      if (!mark || !wait) return setOpen(mark)
      setOpen(null)
      timer = window.setTimeout(() => setOpen(mark), wait)
    }
    const move = (e: PointerEvent) => {
      // Com o botão apertado é arrasto de peça ou de fio: a dica não entra no meio.
      if (e.pointerType !== 'mouse' || e.buttons !== 0) return
      const mark = at(e.clientX, e.clientY)
      if (mark === over) return
      over = mark
      show(mark, REST)
    }
    const down = (e: PointerEvent) => {
      // Em tela estreita, tocar na peça já abre a ficha. A anotação continua acessível pelo texto vermelho.
      const opensDetails = screenSize.get() !== 'wide' && e.target instanceof Element && e.target.closest('.token')
      if (e.pointerType === 'mouse' || opensDetails) {
        // Clicou pra mexer na peça: a dica sai, e só volta quando o cursor sair e entrar de novo.
        show(null, 0)
      } else {
        // No toque não existe "passar por cima": tocar na anotação abre, tocar fora fecha.
        over = at(e.clientX, e.clientY)
        show(over, 0)
      }
    }
    const leave = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      over = null
      show(null, 0)
    }
    const away = (e: PointerEvent) => {
      if (e.target instanceof Node && sheet.contains(e.target)) return
      over = null
      show(null, 0)
    }
    sheet.addEventListener('pointermove', move)
    sheet.addEventListener('pointerdown', down)
    sheet.addEventListener('pointerleave', leave)
    window.addEventListener('pointerdown', away, true)
    return () => {
      window.clearTimeout(timer)
      sheet.removeEventListener('pointermove', move)
      sheet.removeEventListener('pointerdown', down)
      sheet.removeEventListener('pointerleave', leave)
      window.removeEventListener('pointerdown', away, true)
    }
  }, [])

  const hot = marks.find((m) => m.node.id === open)

  return (
    <>
      <svg className={passed ? 'markup markup--passed' : 'markup'} viewBox={`0 0 ${SHEET.w} ${SHEET.h}`} width={SHEET.w} height={SHEET.h} aria-hidden="true">
        <defs>
          <filter id="pencil" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" result="grain" />
            <feDisplacementMap in="SourceGraphic" in2="grain" scale="1.8" />
          </filter>
        </defs>
        <g filter="url(#pencil)">
          {marks.map(({ node, causes, seed, cx, cy, tx, ty }, i) => (
            <g key={node.id} className="mark" style={{ '--i': i } as CSSProperties}>
              <path className="mark__loop" d={loop(cx, cy, RX, RY, seed)} pathLength={1} />
              <text className="mark__note pencil" x={tx} y={ty} transform={`rotate(${-2.5 + seed * 2} ${tx} ${ty})`}>
                {causes.map((cause, j) => (
                  <tspan key={j} x={tx} dy={j ? LINE : 0}>
                    {t.mark(cause)}
                  </tspan>
                ))}
              </text>
            </g>
          ))}
        </g>
      </svg>
      {/* Por cima do desenho, a área de cada anotação: um retângulo no círculo e, em cada
          recado, o mesmo texto invisível (que também é onde o teclado para). */}
      <div ref={layer} className={passed ? 'marktips marktips--passed' : 'marktips'}>
        {marks.map(({ node, causes, cx, cy, tx, ty }) => {
          const mine = node.id === open
          return (
            <div key={node.id} className={mine ? 'marktip is-open' : 'marktip'}>
              <div className="marktip__loop" data-mark={node.id} style={{ left: cx - RX - 6, top: cy - RY - 6, width: (RX + 6) * 2, height: (RY + 6) * 2 }} />
              {causes.map((cause, j) => (
                <span
                  key={j}
                  className="marktip__note"
                  data-mark={node.id}
                  style={{ left: tx, top: ty + j * LINE - ASCENT }}
                  tabIndex={0}
                  aria-describedby={mine ? id : undefined}
                  onFocus={() => setOpen(node.id)}
                  onBlur={() => setOpen(null)}
                >
                  {t.mark(cause)}
                </span>
              ))}
            </div>
          )
        })}
      </div>
      {hot && (
        <HintCard id={id} anchor={() => (layer.current ? (areas(layer.current).get(hot.node.id) ?? null) : null)} order={AROUND} onClose={() => setOpen(null)}>
          {hot.causes.map((cause, j) => (
            <CauseTip key={j} cause={cause} design={tested} titled />
          ))}
          {passed && <em>{t.report.tolerated}</em>}
        </HintCard>
      )}
    </>
  )
}
