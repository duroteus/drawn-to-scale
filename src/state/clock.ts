import type { SimRun } from '../engine/types.ts'
import { createStore } from './store.ts'

/**
 * O relógio da reprodução do ensaio. O tempo avança a cada quadro de animação e é lido
 * direto por quem desenha (a camada dos pedidos, a agulha da linha do tempo). O React
 * só é avisado quando muda algo que ele mostra: o quadro de estado das peças, o evento
 * narrado, tocar/pausar, fim.
 */
export interface ClockView {
  active: boolean
  playing: boolean
  /** Chegou ao fim pelo menos uma vez: o laudo já pode aparecer. */
  done: boolean
  /** Índice do quadro de estado das peças (amostrado a cada `frames.dt`). */
  frame: number
  /** Índice do último evento narrado até agora, ou -1. */
  event: number
  speed: number
}

export const clockView = createStore<ClockView>({ active: false, playing: false, done: false, frame: 0, event: -1, speed: 1 })

/** Tempo atual em ms de simulação. Mutável de propósito: muda 60 vezes por segundo. */
export const clock = { t: 0, end: 0 }

let run: SimRun | null = null
let raf = 0
let last = 0
const ticks = new Set<(t: number) => void>()
let whenDone: (() => void) | null = null

/** Registra quem quer saber que a reprodução chegou ao fim (é quando o laudo sai). */
export function setOnDone(fn: () => void): void {
  whenDone = fn
}

function finish(): void {
  const first = !clockView.get().done
  clockView.set((v) => ({ ...v, playing: false, done: true }))
  if (first) whenDone?.()
}

/** Chamado a cada quadro enquanto o ensaio está aberto, tocando ou não. */
export function onTick(fn: (t: number) => void): () => void {
  ticks.add(fn)
  return () => {
    ticks.delete(fn)
  }
}

function eventIndexAt(t: number): number {
  if (!run) return -1
  let i = -1
  for (const ev of run.events) {
    if (ev.t > t) break
    i++
  }
  return i
}

function publish(): void {
  if (!run) return
  const frame = Math.min(run.frames.count - 1, Math.floor(clock.t / run.frames.dt))
  const event = eventIndexAt(clock.t)
  clockView.set((v) => (v.frame === frame && v.event === event ? v : { ...v, frame, event }))
}

function loop(now: number): void {
  raf = requestAnimationFrame(loop)
  const dt = Math.min(100, now - last)
  last = now
  const view = clockView.get()
  if (view.playing) {
    clock.t = Math.min(clock.end, clock.t + dt * view.speed)
    if (clock.t >= clock.end) finish()
  }
  publish()
  for (const fn of ticks) fn(clock.t)
}

export function startClock(result: SimRun): void {
  cancelAnimationFrame(raf)
  run = result
  clock.t = 0
  // Não faz o jogador assistir a uma folha parada: termina logo depois do último movimento.
  clock.end = Math.min(result.end, Math.max(result.trafficEnd, result.quiet) + 900)
  clockView.set((v) => ({ active: true, playing: true, done: false, frame: 0, event: eventIndexAt(0), speed: v.speed }))
  last = performance.now()
  raf = requestAnimationFrame(loop)
}

export function stopClock(): void {
  cancelAnimationFrame(raf)
  run = null
  clockView.set((v) => ({ ...v, active: false, playing: false }))
}

export function togglePlay(): void {
  if (!run) return
  // No fim, "tocar" recomeça do início.
  if (!clockView.get().playing && clock.t >= clock.end) clock.t = 0
  clockView.set((v) => ({ ...v, playing: !v.playing }))
}

/** Recomeça a reprodução do início. */
export function replay(): void {
  if (!run) return
  clock.t = 0
  clockView.set((v) => ({ ...v, playing: true }))
  publish()
}

export function seek(t: number, pause = true): void {
  if (!run) return
  clock.t = Math.max(0, Math.min(clock.end, t))
  if (clock.t >= clock.end) finish()
  else if (pause) clockView.set((v) => (v.playing ? { ...v, playing: false } : v))
  publish()
}

/** Pula pro evento narrado seguinte (ou anterior) e pausa ali. */
export function stepEvent(dir: 1 | -1): void {
  if (!run) return
  const events = run.events
  if (dir > 0) {
    const next = events.find((ev) => ev.t > clock.t + 1)
    seek(next ? next.t : clock.end)
  } else {
    // Volta pro evento atual se já passou um pouco dele; senão, pro anterior.
    const before = events.filter((ev) => ev.t < clock.t - 400)
    seek(before.length ? before[before.length - 1].t : 0)
  }
}

export function skipToEnd(): void {
  seek(clock.end)
}

export function setClockSpeed(speed: number): void {
  clockView.set((v) => (v.speed === speed ? v : { ...v, speed }))
}
