import { useEffect, useRef } from 'react'
import { clock, onTick } from '../state/clock.ts'
import { designOf, game, shownRun } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import type { Fit } from './boardView.ts'
import { tracksOf } from './geometry.ts'
import { paintFrame, readPalette } from './paint.ts'

/** A camada que anima os pedidos por cima do desenho durante o ensaio. */
export function Packets({ fit }: { fit: Fit }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const result = useStore(game, (s) => (s.mode === 'play' ? shownRun(s) : null))
  // Uma mudança de largura pode reposicionar o desenho inicial durante o ensaio.
  // Os pacotes seguem as mesmas coordenadas que os fios visíveis.
  const design = useStore(game, (s) => (s.mode === 'play' ? designOf(s) : null))

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.max(1, Math.round(fit.w * dpr))
    canvas.height = Math.max(1, Math.round(fit.h * dpr))
    if (!result || !design) return
    const tracks = tracksOf(design)
    const palette = readPalette()
    const paint = (t: number) => paintFrame(ctx, t, result, design, tracks, palette, fit, dpr)
    paint(clock.t)
    return onTick(paint)
  }, [result, design, fit])

  return <canvas ref={ref} className="board__packets" style={{ width: fit.w, height: fit.h }} aria-hidden="true" />
}
